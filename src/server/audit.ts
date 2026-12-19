import { db } from '../db/index.ts';
import { auditLogs } from '../db/schema.ts';

export type AuditAction = 'CREATE' | 'UPDATE' | 'DELETE' | 'REPLACE' | 'IMPORT';

export interface AuditInput {
  userId?: number | null;
  userEmail?: string;
  userRole?: string;
  action: AuditAction;
  entityType: string;
  entityId: string | number;
  beforeData?: unknown;
  afterData?: unknown;
  ipAddress?: string;
}

export async function recordAuditLog(input: AuditInput): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      userId: input.userId ?? null,
      userEmail: input.userEmail ?? 'system',
      userRole: input.userRole ?? 'system',
      action: input.action,
      entityType: input.entityType,
      entityId: String(input.entityId),
      beforeData: input.beforeData ?? null,
      afterData: input.afterData ?? null,
      ipAddress: input.ipAddress ?? '',
    });
  } catch (error) {
    console.error('Failed to record audit log:', error);
  }
}
