import React, { useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import type {
  AllMasterData,
  ChartId,
  ChartStyleConfig,
  DashboardSettingsMap,
  StockDashboardData,
} from '../../shared/types.ts';
import { formatNumber, formatPercent, formatSigned } from '../../shared/types.ts';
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

export function StockDashboard({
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
  data: StockDashboardData | null;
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
  const [subView, setSubView] = useState<'detail' | 'history'>('detail');
  const stockChartRef = useRef<HTMLDivElement>(null);

  const rowPad = settings.global.tableDensity === 'compact' ? 'py-2' : 'py-3';
  const stockChartCfg = chartConfigs.stock_by_warehouse;

  const warehouses = data?.warehouses;
  const stockSeries = useMemo<SeriesDescriptor[]>(() => {
    if (!warehouses) return [];
    const bars: SeriesDescriptor[] = warehouses.map((w) => ({
      key: w.key,
      label: w.name,
      defaultColor: w.defaultColor,
      role: 'bar',
    }));
    return [
      ...bars,
      {
        key: 'minStockThreshold',
        label: 'Safety Stock',
        defaultColor: '#ef4444',
        role: 'line',
      },
    ];
  }, [warehouses]);

  const filteredRows = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    if (!q) return data.stackedByProduct;
    return data.stackedByProduct.filter(
      (r) =>
        r.skuCode.toLowerCase().includes(q) ||
        r.productName.toLowerCase().includes(q) ||
        r.brandName.toLowerCase().includes(q) ||
        r.categoryName.toLowerCase().includes(q),
    );
  }, [data, search]);

  const totalSafetyStock = useMemo(() => {
    if (!data) return 0;
    return data.stackedByProduct.reduce((acc, row) => acc + Number(row.minStockThreshold ?? 0), 0);
  }, [data]);

  return (
    <div className="space-y-5">
      <HierarchicalFilterBar
        master={master}
        filters={filters}
        onChange={onFiltersChange}
        onReset={onResetFilters}
        onExport={onExport}
        showWarehouseControl
      />

      {error && (
        <div className="rounded-lg border border-red-500/40 bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-950/50 dark:text-red-200">
          {error}
        </div>
      )}

      {loading && !data ? (
        <Panel title="Memuat Data Stok">
          <TableSkeleton rows={8} />
        </Panel>
      ) : !data ? null : (
        <>
          <KpiRow
            items={[
              {
                label: 'Total Stock',
                value: formatNumber(data.kpis.totalStock),
                sublabel: `Safety Stock: ${formatNumber(totalSafetyStock)}`,
              },
              {
                label: 'Total SKU',
                value: formatNumber(data.kpis.totalSku),
                sublabel: 'SKU terdaftar di gudang',
              },
              {
                label: 'Total Warehouse',
                value: formatNumber(data.kpis.totalWarehouses),
                sublabel: 'Gudang aktif terpantau',
              },
              {
                label: 'Stock Availability',
                value: formatPercent(data.kpis.availabilityPct),
                sublabel: 'SKU dengan stok > 0',
                accentColor: '#16a34a',
              },
              {
                label: 'Di Bawah Safety Stock',
                value: formatNumber(data.kpis.lowStockCount),
                sublabel: 'Produk dengan total stok < safety stock',
                accentColor: data.kpis.lowStockCount > 0 ? '#d97706' : '#16a34a',
              },
            ]}
          />

          <Panel
            title={stockChartCfg.customTitle || 'Distribusi Stok per SKU, Gudang & Safety Stock'}
            subtitle={stockChartCfg.customSubtitle?.trim() || undefined}
            action={
              <div className="flex items-center gap-2">
                <DownloadChartButton
                  targetRef={stockChartRef}
                  title={stockChartCfg.customTitle || 'Distribusi Stok per SKU, Gudang & Safety Stock'}
                  filename="dpe-food-stock-warehouse-safety-stock"
                  onDone={(ok) =>
                    onNotify(
                      ok ? 'success' : 'error',
                      ok
                        ? 'Gambar grafik stok & Safety Stock berhasil diunduh.'
                        : 'Gagal mengunduh gambar grafik.',
                    )
                  }
                />
                <CustomizeChartButton
                  onClick={() =>
                    onOpenCustomize({
                      chartId: 'stock_by_warehouse',
                      title: 'Distribusi Stok & Safety Stock',
                      series: stockSeries,
                      allowedTypes: [
                        'composed',
                        'composed_stepped',
                        'stacked_bar',
                        'bar',
                        'horizontal_bar',
                        'line',
                        'stepped',
                        'area',
                        'stepped_area',
                      ],
                    })
                  }
                />
                {onGoToInput && (
                  <button
                    type="button"
                    onClick={onGoToInput}
                    className="h-7 rounded-md bg-sky-600 px-3 text-[11px] font-medium text-white hover:bg-sky-500 whitespace-nowrap shrink-0"
                  >
                    Replace Stok
                  </button>
                )}
              </div>
            }
          >
            {data.stackedByProduct.length === 0 ? (
              <EmptyState
                title="Belum ada saldo stok"
                description="Tambahkan saldo awal atau ganti stok berdasarkan SKU dan warehouse."
                actionLabel={onGoToInput ? 'Input Stok Pertama' : undefined}
                onAction={onGoToInput}
              />
            ) : (
              <div ref={stockChartRef}>
                <StudioChart
                  data={data.stackedByProduct as Array<Record<string, unknown>>}
                  xKey="productName"
                  series={stockSeries}
                  config={stockChartCfg}
                  height={350}
                  composeStackBars
                />
              </div>
            )}
          </Panel>

          <Panel
            title={
              subView === 'detail'
                ? 'Detail Stok per Produk'
                : 'Riwayat Perubahan Stok (Ledger)'
            }
            subtitle={
              subView === 'detail'
                ? 'Akumulasi stok dari warehouse terpilih dengan satu nilai Safety Stock per produk'
                : 'Log immutable setiap operasi INITIAL / REPLACE beserta delta perubahan'
            }
            action={
              <div className="flex items-center gap-2">
                <div className="flex items-center rounded-md border border-border-subtle bg-canvas p-0.5">
                  <button
                    type="button"
                    onClick={() => setSubView('detail')}
                    className={`rounded px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                      subView === 'detail'
                        ? 'bg-surface text-ink-primary shadow-xs dark:bg-surface-elevated'
                        : 'text-ink-secondary hover:text-ink-primary'
                    }`}
                  >
                    Detail Stok
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubView('history')}
                    className={`rounded px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                      subView === 'history'
                        ? 'bg-surface text-ink-primary shadow-xs dark:bg-surface-elevated'
                        : 'text-ink-secondary hover:text-ink-primary'
                    }`}
                  >
                    Riwayat Replace
                  </button>
                </div>
                {subView === 'detail' && (
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-ink-muted" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Cari nama barang / brand..."
                      className="h-8 w-52 rounded-md border border-border-subtle bg-canvas pl-8 pr-2.5 text-xs text-ink-primary focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                )}
              </div>
            }
          >
            {subView === 'detail' ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-border-subtle text-ink-secondary">
                      <th className="py-2 pr-3 font-medium">Nama Barang</th>
                      <th className="py-2 pr-3 font-medium">Brand · Category</th>
                      {data.warehouses.map((w) => (
                        <th key={w.id} className="py-2 pr-3 text-right font-medium whitespace-nowrap">
                          {w.name}
                        </th>
                      ))}
                      <th className="py-2 pr-3 text-right font-medium whitespace-nowrap">
                        Safety Stock
                      </th>
                      <th className="py-2 pr-3 text-right font-medium whitespace-nowrap">
                        Total Stok
                      </th>
                      <th className="py-2 text-right font-medium whitespace-nowrap">
                        Status Produk
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle/50">
                    {filteredRows.map((r) => (
                      <tr key={r.productId} className="hover:bg-surface-hover/60">
                        <td className={`${rowPad} pr-3 font-medium text-ink-primary whitespace-nowrap`}>
                          {r.productName}
                        </td>
                        <td className={`${rowPad} pr-3 text-ink-secondary whitespace-nowrap`}>
                          {r.brandName} · {r.categoryName}
                        </td>
                        {data.warehouses.map((w) => (
                          <td
                            key={w.id}
                            className={`${rowPad} pr-3 text-right font-mono tabular-nums text-ink-secondary whitespace-nowrap`}
                          >
                            {formatNumber(Number(r[w.key] ?? 0))}
                          </td>
                        ))}
                        <td className={`${rowPad} pr-3 text-right font-mono tabular-nums text-red-600 dark:text-red-400 whitespace-nowrap`}>
                          {formatNumber(r.minStockThreshold)}
                        </td>
                        <td className={`${rowPad} pr-3 text-right font-mono font-semibold tabular-nums text-ink-primary whitespace-nowrap`}>
                          {formatNumber(r.totalStock)} {r.unitCode}
                        </td>
                        <td
                          className={`${rowPad} text-right font-medium whitespace-nowrap ${
                            settings.stock.lowStockHighlight && r.isLowStock
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {r.isLowStock ? 'Di Bawah Safety' : 'Aman'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {filteredRows.length === 0 && (
                  <EmptyState
                    title="Tidak ada produk cocok"
                    description="Ubah kata kunci pencarian atau filter warehouse/brand."
                  />
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-border-subtle text-ink-secondary">
                      <th className="py-2 pr-3 font-medium">Waktu</th>
                      <th className="py-2 pr-3 font-medium">Tipe</th>
                      <th className="py-2 pr-3 font-medium">Nama Barang · Warehouse</th>
                      <th className="py-2 pr-3 text-right font-medium">Sebelum</th>
                      <th className="py-2 pr-3 text-right font-medium">Sesudah</th>
                      <th className="py-2 pr-3 text-right font-medium">Delta</th>
                      <th className="py-2 pr-3 font-medium">Alasan</th>
                      <th className="py-2 font-medium">Pengguna</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle/50">
                    {data.movements.map((m) => (
                      <tr key={m.id} className="hover:bg-surface-hover/60">
                        <td className={`${rowPad} pr-3 font-mono tabular-nums text-ink-muted whitespace-nowrap`}>
                          {m.createdAt.slice(0, 16).replace('T', ' ')}
                        </td>
                        <td className={`${rowPad} pr-3 font-mono text-sky-600 dark:text-sky-400 whitespace-nowrap`}>
                          {m.movementType}
                        </td>
                        <td className={`${rowPad} pr-3 text-ink-primary whitespace-nowrap`}>
                          {m.productName} · {m.warehouseName}
                        </td>
                        <td className={`${rowPad} pr-3 text-right font-mono tabular-nums text-ink-secondary`}>
                          {formatNumber(m.qtyBefore)}
                        </td>
                        <td className={`${rowPad} pr-3 text-right font-mono tabular-nums text-ink-primary`}>
                          {formatNumber(m.qtyAfter)}
                        </td>
                        <td
                          className={`${rowPad} pr-3 text-right font-mono tabular-nums ${
                            m.deltaQty >= 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-red-600 dark:text-red-400'
                          }`}
                        >
                          {formatSigned(m.deltaQty)}
                        </td>
                        <td className={`${rowPad} pr-3 text-ink-secondary`}>{m.reason}</td>
                        <td className={`${rowPad} text-ink-muted whitespace-nowrap`}>
                          {m.performedByEmail}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}
