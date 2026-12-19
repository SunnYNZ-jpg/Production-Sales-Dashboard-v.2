import { Router } from 'express';
import { and, asc, desc, eq, gte, lte, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import { auditLogs, dashboardSettings, roles, users } from '../../db/schema.ts';
import { requireRoles, type AuthRequest } from '../../middleware/auth.ts';
import { recordAuditLog } from '../audit.ts';
import { DEFAULT_DASHBOARD_SETTINGS } from '../../shared/types.ts';

const router = Router();

function getClientIp(req: AuthRequest): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string') return fwd.split(',')[0].trim();
  return req.socket?.remoteAddress ?? '';
}

const createUserSchema = z.object({
  email: z.string().trim().email(),
  fullName: z.string().trim().min(1).max(120),
  roleCode: z.enum(['admin', 'ppic', 'production', 'sales', 'management']),
  isActive: z.boolean().optional().default(true),
});

const updateUserSchema = z.object({
  fullName: z.string().trim().min(1).max(120).optional(),
  roleCode: z.enum(['admin', 'ppic', 'production', 'sales', 'management']).optional(),
  isActive: z.boolean().optional(),
});

// ---------------- ROLES & USERS ----------------

router.get('/roles', async (_req: AuthRequest, res) => {
  try {
    const rows = await db.select().from(roles).orderBy(asc(roles.id));
    res.json({ roles: rows });
  } catch (error) {
    console.error('Roles error:', error);
    res.status(500).json({ error: 'Gagal memuat daftar role.' });
  }
});

router.get('/users', requireRoles(['admin']), async (_req: AuthRequest, res) => {
  try {
    const rows = await db
      .select({
        id: users.id,
        uid: users.uid,
        email: users.email,
        fullName: users.fullName,
        roleId: users.roleId,
        roleCode: roles.code,
        roleName: roles.name,
        isActive: users.isActive,
        lastLoginAt: users.lastLoginAt,
        createdAt: users.createdAt,
      })
      .from(users)
      .innerJoin(roles, eq(users.roleId, roles.id))
      .orderBy(asc(users.email));

    res.json({
      users: rows.map((u) => ({
        ...u,
        lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
        createdAt: u.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error('List users error:', error);
    res.status(500).json({ error: 'Gagal memuat daftar pengguna.' });
  }
});

router.post('/users', requireRoles(['admin']), async (req: AuthRequest, res) => {
  try {
    const parsed = createUserSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data pengguna tidak valid.' });
      return;
    }
    const actor = req.appUser!;
    const roleRows = await db
      .select()
      .from(roles)
      .where(eq(roles.code, parsed.data.roleCode))
      .limit(1);
    if (!roleRows[0]) {
      res.status(400).json({ error: 'Role tidak ditemukan.' });
      return;
    }
    const email = parsed.data.email.toLowerCase();
    const pendingUid = `invited:${email}`;

    const [created] = await db
      .insert(users)
      .values({
        uid: pendingUid,
        email,
        fullName: parsed.data.fullName,
        roleId: roleRows[0].id,
        isActive: parsed.data.isActive,
      })
      .returning();

    await recordAuditLog({
      userId: actor.id,
      userEmail: actor.email,
      userRole: actor.roleCode,
      action: 'CREATE',
      entityType: 'users',
      entityId: created.id,
      afterData: {
        email: created.email,
        fullName: created.fullName,
        roleCode: parsed.data.roleCode,
        isActive: created.isActive,
      },
      ipAddress: getClientIp(req),
    });

    res.status(201).json({
      user: {
        ...created,
        roleCode: roleRows[0].code,
        roleName: roleRows[0].name,
      },
    });
  } catch (error: unknown) {
    const pgErr = error as { code?: string; cause?: { code?: string } };
    if ((pgErr.code ?? pgErr.cause?.code) === '23505') {
      res.status(409).json({ error: 'Email tersebut sudah terdaftar.' });
      return;
    }
    console.error('Create user error:', error);
    res.status(500).json({ error: 'Gagal menambahkan pengguna.' });
  }
});

router.patch('/users/:id', requireRoles(['admin']), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID pengguna tidak valid.' });
      return;
    }
    const parsed = updateUserSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data pembaruan tidak valid.' });
      return;
    }
    const actor = req.appUser!;
    const beforeRows = await db
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        roleId: users.roleId,
        roleCode: roles.code,
        isActive: users.isActive,
      })
      .from(users)
      .innerJoin(roles, eq(users.roleId, roles.id))
      .where(eq(users.id, id))
      .limit(1);

    if (!beforeRows[0]) {
      res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
      return;
    }

    // Prevent admin from locking themselves out
    if (beforeRows[0].id === actor.id && parsed.data.isActive === false) {
      res.status(400).json({ error: 'Anda tidak dapat menonaktifkan akun sendiri.' });
      return;
    }

    let nextRoleId = beforeRows[0].roleId;
    if (parsed.data.roleCode) {
      const roleRows = await db
        .select()
        .from(roles)
        .where(eq(roles.code, parsed.data.roleCode))
        .limit(1);
      if (!roleRows[0]) {
        res.status(400).json({ error: 'Role tidak valid.' });
        return;
      }
      nextRoleId = roleRows[0].id;
    }

    const [updated] = await db
      .update(users)
      .set({
        fullName: parsed.data.fullName ?? beforeRows[0].fullName,
        roleId: nextRoleId,
        isActive: parsed.data.isActive ?? beforeRows[0].isActive,
        updatedAt: new Date(),
      })
      .where(eq(users.id, id))
      .returning();

    await recordAuditLog({
      userId: actor.id,
      userEmail: actor.email,
      userRole: actor.roleCode,
      action: 'UPDATE',
      entityType: 'users',
      entityId: id,
      beforeData: beforeRows[0],
      afterData: {
        email: updated.email,
        fullName: updated.fullName,
        roleCode: parsed.data.roleCode ?? beforeRows[0].roleCode,
        isActive: updated.isActive,
      },
      ipAddress: getClientIp(req),
    });

    res.json({ user: updated });
  } catch (error) {
    console.error('Update user error:', error);
    res.status(500).json({ error: 'Gagal memperbarui pengguna.' });
  }
});

// ---------------- GLOBAL DASHBOARD SETTINGS ----------------

router.get('/settings/dashboard', async (_req: AuthRequest, res) => {
  try {
    const rows = await db.select().from(dashboardSettings);
    const merged = {
      global: { ...DEFAULT_DASHBOARD_SETTINGS.global },
      production: { ...DEFAULT_DASHBOARD_SETTINGS.production },
      sales: { ...DEFAULT_DASHBOARD_SETTINGS.sales },
      stock: { ...DEFAULT_DASHBOARD_SETTINGS.stock },
      charts: { ...DEFAULT_DASHBOARD_SETTINGS.charts },
    };

    for (const r of rows) {
      if (r.scopeKey === 'global') {
        merged.global = { ...merged.global, ...(r.configJson as Partial<typeof merged.global>) };
      } else if (r.scopeKey === 'production') {
        merged.production = {
          ...merged.production,
          ...(r.configJson as Partial<typeof merged.production>),
        };
      } else if (r.scopeKey === 'sales') {
        merged.sales = { ...merged.sales, ...(r.configJson as Partial<typeof merged.sales>) };
      } else if (r.scopeKey === 'stock') {
        merged.stock = { ...merged.stock, ...(r.configJson as Partial<typeof merged.stock>) };
      } else if (r.scopeKey === 'charts') {
        const storedCharts = r.configJson as Partial<typeof merged.charts>;
        const nextCharts = { ...DEFAULT_DASHBOARD_SETTINGS.charts };
        for (const k of Object.keys(nextCharts) as Array<keyof typeof nextCharts>) {
          if (storedCharts?.[k]) {
            nextCharts[k] = {
              ...nextCharts[k],
              ...storedCharts[k],
              seriesColors: {
                ...nextCharts[k].seriesColors,
                ...(storedCharts[k]?.seriesColors ?? {}),
              },
              dataLabelSeries: Array.isArray(storedCharts[k]?.dataLabelSeries)
                ? storedCharts[k]!.dataLabelSeries
                : nextCharts[k].dataLabelSeries,
              dataLabelPositions: {
                ...nextCharts[k].dataLabelPositions,
                ...(storedCharts[k]?.dataLabelPositions ?? {}),
              },
              dataLabelOffsets: {
                ...nextCharts[k].dataLabelOffsets,
                ...(storedCharts[k]?.dataLabelOffsets ?? {}),
              },
              dataLabelColors: {
                ...nextCharts[k].dataLabelColors,
                ...(storedCharts[k]?.dataLabelColors ?? {}),
              },
            };
          }
        }
        merged.charts = nextCharts;
      }
    }

    res.json({ settings: merged });
  } catch (error) {
    console.error('Get dashboard settings error:', error);
    res.status(500).json({ error: 'Gagal memuat konfigurasi dashboard.' });
  }
});

router.put('/settings/dashboard/:scope', requireRoles(['admin']), async (req: AuthRequest, res) => {
  try {
    const scope = req.params.scope;
    if (!['global', 'production', 'sales', 'stock', 'charts'].includes(scope)) {
      res.status(400).json({ error: 'Scope konfigurasi tidak valid.' });
      return;
    }
    const configJson = req.body as Record<string, unknown>;
    if (!configJson || typeof configJson !== 'object') {
      res.status(400).json({ error: 'Format konfigurasi tidak valid.' });
      return;
    }
    const actor = req.appUser!;

    const existingRows = await db
      .select()
      .from(dashboardSettings)
      .where(eq(dashboardSettings.scopeKey, scope))
      .limit(1);

    const before = existingRows[0] ?? null;

    const [saved] = await db
      .insert(dashboardSettings)
      .values({
        scopeKey: scope,
        configJson,
        updatedBy: actor.id,
      })
      .onConflictDoUpdate({
        target: dashboardSettings.scopeKey,
        set: {
          configJson,
          updatedBy: actor.id,
          updatedAt: new Date(),
        },
      })
      .returning();

    await recordAuditLog({
      userId: actor.id,
      userEmail: actor.email,
      userRole: actor.roleCode,
      action: before ? 'UPDATE' : 'CREATE',
      entityType: `dashboard_settings:${scope}`,
      entityId: saved.id,
      beforeData: before?.configJson ?? null,
      afterData: saved.configJson,
      ipAddress: getClientIp(req),
    });

    res.json({ scope, config: saved.configJson });
  } catch (error) {
    console.error('Save dashboard settings error:', error);
    res.status(500).json({ error: 'Gagal menyimpan konfigurasi dashboard global.' });
  }
});

// ---------------- AUDIT LOGS ----------------

router.get('/audit-logs', requireRoles(['admin']), async (req: AuthRequest, res) => {
  try {
    const conds: SQL[] = [];
    const action = typeof req.query.action === 'string' && req.query.action ? req.query.action : undefined;
    const entityType =
      typeof req.query.entityType === 'string' && req.query.entityType
        ? req.query.entityType
        : undefined;
    const userRole =
      typeof req.query.userRole === 'string' && req.query.userRole ? req.query.userRole : undefined;
    const dateFrom =
      typeof req.query.dateFrom === 'string' && req.query.dateFrom ? req.query.dateFrom : undefined;
    const dateTo =
      typeof req.query.dateTo === 'string' && req.query.dateTo ? req.query.dateTo : undefined;

    if (action) conds.push(eq(auditLogs.action, action));
    if (entityType) conds.push(eq(auditLogs.entityType, entityType));
    if (userRole) conds.push(eq(auditLogs.userRole, userRole));
    if (dateFrom) conds.push(gte(auditLogs.createdAt, new Date(`${dateFrom}T00:00:00Z`)));
    if (dateTo) conds.push(lte(auditLogs.createdAt, new Date(`${dateTo}T23:59:59Z`)));

    const rows = await db
      .select()
      .from(auditLogs)
      .where(conds.length ? and(...conds) : undefined)
      .orderBy(desc(auditLogs.createdAt))
      .limit(250);

    res.json({
      logs: rows.map((l) => ({
        ...l,
        createdAt: l.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error('Audit log error:', error);
    res.status(500).json({ error: 'Gagal memuat audit log.' });
  }
});

export default router;
