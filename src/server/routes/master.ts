import { Router } from 'express';
import { asc, count, desc, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  brands,
  categories,
  productionActuals,
  productionTargets,
  products,
  salesActuals,
  salesCategories,
  salesForecasts,
  stockRecords,
  units,
  warehouses,
} from '../../db/schema.ts';
import { requireRoles, type AuthRequest } from '../../middleware/auth.ts';
import { recordAuditLog } from '../audit.ts';
import { toNum } from '../dateUtils.ts';

const router = Router();

const simpleSchema = z.object({
  code: z.string().trim().min(1).max(40),
  name: z.string().trim().min(1).max(120),
  isActive: z.boolean().optional().default(true),
});

const warehouseSchema = simpleSchema.extend({
  location: z.string().trim().max(180).optional().default(''),
});

const salesCategorySchema = simpleSchema.extend({
  colorHex: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional()
    .default('#38bdf8'),
  sortOrder: z.coerce.number().int().min(0).optional().default(0),
});

const productSchema = z.object({
  skuCode: z.string().trim().min(1).max(40),
  name: z.string().trim().min(1).max(160),
  brandId: z.coerce.number().int().positive(),
  categoryId: z.coerce.number().int().positive(),
  unitId: z.coerce.number().int().positive(),
  minStockThreshold: z.coerce.number().min(0).optional().default(0),
  isActive: z.boolean().optional().default(true),
});

function getClientIp(req: AuthRequest): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string') return fwd.split(',')[0].trim();
  return req.socket?.remoteAddress ?? '';
}

router.get('/all', async (_req: AuthRequest, res) => {
  try {
    const [brandRows, catRows, unitRows, whRows, salesCatRows, productRows] = await Promise.all([
      db.select().from(brands).where(isNull(brands.deletedAt)).orderBy(asc(brands.name)),
      db.select().from(categories).where(isNull(categories.deletedAt)).orderBy(asc(categories.name)),
      db.select().from(units).where(isNull(units.deletedAt)).orderBy(asc(units.name)),
      db.select().from(warehouses).where(isNull(warehouses.deletedAt)).orderBy(asc(warehouses.name)),
      db
        .select()
        .from(salesCategories)
        .where(isNull(salesCategories.deletedAt))
        .orderBy(asc(salesCategories.sortOrder), asc(salesCategories.name)),
      db
        .select({
          id: products.id,
          skuCode: products.skuCode,
          name: products.name,
          brandId: products.brandId,
          brandName: brands.name,
          categoryId: products.categoryId,
          categoryName: categories.name,
          unitId: products.unitId,
          unitCode: units.code,
          unitName: units.name,
          minStockThreshold: products.minStockThreshold,
          isActive: products.isActive,
          createdAt: products.createdAt,
          updatedAt: products.updatedAt,
        })
        .from(products)
        .innerJoin(brands, eq(products.brandId, brands.id))
        .innerJoin(categories, eq(products.categoryId, categories.id))
        .innerJoin(units, eq(products.unitId, units.id))
        .where(isNull(products.deletedAt))
        .orderBy(asc(products.skuCode)),
    ]);

    res.json({
      brands: brandRows,
      categories: catRows,
      units: unitRows,
      warehouses: whRows,
      salesCategories: salesCatRows,
      products: productRows.map((p) => ({
        ...p,
        minStockThreshold: toNum(p.minStockThreshold),
      })),
    });
  } catch (error) {
    console.error('Failed to load master data:', error);
    res.status(500).json({ error: 'Gagal memuat master data.' });
  }
});

type SimpleEntity = 'brands' | 'categories' | 'units' | 'warehouses' | 'sales-categories';

function getSimpleTable(entity: string) {
  switch (entity as SimpleEntity) {
    case 'brands':
      return brands;
    case 'categories':
      return categories;
    case 'units':
      return units;
    case 'warehouses':
      return warehouses;
    case 'sales-categories':
      return salesCategories;
    default:
      return null;
  }
}

router.get('/:entity', async (req: AuthRequest, res) => {
  try {
    const entity = req.params.entity;
    if (entity === 'products') {
      const rows = await db
        .select({
          id: products.id,
          skuCode: products.skuCode,
          name: products.name,
          brandId: products.brandId,
          brandName: brands.name,
          categoryId: products.categoryId,
          categoryName: categories.name,
          unitId: products.unitId,
          unitCode: units.code,
          unitName: units.name,
          minStockThreshold: products.minStockThreshold,
          isActive: products.isActive,
          createdAt: products.createdAt,
          updatedAt: products.updatedAt,
        })
        .from(products)
        .innerJoin(brands, eq(products.brandId, brands.id))
        .innerJoin(categories, eq(products.categoryId, categories.id))
        .innerJoin(units, eq(products.unitId, units.id))
        .where(isNull(products.deletedAt))
        .orderBy(desc(products.updatedAt));
      res.json({
        items: rows.map((p) => ({ ...p, minStockThreshold: toNum(p.minStockThreshold) })),
      });
      return;
    }

    const table = getSimpleTable(entity);
    if (!table) {
      res.status(404).json({ error: 'Entitas master data tidak ditemukan.' });
      return;
    }
    const rows = await db.select().from(table).where(isNull(table.deletedAt));
    res.json({ items: rows });
  } catch (error) {
    console.error('Master list error:', error);
    res.status(500).json({ error: 'Gagal memuat data master.' });
  }
});

router.post('/:entity', requireRoles(['admin']), async (req: AuthRequest, res) => {
  try {
    const entity = req.params.entity;
    const actor = req.appUser!;
    const ip = getClientIp(req);

    if (entity === 'products') {
      const parsed = productSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Data SKU tidak valid.' });
        return;
      }
      const d = parsed.data;
      const [created] = await db
        .insert(products)
        .values({
          skuCode: d.skuCode.toUpperCase(),
          name: d.name,
          brandId: d.brandId,
          categoryId: d.categoryId,
          unitId: d.unitId,
          minStockThreshold: String(d.minStockThreshold),
          isActive: d.isActive,
        })
        .returning();

      await recordAuditLog({
        userId: actor.id,
        userEmail: actor.email,
        userRole: actor.roleCode,
        action: 'CREATE',
        entityType: 'products',
        entityId: created.id,
        afterData: created,
        ipAddress: ip,
      });
      res.status(201).json({ item: { ...created, minStockThreshold: toNum(created.minStockThreshold) } });
      return;
    }

    if (entity === 'warehouses') {
      const parsed = warehouseSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Data warehouse tidak valid.' });
        return;
      }
      const [created] = await db
        .insert(warehouses)
        .values({
          code: parsed.data.code.toUpperCase(),
          name: parsed.data.name,
          location: parsed.data.location,
          isActive: parsed.data.isActive,
        })
        .returning();
      await recordAuditLog({
        userId: actor.id,
        userEmail: actor.email,
        userRole: actor.roleCode,
        action: 'CREATE',
        entityType: 'warehouses',
        entityId: created.id,
        afterData: created,
        ipAddress: ip,
      });
      res.status(201).json({ item: created });
      return;
    }

    if (entity === 'sales-categories') {
      const parsed = salesCategorySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Data kategori penjualan tidak valid.' });
        return;
      }
      const [created] = await db
        .insert(salesCategories)
        .values({
          code: parsed.data.code.toLowerCase().replace(/\s+/g, '_'),
          name: parsed.data.name,
          colorHex: parsed.data.colorHex,
          sortOrder: parsed.data.sortOrder,
          isActive: parsed.data.isActive,
        })
        .returning();
      await recordAuditLog({
        userId: actor.id,
        userEmail: actor.email,
        userRole: actor.roleCode,
        action: 'CREATE',
        entityType: 'sales_categories',
        entityId: created.id,
        afterData: created,
        ipAddress: ip,
      });
      res.status(201).json({ item: created });
      return;
    }

    const table = entity === 'brands' ? brands : entity === 'categories' ? categories : entity === 'units' ? units : null;
    if (!table) {
      res.status(404).json({ error: 'Entitas tidak ditemukan.' });
      return;
    }
    const parsed = simpleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Kode dan nama wajib diisi.' });
      return;
    }
    const [created] = await db
      .insert(table)
      .values({
        code: entity === 'units' ? parsed.data.code.toLowerCase() : parsed.data.code.toUpperCase(),
        name: parsed.data.name,
        isActive: parsed.data.isActive,
      })
      .returning();

    await recordAuditLog({
      userId: actor.id,
      userEmail: actor.email,
      userRole: actor.roleCode,
      action: 'CREATE',
      entityType: entity,
      entityId: created.id,
      afterData: created,
      ipAddress: ip,
    });
    res.status(201).json({ item: created });
  } catch (error: unknown) {
    const pgErr = error as { code?: string; cause?: { code?: string } };
    if ((pgErr.code ?? pgErr.cause?.code) === '23505') {
      res.status(409).json({ error: 'Kode tersebut sudah terdaftar.' });
      return;
    }
    console.error('Master create error:', error);
    res.status(500).json({ error: 'Gagal menambahkan data master.' });
  }
});

router.put('/:entity/:id', requireRoles(['admin']), async (req: AuthRequest, res) => {
  try {
    const entity = req.params.entity;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID tidak valid.' });
      return;
    }
    const actor = req.appUser!;
    const ip = getClientIp(req);

    if (entity === 'products') {
      const parsed = productSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Data SKU tidak valid.' });
        return;
      }
      const beforeRows = await db.select().from(products).where(eq(products.id, id)).limit(1);
      if (!beforeRows[0]) {
        res.status(404).json({ error: 'SKU tidak ditemukan.' });
        return;
      }
      const d = parsed.data;
      const [updated] = await db
        .update(products)
        .set({
          skuCode: d.skuCode.toUpperCase(),
          name: d.name,
          brandId: d.brandId,
          categoryId: d.categoryId,
          unitId: d.unitId,
          minStockThreshold: String(d.minStockThreshold),
          isActive: d.isActive,
          updatedAt: new Date(),
        })
        .where(eq(products.id, id))
        .returning();

      await recordAuditLog({
        userId: actor.id,
        userEmail: actor.email,
        userRole: actor.roleCode,
        action: 'UPDATE',
        entityType: 'products',
        entityId: id,
        beforeData: beforeRows[0],
        afterData: updated,
        ipAddress: ip,
      });
      res.json({ item: { ...updated, minStockThreshold: toNum(updated.minStockThreshold) } });
      return;
    }

    if (entity === 'warehouses') {
      const parsed = warehouseSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Data warehouse tidak valid.' });
        return;
      }
      const beforeRows = await db.select().from(warehouses).where(eq(warehouses.id, id)).limit(1);
      if (!beforeRows[0]) {
        res.status(404).json({ error: 'Warehouse tidak ditemukan.' });
        return;
      }
      const [updated] = await db
        .update(warehouses)
        .set({
          code: parsed.data.code.toUpperCase(),
          name: parsed.data.name,
          location: parsed.data.location,
          isActive: parsed.data.isActive,
          updatedAt: new Date(),
        })
        .where(eq(warehouses.id, id))
        .returning();
      await recordAuditLog({
        userId: actor.id,
        userEmail: actor.email,
        userRole: actor.roleCode,
        action: 'UPDATE',
        entityType: 'warehouses',
        entityId: id,
        beforeData: beforeRows[0],
        afterData: updated,
        ipAddress: ip,
      });
      res.json({ item: updated });
      return;
    }

    if (entity === 'sales-categories') {
      const parsed = salesCategorySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Data kategori penjualan tidak valid.' });
        return;
      }
      const beforeRows = await db
        .select()
        .from(salesCategories)
        .where(eq(salesCategories.id, id))
        .limit(1);
      if (!beforeRows[0]) {
        res.status(404).json({ error: 'Kategori penjualan tidak ditemukan.' });
        return;
      }
      const [updated] = await db
        .update(salesCategories)
        .set({
          code: parsed.data.code.toLowerCase().replace(/\s+/g, '_'),
          name: parsed.data.name,
          colorHex: parsed.data.colorHex,
          sortOrder: parsed.data.sortOrder,
          isActive: parsed.data.isActive,
          updatedAt: new Date(),
        })
        .where(eq(salesCategories.id, id))
        .returning();
      await recordAuditLog({
        userId: actor.id,
        userEmail: actor.email,
        userRole: actor.roleCode,
        action: 'UPDATE',
        entityType: 'sales_categories',
        entityId: id,
        beforeData: beforeRows[0],
        afterData: updated,
        ipAddress: ip,
      });
      res.json({ item: updated });
      return;
    }

    const table = entity === 'brands' ? brands : entity === 'categories' ? categories : entity === 'units' ? units : null;
    if (!table) {
      res.status(404).json({ error: 'Entitas tidak ditemukan.' });
      return;
    }
    const parsed = simpleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data tidak valid.' });
      return;
    }
    const beforeRows = await db.select().from(table).where(eq(table.id, id)).limit(1);
    if (!beforeRows[0]) {
      res.status(404).json({ error: 'Data tidak ditemukan.' });
      return;
    }
    const [updated] = await db
      .update(table)
      .set({
        code: entity === 'units' ? parsed.data.code.toLowerCase() : parsed.data.code.toUpperCase(),
        name: parsed.data.name,
        isActive: parsed.data.isActive,
        updatedAt: new Date(),
      })
      .where(eq(table.id, id))
      .returning();

    await recordAuditLog({
      userId: actor.id,
      userEmail: actor.email,
      userRole: actor.roleCode,
      action: 'UPDATE',
      entityType: entity,
      entityId: id,
      beforeData: beforeRows[0],
      afterData: updated,
      ipAddress: ip,
    });
    res.json({ item: updated });
  } catch (error) {
    console.error('Master update error:', error);
    res.status(500).json({ error: 'Gagal memperbarui data master.' });
  }
});

router.delete('/:entity/:id', requireRoles(['admin']), async (req: AuthRequest, res) => {
  try {
    const entity = req.params.entity;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID tidak valid.' });
      return;
    }
    const actor = req.appUser!;
    const ip = getClientIp(req);

    let hasTransactions = false;
    if (entity === 'products') {
      const [pt, pa, sf, sa, st] = await Promise.all([
        db.select({ c: count() }).from(productionTargets).where(eq(productionTargets.productId, id)),
        db.select({ c: count() }).from(productionActuals).where(eq(productionActuals.productId, id)),
        db.select({ c: count() }).from(salesForecasts).where(eq(salesForecasts.productId, id)),
        db.select({ c: count() }).from(salesActuals).where(eq(salesActuals.productId, id)),
        db.select({ c: count() }).from(stockRecords).where(eq(stockRecords.productId, id)),
      ]);
      hasTransactions =
        Number(pt[0].c) + Number(pa[0].c) + Number(sf[0].c) + Number(sa[0].c) + Number(st[0].c) >
        0;
    } else if (entity === 'brands') {
      const [r] = await db.select({ c: count() }).from(products).where(eq(products.brandId, id));
      hasTransactions = Number(r.c) > 0;
    } else if (entity === 'categories') {
      const [r] = await db.select({ c: count() }).from(products).where(eq(products.categoryId, id));
      hasTransactions = Number(r.c) > 0;
    } else if (entity === 'units') {
      const [r] = await db.select({ c: count() }).from(products).where(eq(products.unitId, id));
      hasTransactions = Number(r.c) > 0;
    } else if (entity === 'warehouses') {
      const [r] = await db
        .select({ c: count() })
        .from(stockRecords)
        .where(eq(stockRecords.warehouseId, id));
      hasTransactions = Number(r.c) > 0;
    } else if (entity === 'sales-categories') {
      const [r1, r2] = await Promise.all([
        db.select({ c: count() }).from(salesForecasts).where(eq(salesForecasts.salesCategoryId, id)),
        db.select({ c: count() }).from(salesActuals).where(eq(salesActuals.salesCategoryId, id)),
      ]);
      hasTransactions = Number(r1[0].c) + Number(r2[0].c) > 0;
    }

    const table = entity === 'products' ? products : getSimpleTable(entity);
    if (!table) {
      res.status(404).json({ error: 'Entitas tidak ditemukan.' });
      return;
    }

    const beforeRows = await db.select().from(table).where(eq(table.id, id)).limit(1);
    if (!beforeRows[0]) {
      res.status(404).json({ error: 'Data tidak ditemukan.' });
      return;
    }

    if (hasTransactions) {
      const [soft] = await db
        .update(table)
        .set({ isActive: false, deletedAt: new Date(), updatedAt: new Date() })
        .where(eq(table.id, id))
        .returning();
      await recordAuditLog({
        userId: actor.id,
        userEmail: actor.email,
        userRole: actor.roleCode,
        action: 'DELETE',
        entityType: entity,
        entityId: id,
        beforeData: beforeRows[0],
        afterData: soft,
        ipAddress: ip,
      });
      res.json({
        mode: 'soft_delete',
        message: 'Data memiliki riwayat transaksi sehingga dinonaktifkan (soft delete) agar histori tetap aman.',
      });
      return;
    }

    await db.delete(table).where(eq(table.id, id));
    await recordAuditLog({
      userId: actor.id,
      userEmail: actor.email,
      userRole: actor.roleCode,
      action: 'DELETE',
      entityType: entity,
      entityId: id,
      beforeData: beforeRows[0],
      afterData: null,
      ipAddress: ip,
    });
    res.json({ mode: 'hard_delete', message: 'Data berhasil dihapus.' });
  } catch (error) {
    console.error('Master delete error:', error);
    res.status(500).json({ error: 'Gagal menghapus data master.' });
  }
});

export default router;
