import { count, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { dashboardSettings, roles } from '../db/schema.ts';
import { DEFAULT_DASHBOARD_SETTINGS } from '../shared/types.ts';
import { ROLE_DEFINITIONS } from './permissions.ts';

let seedPromise: Promise<void> | null = null;

/**
 * Ensures only essential system configuration (RBAC roles and default dashboard
 * settings) exists. Sample operational/master data is intentionally NOT auto-seeded
 * so the database remains clean until real data is added or imported.
 */
export async function ensureSeeded(): Promise<void> {
  if (seedPromise) return seedPromise;

  seedPromise = (async () => {
    try {
      const existingRoles = await db.select({ total: count() }).from(roles);
      if (Number(existingRoles[0]?.total ?? 0) === 0) {
        for (const r of ROLE_DEFINITIONS) {
          await db
            .insert(roles)
            .values({
              code: r.code,
              name: r.name,
              description: r.description,
              permissions: r.permissions,
            })
            .onConflictDoNothing({ target: roles.code });
        }
      }

      const existingSettings = await db.select({ total: count() }).from(dashboardSettings);
      if (Number(existingSettings[0]?.total ?? 0) === 0) {
        const scopes: Array<[string, Record<string, unknown>]> = [
          ['global', DEFAULT_DASHBOARD_SETTINGS.global as unknown as Record<string, unknown>],
          ['production', DEFAULT_DASHBOARD_SETTINGS.production as unknown as Record<string, unknown>],
          ['sales', DEFAULT_DASHBOARD_SETTINGS.sales as unknown as Record<string, unknown>],
          ['stock', DEFAULT_DASHBOARD_SETTINGS.stock as unknown as Record<string, unknown>],
          ['charts', DEFAULT_DASHBOARD_SETTINGS.charts as unknown as Record<string, unknown>],
        ];
        for (const [scopeKey, configJson] of scopes) {
          await db
            .insert(dashboardSettings)
            .values({ scopeKey, configJson })
            .onConflictDoNothing({ target: dashboardSettings.scopeKey });
        }
      }
    } catch (error) {
      seedPromise = null;
      console.error('Seed failed:', error);
    }
  })();

  return seedPromise;
}

export async function getDefaultRoleId(code: string): Promise<number> {
  const rows = await db.select().from(roles).where(eq(roles.code, code)).limit(1);
  if (!rows[0]) {
    throw new Error(`Role "${code}" not found in database.`);
  }
  return rows[0].id;
}
