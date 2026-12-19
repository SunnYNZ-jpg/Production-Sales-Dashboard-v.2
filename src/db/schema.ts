import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// ============================================================
// 1. AUTHENTICATION & RBAC
// ============================================================

export const roles = pgTable('roles', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(), // admin | ppic | production | sales | management
  name: text('name').notNull(),
  description: text('description').default('').notNull(),
  permissions: jsonb('permissions').$type<string[]>().notNull().default([]),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    email: text('email').notNull().unique(),
    fullName: text('full_name').notNull().default(''),
    roleId: integer('role_id')
      .notNull()
      .references(() => roles.id),
    passwordHash: text('password_hash'),
    isActive: boolean('is_active').notNull().default(true),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_users_role_id').on(table.roleId),
    index('idx_users_email').on(table.email),
  ],
);

// ============================================================
// 2. MASTER DATA
// ============================================================

export const brands = pgTable('brands', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const categories = pgTable('categories', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const units = pgTable('units', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const warehouses = pgTable('warehouses', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  location: text('location').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const salesCategories = pgTable('sales_categories', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  colorHex: text('color_hex').notNull().default('#38bdf8'),
  sortOrder: integer('sort_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const products = pgTable(
  'products',
  {
    id: serial('id').primaryKey(),
    skuCode: text('sku_code').notNull().unique(),
    name: text('name').notNull(),
    brandId: integer('brand_id')
      .notNull()
      .references(() => brands.id),
    categoryId: integer('category_id')
      .notNull()
      .references(() => categories.id),
    unitId: integer('unit_id')
      .notNull()
      .references(() => units.id),
    minStockThreshold: numeric('min_stock_threshold', { precision: 18, scale: 2 })
      .notNull()
      .default('0'),
    isActive: boolean('is_active').notNull().default(true),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_products_brand_cat_active').on(table.brandId, table.categoryId, table.isActive),
  ],
);

// ============================================================
// 3. PRODUCTION (Anti-duplicate composite unique keys)
// ============================================================

export const productionTargets = pgTable(
  'production_targets',
  {
    id: serial('id').primaryKey(),
    productId: integer('product_id')
      .notNull()
      .references(() => products.id),
    periodType: text('period_type').notNull(), // daily | weekly | monthly
    periodDate: date('period_date').notNull(), // YYYY-MM-DD
    weekNumber: integer('week_number').notNull(),
    monthNumber: integer('month_number').notNull(),
    yearNumber: integer('year_number').notNull(),
    targetQty: numeric('target_qty', { precision: 18, scale: 2 }).notNull().default('0'),
    notes: text('notes').notNull().default(''),
    createdBy: integer('created_by').references(() => users.id),
    updatedBy: integer('updated_by').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_prod_targets_key').on(
      table.productId,
      table.periodType,
      table.periodDate,
    ),
    index('idx_prod_targets_period').on(table.periodDate, table.periodType),
    index('idx_prod_targets_product').on(table.productId),
  ],
);

export const productionActuals = pgTable(
  'production_actuals',
  {
    id: serial('id').primaryKey(),
    productId: integer('product_id')
      .notNull()
      .references(() => products.id),
    periodType: text('period_type').notNull(), // daily | weekly
    periodDate: date('period_date').notNull(), // YYYY-MM-DD
    weekNumber: integer('week_number').notNull(),
    monthNumber: integer('month_number').notNull(),
    yearNumber: integer('year_number').notNull(),
    actualQty: numeric('actual_qty', { precision: 18, scale: 2 }).notNull().default('0'),
    notes: text('notes').notNull().default(''),
    createdBy: integer('created_by').references(() => users.id),
    updatedBy: integer('updated_by').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_prod_actuals_key').on(
      table.productId,
      table.periodType,
      table.periodDate,
    ),
    index('idx_prod_actuals_period').on(table.periodDate, table.periodType),
    index('idx_prod_actuals_product').on(table.productId),
  ],
);

// ============================================================
// 4. SALES & FORECAST
// ============================================================

export const salesForecasts = pgTable(
  'sales_forecasts',
  {
    id: serial('id').primaryKey(),
    productId: integer('product_id')
      .notNull()
      .references(() => products.id),
    salesCategoryId: integer('sales_category_id')
      .notNull()
      .references(() => salesCategories.id),
    periodMonth: date('period_month').notNull(), // Normalized to YYYY-MM-01
    forecastQty: numeric('forecast_qty', { precision: 18, scale: 2 }).notNull().default('0'),
    notes: text('notes').notNull().default(''),
    createdBy: integer('created_by').references(() => users.id),
    updatedBy: integer('updated_by').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_sales_forecasts_key').on(
      table.productId,
      table.salesCategoryId,
      table.periodMonth,
    ),
    index('idx_sales_forecasts_month').on(table.periodMonth),
  ],
);

export const salesActuals = pgTable(
  'sales_actuals',
  {
    id: serial('id').primaryKey(),
    productId: integer('product_id')
      .notNull()
      .references(() => products.id),
    salesCategoryId: integer('sales_category_id')
      .notNull()
      .references(() => salesCategories.id),
    transactionDate: date('transaction_date').notNull(), // YYYY-MM-DD
    periodMonth: date('period_month').notNull(), // Normalized to YYYY-MM-01
    actualQty: numeric('actual_qty', { precision: 18, scale: 2 }).notNull().default('0'),
    notes: text('notes').notNull().default(''),
    createdBy: integer('created_by').references(() => users.id),
    updatedBy: integer('updated_by').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_sales_actuals_key').on(
      table.productId,
      table.salesCategoryId,
      table.transactionDate,
    ),
    index('idx_sales_actuals_month').on(table.periodMonth),
    index('idx_sales_actuals_date').on(table.transactionDate),
  ],
);

// ============================================================
// 5. FINISHED GOODS STOCK (Controlled Replace + Ledger)
// ============================================================

export const stockRecords = pgTable(
  'stock_records',
  {
    id: serial('id').primaryKey(),
    productId: integer('product_id')
      .notNull()
      .references(() => products.id),
    warehouseId: integer('warehouse_id')
      .notNull()
      .references(() => warehouses.id),
    periodDate: date('period_date').notNull(), // YYYY-MM-DD
    stockQty: numeric('stock_qty', { precision: 18, scale: 2 }).notNull().default('0'),
    notes: text('notes').notNull().default(''),
    updatedBy: integer('updated_by').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_stock_records_key').on(table.productId, table.warehouseId, table.periodDate),
    index('idx_stock_records_period').on(table.periodDate),
    index('idx_stock_records_warehouse').on(table.warehouseId),
  ],
);

export const stockMovements = pgTable(
  'stock_movements',
  {
    id: serial('id').primaryKey(),
    stockRecordId: integer('stock_record_id')
      .notNull()
      .references(() => stockRecords.id),
    productId: integer('product_id')
      .notNull()
      .references(() => products.id),
    warehouseId: integer('warehouse_id')
      .notNull()
      .references(() => warehouses.id),
    periodDate: date('period_date').notNull(),
    movementType: text('movement_type').notNull(), // INITIAL | REPLACE | ADJUSTMENT
    qtyBefore: numeric('qty_before', { precision: 18, scale: 2 }).notNull().default('0'),
    qtyAfter: numeric('qty_after', { precision: 18, scale: 2 }).notNull().default('0'),
    deltaQty: numeric('delta_qty', { precision: 18, scale: 2 }).notNull().default('0'),
    reason: text('reason').notNull().default(''),
    performedBy: integer('performed_by').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_stock_movements_created').on(table.createdAt),
    index('idx_stock_movements_product').on(table.productId),
  ],
);

// ============================================================
// 6. GLOBAL DASHBOARD SETTINGS & AUDIT LOGS
// ============================================================

export const dashboardSettings = pgTable('dashboard_settings', {
  id: serial('id').primaryKey(),
  scopeKey: text('scope_key').notNull().unique(), // global | production | sales | stock
  configJson: jsonb('config_json').$type<Record<string, unknown>>().notNull().default({}),
  updatedBy: integer('updated_by').references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id').references(() => users.id),
    userEmail: text('user_email').notNull().default('system'),
    userRole: text('user_role').notNull().default('system'),
    action: text('action').notNull(), // CREATE | UPDATE | DELETE | REPLACE
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    beforeData: jsonb('before_data'),
    afterData: jsonb('after_data'),
    ipAddress: text('ip_address').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_audit_logs_created').on(table.createdAt),
    index('idx_audit_logs_entity').on(table.entityType, table.entityId),
    index('idx_audit_logs_user').on(table.userId),
  ],
);
