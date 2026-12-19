export type RoleCode = 'admin' | 'ppic' | 'production' | 'sales' | 'management';

export type ThemeMode = 'light' | 'dark' | 'system';

export interface AuthUserProfile {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  roleCode: RoleCode;
  roleName: string;
  permissions: string[];
  isActive: boolean;
  lastLoginAt: string | null;
}

export type ChartTypeOption =
  | 'bar'
  | 'stacked_bar'
  | 'horizontal_bar'
  | 'line'
  | 'stepped'
  | 'area'
  | 'stepped_area'
  | 'composed'
  | 'composed_stepped';

export type ChartId =
  | 'prod_trend'
  | 'prod_by_product'
  | 'prod_achievement'
  | 'sales_trend'
  | 'sales_by_category'
  | 'sales_by_product'
  | 'stock_by_warehouse';

export type DataLabelPosition =
  | 'auto'
  | 'top'
  | 'bottom'
  | 'center'
  | 'insideTop'
  | 'insideBottom'
  | 'left'
  | 'right';

export interface ChartStyleConfig {
  chartType: ChartTypeOption;
  seriesColors: Record<string, string>;
  showGrid: boolean;
  showLegend: boolean;
  legendPosition: 'top' | 'bottom';
  showDataLabels: boolean;
  dataLabelSeries: string[]; // specific series keys that display data labels when showDataLabels is true
  dataLabelPosition: DataLabelPosition;
  dataLabelOffset: number; // px offset (negative moves up/left, positive moves down/right)
  dataLabelPositions: Record<string, DataLabelPosition>; // per-series override
  dataLabelOffsets: Record<string, number>; // per-series px offset override
  dataLabelFontSize: number; // 8 - 14 px
  dataLabelColor?: string; // global hex color for all data labels (empty = auto)
  dataLabelColors: Record<string, string>; // per-series hex color override
  showDots: boolean;
  strokeWidth: number;
  barRadius: number;
  fillOpacity: number;
  axisAngle: 0 | -35;
  yAxisFormat: 'full' | 'compact';
  customTitle?: string;
  customSubtitle?: string;
}

export const DEFAULT_CHART_STYLE_BASE: Omit<ChartStyleConfig, 'chartType' | 'seriesColors'> = {
  showGrid: true,
  showLegend: true,
  legendPosition: 'bottom',
  showDataLabels: false,
  dataLabelSeries: [],
  dataLabelPosition: 'auto',
  dataLabelOffset: 0,
  dataLabelPositions: {},
  dataLabelOffsets: {},
  dataLabelFontSize: 10,
  dataLabelColor: '',
  dataLabelColors: {},
  showDots: true,
  strokeWidth: 2.5,
  barRadius: 3,
  fillOpacity: 0.22,
  axisAngle: 0,
  yAxisFormat: 'full',
  customSubtitle: '',
};

export const WAREHOUSE_DEFAULT_PALETTE = [
  '#38bdf8',
  '#22c55e',
  '#f59e0b',
  '#a78bfa',
  '#fb7185',
  '#2dd4bf',
  '#60a5fa',
  '#facc15',
];

export const DEFAULT_CHART_CONFIGS: Record<ChartId, ChartStyleConfig> = {
  prod_trend: {
    ...DEFAULT_CHART_STYLE_BASE,
    chartType: 'composed',
    seriesColors: { target: '#60a5fa', actual: '#22c55e' },
    dataLabelSeries: ['actual', 'target'],
  },
  prod_by_product: {
    ...DEFAULT_CHART_STYLE_BASE,
    chartType: 'composed',
    seriesColors: { target: '#60a5fa', actual: '#22c55e' },
    dataLabelSeries: ['actual'],
  },
  prod_achievement: {
    ...DEFAULT_CHART_STYLE_BASE,
    chartType: 'bar',
    seriesColors: { pct: '#38bdf8' },
    dataLabelSeries: ['pct'],
  },
  sales_trend: {
    ...DEFAULT_CHART_STYLE_BASE,
    chartType: 'composed',
    seriesColors: { forecast: '#f59e0b', actual: '#22c55e' },
    dataLabelSeries: ['actual', 'forecast'],
  },
  sales_by_category: {
    ...DEFAULT_CHART_STYLE_BASE,
    chartType: 'horizontal_bar',
    seriesColors: {},
    showLegend: false,
    dataLabelSeries: ['actual'],
  },
  sales_by_product: {
    ...DEFAULT_CHART_STYLE_BASE,
    chartType: 'composed',
    seriesColors: { forecast: '#f59e0b' },
    dataLabelSeries: ['forecast'],
  },
  stock_by_warehouse: {
    ...DEFAULT_CHART_STYLE_BASE,
    chartType: 'composed',
    seriesColors: { minStockThreshold: '#ef4444' },
    dataLabelSeries: ['minStockThreshold'],
  },
};

export interface GlobalChartSettings {
  achievementHighColor: string;
  achievementMidColor: string;
  achievementLowColor: string;
  achievementHighThreshold: number;
  achievementMidThreshold: number;
  variancePositiveColor: string;
  varianceNegativeColor: string;
  tableDensity: 'compact' | 'comfortable';
  showVarianceColumn: boolean;
}

export interface DashboardSettingsMap {
  global: GlobalChartSettings;
  production: {
    showHeatmap: boolean;
    showExceptions: boolean;
    defaultGrouping: 'daily' | 'weekly' | 'monthly';
  };
  sales: {
    showCategoryBreakdown: boolean;
    showPerformanceTable: boolean;
  };
  stock: {
    lowStockHighlight: boolean;
  };
  charts: Record<ChartId, ChartStyleConfig>;
}

export const DEFAULT_DASHBOARD_SETTINGS: DashboardSettingsMap = {
  global: {
    achievementHighColor: '#22c55e',
    achievementMidColor: '#f59e0b',
    achievementLowColor: '#ef4444',
    achievementHighThreshold: 95,
    achievementMidThreshold: 80,
    variancePositiveColor: '#22c55e',
    varianceNegativeColor: '#ef4444',
    tableDensity: 'compact',
    showVarianceColumn: true,
  },
  production: {
    showHeatmap: true,
    showExceptions: true,
    defaultGrouping: 'weekly',
  },
  sales: {
    showCategoryBreakdown: true,
    showPerformanceTable: true,
  },
  stock: {
    lowStockHighlight: true,
  },
  charts: DEFAULT_CHART_CONFIGS,
};

export interface MasterItem {
  id: number;
  code: string;
  name: string;
  isActive: boolean;
  deletedAt?: string | null;
  location?: string;
  colorHex?: string;
  sortOrder?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface ProductMasterItem {
  id: number;
  skuCode: string;
  name: string;
  brandId: number;
  brandName: string;
  categoryId: number;
  categoryName: string;
  unitId: number;
  unitCode: string;
  unitName: string;
  minStockThreshold: number;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface AllMasterData {
  brands: MasterItem[];
  categories: MasterItem[];
  units: MasterItem[];
  warehouses: MasterItem[];
  salesCategories: MasterItem[];
  products: ProductMasterItem[];
}

export interface ProductionDashboardData {
  kpis: {
    totalTarget: number;
    totalActual: number;
    achievementPct: number | null;
    varianceQty: number;
    skuAchievedCount: number;
    totalActiveSkuWithTarget: number;
  };
  trend: Array<{
    period: string;
    label: string;
    target: number;
    actual: number;
    achievementPct: number | null;
    variance: number;
  }>;
  byProduct: Array<{
    productId: number;
    skuCode: string;
    productName: string;
    brandName: string;
    categoryName: string;
    unitCode: string;
    target: number;
    actual: number;
    achievementPct: number | null;
    variance: number;
  }>;
  heatmap: {
    periods: string[];
    rows: Array<{
      productId: number;
      skuCode: string;
      productName: string;
      values: Record<string, { target: number; actual: number; achievementPct: number | null }>;
    }>;
  };
  exceptions: {
    belowTarget: Array<{
      productId: number;
      skuCode: string;
      productName: string;
      brandName: string;
      target: number;
      actual: number;
      variance: number;
      achievementPct: number | null;
    }>;
    zeroActual: Array<{
      productId: number;
      skuCode: string;
      productName: string;
      brandName: string;
      target: number;
      actual: number;
      variance: number;
    }>;
    zeroTarget: Array<{
      productId: number;
      skuCode: string;
      productName: string;
      brandName: string;
      target: number;
      actual: number;
    }>;
  };
  details: Array<{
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
    achievementPct: number | null;
    variance: number;
  }>;
}

export interface SalesDashboardData {
  kpis: {
    totalForecast: number;
    totalActual: number;
    achievementPct: number | null;
    varianceQty: number;
    totalSkuSold: number;
  };
  monthlyTrend: Array<{
    month: string;
    label: string;
    forecast: number;
    actual: number;
    achievementPct: number | null;
    variance: number;
  }>;
  salesCategories: Array<{
    id: number;
    code: string;
    name: string;
    colorHex: string;
  }>;
  byProduct: Array<{
    productId: number;
    skuCode: string;
    productName: string;
    brandName: string;
    categoryName: string;
    unitCode: string;
    forecast: number;
    actual: number;
    achievementPct: number | null;
    variance: number;
    [categoryKey: string]: string | number | null;
  }>;
  byCategory: Array<{
    salesCategoryId: number;
    code: string;
    name: string;
    colorHex: string;
    forecast: number;
    actual: number;
    sharePct: number;
    achievementPct: number | null;
    variance: number;
  }>;
  details: Array<{
    key: string;
    date: string;
    month: string;
    productId: number;
    skuCode: string;
    productName: string;
    brandName: string;
    categoryName: string;
    salesCategoryId?: number;
    salesCategoryName?: string;
    unitCode: string;
    forecast: number;
    actual: number;
    achievementPct: number | null;
    variance: number;
  }>;
}

export interface StockWarehouseSeries {
  id: number;
  code: string;
  name: string;
  key: string;
  defaultColor: string;
}

export interface StockDashboardData {
  kpis: {
    totalStock: number;
    totalSku: number;
    totalWarehouses: number;
    availabilityPct: number;
    lowStockCount: number;
  };
  warehouses: StockWarehouseSeries[];
  stackedByProduct: Array<{
    productId: number;
    skuCode: string;
    productName: string;
    brandName: string;
    categoryName: string;
    unitCode: string;
    totalStock: number;
    minStockThreshold: number;
    isLowStock: boolean;
    [warehouseKey: string]: string | number | boolean;
  }>;
  byProduct: Array<{
    productId: number;
    skuCode: string;
    productName: string;
    brandName: string;
    categoryName: string;
    unitCode: string;
    warehouseName: string;
    warehouseId: number;
    periodDate: string;
    stockQty: number;
    minStockThreshold: number;
    isLowStock: boolean;
  }>;
  movements: Array<{
    id: number;
    skuCode: string;
    productName: string;
    warehouseName: string;
    periodDate: string;
    movementType: string;
    qtyBefore: number;
    qtyAfter: number;
    deltaQty: number;
    reason: string;
    performedByEmail: string;
    createdAt: string;
  }>;
}

export interface AuditLogEntry {
  id: number;
  userId: number | null;
  userEmail: string;
  userRole: string;
  action: string;
  entityType: string;
  entityId: string;
  beforeData: unknown;
  afterData: unknown;
  ipAddress: string;
  createdAt: string;
}

export interface UserManagementItem {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  roleId: number;
  roleCode: RoleCode;
  roleName: string;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export const ROLE_LABELS: Record<RoleCode, string> = {
  admin: 'Administrator',
  ppic: 'PPIC',
  production: 'Production',
  sales: 'Sales',
  management: 'Management',
};

export const ROLE_DEFAULT_TAB: Record<RoleCode, string> = {
  admin: 'production',
  ppic: 'production',
  production: 'production',
  sales: 'sales',
  management: 'production',
};

export function canAccessNav(role: RoleCode, nav: string): boolean {
  switch (nav) {
    case 'production':
      return ['admin', 'ppic', 'production', 'management'].includes(role);
    case 'sales':
      return ['admin', 'sales', 'management'].includes(role);
    case 'stock':
      return ['admin', 'ppic', 'production', 'management'].includes(role);
    case 'input':
      return ['admin', 'ppic', 'production', 'sales'].includes(role);
    case 'master':
      return ['admin', 'ppic', 'production', 'sales', 'management'].includes(role);
    case 'users':
      return role === 'admin';
    case 'audit':
      return role === 'admin';
    case 'settings':
      return role === 'admin';
    default:
      return false;
  }
}

export function formatNumber(val: number | null | undefined, maxDecimals = 0): string {
  if (val === null || val === undefined || Number.isNaN(val)) return '—';
  return new Intl.NumberFormat('id-ID', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDecimals,
  }).format(val);
}

export function formatCompactNumber(val: number): string {
  if (Math.abs(val) >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`;
  if (Math.abs(val) >= 1_000) return `${(val / 1_000).toFixed(1)}K`;
  return String(Math.round(val));
}

export function formatPercent(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(val)) return 'N/A';
  return `${val.toFixed(1)}%`;
}

export function formatSigned(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(val)) return '—';
  const formatted = formatNumber(Math.abs(val));
  if (val > 0) return `+${formatted}`;
  if (val < 0) return `-${formatted}`;
  return '0';
}

export function getAchievementColor(
  pct: number | null,
  settings: GlobalChartSettings,
): string {
  if (pct === null) return '#64748b';
  if (pct >= settings.achievementHighThreshold) return settings.achievementHighColor;
  if (pct >= settings.achievementMidThreshold) return settings.achievementMidColor;
  return settings.achievementLowColor;
}
