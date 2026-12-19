import { Router } from 'express';
import { and, asc, desc, eq, gte, inArray, isNull, lte, type SQL } from 'drizzle-orm';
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
  stockMovements,
  stockRecords,
  units,
  users,
  warehouses,
} from '../../db/schema.ts';
import { requireRoles, type AuthRequest } from '../../middleware/auth.ts';
import { escapeCsvCell, formatMonthShort, parseCsvIds, toNum } from '../dateUtils.ts';
import { WAREHOUSE_DEFAULT_PALETTE } from '../../shared/types.ts';

const router = Router();

interface CommonFilters {
  dateFrom?: string;
  dateTo?: string;
  brandId?: number;
  categoryId?: number;
  skuIds: number[];
  warehouseIds: number[];
  grouping: 'daily' | 'weekly' | 'monthly';
}

function parseFilters(query: Record<string, unknown>): CommonFilters {
  const groupingRaw = String(query.grouping ?? 'weekly');
  const warehouseIds = parseCsvIds(query.warehouseIds);
  if (warehouseIds.length === 0 && query.warehouseId) {
    const single = Number(query.warehouseId);
    if (Number.isInteger(single) && single > 0) warehouseIds.push(single);
  }
  return {
    dateFrom: typeof query.dateFrom === 'string' && query.dateFrom ? query.dateFrom : undefined,
    dateTo: typeof query.dateTo === 'string' && query.dateTo ? query.dateTo : undefined,
    brandId: query.brandId ? Number(query.brandId) : undefined,
    categoryId: query.categoryId ? Number(query.categoryId) : undefined,
    skuIds: parseCsvIds(query.skuIds),
    warehouseIds,
    grouping:
      groupingRaw === 'daily' || groupingRaw === 'monthly' ? groupingRaw : 'weekly',
  };
}

async function computeProductionDashboard(filters: CommonFilters) {
  const targetConds: SQL[] = [];
  const actualConds: SQL[] = [];

  if (filters.dateFrom) {
    targetConds.push(gte(productionTargets.periodDate, filters.dateFrom));
    actualConds.push(gte(productionActuals.periodDate, filters.dateFrom));
  }
  if (filters.dateTo) {
    targetConds.push(lte(productionTargets.periodDate, filters.dateTo));
    actualConds.push(lte(productionActuals.periodDate, filters.dateTo));
  }
  if (filters.brandId) {
    targetConds.push(eq(products.brandId, filters.brandId));
    actualConds.push(eq(products.brandId, filters.brandId));
  }
  if (filters.categoryId) {
    targetConds.push(eq(products.categoryId, filters.categoryId));
    actualConds.push(eq(products.categoryId, filters.categoryId));
  }
  if (filters.skuIds.length > 0) {
    targetConds.push(inArray(productionTargets.productId, filters.skuIds));
    actualConds.push(inArray(productionActuals.productId, filters.skuIds));
  }

  const [tRows, aRows] = await Promise.all([
    db
      .select({
        date: productionTargets.periodDate,
        weekNumber: productionTargets.weekNumber,
        monthNumber: productionTargets.monthNumber,
        yearNumber: productionTargets.yearNumber,
        periodType: productionTargets.periodType,
        productId: productionTargets.productId,
        skuCode: products.skuCode,
        productName: products.name,
        brandName: brands.name,
        categoryName: categories.name,
        unitCode: units.code,
        qty: productionTargets.targetQty,
      })
      .from(productionTargets)
      .innerJoin(products, eq(productionTargets.productId, products.id))
      .innerJoin(brands, eq(products.brandId, brands.id))
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .innerJoin(units, eq(products.unitId, units.id))
      .where(targetConds.length ? and(...targetConds) : undefined),
    db
      .select({
        date: productionActuals.periodDate,
        weekNumber: productionActuals.weekNumber,
        monthNumber: productionActuals.monthNumber,
        yearNumber: productionActuals.yearNumber,
        periodType: productionActuals.periodType,
        productId: productionActuals.productId,
        skuCode: products.skuCode,
        productName: products.name,
        brandName: brands.name,
        categoryName: categories.name,
        unitCode: units.code,
        qty: productionActuals.actualQty,
      })
      .from(productionActuals)
      .innerJoin(products, eq(productionActuals.productId, products.id))
      .innerJoin(brands, eq(products.brandId, brands.id))
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .innerJoin(units, eq(products.unitId, units.id))
      .where(actualConds.length ? and(...actualConds) : undefined),
  ]);

  const detailMap = new Map<
    string,
    {
      key: string;
      date: string;
      weekNumber: number;
      monthNumber: number;
      yearNumber: number;
      periodType: string;
      productId: number;
      skuCode: string;
      productName: string;
      brandName: string;
      categoryName: string;
      unitCode: string;
      target: number;
      actual: number;
    }
  >();

  for (const r of tRows) {
    const key = `${r.date}|${r.productId}|${r.periodType}`;
    const existing = detailMap.get(key);
    if (existing) {
      existing.target += toNum(r.qty);
    } else {
      detailMap.set(key, {
        key,
        date: r.date,
        weekNumber: r.weekNumber,
        monthNumber: r.monthNumber,
        yearNumber: r.yearNumber,
        periodType: r.periodType,
        productId: r.productId,
        skuCode: r.skuCode,
        productName: r.productName,
        brandName: r.brandName,
        categoryName: r.categoryName,
        unitCode: r.unitCode,
        target: toNum(r.qty),
        actual: 0,
      });
    }
  }

  for (const r of aRows) {
    const key = `${r.date}|${r.productId}|${r.periodType}`;
    const existing = detailMap.get(key);
    if (existing) {
      existing.actual += toNum(r.qty);
    } else {
      detailMap.set(key, {
        key,
        date: r.date,
        weekNumber: r.weekNumber,
        monthNumber: r.monthNumber,
        yearNumber: r.yearNumber,
        periodType: r.periodType,
        productId: r.productId,
        skuCode: r.skuCode,
        productName: r.productName,
        brandName: r.brandName,
        categoryName: r.categoryName,
        unitCode: r.unitCode,
        target: 0,
        actual: toNum(r.qty),
      });
    }
  }

  const details = Array.from(detailMap.values())
    .map((d) => ({
      ...d,
      achievementPct: d.target > 0 ? (d.actual / d.target) * 100 : null,
      variance: d.actual - d.target,
    }))
    .sort((a, b) => (a.date === b.date ? a.skuCode.localeCompare(b.skuCode) : b.date.localeCompare(a.date)));

  // Totals
  let totalTarget = 0;
  let totalActual = 0;

  // Trend aggregation
  const trendMap = new Map<string, { period: string; label: string; target: number; actual: number }>();
  // By product aggregation
  const prodMap = new Map<
    number,
    {
      productId: number;
      skuCode: string;
      productName: string;
      brandName: string;
      categoryName: string;
      unitCode: string;
      target: number;
      actual: number;
    }
  >();
  // Heatmap periods + SKU matrix
  const periodSet = new Set<string>();
  const heatMap = new Map<
    number,
    {
      productId: number;
      skuCode: string;
      productName: string;
      values: Record<string, { target: number; actual: number }>;
    }
  >();

  for (const d of details) {
    totalTarget += d.target;
    totalActual += d.actual;

    let periodKey = d.date;
    let label = d.date;
    if (filters.grouping === 'weekly') {
      periodKey = `${d.yearNumber}-W${String(d.weekNumber).padStart(2, '0')}`;
      label = `W${String(d.weekNumber).padStart(2, '0')} (${d.date.slice(5)})`;
    } else if (filters.grouping === 'monthly') {
      periodKey = `${d.yearNumber}-${String(d.monthNumber).padStart(2, '0')}`;
      label = formatMonthShort(`${periodKey}-01`);
    }

    const tEntry = trendMap.get(periodKey);
    if (tEntry) {
      tEntry.target += d.target;
      tEntry.actual += d.actual;
    } else {
      trendMap.set(periodKey, { period: periodKey, label, target: d.target, actual: d.actual });
    }

    const pEntry = prodMap.get(d.productId);
    if (pEntry) {
      pEntry.target += d.target;
      pEntry.actual += d.actual;
    } else {
      prodMap.set(d.productId, {
        productId: d.productId,
        skuCode: d.skuCode,
        productName: d.productName,
        brandName: d.brandName,
        categoryName: d.categoryName,
        unitCode: d.unitCode,
        target: d.target,
        actual: d.actual,
      });
    }

    periodSet.add(periodKey);
    let hEntry = heatMap.get(d.productId);
    if (!hEntry) {
      hEntry = {
        productId: d.productId,
        skuCode: d.skuCode,
        productName: d.productName,
        values: {},
      };
      heatMap.set(d.productId, hEntry);
    }
    if (!hEntry.values[periodKey]) {
      hEntry.values[periodKey] = { target: 0, actual: 0 };
    }
    hEntry.values[periodKey].target += d.target;
    hEntry.values[periodKey].actual += d.actual;
  }

  const byProduct = Array.from(prodMap.values())
    .map((p) => ({
      ...p,
      achievementPct: p.target > 0 ? (p.actual / p.target) * 100 : null,
      variance: p.actual - p.target,
    }))
    .sort((a, b) => a.skuCode.localeCompare(b.skuCode));

  const trend = Array.from(trendMap.values())
    .sort((a, b) => a.period.localeCompare(b.period))
    .map((t) => ({
      ...t,
      achievementPct: t.target > 0 ? (t.actual / t.target) * 100 : null,
      variance: t.actual - t.target,
    }));

  const periods = Array.from(periodSet).sort();
  const heatmapRows = Array.from(heatMap.values())
    .sort((a, b) => a.skuCode.localeCompare(b.skuCode))
    .map((row) => ({
      productId: row.productId,
      skuCode: row.skuCode,
      productName: row.productName,
      values: Object.fromEntries(
        periods.map((p) => {
          const cell = row.values[p] ?? { target: 0, actual: 0 };
          return [
            p,
            {
              target: cell.target,
              actual: cell.actual,
              achievementPct: cell.target > 0 ? (cell.actual / cell.target) * 100 : null,
            },
          ];
        }),
      ),
    }));

  // Exceptions (strictly separated)
  const belowTarget = byProduct
    .filter((p) => p.target > 0 && p.actual > 0 && p.actual < p.target)
    .map((p) => ({
      productId: p.productId,
      skuCode: p.skuCode,
      productName: p.productName,
      brandName: p.brandName,
      target: p.target,
      actual: p.actual,
      variance: p.variance,
      achievementPct: p.achievementPct,
    }));

  const zeroActual = byProduct
    .filter((p) => p.target > 0 && p.actual === 0)
    .map((p) => ({
      productId: p.productId,
      skuCode: p.skuCode,
      productName: p.productName,
      brandName: p.brandName,
      target: p.target,
      actual: p.actual,
      variance: p.variance,
    }));

  // Zero-target exceptions also catch individual SKU+Line+Shift entries with target=0 & actual>0
  const zeroTargetDetails = details
    .filter((d) => d.target === 0 && d.actual > 0)
    .reduce(
      (acc, d) => {
        const existing = acc.get(d.productId);
        if (existing) {
          existing.actual += d.actual;
        } else {
          acc.set(d.productId, {
            productId: d.productId,
            skuCode: d.skuCode,
            productName: d.productName,
            brandName: d.brandName,
            target: 0,
            actual: d.actual,
          });
        }
        return acc;
      },
      new Map<
        number,
        {
          productId: number;
          skuCode: string;
          productName: string;
          brandName: string;
          target: number;
          actual: number;
        }
      >(),
    );

  const skuWithTarget = byProduct.filter((p) => p.target > 0);
  const skuAchievedCount = skuWithTarget.filter((p) => p.actual >= p.target).length;

  return {
    kpis: {
      totalTarget,
      totalActual,
      achievementPct: totalTarget > 0 ? (totalActual / totalTarget) * 100 : null,
      varianceQty: totalActual - totalTarget,
      skuAchievedCount,
      totalActiveSkuWithTarget: skuWithTarget.length,
    },
    trend,
    byProduct,
    heatmap: {
      periods,
      rows: heatmapRows,
    },
    exceptions: {
      belowTarget,
      zeroActual,
      zeroTarget: Array.from(zeroTargetDetails.values()),
    },
    details,
  };
}

async function computeSalesDashboard(filters: CommonFilters) {
  const fConds: SQL[] = [];
  const aConds: SQL[] = [];

  if (filters.dateFrom) {
    fConds.push(gte(salesForecasts.periodMonth, `${filters.dateFrom.slice(0, 7)}-01`));
    aConds.push(gte(salesActuals.periodMonth, `${filters.dateFrom.slice(0, 7)}-01`));
  }
  if (filters.dateTo) {
    fConds.push(lte(salesForecasts.periodMonth, `${filters.dateTo.slice(0, 7)}-01`));
    aConds.push(lte(salesActuals.periodMonth, `${filters.dateTo.slice(0, 7)}-01`));
  }
  if (filters.brandId) {
    fConds.push(eq(products.brandId, filters.brandId));
    aConds.push(eq(products.brandId, filters.brandId));
  }
  if (filters.categoryId) {
    fConds.push(eq(products.categoryId, filters.categoryId));
    aConds.push(eq(products.categoryId, filters.categoryId));
  }
  if (filters.skuIds.length > 0) {
    fConds.push(inArray(salesForecasts.productId, filters.skuIds));
    aConds.push(inArray(salesActuals.productId, filters.skuIds));
  }

  const [scRows, fRows, aRows] = await Promise.all([
    db
      .select()
      .from(salesCategories)
      .where(and(eq(salesCategories.isActive, true), isNull(salesCategories.deletedAt)))
      .orderBy(asc(salesCategories.sortOrder), asc(salesCategories.name)),
    db
      .select({
        month: salesForecasts.periodMonth,
        productId: salesForecasts.productId,
        skuCode: products.skuCode,
        productName: products.name,
        brandName: brands.name,
        categoryName: categories.name,
        unitCode: units.code,
        salesCategoryId: salesForecasts.salesCategoryId,
        salesCategoryCode: salesCategories.code,
        salesCategoryName: salesCategories.name,
        qty: salesForecasts.forecastQty,
      })
      .from(salesForecasts)
      .innerJoin(products, eq(salesForecasts.productId, products.id))
      .innerJoin(brands, eq(products.brandId, brands.id))
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .innerJoin(units, eq(products.unitId, units.id))
      .innerJoin(salesCategories, eq(salesForecasts.salesCategoryId, salesCategories.id))
      .where(fConds.length ? and(...fConds) : undefined),
    db
      .select({
        date: salesActuals.transactionDate,
        month: salesActuals.periodMonth,
        productId: salesActuals.productId,
        skuCode: products.skuCode,
        productName: products.name,
        brandName: brands.name,
        categoryName: categories.name,
        unitCode: units.code,
        salesCategoryId: salesActuals.salesCategoryId,
        salesCategoryCode: salesCategories.code,
        salesCategoryName: salesCategories.name,
        qty: salesActuals.actualQty,
      })
      .from(salesActuals)
      .innerJoin(products, eq(salesActuals.productId, products.id))
      .innerJoin(brands, eq(products.brandId, brands.id))
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .innerJoin(units, eq(products.unitId, units.id))
      .innerJoin(salesCategories, eq(salesActuals.salesCategoryId, salesCategories.id))
      .where(aConds.length ? and(...aConds) : undefined),
  ]);

  let totalForecast = 0;
  let totalActual = 0;

  const monthlyMap = new Map<string, { month: string; label: string; forecast: number; actual: number }>();
  const skuMap = new Map<
    number,
    {
      productId: number;
      skuCode: string;
      productName: string;
      brandName: string;
      categoryName: string;
      unitCode: string;
      forecast: number;
      actual: number;
      catActuals: Record<string, number>;
    }
  >();
  const catMap = new Map<
    number,
    {
      salesCategoryId: number;
      code: string;
      name: string;
      colorHex: string;
      forecast: number;
      actual: number;
    }
  >();

  for (const sc of scRows) {
    catMap.set(sc.id, {
      salesCategoryId: sc.id,
      code: sc.code,
      name: sc.name,
      colorHex: sc.colorHex,
      forecast: 0,
      actual: 0,
    });
  }

  const detailMap = new Map<
    string,
    {
      key: string;
      date: string;
      month: string;
      productId: number;
      skuCode: string;
      productName: string;
      brandName: string;
      categoryName: string;
      unitCode: string;
      forecast: number;
      actual: number;
    }
  >();

  for (const r of fRows) {
    const qty = toNum(r.qty);
    totalForecast += qty;

    const m = monthlyMap.get(r.month) ?? {
      month: r.month,
      label: formatMonthShort(r.month),
      forecast: 0,
      actual: 0,
    };
    m.forecast += qty;
    monthlyMap.set(r.month, m);

    const s = skuMap.get(r.productId) ?? {
      productId: r.productId,
      skuCode: r.skuCode,
      productName: r.productName,
      brandName: r.brandName,
      categoryName: r.categoryName,
      unitCode: r.unitCode,
      forecast: 0,
      actual: 0,
      catActuals: {},
    };
    s.forecast += qty;
    skuMap.set(r.productId, s);

    // Forecast is managed per SKU per month (not split by sales category)
    const dKey = `${r.month}|${r.productId}`;
    const det = detailMap.get(dKey) ?? {
      key: dKey,
      date: r.month,
      month: r.month,
      productId: r.productId,
      skuCode: r.skuCode,
      productName: r.productName,
      brandName: r.brandName,
      categoryName: r.categoryName,
      unitCode: r.unitCode,
      forecast: 0,
      actual: 0,
    };
    det.forecast += qty;
    detailMap.set(dKey, det);
  }

  const soldSkuIds = new Set<number>();

  for (const r of aRows) {
    const qty = toNum(r.qty);
    totalActual += qty;
    if (qty > 0) soldSkuIds.add(r.productId);

    const m = monthlyMap.get(r.month) ?? {
      month: r.month,
      label: formatMonthShort(r.month),
      forecast: 0,
      actual: 0,
    };
    m.actual += qty;
    monthlyMap.set(r.month, m);

    const s = skuMap.get(r.productId) ?? {
      productId: r.productId,
      skuCode: r.skuCode,
      productName: r.productName,
      brandName: r.brandName,
      categoryName: r.categoryName,
      unitCode: r.unitCode,
      forecast: 0,
      actual: 0,
      catActuals: {},
    };
    s.actual += qty;
    s.catActuals[`cat_${r.salesCategoryCode}`] =
      (s.catActuals[`cat_${r.salesCategoryCode}`] ?? 0) + qty;
    skuMap.set(r.productId, s);

    const c = catMap.get(r.salesCategoryId);
    if (c) c.actual += qty;

    const dKey = `${r.month}|${r.productId}`;
    const det = detailMap.get(dKey) ?? {
      key: dKey,
      date: r.date,
      month: r.month,
      productId: r.productId,
      skuCode: r.skuCode,
      productName: r.productName,
      brandName: r.brandName,
      categoryName: r.categoryName,
      unitCode: r.unitCode,
      forecast: 0,
      actual: 0,
    };
    if (r.date > det.date || det.date === det.month) {
      det.date = r.date;
    }
    det.actual += qty;
    detailMap.set(dKey, det);
  }

  const monthlyTrend = Array.from(monthlyMap.values())
    .sort((a, b) => a.month.localeCompare(b.month))
    .map((m) => ({
      ...m,
      achievementPct: m.forecast > 0 ? (m.actual / m.forecast) * 100 : null,
      variance: m.actual - m.forecast,
    }));

  const byProduct = Array.from(skuMap.values())
    .sort((a, b) => a.skuCode.localeCompare(b.skuCode))
    .map((s) => {
      const flatCats: Record<string, number> = {};
      for (const sc of scRows) {
        const key = `cat_${sc.code}`;
        flatCats[key] = s.catActuals[key] ?? 0;
      }
      return {
        productId: s.productId,
        skuCode: s.skuCode,
        productName: s.productName,
        brandName: s.brandName,
        categoryName: s.categoryName,
        unitCode: s.unitCode,
        forecast: s.forecast,
        actual: s.actual,
        achievementPct: s.forecast > 0 ? (s.actual / s.forecast) * 100 : null,
        variance: s.actual - s.forecast,
        ...flatCats,
      };
    });

  const byCategory = Array.from(catMap.values()).map((c) => ({
    ...c,
    sharePct: totalActual > 0 ? (c.actual / totalActual) * 100 : 0,
    forecast: 0,
    achievementPct: null,
    variance: 0,
  }));

  const details = Array.from(detailMap.values())
    .map((d) => ({
      ...d,
      achievementPct: d.forecast > 0 ? (d.actual / d.forecast) * 100 : null,
      variance: d.actual - d.forecast,
    }))
    .sort((a, b) =>
      a.month === b.month ? a.skuCode.localeCompare(b.skuCode) : b.month.localeCompare(a.month),
    );

  return {
    kpis: {
      totalForecast,
      totalActual,
      achievementPct: totalForecast > 0 ? (totalActual / totalForecast) * 100 : null,
      varianceQty: totalActual - totalForecast,
      totalSkuSold: soldSkuIds.size,
    },
    monthlyTrend,
    salesCategories: scRows.map((sc) => ({
      id: sc.id,
      code: sc.code,
      name: sc.name,
      colorHex: sc.colorHex,
    })),
    byProduct,
    byCategory,
    details,
  };
}

async function computeStockDashboard(filters: CommonFilters) {
  const conds: SQL[] = [];
  if (filters.dateFrom) conds.push(gte(stockRecords.periodDate, filters.dateFrom));
  if (filters.dateTo) conds.push(lte(stockRecords.periodDate, filters.dateTo));
  if (filters.brandId) conds.push(eq(products.brandId, filters.brandId));
  if (filters.categoryId) conds.push(eq(products.categoryId, filters.categoryId));
  if (filters.skuIds.length > 0) conds.push(inArray(stockRecords.productId, filters.skuIds));
  if (filters.warehouseIds.length > 0) {
    conds.push(inArray(stockRecords.warehouseId, filters.warehouseIds));
  }

  const [whRows, rows] = await Promise.all([
    db
      .select()
      .from(warehouses)
      .where(
        and(
          eq(warehouses.isActive, true),
          isNull(warehouses.deletedAt),
          filters.warehouseIds.length > 0
            ? inArray(warehouses.id, filters.warehouseIds)
            : undefined,
        ),
      )
      .orderBy(asc(warehouses.code)),
    db
      .select({
        productId: stockRecords.productId,
        skuCode: products.skuCode,
        productName: products.name,
        brandName: brands.name,
        categoryName: categories.name,
        unitCode: units.code,
        warehouseId: stockRecords.warehouseId,
        warehouseCode: warehouses.code,
        warehouseName: warehouses.name,
        periodDate: stockRecords.periodDate,
        stockQty: stockRecords.stockQty,
        minStockThreshold: products.minStockThreshold,
      })
      .from(stockRecords)
      .innerJoin(products, eq(stockRecords.productId, products.id))
      .innerJoin(brands, eq(products.brandId, brands.id))
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .innerJoin(units, eq(products.unitId, units.id))
      .innerJoin(warehouses, eq(stockRecords.warehouseId, warehouses.id))
      .where(conds.length ? and(...conds) : undefined)
      .orderBy(desc(stockRecords.periodDate), asc(products.skuCode)),
  ]);

  const warehouseSeries = whRows.map((w, idx) => ({
    id: w.id,
    code: w.code,
    name: w.name,
    key: `wh_${w.code}`,
    defaultColor: WAREHOUSE_DEFAULT_PALETTE[idx % WAREHOUSE_DEFAULT_PALETTE.length],
  }));

  // Keep latest record per product+warehouse so stock replace never double-counts across dates
  const latestMap = new Map<string, (typeof rows)[number]>();
  for (const r of rows) {
    const k = `${r.productId}|${r.warehouseId}`;
    if (!latestMap.has(k)) {
      latestMap.set(k, r);
    }
  }

  const items = Array.from(latestMap.values()).map((r) => {
    const stockQty = toNum(r.stockQty);
    const minStockThreshold = toNum(r.minStockThreshold);
    return {
      productId: r.productId,
      skuCode: r.skuCode,
      productName: r.productName,
      brandName: r.brandName,
      categoryName: r.categoryName,
      unitCode: r.unitCode,
      warehouseId: r.warehouseId,
      warehouseCode: r.warehouseCode,
      warehouseName: r.warehouseName,
      periodDate: r.periodDate,
      stockQty,
      minStockThreshold,
      isLowStock: minStockThreshold > 0 && stockQty < minStockThreshold,
    };
  });

  // Aggregate stacked warehouse breakdown per SKU
  const stackedMap = new Map<
    number,
    {
      productId: number;
      skuCode: string;
      productName: string;
      brandName: string;
      categoryName: string;
      unitCode: string;
      totalStock: number;
      minStockThreshold: number;
      isLowStock: boolean;
      whTotals: Record<string, number>;
    }
  >();

  for (const item of items) {
    let entry = stackedMap.get(item.productId);
    if (!entry) {
      entry = {
        productId: item.productId,
        skuCode: item.skuCode,
        productName: item.productName,
        brandName: item.brandName,
        categoryName: item.categoryName,
        unitCode: item.unitCode,
        totalStock: 0,
        minStockThreshold: item.minStockThreshold,
        isLowStock: false,
        whTotals: {},
      };
      for (const ws of warehouseSeries) {
        entry.whTotals[ws.key] = 0;
      }
      stackedMap.set(item.productId, entry);
    }
    const key = `wh_${item.warehouseCode}`;
    entry.whTotals[key] = (entry.whTotals[key] ?? 0) + item.stockQty;
    entry.totalStock += item.stockQty;
  }

  const stackedByProduct = Array.from(stackedMap.values())
    .sort((a, b) => a.productName.localeCompare(b.productName))
    .map((e) => {
      const isLowStock = e.minStockThreshold > 0 && e.totalStock < e.minStockThreshold;
      return {
        productId: e.productId,
        skuCode: e.skuCode,
        productName: e.productName,
        brandName: e.brandName,
        categoryName: e.categoryName,
        unitCode: e.unitCode,
        totalStock: e.totalStock,
        minStockThreshold: e.minStockThreshold,
        isLowStock,
        ...e.whTotals,
      };
    });

  const totalStock = items.reduce((acc, i) => acc + i.stockQty, 0);
  const skuSet = new Set(items.map((i) => i.productId));
  const availableSkuSet = new Set(
    stackedByProduct.filter((p) => p.totalStock > 0).map((p) => p.productId),
  );
  const lowStockCount = stackedByProduct.filter((p) => p.isLowStock).length;

  const movementRows = await db
    .select({
      id: stockMovements.id,
      skuCode: products.skuCode,
      productName: products.name,
      warehouseName: warehouses.name,
      periodDate: stockMovements.periodDate,
      movementType: stockMovements.movementType,
      qtyBefore: stockMovements.qtyBefore,
      qtyAfter: stockMovements.qtyAfter,
      deltaQty: stockMovements.deltaQty,
      reason: stockMovements.reason,
      performedByEmail: users.email,
      createdAt: stockMovements.createdAt,
    })
    .from(stockMovements)
    .innerJoin(products, eq(stockMovements.productId, products.id))
    .innerJoin(warehouses, eq(stockMovements.warehouseId, warehouses.id))
    .leftJoin(users, eq(stockMovements.performedBy, users.id))
    .orderBy(desc(stockMovements.createdAt))
    .limit(40);

  return {
    kpis: {
      totalStock,
      totalSku: skuSet.size,
      totalWarehouses: warehouseSeries.length,
      availabilityPct: skuSet.size > 0 ? (availableSkuSet.size / skuSet.size) * 100 : 0,
      lowStockCount,
    },
    warehouses: warehouseSeries,
    stackedByProduct,
    byProduct: items,
    movements: movementRows.map((m) => ({
      ...m,
      qtyBefore: toNum(m.qtyBefore),
      qtyAfter: toNum(m.qtyAfter),
      deltaQty: toNum(m.deltaQty),
      performedByEmail: m.performedByEmail ?? 'system',
      createdAt: m.createdAt.toISOString(),
    })),
  };
}

router.get(
  '/dashboards/production',
  requireRoles(['admin', 'ppic', 'production', 'management']),
  async (req: AuthRequest, res) => {
    try {
      const filters = parseFilters(req.query as Record<string, unknown>);
      const data = await computeProductionDashboard(filters);
      res.json(data);
    } catch (error) {
      console.error('Production dashboard error:', error);
      res.status(500).json({ error: 'Gagal memuat Production Dashboard.' });
    }
  },
);

router.get(
  '/dashboards/sales',
  requireRoles(['admin', 'sales', 'management']),
  async (req: AuthRequest, res) => {
    try {
      const filters = parseFilters(req.query as Record<string, unknown>);
      const data = await computeSalesDashboard(filters);
      res.json(data);
    } catch (error) {
      console.error('Sales dashboard error:', error);
      res.status(500).json({ error: 'Gagal memuat Sales Dashboard.' });
    }
  },
);

router.get(
  '/dashboards/stock',
  requireRoles(['admin', 'ppic', 'production', 'management']),
  async (req: AuthRequest, res) => {
    try {
      const filters = parseFilters(req.query as Record<string, unknown>);
      const data = await computeStockDashboard(filters);
      res.json(data);
    } catch (error) {
      console.error('Stock dashboard error:', error);
      res.status(500).json({ error: 'Gagal memuat Stock Dashboard.' });
    }
  },
);

router.get('/reports/export/:module', async (req: AuthRequest, res) => {
  try {
    const mod = req.params.module;
    const role = req.appUser!.roleCode;
    const filters = parseFilters(req.query as Record<string, unknown>);

    let lines: string[] = [];
    if (mod === 'production') {
      if (!['admin', 'ppic', 'production', 'management'].includes(role)) {
        res.status(403).json({ error: 'Tidak memiliki akses ekspor produksi.' });
        return;
      }
      const data = await computeProductionDashboard(filters);
      lines.push(
        'Tanggal,Minggu,Bulan,SKU,Produk,Brand,Category,Target,Aktual,Achievement(%),Variance',
      );
      for (const r of data.details) {
        lines.push(
          [
            r.date,
            r.weekNumber,
            r.monthNumber,
            r.skuCode,
            r.productName,
            r.brandName,
            r.categoryName,
            r.target,
            r.actual,
            r.achievementPct !== null ? r.achievementPct.toFixed(1) : 'N/A',
            r.variance,
          ]
            .map(escapeCsvCell)
            .join(','),
        );
      }
    } else if (mod === 'sales') {
      if (!['admin', 'sales', 'management'].includes(role)) {
        res.status(403).json({ error: 'Tidak memiliki akses ekspor sales.' });
        return;
      }
      const data = await computeSalesDashboard(filters);
      lines.push(
        'Bulan,Nama Barang,Brand,Category,Forecast,Actual,Achievement(%),Variance',
      );
      for (const r of data.details) {
        lines.push(
          [
            r.month.slice(0, 7),
            r.productName,
            r.brandName,
            r.categoryName,
            r.forecast,
            r.actual,
            r.achievementPct !== null ? r.achievementPct.toFixed(1) : 'N/A',
            r.variance,
          ]
            .map(escapeCsvCell)
            .join(','),
        );
      }
    } else if (mod === 'stock') {
      if (!['admin', 'ppic', 'production', 'management'].includes(role)) {
        res.status(403).json({ error: 'Tidak memiliki akses ekspor stok.' });
        return;
      }
      const data = await computeStockDashboard(filters);
      const headerCols = [
        'Nama Barang',
        'Brand',
        'Category',
        ...data.warehouses.map((w) => w.name),
        'Safety Stock',
        'Total Stok',
        'Unit',
        'Status Produk',
      ];
      lines.push(headerCols.map(escapeCsvCell).join(','));
      for (const r of data.stackedByProduct) {
        const rowMap = r as Record<string, string | number | boolean>;
        lines.push(
          [
            r.productName,
            r.brandName,
            r.categoryName,
            ...data.warehouses.map((w) => Number(rowMap[w.key] ?? 0)),
            r.minStockThreshold,
            r.totalStock,
            r.unitCode,
            r.isLowStock ? 'Di Bawah Safety' : 'Aman',
          ]
            .map(escapeCsvCell)
            .join(','),
        );
      }
    } else {
      res.status(404).json({ error: 'Modul ekspor tidak ditemukan.' });
      return;
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="dpe-food-${mod}-report.csv"`);
    res.send(lines.join('\n'));
  } catch (error) {
    console.error('Export CSV error:', error);
    res.status(500).json({ error: 'Gagal mengekspor laporan CSV.' });
  }
});

export default router;
