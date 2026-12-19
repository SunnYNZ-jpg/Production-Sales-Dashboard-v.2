import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Clock,
  Code2,
  Eye,
  RefreshCw,
  RotateCcw,
  Search,
  Table2,
  X,
} from 'lucide-react';
import { authFetch } from '../../lib/auth.ts';
import type { AllMasterData, AuditLogEntry } from '../../shared/types.ts';
import { ROLE_LABELS, formatNumber, type RoleCode } from '../../shared/types.ts';
import { EmptyState, KpiRow, Panel, TableSkeleton } from '../ui/Primitives.tsx';

const ACTION_META: Record<
  string,
  { label: string; colorCls: string; bgCls: string; desc: string }
> = {
  CREATE: {
    label: 'Tambah Data',
    colorCls: 'text-emerald-700 dark:text-emerald-400',
    bgCls: 'bg-emerald-500/10 border-emerald-500/30',
    desc: 'Data baru dibuat',
  },
  UPDATE: {
    label: 'Ubah Data',
    colorCls: 'text-sky-700 dark:text-sky-400',
    bgCls: 'bg-sky-500/10 border-sky-500/30',
    desc: 'Perubahan data existing',
  },
  REPLACE: {
    label: 'Replace Stok',
    colorCls: 'text-amber-700 dark:text-amber-400',
    bgCls: 'bg-amber-500/10 border-amber-500/30',
    desc: 'Saldo stok diganti',
  },
  DELETE: {
    label: 'Hapus / Nonaktif',
    colorCls: 'text-red-700 dark:text-red-400',
    bgCls: 'bg-red-500/10 border-red-500/30',
    desc: 'Data dihapus atau dinonaktifkan',
  },
  IMPORT: {
    label: 'Import Batch',
    colorCls: 'text-violet-700 dark:text-violet-400',
    bgCls: 'bg-violet-500/10 border-violet-500/30',
    desc: 'Import massal Excel/CSV',
  },
};

const ENTITY_LABELS: Record<string, string> = {
  products: 'Produk / Barang',
  brands: 'Brand',
  categories: 'Kategori Produk',
  units: 'Satuan Unit',
  warehouses: 'Warehouse / Gudang',
  sales_categories: 'Kategori Penjualan',
  'sales-categories': 'Kategori Penjualan',
  production_targets: 'Target Produksi',
  production_actuals: 'Aktual Produksi',
  sales_forecasts: 'Forecast Sales',
  sales_actuals: 'Aktual Sales',
  stock_records: 'Saldo Stok Gudang',
  users: 'Manajemen Pengguna',
  'dashboard_settings:global': 'Pengaturan Warna & Tabel',
  'dashboard_settings:production': 'Pengaturan Produksi',
  'dashboard_settings:sales': 'Pengaturan Penjualan',
  'dashboard_settings:stock': 'Pengaturan Stok',
  'dashboard_settings:charts': 'Kostumisasi Grafik',
};

const FIELD_LABELS: Record<string, string> = {
  skuCode: 'Kode Barang',
  code: 'Kode',
  name: 'Nama',
  fullName: 'Nama Lengkap',
  email: 'Email',
  roleCode: 'Role Hak Akses',
  roleName: 'Nama Role',
  isActive: 'Status Aktif',
  productId: 'Nama Barang',
  productName: 'Nama Barang',
  brandId: 'Brand',
  brandName: 'Brand',
  categoryId: 'Kategori Produk',
  categoryName: 'Kategori Produk',
  unitId: 'Satuan Unit',
  unitCode: 'Satuan Unit',
  warehouseId: 'Warehouse',
  warehouseName: 'Warehouse',
  salesCategoryId: 'Kategori Penjualan',
  salesCategoryName: 'Kategori Penjualan',
  periodType: 'Tipe Periode',
  periodDate: 'Tanggal Periode',
  periodMonth: 'Bulan Periode',
  transactionDate: 'Tanggal Transaksi',
  targetQty: 'Target Qty',
  actualQty: 'Aktual Qty',
  forecastQty: 'Forecast Qty',
  stockQty: 'Jumlah Stok',
  qtyBefore: 'Stok Sebelum',
  qtyAfter: 'Stok Sesudah',
  deltaQty: 'Selisih Stok',
  minStockThreshold: 'Safety Stock',
  location: 'Lokasi',
  colorHex: 'Warna',
  sortOrder: 'Urutan Tampil',
  reason: 'Alasan Perubahan',
  notes: 'Catatan',
  achievementHighColor: 'Warna Ach. Tinggi',
  achievementMidColor: 'Warna Ach. Menengah',
  achievementLowColor: 'Warna Ach. Rendah',
  achievementHighThreshold: 'Ambang Tinggi (%)',
  achievementMidThreshold: 'Ambang Menengah (%)',
  variancePositiveColor: 'Warna Variance +',
  varianceNegativeColor: 'Warna Variance -',
  tableDensity: 'Kepadatan Tabel',
  showVarianceColumn: 'Tampilkan Variance',
  showHeatmap: 'Tampilkan Heatmap',
  showExceptions: 'Tampilkan Exceptions',
  showCategoryBreakdown: 'Breakdown Kategori',
  lowStockHighlight: 'Sorot Safety Stock',
  fileName: 'Nama File',
  module: 'Modul Import',
  totalRows: 'Total Baris',
  createdCount: 'Data Baru',
  updatedCount: 'Data Diperbarui',
  dedupedCount: 'Duplikat Digabung',
};

const IGNORED_DIFF_KEYS = new Set([
  'id',
  'uid',
  'createdAt',
  'updatedAt',
  'createdBy',
  'updatedBy',
  'roleId',
  'weekNumber',
  'monthNumber',
  'yearNumber',
  'deletedAt',
]);

function formatIndoDateTime(iso: string): { date: string; time: string } {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return { date: iso.slice(0, 10), time: iso.slice(11, 19) };
  }
  return {
    date: d.toLocaleDateString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }),
    time: d.toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }),
  };
}

function getEntityLabel(entityType: string): string {
  return ENTITY_LABELS[entityType] ?? entityType.replace(/_/g, ' ');
}

function resolveFieldLabel(key: string): string {
  if (FIELD_LABELS[key]) return FIELD_LABELS[key];
  return key
    .replace(/([A-Z])/g, ' $1')
    .replace(/_/g, ' ')
    .replace(/^./, (c) => c.toUpperCase());
}

function formatReadableValue(
  key: string,
  val: unknown,
  master: AllMasterData,
): string {
  if (val === null || val === undefined || val === '') return '—';
  if (typeof val === 'boolean') return val ? 'Ya / Aktif' : 'Tidak / Nonaktif';

  if (key === 'productId') {
    const p = master.products.find((item) => item.id === Number(val));
    return p ? p.name : `Produk #${String(val)}`;
  }
  if (key === 'warehouseId') {
    const w = master.warehouses.find((item) => item.id === Number(val));
    return w ? w.name : `Warehouse #${String(val)}`;
  }
  if (key === 'brandId') {
    const b = master.brands.find((item) => item.id === Number(val));
    return b ? b.name : `Brand #${String(val)}`;
  }
  if (key === 'categoryId') {
    const c = master.categories.find((item) => item.id === Number(val));
    return c ? c.name : `Kategori #${String(val)}`;
  }
  if (key === 'unitId') {
    const u = master.units.find((item) => item.id === Number(val));
    return u ? `${u.name} (${u.code})` : `Unit #${String(val)}`;
  }
  if (key === 'salesCategoryId') {
    const sc = master.salesCategories.find((item) => item.id === Number(val));
    return sc ? sc.name : `Kanal #${String(val)}`;
  }
  if (key === 'roleCode' && typeof val === 'string' && val in ROLE_LABELS) {
    return ROLE_LABELS[val as RoleCode];
  }
  if (key === 'periodType') {
    if (val === 'daily') return 'Harian';
    if (val === 'weekly') return 'Mingguan';
    if (val === 'monthly') return 'Bulanan';
  }
  if (
    typeof val === 'number' ||
    (typeof val === 'string' &&
      /(Qty|Threshold|Order|stock)/i.test(key) &&
      !Number.isNaN(Number(val)))
  ) {
    return formatNumber(Number(val), 2);
  }
  if (typeof val === 'object') {
    try {
      return JSON.stringify(val);
    } catch {
      return String(val);
    }
  }
  return String(val);
}

interface DiffRow {
  key: string;
  label: string;
  beforeVal: unknown;
  afterVal: unknown;
  beforeText: string;
  afterText: string;
  status: 'added' | 'removed' | 'changed' | 'unchanged';
  numericDelta: number | null;
}

function buildDiffRows(entry: AuditLogEntry, master: AllMasterData): DiffRow[] {
  const before =
    entry.beforeData && typeof entry.beforeData === 'object' && !Array.isArray(entry.beforeData)
      ? (entry.beforeData as Record<string, unknown>)
      : {};
  const after =
    entry.afterData && typeof entry.afterData === 'object' && !Array.isArray(entry.afterData)
      ? (entry.afterData as Record<string, unknown>)
      : {};

  // Special flattening for dashboard_settings:charts so diffs are crystal clear
  if (entry.entityType === 'dashboard_settings:charts') {
    const chartKeys = Array.from(new Set([...Object.keys(before), ...Object.keys(after)]));
    const chartNameMap: Record<string, string> = {
      prod_trend: 'Grafik Production Trend',
      prod_by_product: 'Grafik Target vs Actual per Produk',
      prod_achievement: 'Grafik Achievement per Produk',
      sales_trend: 'Grafik Monthly Sales Trend',
      sales_by_category: 'Grafik Sales by Category',
      sales_by_product: 'Grafik Sales by Product',
      stock_by_warehouse: 'Grafik Distribusi Stok & Safety Stock',
    };
    return chartKeys.map((ck) => {
      const bStr = before[ck] ? JSON.stringify(before[ck]) : '';
      const aStr = after[ck] ? JSON.stringify(after[ck]) : '';
      const bObj = (before[ck] ?? {}) as Record<string, unknown>;
      const aObj = (after[ck] ?? {}) as Record<string, unknown>;
      const status: DiffRow['status'] =
        bStr === aStr ? 'unchanged' : !bStr ? 'added' : !aStr ? 'removed' : 'changed';
      const summarizeChart = (obj: Record<string, unknown>) => {
        if (!obj || Object.keys(obj).length === 0) return '—';
        const parts: string[] = [];
        if (obj.chartType) parts.push(`Tipe: ${String(obj.chartType)}`);
        if (typeof obj.showDataLabels === 'boolean') {
          parts.push(`Label: ${obj.showDataLabels ? 'Aktif' : 'Nonaktif'}`);
        }
        if (obj.dataLabelPosition) parts.push(`Posisi: ${String(obj.dataLabelPosition)}`);
        if (typeof obj.showGrid === 'boolean') parts.push(`Grid: ${obj.showGrid ? 'Ya' : 'Tidak'}`);
        return parts.join(' · ') || 'Diatur';
      };
      return {
        key: ck,
        label: chartNameMap[ck] ?? ck,
        beforeVal: before[ck],
        afterVal: after[ck],
        beforeText: summarizeChart(bObj),
        afterText: summarizeChart(aObj),
        status,
        numericDelta: null,
      };
    });
  }

  const keys = Array.from(new Set([...Object.keys(before), ...Object.keys(after)])).filter(
    (k) => !IGNORED_DIFF_KEYS.has(k),
  );

  return keys.map((key) => {
    const bv = before[key];
    const av = after[key];
    const bNorm = bv === undefined || bv === null ? '' : typeof bv === 'object' ? JSON.stringify(bv) : String(bv);
    const aNorm = av === undefined || av === null ? '' : typeof av === 'object' ? JSON.stringify(av) : String(av);

    let status: DiffRow['status'] = 'unchanged';
    if (bNorm !== aNorm) {
      if (bNorm === '' && aNorm !== '') status = 'added';
      else if (bNorm !== '' && aNorm === '') status = 'removed';
      else status = 'changed';
    }

    let numericDelta: number | null = null;
    if (
      status === 'changed' &&
      /(Qty|Threshold)/i.test(key) &&
      !Number.isNaN(Number(bv)) &&
      !Number.isNaN(Number(av))
    ) {
      numericDelta = Number(av) - Number(bv);
    }

    return {
      key,
      label: resolveFieldLabel(key),
      beforeVal: bv,
      afterVal: av,
      beforeText: formatReadableValue(key, bv, master),
      afterText: formatReadableValue(key, av, master),
      status,
      numericDelta,
    };
  });
}

function buildHumanSummary(entry: AuditLogEntry, master: AllMasterData): {
  subject: string;
  detail: string;
  changedCount: number;
} {
  const after =
    entry.afterData && typeof entry.afterData === 'object'
      ? (entry.afterData as Record<string, unknown>)
      : {};
  const before =
    entry.beforeData && typeof entry.beforeData === 'object'
      ? (entry.beforeData as Record<string, unknown>)
      : {};
  const merged = { ...before, ...after };

  // Find clear subject (prefer product name over IDs/codes)
  let subject = '';
  if (merged.productName) subject = String(merged.productName);
  else if (merged.productId) subject = formatReadableValue('productId', merged.productId, master);
  else if (merged.fullName) subject = String(merged.fullName);
  else if (merged.name) subject = String(merged.name);
  else if (merged.email) subject = String(merged.email);
  else if (entry.entityType.startsWith('dashboard_settings:')) {
    subject = getEntityLabel(entry.entityType);
  } else {
    subject = `${getEntityLabel(entry.entityType)} #${entry.entityId}`;
  }

  const diffRows = buildDiffRows(entry, master);
  const changedRows = diffRows.filter((r) => r.status !== 'unchanged');

  if (entry.action === 'IMPORT') {
    const fileLabel = merged.fileName ? String(merged.fileName) : entry.entityId;
    const total = Number(merged.totalRows ?? 0);
    const created = Number(merged.createdCount ?? 0);
    const updated = Number(merged.updatedCount ?? 0);
    return {
      subject: `${getEntityLabel(entry.entityType)} · ${fileLabel}`,
      detail: `${formatNumber(total)} baris diproses (${formatNumber(created)} baru, ${formatNumber(updated)} diperbarui)`,
      changedCount: total,
    };
  }

  if (entry.entityType === 'dashboard_settings:charts') {
    const names = changedRows.map((r) => r.label.replace('Grafik ', '')).slice(0, 2);
    return {
      subject,
      detail:
        changedRows.length === 0
          ? 'Konfigurasi grafik disimpan ulang'
          : `Diubah: ${names.join(', ')}${changedRows.length > 2 ? ` (+${changedRows.length - 2} lainnya)` : ''}`,
      changedCount: changedRows.length,
    };
  }

  // Highlight primary quantity change if present
  const qtyChange = changedRows.find((r) =>
    ['targetQty', 'actualQty', 'forecastQty', 'stockQty', 'minStockThreshold'].includes(r.key),
  );
  if (qtyChange) {
    const deltaStr =
      qtyChange.numericDelta !== null
        ? ` (${qtyChange.numericDelta >= 0 ? '+' : ''}${formatNumber(qtyChange.numericDelta, 2)})`
        : '';
    const extra = merged.warehouseName
      ? ` di ${String(merged.warehouseName)}`
      : merged.warehouseId
        ? ` di ${formatReadableValue('warehouseId', merged.warehouseId, master)}`
        : '';
    const reasonStr = merged.reason ? ` · Alasan: ${String(merged.reason)}` : '';
    return {
      subject,
      detail: `${qtyChange.label}: ${qtyChange.beforeText} → ${qtyChange.afterText}${deltaStr}${extra}${reasonStr}`,
      changedCount: changedRows.length,
    };
  }

  if (changedRows.length === 0) {
    return {
      subject,
      detail: entry.action === 'CREATE' ? 'Menambahkan entri baru' : 'Tidak ada perubahan field',
      changedCount: 0,
    };
  }

  const first = changedRows[0];
  const extraCount = changedRows.length - 1;
  const snippet =
    first.status === 'added'
      ? `${first.label}: ${first.afterText}`
      : first.status === 'removed'
        ? `${first.label} dihapus (${first.beforeText})`
        : `${first.label}: ${first.beforeText} → ${first.afterText}`;

  return {
    subject,
    detail: extraCount > 0 ? `${snippet} (+${extraCount} field lain)` : snippet,
    changedCount: changedRows.length,
  };
}

export function AuditLogView({
  master,
  onNotify,
}: {
  master: AllMasterData;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}) {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [entityFilter, setEntityFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [selected, setSelected] = useState<AuditLogEntry | null>(null);
  const [onlyChanged, setOnlyChanged] = useState(true);
  const [inspectorMode, setInspectorMode] = useState<'table' | 'json'>('table');

  const loadLogs = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (actionFilter) params.set('action', actionFilter);
      if (roleFilter) params.set('userRole', roleFilter);
      if (entityFilter) params.set('entityType', entityFilter);
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);
      const res = await authFetch(`/api/v1/audit-logs?${params.toString()}`);
      const json = (await res.json()) as { logs: AuditLogEntry[]; error?: string };
      if (!res.ok) {
        onNotify('error', json.error ?? 'Gagal memuat audit log.');
        return;
      }
      setLogs(json.logs);
    } catch (err) {
      console.error(err);
      onNotify('error', 'Gagal memuat audit log.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadLogs();
  }, [actionFilter, roleFilter, entityFilter, dateFrom, dateTo]);

  const enrichedLogs = useMemo(() => {
    return logs.map((entry) => ({
      entry,
      summary: buildHumanSummary(entry, master),
      when: formatIndoDateTime(entry.createdAt),
    }));
  }, [logs, master]);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return enrichedLogs;
    return enrichedLogs.filter(({ entry, summary }) => {
      return (
        entry.userEmail.toLowerCase().includes(q) ||
        entry.entityType.toLowerCase().includes(q) ||
        getEntityLabel(entry.entityType).toLowerCase().includes(q) ||
        summary.subject.toLowerCase().includes(q) ||
        summary.detail.toLowerCase().includes(q) ||
        entry.entityId.toLowerCase().includes(q)
      );
    });
  }, [enrichedLogs, search]);

  const stats = useMemo(() => {
    let create = 0;
    let update = 0;
    let replace = 0;
    let del = 0;
    for (const { entry } of filteredLogs) {
      if (entry.action === 'CREATE') create += 1;
      else if (entry.action === 'UPDATE') update += 1;
      else if (entry.action === 'REPLACE') replace += 1;
      else if (entry.action === 'DELETE') del += 1;
    }
    return { total: filteredLogs.length, create, update, replace, del };
  }, [filteredLogs]);

  const availableEntities = useMemo(() => {
    const set = new Set<string>(logs.map((l) => l.entityType));
    Object.keys(ENTITY_LABELS).forEach((k) => set.add(k));
    return Array.from(set).sort((a, b) => getEntityLabel(a).localeCompare(getEntityLabel(b)));
  }, [logs]);

  const selectedDiffs = useMemo(() => {
    if (!selected) return [];
    const all = buildDiffRows(selected, master);
    return onlyChanged ? all.filter((r) => r.status !== 'unchanged') : all;
  }, [selected, master, onlyChanged]);

  const resetFilters = () => {
    setSearch('');
    setActionFilter('');
    setRoleFilter('');
    setEntityFilter('');
    setDateFrom('');
    setDateTo('');
  };

  const inputCls =
    'h-9 rounded-md border border-border-subtle bg-canvas px-2.5 text-xs text-ink-primary focus:border-sky-500 focus:outline-none';

  return (
    <div className="space-y-5">
      {/* KPI summarystrip */}
      <KpiRow
        items={[
          {
            label: 'Total Aktivitas',
            value: formatNumber(stats.total),
            sublabel: 'Riwayat sesuai filter',
          },
          {
            label: 'Tambah Data',
            value: formatNumber(stats.create),
            sublabel: 'Operasi CREATE',
            accentColor: '#16a34a',
          },
          {
            label: 'Ubah Data',
            value: formatNumber(stats.update),
            sublabel: 'Operasi UPDATE',
            accentColor: '#0284c7',
          },
          {
            label: 'Replace Stok',
            value: formatNumber(stats.replace),
            sublabel: 'Penggantian saldo opname',
            accentColor: '#d97706',
          },
          {
            label: 'Hapus / Nonaktif',
            value: formatNumber(stats.del),
            sublabel: 'Operasi DELETE',
            accentColor: '#dc2626',
          },
        ]}
      />

      {/* Rich filter bar */}
      <div className="flex flex-wrap items-end gap-2.5 rounded-lg border border-border-subtle bg-surface px-4 py-3">
        <div className="flex min-w-[210px] flex-1 flex-col gap-1">
          <label className="text-[11px] text-ink-secondary">Cari Aktivitas</label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-ink-muted" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama barang, email, perubahan..."
              className={`${inputCls} w-full pl-8`}
            />
          </div>
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-[11px] text-ink-secondary">Dari</label>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className={`${inputCls} font-mono tabular-nums`}
          />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-[11px] text-ink-secondary">Sampai</label>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className={`${inputCls} font-mono tabular-nums`}
          />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-[11px] text-ink-secondary">Aksi</label>
          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className={`${inputCls} min-w-[130px]`}
          >
            <option value="">Semua Aksi</option>
            <option value="CREATE">Tambah Data</option>
            <option value="UPDATE">Ubah Data</option>
            <option value="REPLACE">Replace Stok</option>
            <option value="IMPORT">Import Batch</option>
            <option value="DELETE">Hapus / Nonaktif</option>
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-[11px] text-ink-secondary">Role</label>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className={`${inputCls} min-w-[125px]`}
          >
            <option value="">Semua Role</option>
            <option value="admin">Administrator</option>
            <option value="ppic">PPIC</option>
            <option value="production">Production</option>
            <option value="sales">Sales</option>
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-[11px] text-ink-secondary">Modul</label>
          <select
            value={entityFilter}
            onChange={(e) => setEntityFilter(e.target.value)}
            className={`${inputCls} min-w-[165px]`}
          >
            <option value="">Semua Modul</option>
            {availableEntities.map((ent) => (
              <option key={ent} value={ent}>
                {getEntityLabel(ent)}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-2 pt-4">
          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border-subtle px-3 text-xs font-medium text-ink-secondary hover:bg-surface-hover hover:text-ink-primary whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
          <button
            type="button"
            onClick={loadLogs}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border-subtle bg-surface-elevated px-3 text-xs font-medium text-ink-primary hover:bg-surface-hover whitespace-nowrap shrink-0"
          >
            <RefreshCw className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
            Segarkan
          </button>
        </div>
      </div>

      {/* Informative log list */}
      <Panel
        title="Riwayat Audit Log Operasional"
        subtitle={`Menampilkan ${filteredLogs.length} catatan perubahan · Klik baris untuk melihat perbandingan detail sebelum & sesudah`}
      >
        {loading ? (
          <TableSkeleton rows={7} />
        ) : filteredLogs.length === 0 ? (
          <EmptyState
            title="Belum ada aktivitas yang cocok"
            description="Coba ubah filter tanggal, aksi, modul, atau kata kunci pencarian untuk melihat riwayat perubahan lainnya."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border-subtle text-ink-secondary">
                  <th className="py-2.5 pr-3 font-medium whitespace-nowrap">Waktu</th>
                  <th className="py-2.5 pr-3 font-medium whitespace-nowrap">Pengguna &amp; Role</th>
                  <th className="py-2.5 pr-3 font-medium whitespace-nowrap">Aksi</th>
                  <th className="py-2.5 pr-3 font-medium whitespace-nowrap">Modul</th>
                  <th className="py-2.5 pr-3 font-medium">Ringkasan Perubahan</th>
                  <th className="py-2.5 text-right font-medium whitespace-nowrap">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle/50">
                {filteredLogs.map(({ entry: l, summary, when }) => {
                  const meta = ACTION_META[l.action] ?? {
                    label: l.action,
                    colorCls: 'text-ink-primary',
                    bgCls: 'bg-surface-hover border-border-subtle',
                    desc: '',
                  };
                  const isSelected = selected?.id === l.id;
                  return (
                    <tr
                      key={l.id}
                      onClick={() => setSelected(l)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-sky-500/10'
                          : 'hover:bg-surface-hover/60'
                      }`}
                    >
                      <td className="py-3 pr-3 whitespace-nowrap align-top">
                        <div className="font-mono text-[11px] font-medium text-ink-primary tabular-nums">
                          {when.date}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1 font-mono text-[10px] text-ink-muted tabular-nums">
                          <Clock className="h-3 w-3" />
                          {when.time}
                        </div>
                      </td>
                      <td className="py-3 pr-3 whitespace-nowrap align-top">
                        <div className="font-medium text-ink-primary">{l.userEmail}</div>
                        <div className="mt-0.5 text-[11px] text-ink-secondary">
                          {ROLE_LABELS[l.userRole as RoleCode] ?? l.userRole}
                        </div>
                      </td>
                      <td className="py-3 pr-3 whitespace-nowrap align-top">
                        <span
                          className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-semibold ${meta.bgCls} ${meta.colorCls}`}
                        >
                          {meta.label}
                        </span>
                      </td>
                      <td className="py-3 pr-3 whitespace-nowrap align-top">
                        <div className="font-medium text-ink-primary">
                          {getEntityLabel(l.entityType)}
                        </div>
                        <div className="mt-0.5 font-mono text-[10px] text-ink-muted">
                          ID #{l.entityId}
                        </div>
                      </td>
                      <td className="py-3 pr-3 align-top">
                        <div className="font-medium text-ink-primary">{summary.subject}</div>
                        <div className="mt-0.5 max-w-xl text-[11px] leading-relaxed text-ink-secondary">
                          {summary.detail}
                        </div>
                      </td>
                      <td className="py-3 text-right whitespace-nowrap align-top">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelected(l);
                          }}
                          className="inline-flex items-center gap-1 rounded border border-border-subtle bg-canvas px-2.5 py-1 text-[11px] font-medium text-sky-600 hover:border-sky-500/50 dark:text-sky-400"
                        >
                          <Eye className="h-3 w-3" />
                          Rincian
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {/* Informative Field-by-Field Diff Inspector Modal/Drawer */}
      {selected && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/45"
          onClick={() => setSelected(null)}
        >
          <div
            className="flex h-full w-full max-w-2xl flex-col border-l border-border-strong bg-surface shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-4 border-b border-border-subtle px-6 py-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex rounded border px-2 py-0.5 text-[10px] font-semibold ${
                      ACTION_META[selected.action]?.bgCls ?? 'border-border-subtle bg-canvas'
                    } ${ACTION_META[selected.action]?.colorCls ?? 'text-ink-primary'}`}
                  >
                    {ACTION_META[selected.action]?.label ?? selected.action}
                  </span>
                  <span className="font-mono text-[11px] text-ink-muted">
                    Log #{selected.id}
                  </span>
                </div>
                <h3 className="mt-1.5 font-display text-base font-semibold text-ink-primary">
                  {buildHumanSummary(selected, master).subject}
                </h3>
                <p className="mt-0.5 text-xs text-ink-secondary">
                  {getEntityLabel(selected.entityType)} ·{' '}
                  {formatIndoDateTime(selected.createdAt).date} pukul{' '}
                  {formatIndoDateTime(selected.createdAt).time}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="rounded p-1.5 text-ink-secondary hover:bg-surface-hover hover:text-ink-primary"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Metadata Grid */}
            <div className="grid grid-cols-2 gap-3 border-b border-border-subtle bg-canvas/60 px-6 py-3 text-xs sm:grid-cols-4">
              <div>
                <p className="text-[10px] text-ink-muted">Pengguna</p>
                <p className="mt-0.5 truncate font-medium text-ink-primary" title={selected.userEmail}>
                  {selected.userEmail}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-ink-muted">Role</p>
                <p className="mt-0.5 font-medium text-ink-primary">
                  {ROLE_LABELS[selected.userRole as RoleCode] ?? selected.userRole}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-ink-muted">Entitas / ID</p>
                <p className="mt-0.5 font-mono text-ink-primary">
                  {selected.entityType} #{selected.entityId}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-ink-muted">Alamat IP</p>
                <p className="mt-0.5 font-mono text-ink-secondary">
                  {selected.ipAddress || '—'}
                </p>
              </div>
            </div>

            {/* View Toggle */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle px-6 py-3">
              <div className="inline-flex rounded-md border border-border-subtle bg-canvas p-0.5">
                <button
                  type="button"
                  onClick={() => setInspectorMode('table')}
                  className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium ${
                    inspectorMode === 'table'
                      ? 'bg-surface text-ink-primary shadow-xs dark:bg-surface-elevated'
                      : 'text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  <Table2 className="h-3.5 w-3.5" />
                  Perbandingan Field
                </button>
                <button
                  type="button"
                  onClick={() => setInspectorMode('json')}
                  className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium ${
                    inspectorMode === 'json'
                      ? 'bg-surface text-ink-primary shadow-xs dark:bg-surface-elevated'
                      : 'text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  <Code2 className="h-3.5 w-3.5" />
                  JSON Mentah
                </button>
              </div>

              {inspectorMode === 'table' && (
                <label className="flex cursor-pointer items-center gap-2 text-xs text-ink-secondary">
                  <input
                    type="checkbox"
                    checked={onlyChanged}
                    onChange={(e) => setOnlyChanged(e.target.checked)}
                    className="accent-sky-500"
                  />
                  Hanya tampilkan yang berubah
                </label>
              )}
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto px-6 py-4">
              {inspectorMode === 'table' ? (
                selectedDiffs.length === 0 ? (
                  <div className="rounded-lg border border-border-subtle bg-canvas p-6 text-center text-xs text-ink-secondary">
                    Tidak ada perbedaan field yang terdeteksi. Matikan opsi &quot;Hanya tampilkan yang berubah&quot; untuk melihat seluruh atribut data.
                  </div>
                ) : (
                  <div className="overflow-hidden rounded-lg border border-border-subtle">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-canvas text-ink-secondary">
                        <tr className="border-b border-border-subtle">
                          <th className="px-3 py-2.5 font-medium">Field</th>
                          <th className="px-3 py-2.5 font-medium">Nilai Sebelum</th>
                          <th className="w-5 px-1 py-2.5 text-center" />
                          <th className="px-3 py-2.5 font-medium">Nilai Sesudah</th>
                          <th className="px-3 py-2.5 text-right font-medium">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-subtle/60">
                        {selectedDiffs.map((d) => (
                          <tr
                            key={d.key}
                            className={
                              d.status === 'changed'
                                ? 'bg-sky-500/5'
                                : d.status === 'added'
                                  ? 'bg-emerald-500/5'
                                  : d.status === 'removed'
                                    ? 'bg-red-500/5'
                                    : ''
                            }
                          >
                            <td className="px-3 py-2.5 font-medium text-ink-primary whitespace-nowrap align-top">
                              {d.label}
                            </td>
                            <td className="px-3 py-2.5 text-ink-secondary align-top break-words max-w-[160px]">
                              {d.beforeText}
                            </td>
                            <td className="px-1 py-2.5 text-center text-ink-muted align-top">
                              <ArrowRight className="inline h-3 w-3" />
                            </td>
                            <td className="px-3 py-2.5 font-medium text-ink-primary align-top break-words max-w-[180px]">
                              {d.afterText}
                            </td>
                            <td className="px-3 py-2.5 text-right whitespace-nowrap align-top font-mono text-[11px]">
                              {d.numericDelta !== null ? (
                                <span
                                  className={
                                    d.numericDelta >= 0
                                      ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                                      : 'font-semibold text-red-600 dark:text-red-400'
                                  }
                                >
                                  {d.numericDelta >= 0 ? '+' : ''}
                                  {formatNumber(d.numericDelta, 2)}
                                </span>
                              ) : d.status === 'added' ? (
                                <span className="text-emerald-600 dark:text-emerald-400">Baru</span>
                              ) : d.status === 'removed' ? (
                                <span className="text-red-600 dark:text-red-400">Dihapus</span>
                              ) : d.status === 'changed' ? (
                                <span className="text-sky-600 dark:text-sky-400">Diubah</span>
                              ) : (
                                <span className="text-ink-muted">Tetap</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              ) : (
                <div className="space-y-4">
                  <div>
                    <p className="mb-1.5 text-xs font-medium text-amber-600 dark:text-amber-400">
                      Before Data (JSON)
                    </p>
                    <pre className="max-h-72 overflow-auto rounded-md border border-border-subtle bg-canvas p-3 font-mono text-[11px] text-ink-secondary">
                      {selected.beforeData
                        ? JSON.stringify(selected.beforeData, null, 2)
                        : 'null (Data Baru)'}
                    </pre>
                  </div>
                  <div>
                    <p className="mb-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                      After Data (JSON)
                    </p>
                    <pre className="max-h-72 overflow-auto rounded-md border border-border-subtle bg-canvas p-3 font-mono text-[11px] text-ink-primary">
                      {selected.afterData
                        ? JSON.stringify(selected.afterData, null, 2)
                        : 'null (Dihapus)'}
                    </pre>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
