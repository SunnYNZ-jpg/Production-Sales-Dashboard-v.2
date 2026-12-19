import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { authFetch } from '../../lib/auth.ts';
import {
  IMPORT_MODULE_META,
  MAX_IMPORT_ROWS,
  downloadImportTemplate,
  parseAndValidateImportFile,
  type ImportModule,
  type ImportParseResult,
} from '../../lib/importUtils.ts';
import type { AllMasterData, RoleCode } from '../../shared/types.ts';
import { formatNumber } from '../../shared/types.ts';
import { ConfirmDialog, KpiRow, Panel } from '../ui/Primitives.tsx';

export function ImportDataPanel({
  master,
  roleCode,
  onImported,
  onNotify,
}: {
  master: AllMasterData;
  roleCode: RoleCode;
  onImported: () => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}) {
  const allowedModules = useMemo<ImportModule[]>(() => {
    return (Object.keys(IMPORT_MODULE_META) as ImportModule[]).filter((m) =>
      IMPORT_MODULE_META[m].allowedRoles.includes(roleCode),
    );
  }, [roleCode]);

  const [moduleKey, setModuleKey] = useState<ImportModule>(allowedModules[0] ?? 'prod_target');
  const [defaultReason, setDefaultReason] = useState('Import stock opname Excel/CSV');
  const [dragActive, setDragActive] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [filterMode, setFilterMode] = useState<'all' | 'valid' | 'error'>('all');
  const [result, setResult] = useState<ImportParseResult | null>(null);
  const [lastSummary, setLastSummary] = useState<{
    fileName: string;
    totalRows: number;
    createdCount: number;
    updatedCount: number;
    dedupedCount: number;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const currentMeta = IMPORT_MODULE_META[moduleKey];

  const handleModuleChange = (next: ImportModule) => {
    setModuleKey(next);
    setResult(null);
    setLastSummary(null);
    setFilterMode('all');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setParsing(true);
    setLastSummary(null);
    setFilterMode('all');
    try {
      const parsed = await parseAndValidateImportFile(
        file,
        moduleKey,
        master,
        moduleKey === 'stock' ? defaultReason : '',
      );
      setResult(parsed);
      if (parsed.fatalError) {
        onNotify('error', parsed.fatalError);
      } else if (parsed.validCount === 0) {
        onNotify('error', `Tidak ada baris valid dari ${parsed.totalRows} baris di file.`);
      } else if (parsed.errorCount > 0) {
        onNotify(
          'info',
          `${parsed.validCount} baris siap diimport, ${parsed.errorCount} baris perlu diperbaiki.`,
        );
      } else {
        onNotify('success', `${parsed.validCount} baris valid dan siap diimport.`);
      }
    } catch (err) {
      console.error('File parse error:', err);
      onNotify('error', 'Gagal membaca file. Pastikan file Excel/CSV tidak rusak atau terenkripsi.');
    } finally {
      setParsing(false);
    }
  };

  const handleReset = () => {
    setResult(null);
    setLastSummary(null);
    setFilterMode('all');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleConfirmImport = async () => {
    if (!result) return;
    const validPayloads = result.rows.filter((r) => r.valid && r.payload).map((r) => r.payload!);
    if (validPayloads.length === 0) return;

    setImporting(true);
    try {
      const res = await authFetch(`/api/v1/import/${moduleKey}`, {
        method: 'POST',
        body: JSON.stringify({
          fileName: result.fileName,
          rows: validPayloads,
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        fileName?: string;
        totalRows?: number;
        createdCount?: number;
        updatedCount?: number;
        dedupedCount?: number;
      };
      if (!res.ok) {
        onNotify('error', json.error ?? 'Gagal menyimpan data import ke database.');
        return;
      }

      setConfirmOpen(false);
      setLastSummary({
        fileName: json.fileName ?? result.fileName,
        totalRows: json.totalRows ?? validPayloads.length,
        createdCount: json.createdCount ?? 0,
        updatedCount: json.updatedCount ?? 0,
        dedupedCount: json.dedupedCount ?? 0,
      });
      setResult(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      onNotify(
        'success',
        `Import selesai: ${json.createdCount ?? 0} data baru ditambahkan, ${json.updatedCount ?? 0} data diperbarui.`,
      );
      onImported();
    } catch (err) {
      console.error('Import commit error:', err);
      onNotify('error', 'Terjadi kesalahan jaringan saat memproses import.');
    } finally {
      setImporting(false);
    }
  };

  const filteredPreview = useMemo(() => {
    if (!result) return [];
    if (filterMode === 'valid') return result.rows.filter((r) => r.valid);
    if (filterMode === 'error') return result.rows.filter((r) => !r.valid);
    return result.rows;
  }, [result, filterMode]);

  const secondaryHeader =
    moduleKey === 'prod_target' || moduleKey === 'prod_actual'
      ? 'Tipe Periode'
      : moduleKey === 'stock'
        ? 'Warehouse'
        : moduleKey === 'sales_forecast'
          ? 'Cakupan'
          : 'Kategori Penjualan';

  const periodHeader =
    moduleKey === 'sales_forecast'
      ? 'Bulan'
      : moduleKey === 'stock'
        ? 'Tanggal Opname'
        : 'Tanggal';

  return (
    <div className="space-y-5">
      {/* Step 1: Select module & download template */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <Panel
          title="1. Pilih Jenis Data & Unduh Template"
          subtitle="Pilih modul target sesuai hak akses Anda, lalu gunakan template agar format kolom sesuai"
          className="xl:col-span-5"
        >
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {allowedModules.map((mod) => {
                const meta = IMPORT_MODULE_META[mod];
                const active = mod === moduleKey;
                return (
                  <button
                    key={mod}
                    type="button"
                    onClick={() => handleModuleChange(mod)}
                    className={`rounded-md border px-3 py-2.5 text-left transition-colors ${
                      active
                        ? 'border-sky-500 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                        : 'border-border-subtle bg-canvas text-ink-secondary hover:border-border-strong hover:text-ink-primary'
                    }`}
                  >
                    <p className="text-xs font-semibold">{meta.label}</p>
                  </button>
                );
              })}
            </div>

            <div className="rounded-md border border-border-subtle bg-canvas p-3 text-xs">
              <p className="text-ink-secondary">{currentMeta.description}</p>
              <p className="mt-2 font-medium text-ink-primary">Kolom Wajib:</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] text-ink-secondary">
                {currentMeta.requiredColumns.map((col) => (
                  <li key={col}>{col}</li>
                ))}
              </ul>
              <p className="mt-2 text-[11px] text-ink-muted">
                Tip: Nama produk dicocokkan dengan <strong>Nama Barang</strong> atau{' '}
                <strong>Kode SKU</strong> aktif di Master Data. Data dengan kombinasi periode &amp;
                produk yang sama akan otomatis diperbarui tanpa duplikasi.
              </p>
            </div>

            {moduleKey === 'stock' && (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-ink-secondary">
                  Alasan Default Replace Stok (dipakai jika kolom Alasan kosong)
                </label>
                <input
                  type="text"
                  value={defaultReason}
                  onChange={(e) => setDefaultReason(e.target.value)}
                  placeholder="Contoh: Hasil stock opname mingguan"
                  className="h-9 w-full rounded-md border border-border-subtle bg-canvas px-3 text-xs text-ink-primary focus:border-sky-500 focus:outline-none"
                />
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  downloadImportTemplate(moduleKey, master, 'xlsx');
                  onNotify('success', `Template Excel ${currentMeta.label} berhasil diunduh.`);
                }}
                className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-md border border-border-subtle bg-surface-elevated px-3 text-xs font-medium text-ink-primary hover:bg-surface-hover whitespace-nowrap"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                Template Excel (.xlsx)
              </button>
              <button
                type="button"
                onClick={() => {
                  downloadImportTemplate(moduleKey, master, 'csv');
                  onNotify('success', `Template CSV ${currentMeta.label} berhasil diunduh.`);
                }}
                className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-md border border-border-subtle bg-surface-elevated px-3 text-xs font-medium text-ink-primary hover:bg-surface-hover whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                Template CSV (.csv)
              </button>
            </div>
          </div>
        </Panel>

        {/* Step 2: Upload dropzone */}
        <Panel
          title="2. Unggah File Excel atau CSV"
          subtitle={`Mendukung .xlsx, .xls, dan .csv · Maks. 5 MB dan ${formatNumber(MAX_IMPORT_ROWS)} baris per import`}
          className="xl:col-span-7"
        >
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              const file = e.dataTransfer.files?.[0];
              void handleFile(file);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`flex min-h-[245px] cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed p-6 text-center transition-colors ${
              dragActive
                ? 'border-sky-500 bg-sky-500/10'
                : 'border-border-strong bg-canvas hover:border-sky-500/60 hover:bg-surface-hover/40'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => void handleFile(e.target.files?.[0])}
            />
            {parsing ? (
              <>
                <Loader2 className="h-9 w-9 animate-spin text-sky-500" />
                <p className="mt-3 text-sm font-medium text-ink-primary">
                  Membaca &amp; memvalidasi isi file...
                </p>
              </>
            ) : (
              <>
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-sky-500/15 text-sky-600 dark:text-sky-400">
                  <Upload className="h-6 w-6" />
                </div>
                <p className="mt-3 text-sm font-semibold text-ink-primary">
                  Seret &amp; lepas file di sini, atau klik untuk memilih file
                </p>
                <p className="mt-1 text-xs text-ink-secondary">
                  Data target: <strong>{currentMeta.label}</strong> (.xlsx, .xls, .csv)
                </p>
                <p className="mt-2 font-mono text-[11px] text-ink-muted">
                  Kolom: {currentMeta.columns.join(' · ')}
                </p>
              </>
            )}
          </div>

          {lastSummary && (
            <div className="mt-4 flex items-start gap-3 rounded-md border border-emerald-500/40 bg-emerald-50 p-3.5 text-xs text-emerald-900 dark:bg-emerald-950/35 dark:text-emerald-200">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <div>
                <p className="font-semibold">
                  Import "{lastSummary.fileName}" berhasil disimpan ke database.
                </p>
                <p className="mt-0.5">
                  Total diproses: <strong className="font-mono">{lastSummary.totalRows}</strong> ·
                  Data baru: <strong className="font-mono">{lastSummary.createdCount}</strong> ·
                  Diperbarui: <strong className="font-mono">{lastSummary.updatedCount}</strong>
                  {lastSummary.dedupedCount > 0 && (
                    <>
                      {' '}
                      · Duplikat digabung:{' '}
                      <strong className="font-mono">{lastSummary.dedupedCount}</strong>
                    </>
                  )}
                </p>
              </div>
            </div>
          )}

          {result?.fatalError && (
            <div className="mt-4 flex items-start gap-3 rounded-md border border-red-500/40 bg-red-50 p-3.5 text-xs text-red-800 dark:bg-red-950/35 dark:text-red-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
              <p>{result.fatalError}</p>
            </div>
          )}
        </Panel>
      </div>

      {/* Step 3: Preview & validation table */}
      {result && !result.fatalError && (
        <>
          <KpiRow
            items={[
              {
                label: 'Total Baris File',
                value: formatNumber(result.totalRows),
                sublabel: result.fileName,
              },
              {
                label: 'Siap Import (Valid)',
                value: formatNumber(result.validCount),
                sublabel: 'Lolos seluruh validasi',
                accentColor: '#16a34a',
              },
              {
                label: 'Perlu Perbaikan',
                value: formatNumber(result.errorCount),
                sublabel: 'Akan dilewati saat import',
                accentColor: result.errorCount > 0 ? '#dc2626' : '#64748b',
              },
              {
                label: 'Duplikat di File',
                value: formatNumber(result.duplicateCount),
                sublabel: 'Baris terakhir yang dipakai',
                accentColor: result.duplicateCount > 0 ? '#d97706' : '#64748b',
              },
              {
                label: 'Sheet Dibaca',
                value: result.sheetName || '—',
                sublabel: currentMeta.label,
              },
            ]}
          />

          <Panel
            title="3. Pratinjau & Hasil Validasi Data"
            subtitle={`Menampilkan ${filteredPreview.length} dari ${result.totalRows} baris`}
            action={
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center rounded-md border border-border-subtle bg-canvas p-0.5">
                  {(
                    [
                      ['all', `Semua (${result.totalRows})`],
                      ['valid', `Valid (${result.validCount})`],
                      ['error', `Error (${result.errorCount})`],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setFilterMode(key)}
                      className={`rounded px-2.5 py-1 text-[11px] font-medium whitespace-nowrap ${
                        filterMode === key
                          ? 'bg-surface text-ink-primary shadow-xs dark:bg-surface-elevated'
                          : 'text-ink-secondary hover:text-ink-primary'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border-subtle px-2.5 text-xs text-ink-secondary hover:bg-surface-hover hover:text-ink-primary whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Batal
                </button>
                <button
                  type="button"
                  disabled={result.validCount === 0 || importing}
                  onClick={() => setConfirmOpen(true)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md bg-sky-600 px-3.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50 whitespace-nowrap"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Import {result.validCount} Baris Valid
                </button>
              </div>
            }
          >
            <div className="max-h-[420px] overflow-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-surface text-ink-secondary">
                  <tr className="border-b border-border-subtle">
                    <th className="py-2 pr-3 font-medium">Baris</th>
                    <th className="py-2 pr-3 font-medium">Nama Barang</th>
                    <th className="py-2 pr-3 font-medium">{secondaryHeader}</th>
                    <th className="py-2 pr-3 font-medium">{periodHeader}</th>
                    <th className="py-2 pr-3 text-right font-medium">Qty</th>
                    <th className="py-2 pr-3 font-medium">
                      {moduleKey === 'stock' ? 'Alasan' : 'Catatan'}
                    </th>
                    <th className="py-2 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle/50">
                  {filteredPreview.slice(0, 250).map((r) => (
                    <tr
                      key={r.rowNumber}
                      className={
                        r.valid
                          ? 'hover:bg-surface-hover/60'
                          : 'bg-red-50/60 hover:bg-red-50 dark:bg-red-950/20 dark:hover:bg-red-950/35'
                      }
                    >
                      <td className="py-2 pr-3 font-mono tabular-nums text-ink-muted whitespace-nowrap">
                        #{r.rowNumber}
                      </td>
                      <td className="py-2 pr-3 font-medium text-ink-primary whitespace-nowrap">
                        {r.display.productName}
                      </td>
                      <td className="py-2 pr-3 text-ink-secondary whitespace-nowrap">
                        {r.display.secondary}
                      </td>
                      <td className="py-2 pr-3 font-mono tabular-nums text-ink-secondary whitespace-nowrap">
                        {r.display.period}
                      </td>
                      <td className="py-2 pr-3 text-right font-mono tabular-nums text-ink-primary whitespace-nowrap">
                        {r.display.qty !== null ? formatNumber(r.display.qty, 2) : '—'}
                      </td>
                      <td className="max-w-[200px] truncate py-2 pr-3 text-ink-secondary">
                        {r.display.extra || '—'}
                      </td>
                      <td className="py-2">
                        {r.valid ? (
                          <span className="font-medium text-emerald-600 dark:text-emerald-400">
                            Siap
                          </span>
                        ) : (
                          <span className="text-red-600 dark:text-red-400">
                            {r.errors.join(' ')}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {filteredPreview.length > 250 && (
                <p className="py-3 text-center text-[11px] text-ink-muted">
                  Menampilkan 250 baris pertama dari {filteredPreview.length} baris untuk menjaga
                  performa browser. Seluruh baris valid tetap akan diimport.
                </p>
              )}
            </div>
          </Panel>
        </>
      )}

      <ConfirmDialog
        open={confirmOpen}
        title={`Konfirmasi Import ${currentMeta.label}`}
        description="Baris valid akan langsung disimpan ke PostgreSQL (memperbarui data lama jika kunci kombinasi sama) dan dicatat di Audit Log."
        confirmLabel={`Import ${result?.validCount ?? 0} Baris`}
        loading={importing}
        onConfirm={handleConfirmImport}
        onCancel={() => setConfirmOpen(false)}
      >
        <div className="space-y-1.5 rounded-md border border-border-subtle bg-canvas p-3 text-xs">
          <div className="flex justify-between">
            <span className="text-ink-secondary">Nama File</span>
            <span className="truncate font-medium text-ink-primary max-w-[220px]">
              {result?.fileName}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-ink-secondary">Jenis Data</span>
            <span className="font-medium text-ink-primary">{currentMeta.label}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-ink-secondary">Baris Valid yang Diimport</span>
            <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
              {formatNumber(result?.validCount ?? 0)}
            </span>
          </div>
          {(result?.errorCount ?? 0) > 0 && (
            <div className="flex justify-between">
              <span className="text-ink-secondary">Baris Error (Dilewati)</span>
              <span className="font-mono text-red-600 dark:text-red-400">
                {formatNumber(result?.errorCount ?? 0)}
              </span>
            </div>
          )}
        </div>
      </ConfirmDialog>
    </div>
  );
}
