import React, { useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import type {
  AllMasterData,
  ChartId,
  ChartStyleConfig,
  DashboardSettingsMap,
  SalesDashboardData,
} from '../../shared/types.ts';
import {
  formatNumber,
  formatPercent,
  formatSigned,
  getAchievementColor,
} from '../../shared/types.ts';
import type { ExportFormat } from '../../lib/exportUtils.ts';
import {
  HierarchicalFilterBar,
  type DashboardFilterState,
} from '../HierarchicalFilterBar.tsx';
import {
  CustomizeChartButton,
  DownloadChartButton,
  StudioChart,
  type SeriesDescriptor,
  type StudioDrawerTarget,
} from '../charts/StudioChart.tsx';
import { EmptyState, KpiRow, Panel, TableSkeleton } from '../ui/Primitives.tsx';

const SALES_TREND_SERIES: SeriesDescriptor[] = [
  { key: 'actual', label: 'Actual Sales', defaultColor: '#22c55e', role: 'bar' },
  { key: 'forecast', label: 'Forecast', defaultColor: '#f59e0b', role: 'line' },
];

const SALES_CATEGORY_SERIES: SeriesDescriptor[] = [
  { key: 'actual', label: 'Actual Sales', defaultColor: '#38bdf8' },
];

export function SalesDashboard({
  data,
  loading,
  error,
  master,
  settings,
  chartConfigs,
  onOpenCustomize,
  filters,
  onFiltersChange,
  onResetFilters,
  onExport,
  onNotify,
  onGoToInput,
}: {
  data: SalesDashboardData | null;
  loading: boolean;
  error: string | null;
  master: AllMasterData;
  settings: DashboardSettingsMap;
  chartConfigs: Record<ChartId, ChartStyleConfig>;
  onOpenCustomize: (target: StudioDrawerTarget) => void;
  filters: DashboardFilterState;
  onFiltersChange: (next: DashboardFilterState) => void;
  onResetFilters: () => void;
  onExport: (format: ExportFormat) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
  onGoToInput?: () => void;
}) {
  const [search, setSearch] = useState('');
  const trendRef = useRef<HTMLDivElement>(null);
  const categoryRef = useRef<HTMLDivElement>(null);
  const byProductRef = useRef<HTMLDivElement>(null);

  const g = settings.global;
  const rowPad = g.tableDensity === 'compact' ? 'py-2' : 'py-3';

  const filteredDetails = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    if (!q) return data.details;
    return data.details.filter(
      (r) =>
        r.skuCode.toLowerCase().includes(q) ||
        r.productName.toLowerCase().includes(q) ||
        r.brandName.toLowerCase().includes(q) ||
        r.categoryName.toLowerCase().includes(q),
    );
  }, [data, search]);

  const categoryCellColors = useMemo(
    () =>
      (data?.byCategory ?? []).map(
        (c) => chartConfigs.sales_by_category.seriesColors[c.code] || c.colorHex,
      ),
    [data?.byCategory, chartConfigs.sales_by_category.seriesColors],
  );

  const salesCategories = data?.salesCategories;
  const skuStackedSeries = useMemo<SeriesDescriptor[]>(() => {
    if (!salesCategories) return [];
    const cats = salesCategories.map((sc) => ({
      key: `cat_${sc.code}`,
      label: sc.name,
      defaultColor: sc.colorHex,
      role: 'bar' as const,
    }));
    return [
      ...cats,
      { key: 'forecast', label: 'Forecast', defaultColor: '#f59e0b', role: 'line' as const },
    ];
  }, [salesCategories]);

  const notifyPng = (ok: boolean, label: string) => {
    onNotify(ok ? 'success' : 'error', ok ? `Gambar "${label}" berhasil diunduh.` : 'Gagal mengunduh gambar grafik.');
  };

  return (
    <div className="space-y-5">
      <HierarchicalFilterBar
        master={master}
        filters={filters}
        onChange={onFiltersChange}
        onReset={onResetFilters}
        onExport={onExport}
      />

      {error && (
        <div className="rounded-lg border border-red-500/40 bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-950/50 dark:text-red-200">
          {error}
        </div>
      )}

      {loading && !data ? (
        <Panel title="Memuat Data Penjualan">
          <TableSkeleton rows={8} />
        </Panel>
      ) : !data ? null : (
        <>
          <KpiRow
            items={[
              {
                label: 'Total Forecast',
                value: formatNumber(data.kpis.totalForecast),
                sublabel: 'Rencana penjualan bulanan',
              },
              {
                label: 'Total Actual Sales',
                value: formatNumber(data.kpis.totalActual),
                sublabel: 'Realisasi terjual',
              },
              {
                label: 'Sales Achievement',
                value: formatPercent(data.kpis.achievementPct),
                sublabel: 'Actual / Forecast × 100%',
                accentColor: getAchievementColor(data.kpis.achievementPct, g),
              },
              {
                label: 'Sales Variance',
                value: formatSigned(data.kpis.varianceQty),
                sublabel: 'Actual − Forecast',
                accentColor:
                  data.kpis.varianceQty >= 0 ? g.variancePositiveColor : g.varianceNegativeColor,
              },
              {
                label: 'Total SKU Sold',
                value: formatNumber(data.kpis.totalSkuSold),
                sublabel: 'SKU aktif dengan penjualan > 0',
              },
            ]}
          />

          {/* Row 1: Monthly Sales Trend + Sales by Category */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            <Panel
              title={chartConfigs.sales_trend.customTitle || 'Monthly Sales Trend'}
              subtitle={chartConfigs.sales_trend.customSubtitle?.trim() || undefined}
              className="xl:col-span-7"
              action={
                <>
                  <DownloadChartButton
                    targetRef={trendRef}
                    title={chartConfigs.sales_trend.customTitle || 'Monthly Sales Trend'}
                    filename="dpe-food-monthly-sales-trend"
                    onDone={(ok) => notifyPng(ok, chartConfigs.sales_trend.customTitle || 'Monthly Sales Trend')}
                  />
                  <CustomizeChartButton
                    onClick={() =>
                      onOpenCustomize({
                        chartId: 'sales_trend',
                        title: 'Monthly Sales Trend',
                        series: SALES_TREND_SERIES,
                        allowedTypes: [
                          'composed',
                          'composed_stepped',
                          'bar',
                          'stacked_bar',
                          'line',
                          'stepped',
                          'area',
                          'stepped_area',
                        ],
                      })
                    }
                  />
                </>
              }
            >
              {data.monthlyTrend.length === 0 ? (
                <EmptyState
                  title="Belum ada data penjualan"
                  description="Tambahkan forecast bulanan atau transaksi penjualan untuk menampilkan tren."
                  actionLabel={onGoToInput ? 'Input Data Sales' : undefined}
                  onAction={onGoToInput}
                />
              ) : (
                <div ref={trendRef}>
                  <StudioChart
                    data={data.monthlyTrend as Array<Record<string, unknown>>}
                    xKey="label"
                    series={SALES_TREND_SERIES}
                    config={chartConfigs.sales_trend}
                    height={295}
                  />
                </div>
              )}
            </Panel>

            {settings.sales.showCategoryBreakdown && (
              <Panel
                title={chartConfigs.sales_by_category.customTitle || 'Sales by Category'}
                subtitle={chartConfigs.sales_by_category.customSubtitle?.trim() || undefined}
                className="xl:col-span-5"
                action={
                  <>
                    <DownloadChartButton
                      targetRef={categoryRef}
                      title={chartConfigs.sales_by_category.customTitle || 'Sales by Category'}
                      filename="dpe-food-sales-by-category"
                      onDone={(ok) =>
                        notifyPng(ok, chartConfigs.sales_by_category.customTitle || 'Sales by Category')
                      }
                    />
                    <CustomizeChartButton
                      onClick={() =>
                        onOpenCustomize({
                          chartId: 'sales_by_category',
                          title: 'Sales by Category',
                          series: SALES_CATEGORY_SERIES,
                          allowedTypes: ['horizontal_bar', 'bar', 'line', 'stepped', 'area'],
                        })
                      }
                    />
                  </>
                }
              >
                <div ref={categoryRef}>
                  <StudioChart
                    data={data.byCategory as Array<Record<string, unknown>>}
                    xKey="name"
                    series={SALES_CATEGORY_SERIES}
                    config={chartConfigs.sales_by_category}
                    height={190}
                    barCellColors={categoryCellColors}
                  />
                </div>

                <div className="mt-3 divide-y divide-border-subtle/60 border-t border-border-subtle pt-2 text-xs">
                  {data.byCategory.map((c) => (
                    <div key={c.salesCategoryId} className="flex items-center justify-between py-2">
                      <div className="flex items-center gap-2">
                        <span
                          className="inline-block h-2.5 w-2.5 rounded-xs"
                          style={{
                            backgroundColor:
                              chartConfigs.sales_by_category.seriesColors[c.code] || c.colorHex,
                          }}
                        />
                        <span className="text-ink-primary">{c.name}</span>
                      </div>
                      <div className="flex items-center gap-4 font-mono tabular-nums">
                        <span className="text-ink-secondary">{c.sharePct.toFixed(1)}%</span>
                        <span className="text-ink-primary">{formatNumber(c.actual)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </Panel>
            )}
          </div>

          {/* Row 2: Sales by Product / SKU — Stacked Bar + Forecast Line/Stepped */}
          <Panel
            title={
              chartConfigs.sales_by_product.customTitle ||
              'Sales by Product / SKU (Agregasi per Kategori Penjualan)'
            }
            subtitle={chartConfigs.sales_by_product.customSubtitle?.trim() || undefined}
            action={
              <>
                <DownloadChartButton
                  targetRef={byProductRef}
                  title={chartConfigs.sales_by_product.customTitle || 'Sales by Product / SKU'}
                  filename="dpe-food-sales-by-sku"
                  onDone={(ok) =>
                    notifyPng(ok, chartConfigs.sales_by_product.customTitle || 'Sales by Product / SKU')
                  }
                />
                <CustomizeChartButton
                  onClick={() =>
                    onOpenCustomize({
                      chartId: 'sales_by_product',
                      title: 'Sales by Product / SKU',
                      series: skuStackedSeries,
                      allowedTypes: [
                        'composed',
                        'composed_stepped',
                        'stacked_bar',
                        'bar',
                        'line',
                        'stepped',
                        'area',
                        'stepped_area',
                      ],
                    })
                  }
                />
              </>
            }
          >
            {data.byProduct.length === 0 ? (
              <EmptyState
                title="Belum ada agregasi SKU"
                description="Sesuaikan filter tanggal atau brand untuk melihat distribusi kategori penjualan per SKU."
              />
            ) : (
              <div ref={byProductRef}>
                <StudioChart
                  data={data.byProduct as Array<Record<string, unknown>>}
                  xKey="productName"
                  series={skuStackedSeries}
                  config={chartConfigs.sales_by_product}
                  height={340}
                  composeStackBars
                />
              </div>
            )}
          </Panel>

          {/* Row 3: Sales Detail Table */}
          {settings.sales.showPerformanceTable && (
            <Panel
              title="Sales Detail Table"
              subtitle={`${filteredDetails.length} baris rekap per SKU per bulan`}
              action={
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-ink-muted" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Cari nama barang, brand..."
                    className="h-8 w-56 rounded-md border border-border-subtle bg-canvas pl-8 pr-2.5 text-xs text-ink-primary focus:border-sky-500 focus:outline-none"
                  />
                </div>
              }
            >
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-border-subtle text-ink-secondary">
                      <th className="py-2 pr-3 font-medium">Bulan</th>
                      <th className="py-2 pr-3 font-medium">Nama Barang</th>
                      <th className="py-2 pr-3 font-medium">Brand · Category</th>
                      <th className="py-2 pr-3 text-right font-medium">Forecast</th>
                      <th className="py-2 pr-3 text-right font-medium">Actual Sales</th>
                      <th className="py-2 pr-3 text-right font-medium">Achievement</th>
                      {g.showVarianceColumn && (
                        <th className="py-2 text-right font-medium">Variance</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle/50">
                    {filteredDetails.slice(0, 120).map((r) => (
                      <tr key={r.key} className="hover:bg-surface-hover/60">
                        <td className={`${rowPad} pr-3 font-mono tabular-nums text-ink-secondary whitespace-nowrap`}>
                          {r.month.slice(0, 7)}
                        </td>
                        <td className={`${rowPad} pr-3 font-medium text-ink-primary whitespace-nowrap`}>
                          {r.productName}
                        </td>
                        <td className={`${rowPad} pr-3 text-ink-secondary whitespace-nowrap`}>
                          {r.brandName} · {r.categoryName}
                        </td>
                        <td className={`${rowPad} pr-3 text-right font-mono tabular-nums text-ink-secondary`}>
                          {formatNumber(r.forecast)}
                        </td>
                        <td className={`${rowPad} pr-3 text-right font-mono tabular-nums text-ink-primary`}>
                          {formatNumber(r.actual)}
                        </td>
                        <td
                          className={`${rowPad} pr-3 text-right font-mono font-medium tabular-nums`}
                          style={{ color: getAchievementColor(r.achievementPct, g) }}
                        >
                          {formatPercent(r.achievementPct)}
                        </td>
                        {g.showVarianceColumn && (
                          <td
                            className={`${rowPad} text-right font-mono tabular-nums`}
                            style={{
                              color:
                                r.variance >= 0
                                  ? g.variancePositiveColor
                                  : g.varianceNegativeColor,
                            }}
                          >
                            {formatSigned(r.variance)}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          )}
        </>
      )}
    </div>
  );
}
