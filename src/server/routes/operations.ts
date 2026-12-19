import { Router } from 'express';
import { and, asc, desc, eq, isNull, ne } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  productionActuals,
  productionTargets,
  products,
  salesActuals,
  salesCategories,
  salesForecasts,
  stockMovements,
  stockRecords,
  warehouses,
} from '../../db/schema.ts';
import { requireRoles, type AuthRequest } from '../../middleware/auth.ts';
import { recordAuditLog } from '../audit.ts';
import { getIsoWeek, normalizeMonthStart, toNum } from '../dateUtils.ts';

const router = Router();

function getClientIp(req: AuthRequest): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string') return fwd.split(',')[0].trim();
  return req.socket?.remoteAddress ?? '';
}

const prodTargetSchema = z.object({
  productId: z.coerce.number().int().positive(),
  periodType: z.enum(['daily', 'weekly', 'monthly']),
  periodDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  targetQty: z.coerce.number().min(0),
  notes: z.string().max(400).optional().default(''),
});

const prodActualSchema = z.object({
  productId: z.coerce.number().int().positive(),
  periodType: z.enum(['daily', 'weekly']),
  periodDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  actualQty: z.coerce.number().min(0),
  notes: z.string().max(400).optional().default(''),
});

const salesForecastSchema = z.object({
  productId: z.coerce.number().int().positive(),
  salesCategoryId: z.coerce.number().int().positive().optional(),
  periodMonth: z.string().min(7).max(10),
  forecastQty: z.coerce.number().min(0),
  notes: z.string().max(400).optional().default(''),
});

async function getDefaultSalesCategoryId(): Promise<number | null> {
  const active = await db
    .select({ id: salesCategories.id })
    .from(salesCategories)
    .where(and(eq(salesCategories.isActive, true), isNull(salesCategories.deletedAt)))
    .orderBy(asc(salesCategories.sortOrder), asc(salesCategories.id))
    .limit(1);
  if (active[0]) return active[0].id;
  const fallback = await db
    .select({ id: salesCategories.id })
    .from(salesCategories)
    .orderBy(asc(salesCategories.id))
    .limit(1);
  return fallback[0]?.id ?? null;
}

const salesActualSchema = z.object({
  productId: z.coerce.number().int().positive(),
  salesCategoryId: z.coerce.number().int().positive(),
  transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  actualQty: z.coerce.number().min(0),
  notes: z.string().max(400).optional().default(''),
});

const stockReplaceSchema = z.object({
  productId: z.coerce.number().int().positive(),
  warehouseId: z.coerce.number().int().positive(),
  periodDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  stockQty: z.coerce.number().min(0),
  reason: z.string().trim().min(1).max(300),
  notes: z.string().max(400).optional().default(''),
});

// ---------------- PRODUCTION TARGETS ----------------

router.get(
  '/production/targets/lookup',
  requireRoles(['admin', 'ppic']),
  async (req: AuthRequest, res) => {
    try {
      const productId = Number(req.query.productId);
      const periodType = String(req.query.periodType ?? 'weekly');
      const periodDate = String(req.query.periodDate ?? '');
      if (!productId || !periodDate) {
        res.json({ record: null });
        return;
      }

      const normalizedDate =
        periodType === 'monthly' ? normalizeMonthStart(periodDate) : periodDate;

      const rows = await db
        .select()
        .from(productionTargets)
        .where(
          and(
            eq(productionTargets.productId, productId),
            eq(productionTargets.periodType, periodType),
            eq(productionTargets.periodDate, normalizedDate),
          ),
        )
        .limit(1);

      res.json({
        record: rows[0] ? { ...rows[0], targetQty: toNum(rows[0].targetQty) } : null,
      });
    } catch (error) {
      console.error('Target lookup error:', error);
      res.status(500).json({ error: 'Gagal memeriksa target existing.' });
    }
  },
);

router.get(
  '/production/targets/recent',
  requireRoles(['admin', 'ppic', 'management']),
  async (_req: AuthRequest, res) => {
    try {
      const rows = await db
        .select({
          id: productionTargets.id,
          productId: productionTargets.productId,
          skuCode: products.skuCode,
          productName: products.name,
          periodType: productionTargets.periodType,
          periodDate: productionTargets.periodDate,
          targetQty: productionTargets.targetQty,
          notes: productionTargets.notes,
          updatedAt: productionTargets.updatedAt,
        })
        .from(productionTargets)
        .innerJoin(products, eq(productionTargets.productId, products.id))
        .orderBy(desc(productionTargets.updatedAt))
        .limit(30);

      res.json({
        items: rows.map((r) => ({ ...r, targetQty: toNum(r.targetQty) })),
      });
    } catch (error) {
      console.error('Recent targets error:', error);
      res.status(500).json({ error: 'Gagal memuat riwayat target.' });
    }
  },
);

router.put(
  '/production/targets',
  requireRoles(['admin', 'ppic']),
  async (req: AuthRequest, res) => {
    try {
      const parsed = prodTargetSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Input target produksi tidak valid.' });
        return;
      }
      const d = parsed.data;
      const actor = req.appUser!;
      const periodDate = d.periodType === 'monthly' ? normalizeMonthStart(d.periodDate) : d.periodDate;
      const dt = new Date(`${periodDate}T00:00:00Z`);
      const weekNumber = getIsoWeek(dt);
      const monthNumber = dt.getUTCMonth() + 1;
      const yearNumber = dt.getUTCFullYear();

      const existingRows = await db
        .select()
        .from(productionTargets)
        .where(
          and(
            eq(productionTargets.productId, d.productId),
            eq(productionTargets.periodType, d.periodType),
            eq(productionTargets.periodDate, periodDate),
          ),
        )
        .limit(1);

      const before = existingRows[0] ?? null;
      const [saved] = await db
        .insert(productionTargets)
        .values({
          productId: d.productId,
          periodType: d.periodType,
          periodDate,
          weekNumber,
          monthNumber,
          yearNumber,
          targetQty: String(d.targetQty),
          notes: d.notes,
          createdBy: actor.id,
          updatedBy: actor.id,
        })
        .onConflictDoUpdate({
          target: [
            productionTargets.productId,
            productionTargets.periodType,
            productionTargets.periodDate,
          ],
          set: {
            targetQty: String(d.targetQty),
            notes: d.notes,
            weekNumber,
            monthNumber,
            yearNumber,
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
        entityType: 'production_targets',
        entityId: saved.id,
        beforeData: before,
        afterData: saved,
        ipAddress: getClientIp(req),
      });

      res.json({
        mode: before ? 'updated' : 'created',
        record: { ...saved, targetQty: toNum(saved.targetQty) },
      });
    } catch (error) {
      console.error('Upsert production target error:', error);
      res.status(500).json({ error: 'Gagal menyimpan target produksi.' });
    }
  },
);

// ---------------- PRODUCTION ACTUALS ----------------

router.get(
  '/production/actuals/lookup',
  requireRoles(['admin', 'production']),
  async (req: AuthRequest, res) => {
    try {
      const productId = Number(req.query.productId);
      const periodType = String(req.query.periodType ?? 'weekly');
      const periodDate = String(req.query.periodDate ?? '');
      if (!productId || !periodDate) {
        res.json({ record: null });
        return;
      }

      const rows = await db
        .select()
        .from(productionActuals)
        .where(
          and(
            eq(productionActuals.productId, productId),
            eq(productionActuals.periodType, periodType),
            eq(productionActuals.periodDate, periodDate),
          ),
        )
        .limit(1);

      res.json({
        record: rows[0] ? { ...rows[0], actualQty: toNum(rows[0].actualQty) } : null,
      });
    } catch (error) {
      console.error('Actual lookup error:', error);
      res.status(500).json({ error: 'Gagal memeriksa aktual existing.' });
    }
  },
);

router.get(
  '/production/actuals/recent',
  requireRoles(['admin', 'ppic', 'production', 'management']),
  async (_req: AuthRequest, res) => {
    try {
      const rows = await db
        .select({
          id: productionActuals.id,
          productId: productionActuals.productId,
          skuCode: products.skuCode,
          productName: products.name,
          periodType: productionActuals.periodType,
          periodDate: productionActuals.periodDate,
          actualQty: productionActuals.actualQty,
          notes: productionActuals.notes,
          updatedAt: productionActuals.updatedAt,
        })
        .from(productionActuals)
        .innerJoin(products, eq(productionActuals.productId, products.id))
        .orderBy(desc(productionActuals.updatedAt))
        .limit(30);

      res.json({
        items: rows.map((r) => ({ ...r, actualQty: toNum(r.actualQty) })),
      });
    } catch (error) {
      console.error('Recent actuals error:', error);
      res.status(500).json({ error: 'Gagal memuat riwayat aktual produksi.' });
    }
  },
);

router.put(
  '/production/actuals',
  requireRoles(['admin', 'production']),
  async (req: AuthRequest, res) => {
    try {
      const parsed = prodActualSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Input aktual produksi tidak valid.' });
        return;
      }
      const d = parsed.data;
      const actor = req.appUser!;
      const dt = new Date(`${d.periodDate}T00:00:00Z`);
      const weekNumber = getIsoWeek(dt);
      const monthNumber = dt.getUTCMonth() + 1;
      const yearNumber = dt.getUTCFullYear();

      const existingRows = await db
        .select()
        .from(productionActuals)
        .where(
          and(
            eq(productionActuals.productId, d.productId),
            eq(productionActuals.periodType, d.periodType),
            eq(productionActuals.periodDate, d.periodDate),
          ),
        )
        .limit(1);

      const before = existingRows[0] ?? null;
      const [saved] = await db
        .insert(productionActuals)
        .values({
          productId: d.productId,
          periodType: d.periodType,
          periodDate: d.periodDate,
          weekNumber,
          monthNumber,
          yearNumber,
          actualQty: String(d.actualQty),
          notes: d.notes,
          createdBy: actor.id,
          updatedBy: actor.id,
        })
        .onConflictDoUpdate({
          target: [
            productionActuals.productId,
            productionActuals.periodType,
            productionActuals.periodDate,
          ],
          set: {
            actualQty: String(d.actualQty),
            notes: d.notes,
            weekNumber,
            monthNumber,
            yearNumber,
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
        entityType: 'production_actuals',
        entityId: saved.id,
        beforeData: before,
        afterData: saved,
        ipAddress: getClientIp(req),
      });

      res.json({
        mode: before ? 'updated' : 'created',
        record: { ...saved, actualQty: toNum(saved.actualQty) },
      });
    } catch (error) {
      console.error('Upsert production actual error:', error);
      res.status(500).json({ error: 'Gagal menyimpan aktual produksi.' });
    }
  },
);

// ---------------- SALES FORECASTS ----------------

router.get(
  '/sales/forecasts/lookup',
  requireRoles(['admin', 'sales']),
  async (req: AuthRequest, res) => {
    try {
      const productId = Number(req.query.productId);
      const salesCategoryId = Number(req.query.salesCategoryId);
      const periodMonth = normalizeMonthStart(String(req.query.periodMonth ?? ''));
      if (!productId || !periodMonth) {
        res.json({ record: null });
        return;
      }

      if (salesCategoryId > 0) {
        const rows = await db
          .select()
          .from(salesForecasts)
          .where(
            and(
              eq(salesForecasts.productId, productId),
              eq(salesForecasts.salesCategoryId, salesCategoryId),
              eq(salesForecasts.periodMonth, periodMonth),
            ),
          )
          .limit(1);

        res.json({
          record: rows[0] ? { ...rows[0], forecastQty: toNum(rows[0].forecastQty) } : null,
        });
        return;
      }

      // Per-SKU lookup: sum across any stored sales category rows for the same SKU + month
      const rows = await db
        .select()
        .from(salesForecasts)
        .where(
          and(
            eq(salesForecasts.productId, productId),
            eq(salesForecasts.periodMonth, periodMonth),
          ),
        )
        .orderBy(desc(salesForecasts.updatedAt));

      if (rows.length === 0) {
        res.json({ record: null });
        return;
      }

      const totalQty = rows.reduce((sum, r) => sum + toNum(r.forecastQty), 0);
      const latestNote = rows.find((r) => r.notes?.trim())?.notes ?? '';
      res.json({
        record: {
          ...rows[0],
          forecastQty: totalQty,
          notes: latestNote,
        },
      });
    } catch (error) {
      console.error('Forecast lookup error:', error);
      res.status(500).json({ error: 'Gagal memeriksa forecast existing.' });
    }
  },
);

router.get(
  '/sales/forecasts/recent',
  requireRoles(['admin', 'sales', 'management']),
  async (_req: AuthRequest, res) => {
    try {
      const rows = await db
        .select({
          id: salesForecasts.id,
          productId: salesForecasts.productId,
          skuCode: products.skuCode,
          productName: products.name,
          periodMonth: salesForecasts.periodMonth,
          forecastQty: salesForecasts.forecastQty,
          notes: salesForecasts.notes,
          updatedAt: salesForecasts.updatedAt,
        })
        .from(salesForecasts)
        .innerJoin(products, eq(salesForecasts.productId, products.id))
        .orderBy(desc(salesForecasts.updatedAt))
        .limit(300);

      // Aggregate per (productId, periodMonth) so recent history shows 1 row per SKU per month
      const grouped = new Map<
        string,
        {
          id: number;
          productId: number;
          skuCode: string;
          productName: string;
          periodMonth: string;
          forecastQty: number;
          notes: string;
          updatedAt: Date;
        }
      >();

      for (const r of rows) {
        const key = `${r.productId}|${r.periodMonth}`;
        const existing = grouped.get(key);
        if (!existing) {
          grouped.set(key, {
            id: r.id,
            productId: r.productId,
            skuCode: r.skuCode,
            productName: r.productName,
            periodMonth: r.periodMonth,
            forecastQty: toNum(r.forecastQty),
            notes: r.notes,
            updatedAt: r.updatedAt,
          });
        } else {
          existing.forecastQty += toNum(r.forecastQty);
          if (!existing.notes?.trim() && r.notes?.trim()) {
            existing.notes = r.notes;
          }
          if (r.updatedAt > existing.updatedAt) {
            existing.updatedAt = r.updatedAt;
          }
        }
      }

      const items = Array.from(grouped.values())
        .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
        .slice(0, 40);

      res.json({ items });
    } catch (error) {
      console.error('Recent forecasts error:', error);
      res.status(500).json({ error: 'Gagal memuat riwayat forecast.' });
    }
  },
);

router.put(
  '/sales/forecasts',
  requireRoles(['admin', 'sales']),
  async (req: AuthRequest, res) => {
    try {
      const parsed = salesForecastSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Input forecast tidak valid.' });
        return;
      }
      const d = parsed.data;
      const actor = req.appUser!;
      const periodMonth = normalizeMonthStart(d.periodMonth);
      const isPerSku = !d.salesCategoryId;
      const targetCatId = d.salesCategoryId ?? (await getDefaultSalesCategoryId());
      if (!targetCatId) {
        res.status(400).json({
          error: 'Belum ada kategori penjualan aktif di Master Data untuk menyimpan forecast.',
        });
        return;
      }

      const existingRows = isPerSku
        ? await db
            .select()
            .from(salesForecasts)
            .where(
              and(
                eq(salesForecasts.productId, d.productId),
                eq(salesForecasts.periodMonth, periodMonth),
              ),
            )
        : await db
            .select()
            .from(salesForecasts)
            .where(
              and(
                eq(salesForecasts.productId, d.productId),
                eq(salesForecasts.salesCategoryId, targetCatId),
                eq(salesForecasts.periodMonth, periodMonth),
              ),
            );

      const before =
        existingRows.length === 0
          ? null
          : isPerSku
            ? {
                productId: d.productId,
                periodMonth,
                forecastQty: existingRows.reduce((sum, r) => sum + toNum(r.forecastQty), 0),
                rowCount: existingRows.length,
              }
            : existingRows[0];

      const saved = await db.transaction(async (tx) => {
        if (isPerSku) {
          await tx
            .delete(salesForecasts)
            .where(
              and(
                eq(salesForecasts.productId, d.productId),
                eq(salesForecasts.periodMonth, periodMonth),
                ne(salesForecasts.salesCategoryId, targetCatId),
              ),
            );
        }

        const [row] = await tx
          .insert(salesForecasts)
          .values({
            productId: d.productId,
            salesCategoryId: targetCatId,
            periodMonth,
            forecastQty: String(d.forecastQty),
            notes: d.notes,
            createdBy: actor.id,
            updatedBy: actor.id,
          })
          .onConflictDoUpdate({
            target: [
              salesForecasts.productId,
              salesForecasts.salesCategoryId,
              salesForecasts.periodMonth,
            ],
            set: {
              forecastQty: String(d.forecastQty),
              notes: d.notes,
              updatedBy: actor.id,
              updatedAt: new Date(),
            },
          })
          .returning();

        return row;
      });

      await recordAuditLog({
        userId: actor.id,
        userEmail: actor.email,
        userRole: actor.roleCode,
        action: before ? 'UPDATE' : 'CREATE',
        entityType: 'sales_forecasts',
        entityId: saved.id,
        beforeData: before,
        afterData: isPerSku
          ? {
              productId: saved.productId,
              periodMonth: saved.periodMonth,
              forecastQty: toNum(saved.forecastQty),
              notes: saved.notes,
            }
          : saved,
        ipAddress: getClientIp(req),
      });

      res.json({
        mode: before ? 'updated' : 'created',
        record: { ...saved, forecastQty: toNum(saved.forecastQty) },
      });
    } catch (error) {
      console.error('Upsert forecast error:', error);
      res.status(500).json({ error: 'Gagal menyimpan forecast penjualan.' });
    }
  },
);

// ---------------- SALES ACTUALS ----------------

router.get(
  '/sales/actuals/lookup',
  requireRoles(['admin', 'sales']),
  async (req: AuthRequest, res) => {
    try {
      const productId = Number(req.query.productId);
      const salesCategoryId = Number(req.query.salesCategoryId);
      const transactionDate = String(req.query.transactionDate ?? '');
      if (!productId || !salesCategoryId || !transactionDate) {
        res.json({ record: null });
        return;
      }

      const rows = await db
        .select()
        .from(salesActuals)
        .where(
          and(
            eq(salesActuals.productId, productId),
            eq(salesActuals.salesCategoryId, salesCategoryId),
            eq(salesActuals.transactionDate, transactionDate),
          ),
        )
        .limit(1);

      res.json({
        record: rows[0] ? { ...rows[0], actualQty: toNum(rows[0].actualQty) } : null,
      });
    } catch (error) {
      console.error('Sales actual lookup error:', error);
      res.status(500).json({ error: 'Gagal memeriksa aktual penjualan existing.' });
    }
  },
);

router.get(
  '/sales/actuals/recent',
  requireRoles(['admin', 'sales', 'management']),
  async (_req: AuthRequest, res) => {
    try {
      const rows = await db
        .select({
          id: salesActuals.id,
          productId: salesActuals.productId,
          skuCode: products.skuCode,
          productName: products.name,
          salesCategoryId: salesActuals.salesCategoryId,
          salesCategoryName: salesCategories.name,
          transactionDate: salesActuals.transactionDate,
          periodMonth: salesActuals.periodMonth,
          actualQty: salesActuals.actualQty,
          notes: salesActuals.notes,
          updatedAt: salesActuals.updatedAt,
        })
        .from(salesActuals)
        .innerJoin(products, eq(salesActuals.productId, products.id))
        .innerJoin(salesCategories, eq(salesActuals.salesCategoryId, salesCategories.id))
        .orderBy(desc(salesActuals.updatedAt))
        .limit(30);

      res.json({ items: rows.map((r) => ({ ...r, actualQty: toNum(r.actualQty) })) });
    } catch (error) {
      console.error('Recent sales actuals error:', error);
      res.status(500).json({ error: 'Gagal memuat riwayat penjualan.' });
    }
  },
);

router.put(
  '/sales/actuals',
  requireRoles(['admin', 'sales']),
  async (req: AuthRequest, res) => {
    try {
      const parsed = salesActualSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Input aktual penjualan tidak valid.' });
        return;
      }
      const d = parsed.data;
      const actor = req.appUser!;
      const periodMonth = normalizeMonthStart(d.transactionDate);

      const existingRows = await db
        .select()
        .from(salesActuals)
        .where(
          and(
            eq(salesActuals.productId, d.productId),
            eq(salesActuals.salesCategoryId, d.salesCategoryId),
            eq(salesActuals.transactionDate, d.transactionDate),
          ),
        )
        .limit(1);

      const before = existingRows[0] ?? null;
      const [saved] = await db
        .insert(salesActuals)
        .values({
          productId: d.productId,
          salesCategoryId: d.salesCategoryId,
          transactionDate: d.transactionDate,
          periodMonth,
          actualQty: String(d.actualQty),
          notes: d.notes,
          createdBy: actor.id,
          updatedBy: actor.id,
        })
        .onConflictDoUpdate({
          target: [
            salesActuals.productId,
            salesActuals.salesCategoryId,
            salesActuals.transactionDate,
          ],
          set: {
            periodMonth,
            actualQty: String(d.actualQty),
            notes: d.notes,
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
        entityType: 'sales_actuals',
        entityId: saved.id,
        beforeData: before,
        afterData: saved,
        ipAddress: getClientIp(req),
      });

      res.json({
        mode: before ? 'updated' : 'created',
        record: { ...saved, actualQty: toNum(saved.actualQty) },
      });
    } catch (error) {
      console.error('Upsert sales actual error:', error);
      res.status(500).json({ error: 'Gagal menyimpan aktual penjualan.' });
    }
  },
);

// ---------------- STOCK REPLACE (Controlled) ----------------

router.get(
  '/stock/records/lookup',
  requireRoles(['admin', 'ppic']),
  async (req: AuthRequest, res) => {
    try {
      const productId = Number(req.query.productId);
      const warehouseId = Number(req.query.warehouseId);
      const periodDate = String(req.query.periodDate ?? '');
      if (!productId || !warehouseId || !periodDate) {
        res.json({ record: null });
        return;
      }

      const rows = await db
        .select()
        .from(stockRecords)
        .where(
          and(
            eq(stockRecords.productId, productId),
            eq(stockRecords.warehouseId, warehouseId),
            eq(stockRecords.periodDate, periodDate),
          ),
        )
        .limit(1);

      res.json({
        record: rows[0]
          ? {
              ...rows[0],
              stockQty: toNum(rows[0].stockQty),
            }
          : null,
      });
    } catch (error) {
      console.error('Stock lookup error:', error);
      res.status(500).json({ error: 'Gagal memeriksa saldo stok existing.' });
    }
  },
);

router.put(
  '/stock/records/replace',
  requireRoles(['admin', 'ppic']),
  async (req: AuthRequest, res) => {
    try {
      const parsed = stockReplaceSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Input penggantian stok tidak valid. Alasan wajib diisi.' });
        return;
      }
      const d = parsed.data;
      const actor = req.appUser!;

      const existingRows = await db
        .select()
        .from(stockRecords)
        .where(
          and(
            eq(stockRecords.productId, d.productId),
            eq(stockRecords.warehouseId, d.warehouseId),
            eq(stockRecords.periodDate, d.periodDate),
          ),
        )
        .limit(1);

      const before = existingRows[0] ?? null;
      const qtyBefore = before ? toNum(before.stockQty) : 0;
      const deltaQty = d.stockQty - qtyBefore;

      const [saved] = await db
        .insert(stockRecords)
        .values({
          productId: d.productId,
          warehouseId: d.warehouseId,
          periodDate: d.periodDate,
          stockQty: String(d.stockQty),
          notes: d.notes || d.reason,
          updatedBy: actor.id,
        })
        .onConflictDoUpdate({
          target: [stockRecords.productId, stockRecords.warehouseId, stockRecords.periodDate],
          set: {
            stockQty: String(d.stockQty),
            notes: d.notes || d.reason,
            updatedBy: actor.id,
            updatedAt: new Date(),
          },
        })
        .returning();

      await db.insert(stockMovements).values({
        stockRecordId: saved.id,
        productId: d.productId,
        warehouseId: d.warehouseId,
        periodDate: d.periodDate,
        movementType: before ? 'REPLACE' : 'INITIAL',
        qtyBefore: String(qtyBefore),
        qtyAfter: String(d.stockQty),
        deltaQty: String(deltaQty),
        reason: d.reason,
        performedBy: actor.id,
      });

      await recordAuditLog({
        userId: actor.id,
        userEmail: actor.email,
        userRole: actor.roleCode,
        action: before ? 'REPLACE' : 'CREATE',
        entityType: 'stock_records',
        entityId: saved.id,
        beforeData: before,
        afterData: { ...saved, reason: d.reason, deltaQty },
        ipAddress: getClientIp(req),
      });

      res.json({
        mode: before ? 'replaced' : 'created',
        record: {
          ...saved,
          stockQty: toNum(saved.stockQty),
          deltaQty,
        },
      });
    } catch (error) {
      console.error('Stock replace error:', error);
      res.status(500).json({ error: 'Gagal mengganti data stok.' });
    }
  },
);

router.get(
  '/stock/records/recent',
  requireRoles(['admin', 'ppic', 'production', 'management']),
  async (_req: AuthRequest, res) => {
    try {
      const rows = await db
        .select({
          id: stockRecords.id,
          productId: stockRecords.productId,
          skuCode: products.skuCode,
          productName: products.name,
          warehouseId: stockRecords.warehouseId,
          warehouseName: warehouses.name,
          periodDate: stockRecords.periodDate,
          stockQty: stockRecords.stockQty,
          notes: stockRecords.notes,
          updatedAt: stockRecords.updatedAt,
        })
        .from(stockRecords)
        .innerJoin(products, eq(stockRecords.productId, products.id))
        .innerJoin(warehouses, eq(stockRecords.warehouseId, warehouses.id))
        .orderBy(desc(stockRecords.updatedAt))
        .limit(30);

      res.json({
        items: rows.map((r) => ({
          ...r,
          stockQty: toNum(r.stockQty),
        })),
      });
    } catch (error) {
      console.error('Recent stock error:', error);
      res.status(500).json({ error: 'Gagal memuat riwayat stok.' });
    }
  },
);

// ---------------- BULK IMPORT (Excel / CSV parsed rows) ----------------

const IMPORT_ROLE_MAP: Record<string, string[]> = {
  prod_target: ['admin', 'ppic'],
  prod_actual: ['admin', 'production'],
  sales_forecast: ['admin', 'sales'],
  sales_actual: ['admin', 'sales'],
  stock: ['admin', 'ppic'],
};

const IMPORT_ENTITY_MAP: Record<string, string> = {
  prod_target: 'production_targets',
  prod_actual: 'production_actuals',
  sales_forecast: 'sales_forecasts',
  sales_actual: 'sales_actuals',
  stock: 'stock_records',
};

const importProdTargetSchema = z.object({
  fileName: z.string().max(200).optional().default('import.xlsx'),
  rows: z.array(prodTargetSchema).min(1).max(1000),
});

const importProdActualSchema = z.object({
  fileName: z.string().max(200).optional().default('import.xlsx'),
  rows: z.array(prodActualSchema).min(1).max(1000),
});

const importSalesForecastSchema = z.object({
  fileName: z.string().max(200).optional().default('import.xlsx'),
  rows: z.array(salesForecastSchema).min(1).max(1000),
});

const importSalesActualSchema = z.object({
  fileName: z.string().max(200).optional().default('import.xlsx'),
  rows: z.array(salesActualSchema).min(1).max(1000),
});

const importStockSchema = z.object({
  fileName: z.string().max(200).optional().default('import.xlsx'),
  rows: z.array(stockReplaceSchema).min(1).max(1000),
});

router.post('/import/:module', async (req: AuthRequest, res) => {
  try {
    const mod = String(req.params.module ?? '');
    const allowedRoles = IMPORT_ROLE_MAP[mod];
    if (!allowedRoles) {
      res.status(404).json({ error: 'Modul import tidak ditemukan.' });
      return;
    }

    const actor = req.appUser!;
    if (!allowedRoles.includes(actor.roleCode)) {
      res.status(403).json({
        error: 'Role Anda tidak memiliki izin untuk mengimpor data pada modul ini.',
      });
      return;
    }

    // Load valid FK IDs once
    const [prodRows, scRows, whRows] = await Promise.all([
      db.select({ id: products.id }).from(products),
      db.select({ id: salesCategories.id }).from(salesCategories),
      db.select({ id: warehouses.id }).from(warehouses),
    ]);
    const validProductIds = new Set(prodRows.map((p) => p.id));
    const validSalesCatIds = new Set(scRows.map((c) => c.id));
    const validWarehouseIds = new Set(whRows.map((w) => w.id));

    let createdCount = 0;
    let updatedCount = 0;
    let totalSubmitted = 0;
    let dedupedCount = 0;
    let fileName = 'import.xlsx';

    if (mod === 'prod_target') {
      const parsed = importProdTargetSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Format baris import Target Produksi tidak valid.' });
        return;
      }
      fileName = parsed.data.fileName;
      totalSubmitted = parsed.data.rows.length;

      const dedup = new Map<string, (typeof parsed.data.rows)[number]>();
      for (const r of parsed.data.rows) {
        if (!validProductIds.has(r.productId)) {
          res.status(400).json({ error: `Produk dengan ID ${r.productId} tidak ditemukan.` });
          return;
        }
        const periodDate =
          r.periodType === 'monthly' ? normalizeMonthStart(r.periodDate) : r.periodDate;
        const key = `${r.productId}|${r.periodType}|${periodDate}`;
        if (dedup.has(key)) dedupedCount++;
        dedup.set(key, { ...r, periodDate });
      }

      await db.transaction(async (tx) => {
        for (const d of dedup.values()) {
          const dt = new Date(`${d.periodDate}T00:00:00Z`);
          const weekNumber = getIsoWeek(dt);
          const monthNumber = dt.getUTCMonth() + 1;
          const yearNumber = dt.getUTCFullYear();

          const existing = await tx
            .select({ id: productionTargets.id })
            .from(productionTargets)
            .where(
              and(
                eq(productionTargets.productId, d.productId),
                eq(productionTargets.periodType, d.periodType),
                eq(productionTargets.periodDate, d.periodDate),
              ),
            )
            .limit(1);

          await tx
            .insert(productionTargets)
            .values({
              productId: d.productId,
              periodType: d.periodType,
              periodDate: d.periodDate,
              weekNumber,
              monthNumber,
              yearNumber,
              targetQty: String(d.targetQty),
              notes: d.notes,
              createdBy: actor.id,
              updatedBy: actor.id,
            })
            .onConflictDoUpdate({
              target: [
                productionTargets.productId,
                productionTargets.periodType,
                productionTargets.periodDate,
              ],
              set: {
                targetQty: String(d.targetQty),
                notes: d.notes,
                weekNumber,
                monthNumber,
                yearNumber,
                updatedBy: actor.id,
                updatedAt: new Date(),
              },
            });

          if (existing[0]) updatedCount++;
          else createdCount++;
        }
      });
    } else if (mod === 'prod_actual') {
      const parsed = importProdActualSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Format baris import Aktual Produksi tidak valid.' });
        return;
      }
      fileName = parsed.data.fileName;
      totalSubmitted = parsed.data.rows.length;

      const dedup = new Map<string, (typeof parsed.data.rows)[number]>();
      for (const r of parsed.data.rows) {
        if (!validProductIds.has(r.productId)) {
          res.status(400).json({ error: `Produk dengan ID ${r.productId} tidak ditemukan.` });
          return;
        }
        const key = `${r.productId}|${r.periodType}|${r.periodDate}`;
        if (dedup.has(key)) dedupedCount++;
        dedup.set(key, r);
      }

      await db.transaction(async (tx) => {
        for (const d of dedup.values()) {
          const dt = new Date(`${d.periodDate}T00:00:00Z`);
          const weekNumber = getIsoWeek(dt);
          const monthNumber = dt.getUTCMonth() + 1;
          const yearNumber = dt.getUTCFullYear();

          const existing = await tx
            .select({ id: productionActuals.id })
            .from(productionActuals)
            .where(
              and(
                eq(productionActuals.productId, d.productId),
                eq(productionActuals.periodType, d.periodType),
                eq(productionActuals.periodDate, d.periodDate),
              ),
            )
            .limit(1);

          await tx
            .insert(productionActuals)
            .values({
              productId: d.productId,
              periodType: d.periodType,
              periodDate: d.periodDate,
              weekNumber,
              monthNumber,
              yearNumber,
              actualQty: String(d.actualQty),
              notes: d.notes,
              createdBy: actor.id,
              updatedBy: actor.id,
            })
            .onConflictDoUpdate({
              target: [
                productionActuals.productId,
                productionActuals.periodType,
                productionActuals.periodDate,
              ],
              set: {
                actualQty: String(d.actualQty),
                notes: d.notes,
                weekNumber,
                monthNumber,
                yearNumber,
                updatedBy: actor.id,
                updatedAt: new Date(),
              },
            });

          if (existing[0]) updatedCount++;
          else createdCount++;
        }
      });
    } else if (mod === 'sales_forecast') {
      const parsed = importSalesForecastSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Format baris import Forecast Sales tidak valid.' });
        return;
      }
      fileName = parsed.data.fileName;
      totalSubmitted = parsed.data.rows.length;

      const defaultSalesCatId = await getDefaultSalesCategoryId();
      if (!defaultSalesCatId) {
        res.status(400).json({
          error: 'Belum ada kategori penjualan aktif di Master Data untuk menyimpan forecast.',
        });
        return;
      }

      const dedup = new Map<
        string,
        {
          productId: number;
          salesCategoryId: number;
          isPerSku: boolean;
          periodMonth: string;
          forecastQty: number;
          notes: string;
        }
      >();
      for (const r of parsed.data.rows) {
        if (!validProductIds.has(r.productId)) {
          res.status(400).json({ error: `Produk dengan ID ${r.productId} tidak ditemukan.` });
          return;
        }
        const isPerSku = !r.salesCategoryId;
        const targetCatId = r.salesCategoryId ?? defaultSalesCatId;
        if (!isPerSku && !validSalesCatIds.has(targetCatId)) {
          res.status(400).json({
            error: `Kategori penjualan dengan ID ${targetCatId} tidak ditemukan.`,
          });
          return;
        }
        const periodMonth = normalizeMonthStart(r.periodMonth);
        const key = isPerSku
          ? `${r.productId}|${periodMonth}`
          : `${r.productId}|${targetCatId}|${periodMonth}`;
        if (dedup.has(key)) dedupedCount++;
        dedup.set(key, {
          productId: r.productId,
          salesCategoryId: targetCatId,
          isPerSku,
          periodMonth,
          forecastQty: r.forecastQty,
          notes: r.notes,
        });
      }

      await db.transaction(async (tx) => {
        for (const d of dedup.values()) {
          const existing = d.isPerSku
            ? await tx
                .select({ id: salesForecasts.id })
                .from(salesForecasts)
                .where(
                  and(
                    eq(salesForecasts.productId, d.productId),
                    eq(salesForecasts.periodMonth, d.periodMonth),
                  ),
                )
                .limit(1)
            : await tx
                .select({ id: salesForecasts.id })
                .from(salesForecasts)
                .where(
                  and(
                    eq(salesForecasts.productId, d.productId),
                    eq(salesForecasts.salesCategoryId, d.salesCategoryId),
                    eq(salesForecasts.periodMonth, d.periodMonth),
                  ),
                )
                .limit(1);

          if (d.isPerSku) {
            await tx
              .delete(salesForecasts)
              .where(
                and(
                  eq(salesForecasts.productId, d.productId),
                  eq(salesForecasts.periodMonth, d.periodMonth),
                  ne(salesForecasts.salesCategoryId, d.salesCategoryId),
                ),
              );
          }

          await tx
            .insert(salesForecasts)
            .values({
              productId: d.productId,
              salesCategoryId: d.salesCategoryId,
              periodMonth: d.periodMonth,
              forecastQty: String(d.forecastQty),
              notes: d.notes,
              createdBy: actor.id,
              updatedBy: actor.id,
            })
            .onConflictDoUpdate({
              target: [
                salesForecasts.productId,
                salesForecasts.salesCategoryId,
                salesForecasts.periodMonth,
              ],
              set: {
                forecastQty: String(d.forecastQty),
                notes: d.notes,
                updatedBy: actor.id,
                updatedAt: new Date(),
              },
            });

          if (existing[0]) updatedCount++;
          else createdCount++;
        }
      });
    } else if (mod === 'sales_actual') {
      const parsed = importSalesActualSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Format baris import Aktual Sales tidak valid.' });
        return;
      }
      fileName = parsed.data.fileName;
      totalSubmitted = parsed.data.rows.length;

      const dedup = new Map<string, (typeof parsed.data.rows)[number]>();
      for (const r of parsed.data.rows) {
        if (!validProductIds.has(r.productId)) {
          res.status(400).json({ error: `Produk dengan ID ${r.productId} tidak ditemukan.` });
          return;
        }
        if (!validSalesCatIds.has(r.salesCategoryId)) {
          res.status(400).json({
            error: `Kategori penjualan dengan ID ${r.salesCategoryId} tidak ditemukan.`,
          });
          return;
        }
        const key = `${r.productId}|${r.salesCategoryId}|${r.transactionDate}`;
        if (dedup.has(key)) dedupedCount++;
        dedup.set(key, r);
      }

      await db.transaction(async (tx) => {
        for (const d of dedup.values()) {
          const periodMonth = normalizeMonthStart(d.transactionDate);
          const existing = await tx
            .select({ id: salesActuals.id })
            .from(salesActuals)
            .where(
              and(
                eq(salesActuals.productId, d.productId),
                eq(salesActuals.salesCategoryId, d.salesCategoryId),
                eq(salesActuals.transactionDate, d.transactionDate),
              ),
            )
            .limit(1);

          await tx
            .insert(salesActuals)
            .values({
              productId: d.productId,
              salesCategoryId: d.salesCategoryId,
              transactionDate: d.transactionDate,
              periodMonth,
              actualQty: String(d.actualQty),
              notes: d.notes,
              createdBy: actor.id,
              updatedBy: actor.id,
            })
            .onConflictDoUpdate({
              target: [
                salesActuals.productId,
                salesActuals.salesCategoryId,
                salesActuals.transactionDate,
              ],
              set: {
                periodMonth,
                actualQty: String(d.actualQty),
                notes: d.notes,
                updatedBy: actor.id,
                updatedAt: new Date(),
              },
            });

          if (existing[0]) updatedCount++;
          else createdCount++;
        }
      });
    } else if (mod === 'stock') {
      const parsed = importStockSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Format baris import Stok tidak valid. Pastikan alasan replace stok diisi.',
        });
        return;
      }
      fileName = parsed.data.fileName;
      totalSubmitted = parsed.data.rows.length;

      const dedup = new Map<string, (typeof parsed.data.rows)[number]>();
      for (const r of parsed.data.rows) {
        if (!validProductIds.has(r.productId)) {
          res.status(400).json({ error: `Produk dengan ID ${r.productId} tidak ditemukan.` });
          return;
        }
        if (!validWarehouseIds.has(r.warehouseId)) {
          res.status(400).json({ error: `Warehouse dengan ID ${r.warehouseId} tidak ditemukan.` });
          return;
        }
        const key = `${r.productId}|${r.warehouseId}|${r.periodDate}`;
        if (dedup.has(key)) dedupedCount++;
        dedup.set(key, r);
      }

      await db.transaction(async (tx) => {
        for (const d of dedup.values()) {
          const existingRows = await tx
            .select()
            .from(stockRecords)
            .where(
              and(
                eq(stockRecords.productId, d.productId),
                eq(stockRecords.warehouseId, d.warehouseId),
                eq(stockRecords.periodDate, d.periodDate),
              ),
            )
            .limit(1);

          const before = existingRows[0] ?? null;
          const qtyBefore = before ? toNum(before.stockQty) : 0;
          const deltaQty = d.stockQty - qtyBefore;

          const [saved] = await tx
            .insert(stockRecords)
            .values({
              productId: d.productId,
              warehouseId: d.warehouseId,
              periodDate: d.periodDate,
              stockQty: String(d.stockQty),
              notes: d.notes || d.reason,
              updatedBy: actor.id,
            })
            .onConflictDoUpdate({
              target: [stockRecords.productId, stockRecords.warehouseId, stockRecords.periodDate],
              set: {
                stockQty: String(d.stockQty),
                notes: d.notes || d.reason,
                updatedBy: actor.id,
                updatedAt: new Date(),
              },
            })
            .returning();

          await tx.insert(stockMovements).values({
            stockRecordId: saved.id,
            productId: d.productId,
            warehouseId: d.warehouseId,
            periodDate: d.periodDate,
            movementType: before ? 'REPLACE' : 'INITIAL',
            qtyBefore: String(qtyBefore),
            qtyAfter: String(d.stockQty),
            deltaQty: String(deltaQty),
            reason: d.reason,
            performedBy: actor.id,
          });

          if (before) updatedCount++;
          else createdCount++;
        }
      });
    }

    await recordAuditLog({
      userId: actor.id,
      userEmail: actor.email,
      userRole: actor.roleCode,
      action: 'IMPORT',
      entityType: IMPORT_ENTITY_MAP[mod],
      entityId: fileName.slice(0, 64),
      afterData: {
        fileName,
        module: mod,
        totalRows: totalSubmitted,
        createdCount,
        updatedCount,
        dedupedCount,
      },
      ipAddress: getClientIp(req),
    });

    res.json({
      fileName,
      module: mod,
      totalRows: totalSubmitted,
      createdCount,
      updatedCount,
      dedupedCount,
    });
  } catch (error) {
    console.error('Bulk import error:', error);
    res.status(500).json({ error: 'Gagal memproses import data ke database.' });
  }
});

export default router;
