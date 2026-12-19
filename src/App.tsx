import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@clerk/react';
import {
  Boxes,
  Database,
  Factory,
  FilePlus2,
  History,
  LogOut,
  Menu,
  Settings,
  ShoppingCart,
  Users,
  X,
} from 'lucide-react';
import { authFetch, setAuthTokenGetter } from './lib/auth.ts';
import { ThemeSwitcher } from './lib/theme.tsx';
import {
  exportToCsv,
  exportToExcel,
  exportToPdf,
  type ExportFormat,
} from './lib/exportUtils.ts';
import type {
  AllMasterData,
  AuthUserProfile,
  ChartId,
  ChartStyleConfig,
  DashboardSettingsMap,
  ProductionDashboardData,
  SalesDashboardData,
  StockDashboardData,
} from './shared/types.ts';
import {
  DEFAULT_CHART_CONFIGS,
  DEFAULT_DASHBOARD_SETTINGS,
  ROLE_DEFAULT_TAB,
  ROLE_LABELS,
  canAccessNav,
  formatNumber,
  formatPercent,
  formatSigned,
} from './shared/types.ts';
import {
  ChartStyleDrawer,
  getDefaultChartConfig,
  type StudioDrawerTarget,
} from './components/charts/StudioChart.tsx';
import type { DashboardFilterState } from './components/HierarchicalFilterBar.tsx';
import { DpeLogo, FullScreenLoader, ToastBanner } from './components/ui/Primitives.tsx';
import { LoginView } from './components/views/LoginView.tsx';
import { ProductionDashboard } from './components/views/ProductionDashboard.tsx';
import { SalesDashboard } from './components/views/SalesDashboard.tsx';
import { StockDashboard } from './components/views/StockDashboard.tsx';
import { InputDataView } from './components/views/InputDataView.tsx';
import { MasterDataView } from './components/views/MasterDataView.tsx';
import { UsersView } from './components/views/UsersView.tsx';
import { AuditLogView } from './components/views/AuditLogView.tsx';
import { SettingsView } from './components/views/SettingsView.tsx';

type NavKey =
  | 'production'
  | 'sales'
  | 'stock'
  | 'input'
  | 'master'
  | 'users'
  | 'audit'
  | 'settings';

const NAV_ITEMS: Array<{ key: NavKey; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { key: 'production', label: 'Production', icon: Factory },
  { key: 'sales', label: 'Sales', icon: ShoppingCart },
  { key: 'stock', label: 'Stock', icon: Boxes },
  { key: 'input', label: 'Input Data', icon: FilePlus2 },
  { key: 'master', label: 'Master Data', icon: Database },
  { key: 'users', label: 'Users', icon: Users },
  { key: 'audit', label: 'Audit Log', icon: History },
  { key: 'settings', label: 'Settings', icon: Settings },
];

const INITIAL_PROD_FILTERS: DashboardFilterState = {
  dateFrom: '2026-11-01',
  dateTo: '2026-12-31',
  brandId: '',
  categoryId: '',
  skuIds: [],
  warehouseIds: [],
  grouping: 'weekly',
};

const INITIAL_SALES_FILTERS: DashboardFilterState = {
  dateFrom: '2026-09-01',
  dateTo: '2026-12-31',
  brandId: '',
  categoryId: '',
  skuIds: [],
  warehouseIds: [],
  grouping: 'monthly',
};

const INITIAL_STOCK_FILTERS: DashboardFilterState = {
  dateFrom: '2026-12-01',
  dateTo: '2026-12-31',
  brandId: '',
  categoryId: '',
  skuIds: [],
  warehouseIds: [],
  grouping: 'daily',
};

const EMPTY_MASTER: AllMasterData = {
  brands: [],
  categories: [],
  units: [],
  warehouses: [],
  salesCategories: [],
  products: [],
};

function filtersToParams(filters: DashboardFilterState): string {
  const p = new URLSearchParams();
  if (filters.dateFrom) p.set('dateFrom', filters.dateFrom);
  if (filters.dateTo) p.set('dateTo', filters.dateTo);
  if (filters.brandId) p.set('brandId', filters.brandId);
  if (filters.categoryId) p.set('categoryId', filters.categoryId);
  if (filters.skuIds.length > 0) p.set('skuIds', filters.skuIds.join(','));
  if (filters.warehouseIds.length > 0) p.set('warehouseIds', filters.warehouseIds.join(','));
  if (filters.grouping) p.set('grouping', filters.grouping);
  return p.toString();
}

export default function App() {
  const { isLoaded: authReady, isSignedIn, getToken, signOut } = useAuth();
  const [appUser, setAppUser] = useState<AuthUserProfile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const bootstrappedRef = useRef(false);

  const [activeNav, setActiveNav] = useState<NavKey>('production');
  const [inputInitialTab, setInputInitialTab] = useState<
    'prod_target' | 'prod_actual' | 'sales_forecast' | 'sales_actual' | 'stock' | undefined
  >(undefined);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [master, setMaster] = useState<AllMasterData>(EMPTY_MASTER);
  const [settings, setSettings] = useState<DashboardSettingsMap>(DEFAULT_DASHBOARD_SETTINGS);
  const [chartConfigs, setChartConfigs] =
    useState<Record<ChartId, ChartStyleConfig>>(DEFAULT_CHART_CONFIGS);
  const [drawerTarget, setDrawerTarget] = useState<StudioDrawerTarget | null>(null);
  const [chartSaving, setChartSaving] = useState(false);

  const [prodFilters, setProdFilters] = useState<DashboardFilterState>(INITIAL_PROD_FILTERS);
  const [salesFilters, setSalesFilters] = useState<DashboardFilterState>(INITIAL_SALES_FILTERS);
  const [stockFilters, setStockFilters] = useState<DashboardFilterState>(INITIAL_STOCK_FILTERS);

  const [prodData, setProdData] = useState<ProductionDashboardData | null>(null);
  const [salesData, setSalesData] = useState<SalesDashboardData | null>(null);
  const [stockData, setStockData] = useState<StockDashboardData | null>(null);
  const [dashLoading, setDashLoading] = useState(false);
  const [dashError, setDashError] = useState<string | null>(null);

  const [toast, setToast] = useState<{
    type: 'success' | 'error' | 'info';
    message: string;
  } | null>(null);

  const notify = useCallback((type: 'success' | 'error' | 'info', message: string) => {
    setToast({ type, message });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  // Bind Clerk token getter in memory so authFetch attaches a fresh Bearer token
  useEffect(() => {
    setAuthTokenGetter(() => getToken());
    return () => {
      setAuthTokenGetter(null);
    };
  }, [getToken]);

  // Clear local user profile when signed out
  useEffect(() => {
    if (authReady && !isSignedIn) {
      bootstrappedRef.current = false;
      setAppUser(null);
      setAuthError(null);
    }
  }, [authReady, isSignedIn]);

  // Load user profile, master data, and global settings after sign-in
  const loadBootstrap = useCallback(async () => {
    setProfileLoading(true);
    setAuthError(null);
    try {
      const meRes = await authFetch('/api/v1/auth/me');
      const meJson = (await meRes.json()) as { user?: AuthUserProfile; error?: string };
      if (!meRes.ok || !meJson.user) {
        setAuthError(meJson.error ?? 'Gagal memuat profil pengguna.');
        setAppUser(null);
        return;
      }
      setAppUser(meJson.user);
      const defaultTab = ROLE_DEFAULT_TAB[meJson.user.roleCode] as NavKey;
      setActiveNav((prev) => (canAccessNav(meJson.user!.roleCode, prev) ? prev : defaultTab));

      const [masterRes, settingsRes] = await Promise.all([
        authFetch('/api/v1/master/all'),
        authFetch('/api/v1/settings/dashboard'),
      ]);
      if (masterRes.ok) {
        setMaster((await masterRes.json()) as AllMasterData);
      }
      if (settingsRes.ok) {
        const sJson = (await settingsRes.json()) as { settings: DashboardSettingsMap };
        setSettings(sJson.settings);
        if (sJson.settings.charts) {
          setChartConfigs({
            ...DEFAULT_CHART_CONFIGS,
            ...sJson.settings.charts,
          });
        }
      }
    } catch (err) {
      console.error('Bootstrap error:', err);
      setAuthError('Gagal terhubung ke server DPE Food.');
    } finally {
      setProfileLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authReady && isSignedIn && !bootstrappedRef.current) {
      bootstrappedRef.current = true;
      setAuthTokenGetter(() => getToken());
      void loadBootstrap();
    }
  }, [authReady, isSignedIn, getToken, loadBootstrap]);

  const refreshMaster = useCallback(async () => {
    try {
      const res = await authFetch('/api/v1/master/all');
      if (res.ok) setMaster((await res.json()) as AllMasterData);
    } catch (err) {
      console.error('Master refresh failed:', err);
    }
  }, []);

  const userRoleCode = appUser?.roleCode ?? null;

  const fetchProduction = useCallback(async () => {
    if (!userRoleCode || !canAccessNav(userRoleCode, 'production')) return;
    setDashLoading(true);
    setDashError(null);
    try {
      const res = await authFetch(
        `/api/v1/dashboards/production?${filtersToParams(prodFilters)}`,
      );
      const json = (await res.json()) as ProductionDashboardData & { error?: string };
      if (!res.ok) {
        setDashError(json.error ?? 'Gagal memuat Production Dashboard.');
        return;
      }
      setProdData(json);
    } catch (err) {
      console.error(err);
      setDashError('Terjadi kesalahan saat memuat Production Dashboard.');
    } finally {
      setDashLoading(false);
    }
  }, [userRoleCode, prodFilters]);

  const fetchSales = useCallback(async () => {
    if (!userRoleCode || !canAccessNav(userRoleCode, 'sales')) return;
    setDashLoading(true);
    setDashError(null);
    try {
      const res = await authFetch(`/api/v1/dashboards/sales?${filtersToParams(salesFilters)}`);
      const json = (await res.json()) as SalesDashboardData & { error?: string };
      if (!res.ok) {
        setDashError(json.error ?? 'Gagal memuat Sales Dashboard.');
        return;
      }
      setSalesData(json);
    } catch (err) {
      console.error(err);
      setDashError('Terjadi kesalahan saat memuat Sales Dashboard.');
    } finally {
      setDashLoading(false);
    }
  }, [userRoleCode, salesFilters]);

  const fetchStock = useCallback(async () => {
    if (!userRoleCode || !canAccessNav(userRoleCode, 'stock')) return;
    setDashLoading(true);
    setDashError(null);
    try {
      const res = await authFetch(`/api/v1/dashboards/stock?${filtersToParams(stockFilters)}`);
      const json = (await res.json()) as StockDashboardData & { error?: string };
      if (!res.ok) {
        setDashError(json.error ?? 'Gagal memuat Stock Dashboard.');
        return;
      }
      setStockData(json);
    } catch (err) {
      console.error(err);
      setDashError('Terjadi kesalahan saat memuat Stock Dashboard.');
    } finally {
      setDashLoading(false);
    }
  }, [userRoleCode, stockFilters]);

  useEffect(() => {
    if (!userRoleCode) return;
    if (activeNav === 'production') void fetchProduction();
    if (activeNav === 'sales') void fetchSales();
    if (activeNav === 'stock') void fetchStock();
  }, [userRoleCode, activeNav, fetchProduction, fetchSales, fetchStock]);

  const handleExport = (mod: 'production' | 'sales' | 'stock', format: ExportFormat) => {
    try {
      if (mod === 'production') {
        if (!prodData) {
          notify('error', 'Data produksi belum tersedia untuk diekspor.');
          return;
        }
        const headers = ['Tanggal', 'Minggu', 'Bulan', 'Nama Barang', 'Brand', 'Category', 'Target', 'Aktual', 'Achievement (%)', 'Variance'];
        const rows = prodData.details.map((r) => [
          r.date,
          `W${r.weekNumber}`,
          `B${r.monthNumber}`,
          r.productName,
          r.brandName,
          r.categoryName,
          r.target,
          r.actual,
          r.achievementPct !== null ? Number(r.achievementPct.toFixed(1)) : 'N/A',
          r.variance,
        ]);
        const base = `dpe-food-production-${prodFilters.dateFrom}-sd-${prodFilters.dateTo}`;
        if (format === 'csv') exportToCsv(base, headers, rows);
        else if (format === 'xlsx') exportToExcel(base, 'Production Report', headers, rows);
        else {
          exportToPdf(
            base,
            'Laporan Production Dashboard',
            `Periode ${prodFilters.dateFrom} s/d ${prodFilters.dateTo}`,
            [
              { label: 'Total Target', value: formatNumber(prodData.kpis.totalTarget) },
              { label: 'Total Aktual', value: formatNumber(prodData.kpis.totalActual) },
              { label: 'Achievement', value: formatPercent(prodData.kpis.achievementPct) },
              { label: 'Variance', value: formatSigned(prodData.kpis.varianceQty) },
              {
                label: 'SKU Tercapai',
                value: `${prodData.kpis.skuAchievedCount}/${prodData.kpis.totalActiveSkuWithTarget}`,
              },
            ],
            headers,
            rows,
          );
        }
      } else if (mod === 'sales') {
        if (!salesData) {
          notify('error', 'Data penjualan belum tersedia untuk diekspor.');
          return;
        }
        const headers = ['Bulan', 'Nama Barang', 'Brand', 'Category', 'Forecast', 'Actual Sales', 'Achievement (%)', 'Variance'];
        const rows = salesData.details.map((r) => [
          r.month.slice(0, 7),
          r.productName,
          r.brandName,
          r.categoryName,
          r.forecast,
          r.actual,
          r.achievementPct !== null ? Number(r.achievementPct.toFixed(1)) : 'N/A',
          r.variance,
        ]);
        const base = `dpe-food-sales-${salesFilters.dateFrom}-sd-${salesFilters.dateTo}`;
        if (format === 'csv') exportToCsv(base, headers, rows);
        else if (format === 'xlsx') exportToExcel(base, 'Sales Report', headers, rows);
        else {
          exportToPdf(
            base,
            'Laporan Sales Dashboard',
            `Periode ${salesFilters.dateFrom} s/d ${salesFilters.dateTo}`,
            [
              { label: 'Total Forecast', value: formatNumber(salesData.kpis.totalForecast) },
              { label: 'Total Actual', value: formatNumber(salesData.kpis.totalActual) },
              { label: 'Achievement', value: formatPercent(salesData.kpis.achievementPct) },
              { label: 'Variance', value: formatSigned(salesData.kpis.varianceQty) },
              { label: 'Total SKU Sold', value: formatNumber(salesData.kpis.totalSkuSold) },
            ],
            headers,
            rows,
          );
        }
      } else {
        if (!stockData) {
          notify('error', 'Data stok belum tersedia untuk diekspor.');
          return;
        }
        const headers = [
          'Nama Barang',
          'Brand',
          'Category',
          ...stockData.warehouses.map((w) => w.name),
          'Safety Stock',
          'Total Stok',
          'Unit',
          'Status Produk',
        ];
        const rows = stockData.stackedByProduct.map((r) => [
          r.productName,
          r.brandName,
          r.categoryName,
          ...stockData.warehouses.map((w) => Number(r[w.key] ?? 0)),
          r.minStockThreshold,
          r.totalStock,
          r.unitCode,
          r.isLowStock ? 'Di Bawah Safety' : 'Aman',
        ]);
        const base = `dpe-food-stock-${stockFilters.dateFrom}-sd-${stockFilters.dateTo}`;
        if (format === 'csv') exportToCsv(base, headers, rows);
        else if (format === 'xlsx') exportToExcel(base, 'Stock Report', headers, rows);
        else {
          const totalSafety = stockData.stackedByProduct.reduce(
            (acc, row) => acc + Number(row.minStockThreshold ?? 0),
            0,
          );
          exportToPdf(
            base,
            'Laporan Stock Dashboard',
            `Periode ${stockFilters.dateFrom} s/d ${stockFilters.dateTo}`,
            [
              { label: 'Total Stock', value: formatNumber(stockData.kpis.totalStock) },
              { label: 'Safety Stock', value: formatNumber(totalSafety) },
              { label: 'Total SKU', value: formatNumber(stockData.kpis.totalSku) },
              { label: 'Warehouse', value: formatNumber(stockData.kpis.totalWarehouses) },
              { label: 'Di Bawah Safety', value: formatNumber(stockData.kpis.lowStockCount) },
            ],
            headers,
            rows,
          );
        }
      }
      notify('success', `Laporan ${mod} (${format.toUpperCase()}) berhasil diunduh.`);
    } catch (err) {
      console.error('Export failed:', err);
      notify('error', `Gagal mengekspor laporan ${format.toUpperCase()}.`);
    }
  };

  const handleSaveChartGlobal = async () => {
    setChartSaving(true);
    try {
      const res = await authFetch('/api/v1/settings/dashboard/charts', {
        method: 'PUT',
        body: JSON.stringify(chartConfigs),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        notify('error', json.error ?? 'Gagal menyimpan kostumisasi grafik.');
        return;
      }
      setSettings((prev) => ({ ...prev, charts: chartConfigs }));
      notify(
        'success',
        'Kostumisasi grafik disimpan global ke PostgreSQL tanpa mengubah tema aplikasi.',
      );
      setDrawerTarget(null);
    } catch (err) {
      console.error(err);
      notify('error', 'Terjadi kesalahan saat menyimpan kostumisasi grafik.');
    } finally {
      setChartSaving(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await authFetch('/api/v1/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    await signOut();
  };

  if (!authReady || (isSignedIn && !appUser && !authError)) {
    return <FullScreenLoader label="Menyiapkan ruang kerja DPE Food..." />;
  }

  if (isSignedIn && !appUser) {
    return (
      <LoginView
        errorMessage={authError}
        signedInError
        onRetry={() => void loadBootstrap()}
        onSignOut={() => void handleSignOut()}
      />
    );
  }

  if (!isSignedIn || !appUser) {
    return <LoginView errorMessage={authError} />;
  }

  const visibleNav = NAV_ITEMS.filter((item) => canAccessNav(appUser.roleCode, item.key));
  const currentTitle = NAV_ITEMS.find((i) => i.key === activeNav)?.label ?? 'Dashboard';

  return (
    <div className="flex min-h-screen bg-canvas text-ink-primary">
      {/* Mobile backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/55 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Left Sidebar (240px) */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-60 flex-col border-r border-border-subtle bg-surface transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-15 items-center justify-between border-b border-border-subtle px-5">
          <DpeLogo />
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="rounded p-1 text-ink-secondary hover:text-ink-primary lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  setActiveNav(item.key);
                  setMobileMenuOpen(false);
                }}
                className={`flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium whitespace-nowrap ${
                  active
                    ? 'bg-sky-500/15 text-sky-700 dark:text-sky-400'
                    : 'text-ink-secondary hover:bg-surface-hover hover:text-ink-primary'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-border-subtle p-4">
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-ink-primary">{appUser.fullName}</p>
            <p className="truncate text-[11px] text-ink-secondary">
              {ROLE_LABELS[appUser.roleCode]} · {appUser.email}
            </p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="mt-3 flex h-8 w-full items-center justify-center gap-2 rounded-md border border-border-subtle text-xs font-medium text-ink-secondary hover:bg-surface-hover hover:text-ink-primary"
          >
            <LogOut className="h-3.5 w-3.5" />
            Keluar
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Clean single-row top header */}
        <header className="sticky top-0 z-20 flex h-15 items-center justify-between gap-4 border-b border-border-subtle bg-canvas px-5">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded p-1.5 text-ink-secondary hover:bg-surface-hover lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm whitespace-nowrap truncate">
              <span className="text-ink-muted">DPE Food</span>
              <span className="text-border-strong">/</span>
              <h1 className="font-display font-semibold text-ink-primary">{currentTitle}</h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <ThemeSwitcher />
            <span className="hidden text-xs text-ink-secondary xl:inline whitespace-nowrap">
              {ROLE_LABELS[appUser.roleCode]}
            </span>
            {canAccessNav(appUser.roleCode, 'input') && activeNav !== 'input' && (
              <button
                type="button"
                onClick={() => {
                  setInputInitialTab(
                    activeNav === 'sales'
                      ? 'sales_actual'
                      : activeNav === 'stock'
                        ? 'stock'
                        : appUser.roleCode === 'ppic'
                          ? 'prod_target'
                          : 'prod_actual',
                  );
                  setActiveNav('input');
                }}
                className="rounded-md bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-500 whitespace-nowrap shrink-0"
              >
                Input Data
              </button>
            )}
          </div>
        </header>

        {/* Horizontal-wide content workspace */}
        <main className="mx-auto w-full max-w-[1600px] flex-1 p-5">
          {activeNav === 'production' && (
            <ProductionDashboard
              data={prodData}
              loading={dashLoading}
              error={dashError}
              master={master}
              settings={settings}
              chartConfigs={chartConfigs}
              onOpenCustomize={setDrawerTarget}
              filters={prodFilters}
              onFiltersChange={setProdFilters}
              onResetFilters={() => setProdFilters(INITIAL_PROD_FILTERS)}
              onExport={(fmt) => handleExport('production', fmt)}
              onNotify={notify}
              onGoToInput={
                canAccessNav(appUser.roleCode, 'input')
                  ? () => {
                      setInputInitialTab(
                        appUser.roleCode === 'ppic' ? 'prod_target' : 'prod_actual',
                      );
                      setActiveNav('input');
                    }
                  : undefined
              }
            />
          )}

          {activeNav === 'sales' && (
            <SalesDashboard
              data={salesData}
              loading={dashLoading}
              error={dashError}
              master={master}
              settings={settings}
              chartConfigs={chartConfigs}
              onOpenCustomize={setDrawerTarget}
              filters={salesFilters}
              onFiltersChange={setSalesFilters}
              onResetFilters={() => setSalesFilters(INITIAL_SALES_FILTERS)}
              onExport={(fmt) => handleExport('sales', fmt)}
              onNotify={notify}
              onGoToInput={
                canAccessNav(appUser.roleCode, 'input')
                  ? () => {
                      setInputInitialTab('sales_actual');
                      setActiveNav('input');
                    }
                  : undefined
              }
            />
          )}

          {activeNav === 'stock' && (
            <StockDashboard
              data={stockData}
              loading={dashLoading}
              error={dashError}
              master={master}
              settings={settings}
              chartConfigs={chartConfigs}
              onOpenCustomize={setDrawerTarget}
              filters={stockFilters}
              onFiltersChange={setStockFilters}
              onResetFilters={() => setStockFilters(INITIAL_STOCK_FILTERS)}
              onExport={(fmt) => handleExport('stock', fmt)}
              onNotify={notify}
              onGoToInput={
                ['admin', 'ppic'].includes(appUser.roleCode)
                  ? () => {
                      setInputInitialTab('stock');
                      setActiveNav('input');
                    }
                  : undefined
              }
            />
          )}

          {activeNav === 'input' && (
            <InputDataView
              master={master}
              roleCode={appUser.roleCode}
              initialTab={inputInitialTab}
              onNotify={notify}
              onSaved={() => {
                void fetchProduction();
                void fetchSales();
                void fetchStock();
              }}
            />
          )}

          {activeNav === 'master' && (
            <MasterDataView
              master={master}
              roleCode={appUser.roleCode}
              onNotify={notify}
              onChanged={() => {
                void refreshMaster();
                void fetchProduction();
                void fetchSales();
                void fetchStock();
              }}
            />
          )}

          {activeNav === 'users' && (
            <UsersView currentUserId={appUser.id} onNotify={notify} />
          )}

          {activeNav === 'audit' && <AuditLogView master={master} onNotify={notify} />}

          {activeNav === 'settings' && (
            <SettingsView
              settings={settings}
              onSaved={(next) => setSettings(next)}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      <ChartStyleDrawer
        target={drawerTarget}
        config={drawerTarget ? chartConfigs[drawerTarget.chartId] : null}
        isAdmin={appUser.roleCode === 'admin'}
        saving={chartSaving}
        onChange={(nextCfg) => {
          if (!drawerTarget) return;
          setChartConfigs((prev) => ({
            ...prev,
            [drawerTarget.chartId]: nextCfg,
          }));
        }}
        onReset={() => {
          if (!drawerTarget) return;
          setChartConfigs((prev) => ({
            ...prev,
            [drawerTarget.chartId]: getDefaultChartConfig(drawerTarget.chartId),
          }));
        }}
        onSaveGlobal={handleSaveChartGlobal}
        onClose={() => setDrawerTarget(null)}
      />

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
