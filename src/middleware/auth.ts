import type { Request, Response, NextFunction } from 'express';
import { createClerkClient, verifyToken } from '@clerk/backend';
import { count, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { roles, users } from '../db/schema.ts';
import type { AuthUserProfile, RoleCode } from '../shared/types.ts';
import { ensureSeeded, getDefaultRoleId } from '../server/seed.ts';

export interface ClerkUserIdentity {
  uid: string;
  email: string;
  fullName: string;
}

export interface AuthRequest extends Request {
  authUser?: ClerkUserIdentity;
  appUser?: AuthUserProfile;
}

// Short in-memory TTL cache for Clerk profile lookups (email/name) to keep requests light
const profileCache = new Map<string, { identity: ClerkUserIdentity; expiresAt: number }>();
const PROFILE_CACHE_TTL_MS = 5 * 60 * 1000;

function getClerkSecretKey(): string {
  return (process.env.CLERK_SECRET_KEY || '').trim();
}

async function resolveClerkIdentity(
  userId: string,
  payload: Record<string, unknown>,
  secretKey: string,
): Promise<ClerkUserIdentity> {
  const cached = profileCache.get(userId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.identity;
  }

  let email =
    typeof payload.email === 'string' && payload.email.includes('@')
      ? payload.email.toLowerCase()
      : '';
  let fullName = typeof payload.name === 'string' ? payload.name.trim() : '';

  if (!email || !fullName) {
    const clerk = createClerkClient({ secretKey });
    const clerkUser = await clerk.users.getUser(userId);
    const primaryEmail =
      clerkUser.emailAddresses.find((e) => e.id === clerkUser.primaryEmailAddressId)
        ?.emailAddress ?? clerkUser.emailAddresses[0]?.emailAddress;
    if (primaryEmail) email = primaryEmail.toLowerCase();
    const combinedName = [clerkUser.firstName, clerkUser.lastName].filter(Boolean).join(' ').trim();
    fullName = combinedName || clerkUser.username || fullName;
  }

  const finalEmail = email || `${userId}@dpefood.local`;
  const identity: ClerkUserIdentity = {
    uid: userId,
    email: finalEmail,
    fullName: fullName || finalEmail.split('@')[0] || 'Pengguna DPE',
  };

  profileCache.set(userId, { identity, expiresAt: Date.now() + PROFILE_CACHE_TTL_MS });
  return identity;
}

async function syncAuthenticatedUser(identity: ClerkUserIdentity): Promise<AuthUserProfile> {
  await ensureSeeded();

  const { uid, email, fullName: displayName } = identity;

  const existing = await db
    .select({
      id: users.id,
      uid: users.uid,
      email: users.email,
      fullName: users.fullName,
      isActive: users.isActive,
      lastLoginAt: users.lastLoginAt,
      roleId: users.roleId,
      roleCode: roles.code,
      roleName: roles.name,
      permissions: roles.permissions,
    })
    .from(users)
    .innerJoin(roles, eq(users.roleId, roles.id))
    .where(eq(users.uid, uid))
    .limit(1);

  if (existing[0]) {
    await db
      .update(users)
      .set({ email, lastLoginAt: new Date(), updatedAt: new Date() })
      .where(eq(users.id, existing[0].id));

    return {
      id: existing[0].id,
      uid: existing[0].uid,
      email,
      fullName: existing[0].fullName || displayName,
      roleCode: existing[0].roleCode as RoleCode,
      roleName: existing[0].roleName,
      permissions: existing[0].permissions ?? [],
      isActive: existing[0].isActive,
      lastLoginAt: new Date().toISOString(),
    };
  }

  // Match existing account or admin-invited user by email to seamlessly preserve roles
  const byEmail = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  if (byEmail[0]) {
    await db
      .update(users)
      .set({
        uid,
        lastLoginAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(users.id, byEmail[0].id));

    const updated = await db
      .select({
        id: users.id,
        uid: users.uid,
        email: users.email,
        fullName: users.fullName,
        isActive: users.isActive,
        roleCode: roles.code,
        roleName: roles.name,
        permissions: roles.permissions,
      })
      .from(users)
      .innerJoin(roles, eq(users.roleId, roles.id))
      .where(eq(users.id, byEmail[0].id))
      .limit(1);

    const u = updated[0];
    return {
      id: u.id,
      uid: u.uid,
      email: u.email,
      fullName: u.fullName || displayName,
      roleCode: u.roleCode as RoleCode,
      roleName: u.roleName,
      permissions: u.permissions ?? [],
      isActive: u.isActive,
      lastLoginAt: new Date().toISOString(),
    };
  }

  // First user ever becomes Administrator; subsequent unknown users default to Management (read-only)
  const totalUsersRow = await db.select({ total: count() }).from(users);
  const isFirstUser = Number(totalUsersRow[0]?.total ?? 0) === 0;
  const roleId = await getDefaultRoleId(isFirstUser ? 'admin' : 'management');

  const inserted = await db
    .insert(users)
    .values({
      uid,
      email,
      fullName: displayName,
      roleId,
      isActive: true,
      lastLoginAt: new Date(),
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: { email, lastLoginAt: new Date(), updatedAt: new Date() },
    })
    .returning();

  const roleRows = await db.select().from(roles).where(eq(roles.id, inserted[0].roleId)).limit(1);
  const role = roleRows[0];

  return {
    id: inserted[0].id,
    uid: inserted[0].uid,
    email: inserted[0].email,
    fullName: inserted[0].fullName || displayName,
    roleCode: role.code as RoleCode,
    roleName: role.name,
    permissions: role.permissions ?? [],
    isActive: inserted[0].isActive,
    lastLoginAt: inserted[0].lastLoginAt?.toISOString() ?? null,
  };
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const secretKey = getClerkSecretKey();
  if (!secretKey) {
    res.status(503).json({
      error:
        'Autentikasi Clerk belum dikonfigurasi. Tambahkan CLERK_SECRET_KEY dan VITE_CLERK_PUBLISHABLE_KEY pada Settings → Secrets.',
    });
    return;
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sesi tidak ditemukan. Silakan masuk terlebih dahulu.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Token autentikasi kosong.' });
    return;
  }

  try {
    const verified = await verifyToken(token, { secretKey });
    const userId = verified.sub;
    if (!userId) {
      res.status(401).json({ error: 'Token Clerk tidak memiliki identitas pengguna.' });
      return;
    }

    const identity = await resolveClerkIdentity(
      userId,
      verified as unknown as Record<string, unknown>,
      secretKey,
    );
    req.authUser = identity;

    const appUser = await syncAuthenticatedUser(identity);
    if (!appUser.isActive) {
      res.status(403).json({ error: 'Akun Anda sedang dinonaktifkan oleh Administrator.' });
      return;
    }
    req.appUser = appUser;
    next();
  } catch (error) {
    console.error('Clerk auth verification error:', error);
    res.status(401).json({ error: 'Sesi tidak valid atau telah berakhir. Silakan masuk kembali.' });
  }
};

export const requireRoles = (allowed: RoleCode[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    const roleCode = req.appUser?.roleCode;
    if (!roleCode || !allowed.includes(roleCode)) {
      res.status(403).json({
        error: 'Anda tidak memiliki hak akses untuk melakukan tindakan ini.',
      });
      return;
    }
    next();
  };
};
