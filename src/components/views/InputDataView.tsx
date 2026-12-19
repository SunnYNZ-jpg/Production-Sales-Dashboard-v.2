import React, { useEffect, useMemo, useState } from 'react';
import { Upload } from 'lucide-react';
import { authFetch } from '../../lib/auth.ts';
import type { AllMasterData, RoleCode } from '../../shared/types.ts';
import { formatNumber } from '../../shared/types.ts';
import { ConfirmDialog, Panel } from '../ui/Primitives.tsx';
import { ImportDataPanel } from './ImportDataPanel.tsx';

type InputTab = 'prod_target' | 'prod_actual' | 'sales_forecast' | 'sales_actual' | 'stock' | 'import';

interface RecentRow {
  id: number;
  productId: number;
  skuCode: string;
  productName: string;
  salesCategoryId?: number;
  salesCategoryName?: string;
  warehouseId?: number;
  warehouseName?: string;
  periodType?: string;
  periodDate?: string;
  periodMonth?: string;
  transactionDate?: string;
  targetQty?: number;
  actualQty?: number;
  forecastQty?: number;
  stockQty?: number;
  notes?: string;
  updatedAt?: string;
}

export function InputDataView({
  master,
  roleCode,
  onSaved,
  onNotify,
  initialTab,
}: {
  master: AllMasterData;
  roleCode: RoleCode;
  onSaved: () => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
  initialTab?: InputTab;
}) {
  const allowedTabs = useMemo<Array<{ id: InputTab; label: string }>>(() => {
    const list: Array<{ id: InputTab; label: string }> = [];
    if (['admin', 'ppic'].includes(roleCode)) {
      list.push({ id: 'prod_target', label: 'Target Produksi' });
    }
    if (['admin', 'production'].includes(roleCode)) {
      list.push({ id: 'prod_actual', label: 'Aktual Produksi' });
    }
    if (['admin', 'sales'].includes(roleCode)) {
      list.push({ id: 'sales_forecast', label: 'Forecast Sales' });
      list.push({ id: 'sales_actual', label: 'Aktual Sales' });
    }
    if (['admin', 'ppic'].includes(roleCode)) {
      list.push({ id: 'stock', label: 'Replace Stok' });
    }
    if (list.length > 0) {
      list.push({ id: 'import', label: 'Import Excel / CSV' });
    }
    return list;
  }, [roleCode]);

  const [tab, setTab] = useState<InputTab>(() => {
    if (initialTab && allowedTabs.some((t) => t.id === initialTab)) return initialTab;
    return allowedTabs[0]?.id ?? 'prod_target';
  });

  useEffect(() => {
    if (initialTab && allowedTabs.some((t) => t.id === initialTab)) {
      setTab(initialTab);
    }
  }, [initialTab, allowedTabs]);

  const activeProducts = master.products.filter((p) => p.isActive);
  const activeSalesCats = master.salesCategories.filter((sc) => sc.isActive);
  const activeWarehouses = master.warehouses.filter((w) => w.isActive);

  // Common form state
  const [mode, setMode] = useState<'new' | 'edit'>('new');
  const [productId, setProductId] = useState<string>(String(activeProducts[0]?.id ?? ''));
  const [salesCategoryId, setSalesCategoryId] = useState<string>(
    String(activeSalesCats[0]?.id ?? ''),
  );
  const [warehouseId, setWarehouseId] = useState<string>(String(activeWarehouses[0]?.id ?? ''));
  const [periodType, setPeriodType] = useState<'daily' | 'weekly' | 'monthly'>('weekly');
  const [periodDate, setPeriodDate] = useState<string>('2026-12-14');
  const [periodMonth, setPeriodMonth] = useState<string>('2026-12');
  const [qty, setQty] = useState<string>('');
  const [reason, setReason] = useState<string>('');
  const [notes, setNotes] = useState<string>('');

  const [existingRecord, setExistingRecord] = useState<Record<string, unknown> | null>(null);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [recent, setRecent] = useState<RecentRow[]>([]);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  // Auto-ensure valid periodType when switching tabs
  useEffect(() => {
    if (tab === 'prod_actual' && periodType === 'monthly') {
      setPeriodType('weekly');
    }
    if (tab === 'stock') {
      setPeriodDate('2026-12-18');
    }
  }, [tab, periodType]);

  // Lookup existing data automatically when key fields change
  useEffect(() => {
    if (!productId || tab === 'import') return;
    let cancelled = false;
    async function doLookup() {
      setLookupLoading(true);
      try {
        let url = '';
        if (tab === 'prod_target') {
          if (!periodDate) return;
          url = `/api/v1/production/targets/lookup?productId=${productId}&periodType=${periodType}&periodDate=${periodDate}`;
        } else if (tab === 'prod_actual') {
          if (!periodDate) return;
          url = `/api/v1/production/actuals/lookup?productId=${productId}&periodType=${periodType}&periodDate=${periodDate}`;
        } else if (tab === 'sales_forecast') {
          if (!periodMonth) return;
          url = `/api/v1/sales/forecasts/lookup?productId=${productId}&periodMonth=${periodMonth}`;
        } else if (tab === 'sales_actual') {
          if (!salesCategoryId || !periodDate) return;
          url = `/api/v1/sales/actuals/lookup?productId=${productId}&salesCategoryId=${salesCategoryId}&transactionDate=${periodDate}`;
        } else if (tab === 'stock') {
          if (!warehouseId || !periodDate) return;
          url = `/api/v1/stock/records/lookup?productId=${productId}&warehouseId=${warehouseId}&periodDate=${periodDate}`;
        }

        const res = await authFetch(url);
        if (!res.ok) return;
        const json = (await res.json()) as { record: Record<string, unknown> | null };
        if (cancelled) return;
        setExistingRecord(json.record);
        if (json.record) {
          setMode('edit');
          if (tab === 'prod_target') {
            setQty(String(json.record.targetQty ?? ''));
          } else if (tab === 'prod_actual') {
            setQty(String(json.record.actualQty ?? ''));
          } else if (tab === 'sales_forecast') {
            setQty(String(json.record.forecastQty ?? ''));
          } else if (tab === 'sales_actual') {
            setQty(String(json.record.actualQty ?? ''));
          } else if (tab === 'stock') {
            setQty(String(json.record.stockQty ?? ''));
          }
          setNotes(String(json.record.notes ?? ''));
        } else {
          setMode('new');
          setQty('');
          setNotes('');
        }
      } catch (err) {
        console.error('Lookup failed:', err);
      } finally {
        if (!cancelled) setLookupLoading(false);
      }
    }
    void doLookup();
    return () => {
      cancelled = true;
    };
  }, [tab, productId, salesCategoryId, warehouseId, periodType, periodDate, periodMonth]);

  // Fetch recent history for active tab
  const loadRecent = async () => {
    if (tab === 'import') return;
    try {
      const endpointMap: Record<Exclude<InputTab, 'import'>, string> = {
        prod_target: '/api/v1/production/targets/recent',
        prod_actual: '/api/v1/production/actuals/recent',
        sales_forecast: '/api/v1/sales/forecasts/recent',
        sales_actual: '/api/v1/sales/actuals/recent',
        stock: '/api/v1/stock/records/recent',
      };
      const res = await authFetch(endpointMap[tab]);
      if (!res.ok) return;
      const json = (await res.json()) as { items: RecentRow[] };
      setRecent(json.items ?? []);
    } catch (err) {
      console.error('Recent load failed:', err);
    }
  };

  useEffect(() => {
    if (tab === 'import') return;
    void loadRecent();
  }, [tab]);

  const handleLoadRow = (r: RecentRow) => {
    setProductId(String(r.productId));
    if (r.salesCategoryId) setSalesCategoryId(String(r.salesCategoryId));
    if (r.warehouseId) setWarehouseId(String(r.warehouseId));
    if (r.periodType === 'daily' || r.periodType === 'weekly' || r.periodType === 'monthly') {
      setPeriodType(r.periodType);
    }
    if (r.periodDate) setPeriodDate(r.periodDate);
    if (r.transactionDate) setPeriodDate(r.transactionDate);
    if (r.periodMonth) setPeriodMonth(r.periodMonth.slice(0, 7));
    setMode('edit');
    onNotify('info', `Data "${r.productName}" dimuat ke form untuk diedit.`);
  };

  const handleOpenConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    const numericQty = Number(qty);
    if (qty === '' || Number.isNaN(numericQty) || numericQty < 0) {
      onNotify('error', 'Masukkan kuantitas numerik valid (≥ 0).');
      return;
    }
    if (tab === 'stock' && !reason.trim()) {
      onNotify('error', 'Alasan penggantian stok wajib diisi untuk audit trail.');
      return;
    }
    setConfirmOpen(true);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      let url = '';
      let payload: Record<string, unknown> = {};

      if (tab === 'prod_target') {
        url = '/api/v1/production/targets';
        payload = {
          productId: Number(productId),
          periodType,
          periodDate,
          targetQty: Number(qty),
          notes,
        };
      } else if (tab === 'prod_actual') {
        url = '/api/v1/production/actuals';
        payload = {
          productId: Number(productId),
          periodType: periodType === 'monthly' ? 'weekly' : periodType,
          periodDate,
          actualQty: Number(qty),
          notes,
        };
      } else if (tab === 'sales_forecast') {
        url = '/api/v1/sales/forecasts';
        payload = {
          productId: Number(productId),
          periodMonth,
          forecastQty: Number(qty),
          notes,
        };
      } else if (tab === 'sales_actual') {
        url = '/api/v1/sales/actuals';
        payload = {
          productId: Number(productId),
          salesCategoryId: Number(salesCategoryId),
          transactionDate: periodDate,
          actualQty: Number(qty),
          notes,
        };
      } else if (tab === 'stock') {
        url = '/api/v1/stock/records/replace';
        payload = {
          productId: Number(productId),
          warehouseId: Number(warehouseId),
          periodDate,
          stockQty: Number(qty),
          reason: reason.trim(),
          notes,
        };
      }

      const res = await authFetch(url, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { mode?: string; error?: string };
      if (!res.ok) {
        onNotify('error', json.error ?? 'Gagal menyimpan data.');
        return;
      }

      setConfirmOpen(false);
      setReason('');
      onNotify(
        'success',
        json.mode === 'replaced'
          ? 'Saldo stok berhasil diganti (replace) dan dicatat di riwayat & audit log.'
          : json.mode === 'updated'
            ? 'Data historis berhasil diperbarui tanpa duplikasi.'
            : 'Data baru berhasil disimpan ke database PostgreSQL.',
      );
      await loadRecent();
      onSaved();
    } catch (err) {
      console.error('Save error:', err);
      onNotify('error', 'Terjadi kesalahan saat menghubungi server.');
    } finally {
      setSaving(false);
    }
  };

  const selectedProduct = activeProducts.find((p) => String(p.id) === productId);
  const previousQty = existingRecord
    ? Number(
        existingRecord.targetQty ??
          existingRecord.actualQty ??
          existingRecord.forecastQty ??
          existingRecord.stockQty ??
          0,
      )
    : null;

  const inputCls =
    'h-10 w-full rounded-md border border-border-subtle bg-canvas px-3 text-sm text-ink-primary focus:border-sky-500 focus:outline-none';

  return (
    <div className="space-y-5">
      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1 rounded-lg border border-border-subtle bg-surface p-1.5">
        {allowedTabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 ${
              tab === t.id
                ? 'bg-sky-600 text-white'
                : 'text-ink-secondary hover:bg-surface-hover hover:text-ink-primary'
            } ${t.id === 'import' ? 'sm:ml-auto' : ''}`}
          >
            {t.id === 'import' && <Upload className="h-3.5 w-3.5" />}
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'import' ? (
        <ImportDataPanel
          master={master}
          roleCode={roleCode}
          onImported={() => {
            onSaved();
          }}
          onNotify={onNotify}
        />
      ) : (
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Form column */}
        <Panel
          title={
            tab === 'prod_target'
              ? 'Input Target Produksi'
              : tab === 'prod_actual'
                ? 'Input Aktual Produksi'
                : tab === 'sales_forecast'
                  ? 'Input Forecast Bulanan (Per SKU)'
                  : tab === 'sales_actual'
                    ? 'Input Aktual Penjualan'
                    : 'Penggantian Stok (Replace)'
          }
          subtitle={
            mode === 'edit'
              ? 'Mode Edit Existing · Data sudah tersimpan untuk kunci kombinasi ini'
              : 'Mode Data Baru · Belum ada data untuk kombinasi ini'
          }
          className="xl:col-span-5"
          action={
            <span
              className={`font-mono text-[11px] font-medium ${
                lookupLoading
                  ? 'text-ink-muted'
                  : mode === 'edit'
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {lookupLoading ? 'Memeriksa...' : mode === 'edit' ? 'EDIT EXISTING' : 'DATA BARU'}
            </span>
          }
        >
          <form onSubmit={handleOpenConfirm} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-secondary">
                Nama Barang
              </label>
              <select
                value={productId}
                onChange={(e) => setProductId(e.target.value)}
                className={inputCls}
                required
              >
                {activeProducts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.unitCode})
                  </option>
                ))}
              </select>
            </div>

            {(tab === 'prod_target' || tab === 'prod_actual') && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-ink-secondary">
                    Tipe Periode
                  </label>
                  <select
                    value={periodType}
                    onChange={(e) =>
                      setPeriodType(e.target.value as 'daily' | 'weekly' | 'monthly')
                    }
                    className={inputCls}
                  >
                    <option value="daily">Harian</option>
                    <option value="weekly">Mingguan</option>
                    {tab === 'prod_target' && <option value="monthly">Bulanan</option>}
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-ink-secondary">
                    Tanggal / Awal Periode
                  </label>
                  <input
                    type="date"
                    value={periodDate}
                    onChange={(e) => setPeriodDate(e.target.value)}
                    className={`${inputCls} font-mono tabular-nums`}
                    required
                  />
                </div>
              </div>
            )}

            {tab === 'sales_forecast' && (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-ink-secondary">
                  Bulan Forecast
                </label>
                <input
                  type="month"
                  value={periodMonth}
                  onChange={(e) => setPeriodMonth(e.target.value)}
                  className={`${inputCls} font-mono tabular-nums`}
                  required
                />
              </div>
            )}

            {tab === 'sales_actual' && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-ink-secondary">
                    Kategori Penjualan
                  </label>
                  <select
                    value={salesCategoryId}
                    onChange={(e) => setSalesCategoryId(e.target.value)}
                    className={inputCls}
                  >
                    {activeSalesCats.map((sc) => (
                      <option key={sc.id} value={sc.id}>
                        {sc.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-ink-secondary">
                    Tanggal Transaksi
                  </label>
                  <input
                    type="date"
                    value={periodDate}
                    onChange={(e) => setPeriodDate(e.target.value)}
                    className={`${inputCls} font-mono tabular-nums`}
                    required
                  />
                </div>
              </div>
            )}

            {tab === 'stock' && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-ink-secondary">
                    Warehouse
                  </label>
                  <select
                    value={warehouseId}
                    onChange={(e) => setWarehouseId(e.target.value)}
                    className={inputCls}
                  >
                    {activeWarehouses.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-ink-secondary">
                    Tanggal Opname
                  </label>
                  <input
                    type="date"
                    value={periodDate}
                    onChange={(e) => setPeriodDate(e.target.value)}
                    className={`${inputCls} font-mono tabular-nums`}
                    required
                  />
                </div>
              </div>
            )}

            {existingRecord && (
              <div className="rounded-md border border-amber-500/35 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
                Data existing ditemukan dengan nilai tersimpan{' '}
                <strong className="font-mono tabular-nums">
                  {formatNumber(previousQty)} {selectedProduct?.unitCode ?? ''}
                </strong>
                . Menyimpan akan {tab === 'stock' ? 'mengganti (replace) saldo stok' : 'memperbarui data lama'} tanpa membuat duplikat.
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-secondary">
                {tab === 'prod_target'
                  ? 'Target Quantity'
                  : tab === 'prod_actual'
                    ? 'Actual Quantity'
                    : tab === 'sales_forecast'
                      ? 'Forecast Quantity'
                      : tab === 'sales_actual'
                        ? 'Actual Sales Quantity'
                        : 'Saldo Stok Baru (Replace)'}{' '}
                ({selectedProduct?.unitCode ?? 'unit'})
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                placeholder="0"
                className={`${inputCls} font-mono text-base tabular-nums`}
                required
              />
            </div>

            {tab === 'stock' && (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-ink-secondary">
                  Alasan Replace Stok (Wajib)
                </label>
                <input
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Contoh: Hasil stock opname mingguan"
                  className={inputCls}
                  required
                />
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-secondary">
                Catatan (Opsional)
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Keterangan tambahan..."
                className="w-full rounded-md border border-border-subtle bg-canvas px-3 py-2 text-xs text-ink-primary focus:border-sky-500 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              className="h-10 w-full rounded-md bg-sky-600 px-4 text-sm font-semibold text-white hover:bg-sky-500"
            >
              {mode === 'edit'
                ? tab === 'stock'
                  ? 'Konfirmasi Replace Stok'
                  : 'Perbarui Data Existing'
                : 'Simpan Data Baru'}
            </button>
          </form>
        </Panel>

        {/* Recent records list (click to edit) */}
        <Panel
          title="Riwayat Data Tersimpan (Klik untuk Edit)"
          subtitle="Memilih baris akan otomatis mengisi form sesuai data historis dari PostgreSQL"
          className="xl:col-span-7"
        >
          <div className="max-h-[540px] overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-surface text-ink-secondary">
                <tr className="border-b border-border-subtle">
                  <th className="py-2 pr-3 font-medium">Periode</th>
                  <th className="py-2 pr-3 font-medium">SKU / Produk</th>
                  {tab !== 'sales_forecast' && (
                    <th className="py-2 pr-3 font-medium">
                      {tab === 'prod_target' || tab === 'prod_actual' ? 'Tipe' : 'Dimensi'}
                    </th>
                  )}
                  <th className="py-2 pr-3 text-right font-medium">Qty</th>
                  <th className="py-2 text-right font-medium">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle/50">
                {recent.map((r) => {
                  const val =
                    tab === 'prod_target'
                      ? r.targetQty
                      : tab === 'prod_actual'
                        ? r.actualQty
                        : tab === 'sales_forecast'
                          ? r.forecastQty
                          : tab === 'sales_actual'
                            ? r.actualQty
                            : r.stockQty;
                  return (
                    <tr key={r.id} className="hover:bg-surface-hover/60">
                      <td className="py-2 pr-3 font-mono tabular-nums text-ink-secondary whitespace-nowrap">
                        {r.periodDate ?? r.transactionDate ?? r.periodMonth?.slice(0, 7)}
                      </td>
                      <td className="py-2 pr-3 font-medium text-ink-primary whitespace-nowrap">
                        {r.productName}
                      </td>
                      {tab !== 'sales_forecast' && (
                        <td className="py-2 pr-3 text-ink-secondary whitespace-nowrap capitalize">
                          {tab === 'prod_target' || tab === 'prod_actual'
                            ? r.periodType === 'daily'
                              ? 'Harian'
                              : r.periodType === 'weekly'
                                ? 'Mingguan'
                                : 'Bulanan'
                            : r.salesCategoryName ?? r.warehouseName}
                        </td>
                      )}
                      <td className="py-2 pr-3 text-right font-mono tabular-nums text-ink-primary">
                        {formatNumber(val)}
                      </td>
                      <td className="py-2 text-right">
                        <button
                          type="button"
                          onClick={() => handleLoadRow(r)}
                          className="text-xs font-medium text-sky-600 hover:underline dark:text-sky-400 whitespace-nowrap"
                        >
                          Edit
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>
      )}

      <ConfirmDialog
        open={confirmOpen}
        title={
          tab === 'stock'
            ? 'Konfirmasi Replace Saldo Stok'
            : mode === 'edit'
              ? 'Konfirmasi Perubahan Data Historis'
              : 'Konfirmasi Simpan Data Baru'
        }
        description="Perubahan akan langsung tersimpan ke PostgreSQL dan tercatat di Audit Log."
        confirmLabel={tab === 'stock' ? 'Replace Stok' : 'Simpan'}
        loading={saving}
        onConfirm={handleSave}
        onCancel={() => setConfirmOpen(false)}
      >
        <div className="space-y-1.5 rounded-md border border-border-subtle bg-canvas p-3 text-xs">
          <div className="flex justify-between">
            <span className="text-ink-secondary">Nama Barang</span>
            <span className="font-medium text-ink-primary">{selectedProduct?.name}</span>
          </div>
          {previousQty !== null && (
            <div className="flex justify-between">
              <span className="text-ink-secondary">Nilai Sebelumnya</span>
              <span className="font-mono tabular-nums text-amber-600 dark:text-amber-300">
                {formatNumber(previousQty)}
              </span>
            </div>
          )}
          <div className="flex justify-between">
            <span className="text-ink-secondary">Nilai Baru</span>
            <span className="font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
              {formatNumber(Number(qty || 0))}
            </span>
          </div>
          {tab === 'stock' && (
            <div className="flex justify-between border-t border-border-subtle pt-1.5">
              <span className="text-ink-secondary">Alasan</span>
              <span className="text-ink-primary">{reason}</span>
            </div>
          )}
        </div>
      </ConfirmDialog>
    </div>
  );
}
