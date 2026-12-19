import * as XLSX from 'xlsx';
import type { AllMasterData } from '../shared/types.ts';
import { exportToCsv, exportToExcel } from './exportUtils.ts';

export type ImportModule =
  | 'prod_target'
  | 'prod_actual'
  | 'sales_forecast'
  | 'sales_actual'
  | 'stock';

export const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_IMPORT_ROWS = 1000;

export interface ImportModuleMeta {
  id: ImportModule;
  label: string;
  description: string;
  columns: string[];
  requiredColumns: string[];
  allowedRoles: string[];
}

export const IMPORT_MODULE_META: Record<ImportModule, ImportModuleMeta> = {
  prod_target: {
    id: 'prod_target',
    label: 'Target Produksi',
    description: 'Import rencana target produksi harian, mingguan, atau bulanan per produk.',
    columns: ['Nama Barang', 'Tipe Periode', 'Tanggal', 'Target Qty', 'Catatan'],
    requiredColumns: ['Nama Barang (atau SKU)', 'Tanggal (YYYY-MM-DD)', 'Target Qty'],
    allowedRoles: ['admin', 'ppic'],
  },
  prod_actual: {
    id: 'prod_actual',
    label: 'Aktual Produksi',
    description: 'Import realisasi hasil produksi harian atau mingguan per produk.',
    columns: ['Nama Barang', 'Tipe Periode', 'Tanggal', 'Aktual Qty', 'Catatan'],
    requiredColumns: ['Nama Barang (atau SKU)', 'Tanggal (YYYY-MM-DD)', 'Aktual Qty'],
    allowedRoles: ['admin', 'production'],
  },
  sales_forecast: {
    id: 'sales_forecast',
    label: 'Forecast Sales',
    description: 'Import proyeksi penjualan bulanan per produk / SKU.',
    columns: ['Nama Barang', 'Bulan', 'Forecast Qty', 'Catatan'],
    requiredColumns: ['Nama Barang (atau SKU)', 'Bulan (YYYY-MM)', 'Forecast Qty'],
    allowedRoles: ['admin', 'sales'],
  },
  sales_actual: {
    id: 'sales_actual',
    label: 'Aktual Sales',
    description: 'Import transaksi penjualan harian per produk dan kategori penjualan.',
    columns: ['Nama Barang', 'Kategori Penjualan', 'Tanggal Transaksi', 'Aktual Qty', 'Catatan'],
    requiredColumns: ['Nama Barang (atau SKU)', 'Kategori Penjualan', 'Tanggal Transaksi (YYYY-MM-DD)', 'Aktual Qty'],
    allowedRoles: ['admin', 'sales'],
  },
  stock: {
    id: 'stock',
    label: 'Replace Stok',
    description: 'Import penggantian saldo stok akhir per produk dan warehouse (tercatat di ledger).',
    columns: ['Nama Barang', 'Warehouse', 'Tanggal Opname', 'Saldo Stok', 'Alasan', 'Catatan'],
    requiredColumns: ['Nama Barang (atau SKU)', 'Warehouse', 'Tanggal Opname (YYYY-MM-DD)', 'Saldo Stok', 'Alasan'],
    allowedRoles: ['admin', 'ppic'],
  },
};

export interface ParsedImportRow {
  rowNumber: number;
  valid: boolean;
  errors: string[];
  display: {
    productName: string;
    secondary: string;
    period: string;
    qty: number | null;
    extra: string;
  };
  payload?: Record<string, unknown>;
}

export interface ImportParseResult {
  fileName: string;
  sheetName: string;
  totalRows: number;
  validCount: number;
  errorCount: number;
  duplicateCount: number;
  rows: ParsedImportRow[];
  fatalError?: string;
}

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function normalizeHeader(raw: string): string {
  return String(raw ?? '')
    .toLowerCase()
    .replace(/[\ufeff()[\]{}]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function getField(row: Record<string, unknown>, aliases: string[]): unknown {
  const keys = Object.keys(row);
  for (const alias of aliases) {
    const normAlias = normalizeHeader(alias);
    for (const k of keys) {
      if (FORBIDDEN_KEYS.has(k)) continue;
      if (normalizeHeader(k) === normAlias) {
        return row[k];
      }
    }
  }
  return undefined;
}

function cleanText(val: unknown): string {
  if (val === null || val === undefined) return '';
  return String(val).trim();
}

function parseLocaleNumber(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : null;
  }
  let s = String(val).trim().replace(/\s+/g, '');
  if (!s) return null;
  // Handle Indonesian format like "1.250,50" vs standard "1250.50"
  if (s.includes('.') && s.includes(',')) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (s.includes(',') && !s.includes('.')) {
    const parts = s.split(',');
    if (parts.length === 2 && parts[1].length <= 2) {
      s = s.replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function parseIsoDate(val: unknown): string | null {
  if (val === null || val === undefined || val === '') return null;

  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return `${val.getFullYear()}-${pad2(val.getMonth() + 1)}-${pad2(val.getDate())}`;
  }

  if (typeof val === 'number' && val > 20000 && val < 90000) {
    const dc = XLSX.SSF.parse_date_code(val);
    if (dc && dc.y && dc.m && dc.d) {
      return `${dc.y}-${pad2(dc.m)}-${pad2(dc.d)}`;
    }
  }

  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const candidate = s.slice(0, 10);
    const d = new Date(`${candidate}T00:00:00Z`);
    if (!Number.isNaN(d.getTime())) return candidate;
  }

  // Support DD/MM/YYYY or DD-MM-YYYY
  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const dd = Number(dmy[1]);
    const mm = Number(dmy[2]);
    const yyyy = Number(dmy[3]);
    if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
      return `${yyyy}-${pad2(mm)}-${pad2(dd)}`;
    }
  }

  return null;
}

function parseIsoMonth(val: unknown): string | null {
  if (val === null || val === undefined || val === '') return null;

  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return `${val.getFullYear()}-${pad2(val.getMonth() + 1)}`;
  }

  if (typeof val === 'number' && val > 20000 && val < 90000) {
    const dc = XLSX.SSF.parse_date_code(val);
    if (dc && dc.y && dc.m) {
      return `${dc.y}-${pad2(dc.m)}`;
    }
  }

  const s = String(val).trim();
  if (/^\d{4}-\d{2}/.test(s)) {
    const m = Number(s.slice(5, 7));
    if (m >= 1 && m <= 12) return s.slice(0, 7);
  }

  // Support MM/YYYY
  const my = s.match(/^(\d{1,2})[/-](\d{4})$/);
  if (my) {
    const mm = Number(my[1]);
    const yyyy = Number(my[2]);
    if (mm >= 1 && mm <= 12) return `${yyyy}-${pad2(mm)}`;
  }

  return null;
}

function parsePeriodType(
  val: unknown,
  allowMonthly: boolean,
): { value: 'daily' | 'weekly' | 'monthly' | null; label: string } {
  const raw = cleanText(val).toLowerCase();
  if (!raw) return { value: 'weekly', label: 'Mingguan' };
  if (['daily', 'harian', 'hari', 'd'].includes(raw)) {
    return { value: 'daily', label: 'Harian' };
  }
  if (['weekly', 'mingguan', 'minggu', 'w'].includes(raw)) {
    return { value: 'weekly', label: 'Mingguan' };
  }
  if (['monthly', 'bulanan', 'bulan', 'm'].includes(raw)) {
    if (allowMonthly) return { value: 'monthly', label: 'Bulanan' };
    return { value: null, label: raw };
  }
  return { value: null, label: raw };
}

export function downloadImportTemplate(
  mod: ImportModule,
  master: AllMasterData,
  format: 'xlsx' | 'csv',
) {
  const meta = IMPORT_MODULE_META[mod];
  const sampleProducts = master.products.filter((p) => p.isActive).slice(0, 2);
  const p1 = sampleProducts[0]?.name ?? 'Keripik Singkong Original 120g';
  const p2 = sampleProducts[1]?.name ?? p1;
  const sc1 = master.salesCategories.find((c) => c.isActive)?.name ?? 'Modern Trade';
  const wh1 = master.warehouses.find((w) => w.isActive)?.name ?? 'Warehouse Utama';

  let sampleRows: Array<Array<string | number>> = [];
  if (mod === 'prod_target') {
    sampleRows = [
      [p1, 'Mingguan', '2026-12-14', 2500, 'Target produksi minggu 51'],
      [p2, 'Harian', '2026-12-15', 600, ''],
    ];
  } else if (mod === 'prod_actual') {
    sampleRows = [
      [p1, 'Mingguan', '2026-12-14', 2420, 'Realisasi minggu 51'],
      [p2, 'Harian', '2026-12-15', 580, ''],
    ];
  } else if (mod === 'sales_forecast') {
    sampleRows = [
      [p1, '2026-12', 3200, 'Forecast bulan Desember'],
      [p2, '2026-12', 1800, ''],
    ];
  } else if (mod === 'sales_actual') {
    sampleRows = [
      [p1, sc1, '2026-12-15', 450, 'Transaksi harian'],
      [p2, sc1, '2026-12-15', 220, ''],
    ];
  } else if (mod === 'stock') {
    sampleRows = [
      [p1, wh1, '2026-12-18', 2100, 'Hasil stock opname mingguan', ''],
      [p2, wh1, '2026-12-18', 1450, 'Hasil stock opname mingguan', ''],
    ];
  }

  const base = `template-import-dpe-food-${mod.replace('_', '-')}`;
  if (format === 'xlsx') {
    exportToExcel(base, meta.label, meta.columns, sampleRows);
  } else {
    exportToCsv(base, meta.columns, sampleRows);
  }
}

export async function parseAndValidateImportFile(
  file: File,
  mod: ImportModule,
  master: AllMasterData,
  defaultStockReason = '',
): Promise<ImportParseResult> {
  const emptyFail = (fatalError: string): ImportParseResult => ({
    fileName: file.name,
    sheetName: '',
    totalRows: 0,
    validCount: 0,
    errorCount: 0,
    duplicateCount: 0,
    rows: [],
    fatalError,
  });

  if (file.size > MAX_IMPORT_FILE_BYTES) {
    return emptyFail('Ukuran file melebihi batas maksimum 5 MB.');
  }

  const ext = file.name.toLowerCase().split('.').pop() ?? '';
  if (!['xlsx', 'xls', 'csv'].includes(ext)) {
    return emptyFail('Format file tidak didukung. Gunakan file .xlsx, .xls, atau .csv.');
  }

  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: true });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    return emptyFail('File tidak memiliki sheet yang dapat dibaca.');
  }

  const worksheet = workbook.Sheets[sheetName];
  const rawObjects = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, {
    defval: '',
    raw: true,
  });

  // Skip completely empty rows
  const nonEmpty = rawObjects.filter((obj) =>
    Object.values(obj).some((v) => cleanText(v) !== ''),
  );

  if (nonEmpty.length === 0) {
    return emptyFail('Tidak ada baris data di dalam file yang diunggah.');
  }

  if (nonEmpty.length > MAX_IMPORT_ROWS) {
    return emptyFail(
      `Jumlah baris (${nonEmpty.length}) melebihi batas maksimum ${MAX_IMPORT_ROWS} baris per import. Bagi file menjadi beberapa bagian.`,
    );
  }

  // Build quick lookup maps (case-insensitive)
  const prodByName = new Map<string, AllMasterData['products'][number]>();
  const prodBySku = new Map<string, AllMasterData['products'][number]>();
  for (const p of master.products) {
    if (!p.isActive) continue;
    prodByName.set(p.name.trim().toLowerCase(), p);
    prodBySku.set(p.skuCode.trim().toLowerCase(), p);
  }

  const scByKey = new Map<string, AllMasterData['salesCategories'][number]>();
  for (const sc of master.salesCategories) {
    if (!sc.isActive) continue;
    scByKey.set(sc.name.trim().toLowerCase(), sc);
    scByKey.set(sc.code.trim().toLowerCase(), sc);
  }

  const whByKey = new Map<string, AllMasterData['warehouses'][number]>();
  for (const wh of master.warehouses) {
    if (!wh.isActive) continue;
    whByKey.set(wh.name.trim().toLowerCase(), wh);
    whByKey.set(wh.code.trim().toLowerCase(), wh);
  }

  const seenKeys = new Set<string>();
  let duplicateCount = 0;

  const parsedRows: ParsedImportRow[] = nonEmpty.map((raw, idx) => {
    const rowNumber = idx + 2; // Excel row index (1 = header)
    const errors: string[] = [];

    const rawProd = cleanText(
      getField(raw, ['nama barang', 'produk', 'nama produk', 'product', 'product name', 'sku', 'kode barang', 'sku code']),
    );
    const product =
      prodByName.get(rawProd.toLowerCase()) ?? prodBySku.get(rawProd.toLowerCase()) ?? null;

    if (!rawProd) {
      errors.push('Nama barang / SKU wajib diisi.');
    } else if (!product) {
      errors.push(`Produk "${rawProd}" tidak ditemukan di Master Data aktif.`);
    }

    const notes = cleanText(getField(raw, ['catatan', 'notes', 'note', 'keterangan'])).slice(0, 400);

    if (mod === 'prod_target' || mod === 'prod_actual') {
      const pt = parsePeriodType(
        getField(raw, ['tipe periode', 'period type', 'periode', 'tipe']),
        mod === 'prod_target',
      );
      if (!pt.value) {
        errors.push(
          mod === 'prod_target'
            ? `Tipe periode "${pt.label}" tidak valid (gunakan Harian/Mingguan/Bulanan).`
            : `Tipe periode "${pt.label}" tidak valid (gunakan Harian/Mingguan).`,
        );
      }

      const periodDate = parseIsoDate(
        getField(raw, ['tanggal', 'tanggal awal', 'awal periode', 'date', 'period date']),
      );
      if (!periodDate) {
        errors.push('Tanggal tidak valid (gunakan format YYYY-MM-DD atau DD/MM/YYYY).');
      }

      const qtyVal = parseLocaleNumber(
        getField(
          raw,
          mod === 'prod_target'
            ? ['target qty', 'target', 'qty target', 'jumlah target', 'qty']
            : ['aktual qty', 'actual qty', 'aktual', 'actual', 'qty aktual', 'jumlah aktual', 'qty'],
        ),
      );
      if (qtyVal === null || qtyVal < 0) {
        errors.push('Kuantitas harus berupa angka valid ≥ 0.');
      }

      if (errors.length === 0 && product && pt.value && periodDate && qtyVal !== null) {
        const key = `${product.id}|${pt.value}|${periodDate}`;
        if (seenKeys.has(key)) duplicateCount++;
        seenKeys.add(key);

        return {
          rowNumber,
          valid: true,
          errors: [],
          display: {
            productName: product.name,
            secondary: pt.label,
            period: periodDate,
            qty: qtyVal,
            extra: notes,
          },
          payload:
            mod === 'prod_target'
              ? {
                  productId: product.id,
                  periodType: pt.value,
                  periodDate,
                  targetQty: qtyVal,
                  notes,
                }
              : {
                  productId: product.id,
                  periodType: pt.value === 'monthly' ? 'weekly' : pt.value,
                  periodDate,
                  actualQty: qtyVal,
                  notes,
                },
        };
      }

      return {
        rowNumber,
        valid: false,
        errors,
        display: {
          productName: product?.name ?? (rawProd || '—'),
          secondary: pt.label || '—',
          period: periodDate ?? cleanText(getField(raw, ['tanggal', 'date'])) ?? '—',
          qty: qtyVal,
          extra: notes,
        },
      };
    }

    if (mod === 'sales_forecast') {
      const period = parseIsoMonth(
        getField(raw, ['bulan', 'bulan forecast', 'period month', 'month', 'periode']),
      );
      if (!period) {
        errors.push('Bulan tidak valid (gunakan format YYYY-MM atau MM/YYYY).');
      }

      const qtyVal = parseLocaleNumber(
        getField(raw, ['forecast qty', 'forecast', 'qty forecast', 'jumlah forecast', 'qty']),
      );
      if (qtyVal === null || qtyVal < 0) {
        errors.push('Kuantitas harus berupa angka valid ≥ 0.');
      }

      if (errors.length === 0 && product && period && qtyVal !== null) {
        const key = `${product.id}|${period}`;
        if (seenKeys.has(key)) duplicateCount++;
        seenKeys.add(key);

        return {
          rowNumber,
          valid: true,
          errors: [],
          display: {
            productName: product.name,
            secondary: 'Per SKU',
            period,
            qty: qtyVal,
            extra: notes,
          },
          payload: {
            productId: product.id,
            periodMonth: period,
            forecastQty: qtyVal,
            notes,
          },
        };
      }

      return {
        rowNumber,
        valid: false,
        errors,
        display: {
          productName: product?.name ?? (rawProd || '—'),
          secondary: 'Per SKU',
          period: period ?? '—',
          qty: qtyVal,
          extra: notes,
        },
      };
    }

    if (mod === 'sales_actual') {
      const rawSc = cleanText(
        getField(raw, ['kategori penjualan', 'sales category', 'kanal', 'channel', 'kategori']),
      );
      const sc = scByKey.get(rawSc.toLowerCase()) ?? null;
      if (!rawSc) {
        errors.push('Kategori penjualan wajib diisi.');
      } else if (!sc) {
        errors.push(`Kategori penjualan "${rawSc}" tidak ditemukan di Master Data aktif.`);
      }

      const period = parseIsoDate(
        getField(raw, ['tanggal transaksi', 'tanggal', 'transaction date', 'date']),
      );
      if (!period) {
        errors.push('Tanggal transaksi tidak valid (gunakan YYYY-MM-DD atau DD/MM/YYYY).');
      }

      const qtyVal = parseLocaleNumber(
        getField(raw, ['aktual qty', 'actual qty', 'aktual sales', 'actual sales', 'aktual', 'actual', 'qty']),
      );
      if (qtyVal === null || qtyVal < 0) {
        errors.push('Kuantitas harus berupa angka valid ≥ 0.');
      }

      if (errors.length === 0 && product && sc && period && qtyVal !== null) {
        const key = `${product.id}|${sc.id}|${period}`;
        if (seenKeys.has(key)) duplicateCount++;
        seenKeys.add(key);

        return {
          rowNumber,
          valid: true,
          errors: [],
          display: {
            productName: product.name,
            secondary: sc.name,
            period,
            qty: qtyVal,
            extra: notes,
          },
          payload: {
            productId: product.id,
            salesCategoryId: sc.id,
            transactionDate: period,
            actualQty: qtyVal,
            notes,
          },
        };
      }

      return {
        rowNumber,
        valid: false,
        errors,
        display: {
          productName: product?.name ?? (rawProd || '—'),
          secondary: sc?.name ?? (rawSc || '—'),
          period: period ?? '—',
          qty: qtyVal,
          extra: notes,
        },
      };
    }

    // stock
    const rawWh = cleanText(getField(raw, ['warehouse', 'gudang', 'nama warehouse', 'nama gudang']));
    const wh = whByKey.get(rawWh.toLowerCase()) ?? null;
    if (!rawWh) {
      errors.push('Warehouse wajib diisi.');
    } else if (!wh) {
      errors.push(`Warehouse "${rawWh}" tidak ditemukan di Master Data aktif.`);
    }

    const periodDate = parseIsoDate(
      getField(raw, ['tanggal opname', 'tanggal', 'period date', 'date', 'periode']),
    );
    if (!periodDate) {
      errors.push('Tanggal opname tidak valid (gunakan YYYY-MM-DD atau DD/MM/YYYY).');
    }

    const qtyVal = parseLocaleNumber(
      getField(raw, ['saldo stok', 'stok', 'stock qty', 'stock', 'stok akhir', 'qty']),
    );
    if (qtyVal === null || qtyVal < 0) {
      errors.push('Saldo stok harus berupa angka valid ≥ 0.');
    }

    const rowReason =
      cleanText(getField(raw, ['alasan', 'reason', 'alasan replace'])) ||
      defaultStockReason.trim();
    if (!rowReason) {
      errors.push('Alasan replace stok wajib diisi (di kolom Alasan atau kolom Alasan Default).');
    }

    if (errors.length === 0 && product && wh && periodDate && qtyVal !== null && rowReason) {
      const key = `${product.id}|${wh.id}|${periodDate}`;
      if (seenKeys.has(key)) duplicateCount++;
      seenKeys.add(key);

      return {
        rowNumber,
        valid: true,
        errors: [],
        display: {
          productName: product.name,
          secondary: wh.name,
          period: periodDate,
          qty: qtyVal,
          extra: rowReason,
        },
        payload: {
          productId: product.id,
          warehouseId: wh.id,
          periodDate,
          stockQty: qtyVal,
          reason: rowReason.slice(0, 300),
          notes,
        },
      };
    }

    return {
      rowNumber,
      valid: false,
      errors,
      display: {
        productName: product?.name ?? (rawProd || '—'),
        secondary: wh?.name ?? (rawWh || '—'),
        period: periodDate ?? '—',
        qty: qtyVal,
        extra: rowReason,
      },
    };
  });

  const validCount = parsedRows.filter((r) => r.valid).length;
  const errorCount = parsedRows.length - validCount;

  return {
    fileName: file.name,
    sheetName,
    totalRows: parsedRows.length,
    validCount,
    errorCount,
    duplicateCount,
    rows: parsedRows,
  };
}
