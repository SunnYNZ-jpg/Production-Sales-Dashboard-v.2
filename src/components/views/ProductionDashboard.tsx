import React, { useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import type {
  AllMasterData,
  ChartId,
  ChartStyleConfig,
  DashboardSettingsMap,
  ProductionDashboardData,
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

const PROD_TREND_SERIES: SeriesDescriptor[] = [
  { key: 'actual', label: 'Aktual', defaultColor: '#22c55e', role: 'bar' },
  { key: 'target', label: 'Target', defaultColor: '#60a5fa', role: 'line' },
];

const PROD_ACH_SERIES: SeriesDescriptor[] = [
  { key: 'pct', label: 'Achievement (%)', defaultColor: '#38bdf8' },
];

export function ProductionDashboard({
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
  data: ProductionDashboardData | null;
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
  const [exceptionTab, setExceptionTab] = useState<'below' | 'zeroActual' | 'zeroTarget'>('below');
  const [search, setSearch] = useState('');

  const trendRef = useRef<HTMLDivElement>(null);
  const byProductRef = useRef<HTMLDivElement>(null);
  const achRef = useRef<HTMLDivElement>(null);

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

  const achData = useMemo(
    () =>
      (data?.byProduct ?? []).map((p) => ({
        skuCode: p.skuCode,
        productName: p.productName,
        pct: p.achievementPct !== null ? Number(p.achievementPct.toFixed(1)) : 0,
      })),
    [data],
  );

  const achCellColors = useMemo(
    () => (data?.byProduct ?? []).map((p) => getAchievementColor(p.achievementPct, g)),
    [data, g],
  );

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
        showGroupingControl
      />

      {error && (
        <div className="rounded-lg border border-red-500/40 bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-950/50 dark:text-red-200">
          {error}
        </div>
      )}

      {loading && !data ? (
        <Panel title="Memuat Data Produksi">
          <TableSkeleton rows={8} />
        </Panel>
      ) : !data ? null : (
        <>
          <KpiRow
            items={[
              {
                label: 'Total Target',
                value: formatNumber(data.kpis.totalTarget),
                sublabel: 'Rencana periode terpilih',
              },
              {
                label: 'Total Aktual',
                value: formatNumber(data.kpis.totalActual),
                sublabel: 'Realisasi tercatat',
              },
              {
                label: 'Achievement',
                value: formatPercent(data.kpis.achievementPct),
                sublabel: 'Aktual / Target × 100%',
                accentColor: getAchievementColor(data.kpis.achievementPct, g),
              },
              {
                label: 'Variance Quantity',
                value: formatSigned(data.kpis.varianceQty),
                sublabel: 'Aktual − Target',
                accentColor:
                  data.kpis.varianceQty >= 0 ? g.variancePositiveColor : g.varianceNegativeColor,
              },
              {
                label: 'SKU Tercapai',
                value: `${data.kpis.skuAchievedCount} / ${data.kpis.totalActiveSkuWithTarget}`,
                sublabel: 'Target tercapai ≥ 100%',
              },
            ]}
          />

          {/* Row 1: 2-column charts with per-chart PNG download & Studio Customize */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            <Panel
              title={chartConfigs.prod_trend.customTitle || 'Production Trend'}
              subtitle={chartConfigs.prod_trend.customSubtitle?.trim() || undefined}
              action={
                <>
                  <DownloadChartButton
                    targetRef={trendRef}
                    title={chartConfigs.prod_trend.customTitle || 'Production Trend'}
                    filename="dpe-food-production-trend"
                    onDone={(ok) => notifyPng(ok, chartConfigs.prod_trend.customTitle || 'Production Trend')}
                  />
                  <CustomizeChartButton
                    onClick={() =>
                      onOpenCustomize({
                        chartId: 'prod_trend',
                        title: 'Production Trend',
                        series: PROD_TREND_SERIES,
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
              {data.trend.length === 0 ? (
                <EmptyState
                  title="Belum ada data tren"
                  description="Sesuaikan rentang tanggal atau tambahkan target/aktual produksi."
                  actionLabel={onGoToInput ? 'Input Data Produksi' : undefined}
                  onAction={onGoToInput}
                />
              ) : (
                <div ref={trendRef}>
                  <StudioChart
                    data={data.trend as Array<Record<string, unknown>>}
                    xKey="label"
                    series={PROD_TREND_SERIES}
                    config={chartConfigs.prod_trend}
                    height={295}
                  />
                </div>
              )}
            </Panel>

            <Panel
              title={chartConfigs.prod_by_product.customTitle || 'Target vs Actual per Product'}
              subtitle={chartConfigs.prod_by_product.customSubtitle?.trim() || undefined}
              action={
                <>
                  <DownloadChartButton
                    targetRef={byProductRef}
                    title={chartConfigs.prod_by_product.customTitle || 'Target vs Actual per Product'}
                    filename="dpe-food-target-vs-actual-product"
                    onDone={(ok) =>
                      notifyPng(ok, chartConfigs.prod_by_product.customTitle || 'Target vs Actual per Product')
                    }
                  />
                  <CustomizeChartButton
                    onClick={() =>
                      onOpenCustomize({
                        chartId: 'prod_by_product',
                        title: 'Target vs Actual per Product',
                        series: PROD_TREND_SERIES,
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
              {data.byProduct.length === 0 ? (
                <EmptyState
                  title="Belum ada performa SKU"
                  description="Data produk akan tampil setelah filter mencakup transaksi produksi."
                />
              ) : (
                <div ref={byProductRef}>
                  <StudioChart
                    data={data.byProduct as Array<Record<string, unknown>>}
                    xKey="productName"
                    series={PROD_TREND_SERIES}
                    config={chartConfigs.prod_by_product}
                    height={305}
                  />
                </div>
              )}
            </Panel>
          </div>

          {/* Row 2: Achievement per Product + Exceptions */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            <Panel
              title={chartConfigs.prod_achievement.customTitle || 'Achievement per Product'}
              subtitle={chartConfigs.prod_achievement.customSubtitle?.trim() || undefined}
              className="xl:col-span-7"
              action={
                <>
                  <DownloadChartButton
                    targetRef={achRef}
                    title={chartConfigs.prod_achievement.customTitle || 'Achievement per Product'}
                    filename="dpe-food-achievement-per-product"
                    onDone={(ok) =>
                      notifyPng(ok, chartConfigs.prod_achievement.customTitle || 'Achievement per Product')
                    }
                  />
                  <CustomizeChartButton
                    onClick={() =>
                      onOpenCustomize({
                        chartId: 'prod_achievement',
                        title: 'Achievement per Product',
                        series: PROD_ACH_SERIES,
                        allowedTypes: ['bar', 'horizontal_bar', 'line', 'stepped', 'area', 'stepped_area'],
                      })
                    }
                  />
                </>
              }
            >
              <div ref={achRef}>
                <StudioChart
                  data={achData as Array<Record<string, unknown>>}
                  xKey="productName"
                  series={PROD_ACH_SERIES}
                  config={chartConfigs.prod_achievement}
                  height={285}
                  yUnit="%"
                  barCellColors={achCellColors}
                />
              </div>
            </Panel>

            {settings.production.showExceptions && (
              <Panel
                title="Production Exceptions"
                subtitle="Pengecualian terpisah untuk tindak lanjut cepat"
                className="xl:col-span-5"
              >
                <div className="mb-3 flex items-center gap-1 rounded-md border border-border-subtle bg-canvas p-0.5">
                  {(
                    [
                      ['below', `Belum Tercapai (${data.exceptions.belowTarget.length})`],
                      ['zeroActual', `Aktual Nol (${data.exceptions.zeroActual.length})`],
                      ['zeroTarget', `Target Nol (${data.exceptions.zeroTarget.length})`],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setExceptionTab(key)}
                      className={`flex-1 rounded px-2 py-1.5 text-[11px] font-medium whitespace-nowrap ${
                        exceptionTab === key
                          ? 'bg-surface text-ink-primary shadow-xs dark:bg-surface-elevated'
                          : 'text-ink-secondary hover:text-ink-primary'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="max-h-[218px] overflow-y-auto">
                  {exceptionTab === 'below' &&
                    (data.exceptions.belowTarget.length === 0 ? (
                      <p className="py-10 text-center text-xs text-ink-muted">
                        Tidak ada produk di bawah target.
                      </p>
                    ) : (
                      <table className="w-full text-left text-xs">
                        <thead className="sticky top-0 bg-surface text-ink-secondary">
                          <tr className="border-b border-border-subtle">
                            <th className="py-1.5 font-medium">Nama Barang</th>
                            <th className="py-1.5 text-right font-medium">Target</th>
                            <th className="py-1.5 text-right font-medium">Aktual</th>
                            <th className="py-1.5 text-right font-medium">Ach.</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border-subtle/60">
                          {data.exceptions.belowTarget.map((r) => (
                            <tr key={r.productId} className="hover:bg-surface-hover/60">
                              <td className="py-2 pr-2">
                                <span className="block max-w-[180px] truncate font-medium text-ink-primary">
                                  {r.productName}
                                </span>
                                <span className="block text-[11px] text-ink-secondary">
                                  {r.brandName}
                                </span>
                              </td>
                              <td className="py-2 text-right font-mono tabular-nums text-ink-secondary">
                                {formatNumber(r.target)}
                              </td>
                              <td className="py-2 text-right font-mono tabular-nums text-ink-primary">
                                {formatNumber(r.actual)}
                              </td>
                              <td
                                className="py-2 text-right font-mono font-medium tabular-nums"
                                style={{ color: getAchievementColor(r.achievementPct, g) }}
                              >
                                {formatPercent(r.achievementPct)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    ))}

                  {exceptionTab === 'zeroActual' &&
                    (data.exceptions.zeroActual.length === 0 ? (
                      <p className="py-10 text-center text-xs text-ink-muted">
                        Tidak ada produk dengan aktual nol.
                      </p>
                    ) : (
                      <table className="w-full text-left text-xs">
                        <thead className="sticky top-0 bg-surface text-ink-secondary">
                          <tr className="border-b border-border-subtle">
                            <th className="py-1.5 font-medium">Nama Barang</th>
                            <th className="py-1.5 text-right font-medium">Target</th>
                            <th className="py-1.5 text-right font-medium">Variance</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border-subtle/60">
                          {data.exceptions.zeroActual.map((r) => (
                            <tr key={r.productId} className="hover:bg-surface-hover/60">
                              <td className="py-2 pr-2">
                                <span className="block font-medium text-red-600 dark:text-red-400">
                                  {r.productName}
                                </span>
                                <span className="block text-[11px] text-ink-secondary">
                                  {r.brandName}
                                </span>
                              </td>
                              <td className="py-2 text-right font-mono tabular-nums text-ink-primary">
                                {formatNumber(r.target)}
                              </td>
                              <td className="py-2 text-right font-mono tabular-nums text-red-600 dark:text-red-400">
                                {formatSigned(r.variance)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    ))}

                  {exceptionTab === 'zeroTarget' &&
                    (data.exceptions.zeroTarget.length === 0 ? (
                      <p className="py-10 text-center text-xs text-ink-muted">
                        Tidak ada aktual produksi tanpa target.
                      </p>
                    ) : (
                      <table className="w-full text-left text-xs">
                        <thead className="sticky top-0 bg-surface text-ink-secondary">
                          <tr className="border-b border-border-subtle">
                            <th className="py-1.5 font-medium">Nama Barang</th>
                            <th className="py-1.5 text-right font-medium">Target</th>
                            <th className="py-1.5 text-right font-medium">Aktual Tanpa Target</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border-subtle/60">
                          {data.exceptions.zeroTarget.map((r) => (
                            <tr key={r.productId} className="hover:bg-surface-hover/60">
                              <td className="py-2 pr-2">
                                <span className="block font-medium text-amber-600 dark:text-amber-400">
                                  {r.productName}
                                </span>
                                <span className="block text-[11px] text-ink-secondary">
                                  {r.brandName}
                                </span>
                              </td>
                              <td className="py-2 text-right font-mono tabular-nums text-ink-muted">
                                0
                              </td>
                              <td className="py-2 text-right font-mono tabular-nums text-amber-600 dark:text-amber-300">
                                {formatNumber(r.actual)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    ))}
                </div>
              </Panel>
            )}
          </div>

          {/* Row 3: Heatmap */}
          {settings.production.showHeatmap && data.heatmap.periods.length > 0 && (
            <Panel
              title="Production Heatmap"
              subtitle="Pencapaian (%) berdasarkan SKU dan periode"
            >
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-border-subtle text-ink-secondary">
                      <th className="min-w-[200px] py-2 pr-3 text-left font-medium">Nama Barang</th>
                      {data.heatmap.periods.map((period) => (
                        <th
                          key={period}
                          className="min-w-[82px] px-2 py-2 text-center font-mono text-[11px] font-medium"
                        >
                          {period}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle/50">
                    {data.heatmap.rows.map((row) => (
                      <tr key={row.productId}>
                        <td className="py-1.5 pr-3 font-medium text-ink-primary whitespace-nowrap">
                          {row.productName}
                        </td>
                        {data.heatmap.periods.map((p) => {
                          const cell = row.values[p];
                          const pct = cell?.achievementPct ?? null;
                          const color = getAchievementColor(pct, g);
                          return (
                            <td key={p} className="p-1 text-center">
                              <div
                                className={`rounded py-1.5 font-mono text-[11px] font-medium tabular-nums ${
                                  pct === null ? 'bg-surface-hover text-ink-muted' : ''
                                }`}
                                style={
                                  pct === null
                                    ? undefined
                                    : {
                                        backgroundColor: `${color}22`,
                                        color,
                                      }
                                }
                                title={`Target: ${formatNumber(cell?.target ?? 0)} · Aktual: ${formatNumber(cell?.actual ?? 0)}`}
                              >
                                {pct === null ? '—' : `${pct.toFixed(0)}%`}
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          )}

          {/* Row 4: Detail Table (no Line/Shift) */}
          <Panel
            title="Production Detail Table"
            subtitle={`${filteredDetails.length} baris rincian produksi`}
            action={
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-ink-muted" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari SKU, brand, kategori..."
                  className="h-8 w-56 rounded-md border border-border-subtle bg-canvas pl-8 pr-2.5 text-xs text-ink-primary focus:border-sky-500 focus:outline-none"
                />
              </div>
            }
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border-subtle text-ink-secondary">
                    <th className="py-2 pr-3 font-medium">Tanggal</th>
                    <th className="py-2 pr-3 font-medium">Mgg / Bln</th>
                    <th className="py-2 pr-3 font-medium">Nama Barang</th>
                    <th className="py-2 pr-3 font-medium">Brand · Category</th>
                    <th className="py-2 pr-3 text-right font-medium">Target</th>
                    <th className="py-2 pr-3 text-right font-medium">Aktual</th>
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
                        {r.date}
                      </td>
                      <td className={`${rowPad} pr-3 font-mono tabular-nums text-ink-muted whitespace-nowrap`}>
                        W{r.weekNumber} · B{r.monthNumber}
                      </td>
                      <td className={`${rowPad} pr-3 font-medium text-ink-primary whitespace-nowrap`}>
                        {r.productName}
                      </td>
                      <td className={`${rowPad} pr-3 text-ink-secondary whitespace-nowrap`}>
                        {r.brandName} · {r.categoryName}
                      </td>
                      <td className={`${rowPad} pr-3 text-right font-mono tabular-nums text-ink-secondary`}>
                        {formatNumber(r.target)}
                      </td>
                      <td className={`${rowPad} pr-3 text-right font-mono tabular-nums text-ink-primary`}>
                        {formatNumber(r.actual)}
                      </td>
                      <td className={`${rowPad} pr-3 text-right font-mono font-medium tabular-nums whitespace-nowrap`}>
                        <span style={{ color: getAchievementColor(r.achievementPct, g) }}>
                          {formatPercent(r.achievementPct)}
                        </span>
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
              {filteredDetails.length === 0 && (
                <EmptyState
                  title="Tidak ada rincian cocok"
                  description="Ubah kata kunci pencarian atau filter periode."
                />
              )}
            </div>
          </Panel>
        </>
      )}
    </div>
  );
}
