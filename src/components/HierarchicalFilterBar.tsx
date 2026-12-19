import React, { useMemo, useRef, useState, useEffect } from 'react';
import { ChevronDown, Download, FileSpreadsheet, FileText, RotateCcw, Search } from 'lucide-react';
import type { AllMasterData } from '../shared/types.ts';
import type { ExportFormat } from '../lib/exportUtils.ts';

export interface DashboardFilterState {
  dateFrom: string;
  dateTo: string;
  brandId: string;
  categoryId: string;
  skuIds: number[];
  warehouseIds: number[];
  grouping: 'daily' | 'weekly' | 'monthly';
}

export function HierarchicalFilterBar({
  master,
  filters,
  onChange,
  onReset,
  onExport,
  showWarehouseControl = false,
  showGroupingControl = false,
}: {
  master: AllMasterData;
  filters: DashboardFilterState;
  onChange: (next: DashboardFilterState) => void;
  onReset: () => void;
  onExport?: (format: ExportFormat) => void;
  showWarehouseControl?: boolean;
  showGroupingControl?: boolean;
}) {
  const [skuOpen, setSkuOpen] = useState(false);
  const [skuSearch, setSkuSearch] = useState('');
  const [whOpen, setWhOpen] = useState(false);
  const [whSearch, setWhSearch] = useState('');
  const [exportOpen, setExportOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const whDropdownRef = useRef<HTMLDivElement>(null);
  const exportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setSkuOpen(false);
      }
      if (whDropdownRef.current && !whDropdownRef.current.contains(e.target as Node)) {
        setWhOpen(false);
      }
      if (exportRef.current && !exportRef.current.contains(e.target as Node)) {
        setExportOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  // Hierarchical categories filtered by selected Brand
  const availableCategories = useMemo(() => {
    if (!filters.brandId) return master.categories.filter((c) => c.isActive);
    const bid = Number(filters.brandId);
    const validCatIds = new Set(
      master.products.filter((p) => p.brandId === bid).map((p) => p.categoryId),
    );
    return master.categories.filter((c) => c.isActive && validCatIds.has(c.id));
  }, [master.categories, master.products, filters.brandId]);

  // Hierarchical SKUs filtered by selected Brand & Category
  const availableProducts = useMemo(() => {
    return master.products.filter((p) => {
      if (filters.brandId && p.brandId !== Number(filters.brandId)) return false;
      if (filters.categoryId && p.categoryId !== Number(filters.categoryId)) return false;
      return true;
    });
  }, [master.products, filters.brandId, filters.categoryId]);

  const filteredProductsForDropdown = useMemo(() => {
    const q = skuSearch.trim().toLowerCase();
    if (!q) return availableProducts;
    return availableProducts.filter(
      (p) =>
        p.skuCode.toLowerCase().includes(q) || p.name.toLowerCase().includes(q),
    );
  }, [availableProducts, skuSearch]);

  const handleBrandChange = (brandId: string) => {
    const validProdIds = new Set(
      master.products
        .filter((p) => !brandId || p.brandId === Number(brandId))
        .map((p) => p.id),
    );
    const validCatIds = new Set(
      master.products
        .filter((p) => !brandId || p.brandId === Number(brandId))
        .map((p) => p.categoryId),
    );
    onChange({
      ...filters,
      brandId,
      categoryId:
        filters.categoryId && validCatIds.has(Number(filters.categoryId))
          ? filters.categoryId
          : '',
      skuIds: filters.skuIds.filter((id) => validProdIds.has(id)),
    });
  };

  const handleCategoryChange = (categoryId: string) => {
    const validProdIds = new Set(
      master.products
        .filter((p) => {
          if (filters.brandId && p.brandId !== Number(filters.brandId)) return false;
          if (categoryId && p.categoryId !== Number(categoryId)) return false;
          return true;
        })
        .map((p) => p.id),
    );
    onChange({
      ...filters,
      categoryId,
      skuIds: filters.skuIds.filter((id) => validProdIds.has(id)),
    });
  };

  const activeWarehouses = useMemo(
    () => master.warehouses.filter((w) => w.isActive),
    [master.warehouses],
  );

  const filteredWarehousesForDropdown = useMemo(() => {
    const q = whSearch.trim().toLowerCase();
    if (!q) return activeWarehouses;
    return activeWarehouses.filter(
      (w) => w.name.toLowerCase().includes(q) || w.code.toLowerCase().includes(q),
    );
  }, [activeWarehouses, whSearch]);

  const toggleSku = (productId: number) => {
    const exists = filters.skuIds.includes(productId);
    onChange({
      ...filters,
      skuIds: exists
        ? filters.skuIds.filter((id) => id !== productId)
        : [...filters.skuIds, productId],
    });
  };

  const toggleWarehouse = (warehouseId: number) => {
    const exists = filters.warehouseIds.includes(warehouseId);
    onChange({
      ...filters,
      warehouseIds: exists
        ? filters.warehouseIds.filter((id) => id !== warehouseId)
        : [...filters.warehouseIds, warehouseId],
    });
  };

  const inputCls =
    'h-9 rounded-md border border-border-subtle bg-canvas px-2.5 text-xs text-ink-primary focus:border-sky-500 focus:outline-none';

  return (
    <div className="flex flex-wrap items-end gap-2.5 rounded-lg border border-border-subtle bg-surface px-4 py-3">
      <div className="flex flex-col gap-1">
        <label className="text-[11px] text-ink-secondary">Dari Tanggal</label>
        <input
          type="date"
          value={filters.dateFrom}
          onChange={(e) => onChange({ ...filters, dateFrom: e.target.value })}
          className={`${inputCls} font-mono tabular-nums`}
        />
      </div>

      <div className="flex flex-col gap-1">
        <label className="text-[11px] text-ink-secondary">Sampai Tanggal</label>
        <input
          type="date"
          value={filters.dateTo}
          onChange={(e) => onChange({ ...filters, dateTo: e.target.value })}
          className={`${inputCls} font-mono tabular-nums`}
        />
      </div>

      <div className="flex flex-col gap-1">
        <label className="text-[11px] text-ink-secondary">Brand</label>
        <select
          value={filters.brandId}
          onChange={(e) => handleBrandChange(e.target.value)}
          className={`${inputCls} min-w-[130px]`}
        >
          <option value="">Semua Brand</option>
          {master.brands
            .filter((b) => b.isActive)
            .map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
        </select>
      </div>

      <div className="flex flex-col gap-1">
        <label className="text-[11px] text-ink-secondary">Category</label>
        <select
          value={filters.categoryId}
          onChange={(e) => handleCategoryChange(e.target.value)}
          className={`${inputCls} min-w-[140px]`}
        >
          <option value="">Semua Category</option>
          {availableCategories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      {/* Multi-select Produk / Barang */}
      <div className="relative flex flex-col gap-1" ref={dropdownRef}>
        <label className="text-[11px] text-ink-secondary">Produk / Barang</label>
        <button
          type="button"
          onClick={() => setSkuOpen((prev) => !prev)}
          className={`${inputCls} flex min-w-[185px] items-center justify-between gap-2 whitespace-nowrap`}
        >
          <span className="truncate">
            {filters.skuIds.length === 0
              ? `Semua Barang (${availableProducts.length})`
              : `${filters.skuIds.length} Barang dipilih`}
          </span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
        </button>

        {skuOpen && (
          <div className="absolute left-0 top-[62px] z-30 w-72 rounded-md border border-border-strong bg-surface-elevated p-2 shadow-2xl">
            <div className="relative mb-2">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-ink-muted" />
              <input
                type="text"
                value={skuSearch}
                onChange={(e) => setSkuSearch(e.target.value)}
                placeholder="Cari nama barang..."
                className="h-8 w-full rounded border border-border-subtle bg-canvas pl-8 pr-2 text-xs text-ink-primary focus:border-sky-500 focus:outline-none"
              />
            </div>
            <div className="mb-1.5 flex items-center justify-between px-1 text-[11px]">
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...filters,
                    skuIds: availableProducts.map((p) => p.id),
                  })
                }
                className="text-sky-600 hover:underline dark:text-sky-400"
              >
                Pilih semua
              </button>
              <button
                type="button"
                onClick={() => onChange({ ...filters, skuIds: [] })}
                className="text-ink-secondary hover:text-ink-primary"
              >
                Bersihkan
              </button>
            </div>
            <div className="max-h-56 space-y-0.5 overflow-y-auto">
              {filteredProductsForDropdown.map((p) => {
                const checked = filters.skuIds.includes(p.id);
                return (
                  <label
                    key={p.id}
                    className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-xs hover:bg-surface-hover"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSku(p.id)}
                      className="h-3.5 w-3.5 rounded border-border-strong bg-canvas accent-sky-500"
                    />
                    <span className="truncate text-ink-primary">{p.name}</span>
                  </label>
                );
              })}
              {filteredProductsForDropdown.length === 0 && (
                <p className="py-4 text-center text-xs text-ink-muted">Barang tidak ditemukan.</p>
              )}
            </div>
          </div>
        )}
      </div>

      {showWarehouseControl && (
        <div className="relative flex flex-col gap-1" ref={whDropdownRef}>
          <label className="text-[11px] text-ink-secondary">Warehouse</label>
          <button
            type="button"
            onClick={() => setWhOpen((prev) => !prev)}
            className={`${inputCls} flex min-w-[185px] items-center justify-between gap-2 whitespace-nowrap`}
          >
            <span className="truncate">
              {filters.warehouseIds.length === 0
                ? `Semua Warehouse (${activeWarehouses.length})`
                : `${filters.warehouseIds.length} Warehouse dipilih`}
            </span>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
          </button>

          {whOpen && (
            <div className="absolute left-0 top-[62px] z-30 w-64 rounded-md border border-border-strong bg-surface-elevated p-2 shadow-2xl">
              <div className="relative mb-2">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-ink-muted" />
                <input
                  type="text"
                  value={whSearch}
                  onChange={(e) => setWhSearch(e.target.value)}
                  placeholder="Cari nama warehouse..."
                  className="h-8 w-full rounded border border-border-subtle bg-canvas pl-8 pr-2 text-xs text-ink-primary focus:border-sky-500 focus:outline-none"
                />
              </div>
              <div className="mb-1.5 flex items-center justify-between px-1 text-[11px]">
                <button
                  type="button"
                  onClick={() =>
                    onChange({
                      ...filters,
                      warehouseIds: activeWarehouses.map((w) => w.id),
                    })
                  }
                  className="text-sky-600 hover:underline dark:text-sky-400"
                >
                  Pilih semua
                </button>
                <button
                  type="button"
                  onClick={() => onChange({ ...filters, warehouseIds: [] })}
                  className="text-ink-secondary hover:text-ink-primary"
                >
                  Bersihkan
                </button>
              </div>
              <div className="max-h-56 space-y-0.5 overflow-y-auto">
                {filteredWarehousesForDropdown.map((w) => {
                  const checked = filters.warehouseIds.includes(w.id);
                  return (
                    <label
                      key={w.id}
                      className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-xs hover:bg-surface-hover"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleWarehouse(w.id)}
                        className="h-3.5 w-3.5 rounded border-border-strong bg-canvas accent-sky-500"
                      />
                      <span className="truncate text-ink-primary">{w.name}</span>
                    </label>
                  );
                })}
                {filteredWarehousesForDropdown.length === 0 && (
                  <p className="py-4 text-center text-xs text-ink-muted">
                    Warehouse tidak ditemukan.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {showGroupingControl && (
        <div className="flex flex-col gap-1">
          <label className="text-[11px] text-ink-secondary">Rekap Tren</label>
          <div className="flex h-9 items-center rounded-md border border-border-subtle bg-canvas p-0.5">
            {(['daily', 'weekly', 'monthly'] as const).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => onChange({ ...filters, grouping: g })}
                className={`h-full rounded px-2.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                  filters.grouping === g
                    ? 'bg-sky-600 text-white'
                    : 'text-ink-secondary hover:text-ink-primary'
                }`}
              >
                {g === 'daily' ? 'Harian' : g === 'weekly' ? 'Mingguan' : 'Bulanan'}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="ml-auto flex items-center gap-2 pt-4">
        <button
          type="button"
          onClick={onReset}
          className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border-subtle px-3 text-xs font-medium text-ink-secondary hover:bg-surface-hover hover:text-ink-primary whitespace-nowrap shrink-0"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset
        </button>

        {onExport && (
          <div className="relative" ref={exportRef}>
            <button
              type="button"
              onClick={() => setExportOpen((prev) => !prev)}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border-subtle bg-surface-elevated px-3 text-xs font-medium text-ink-primary hover:bg-surface-hover whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
              Ekspor
              <ChevronDown className="h-3.5 w-3.5 text-ink-muted" />
            </button>

            {exportOpen && (
              <div className="absolute right-0 top-[42px] z-30 w-44 rounded-md border border-border-strong bg-surface-elevated p-1 shadow-xl">
                <button
                  type="button"
                  onClick={() => {
                    setExportOpen(false);
                    onExport('csv');
                  }}
                  className="flex w-full items-center gap-2.5 rounded px-2.5 py-2 text-left text-xs text-ink-primary hover:bg-surface-hover"
                >
                  <Download className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                  Ekspor CSV (.csv)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExportOpen(false);
                    onExport('xlsx');
                  }}
                  className="flex w-full items-center gap-2.5 rounded px-2.5 py-2 text-left text-xs text-ink-primary hover:bg-surface-hover"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  Ekspor Excel (.xlsx)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExportOpen(false);
                    onExport('pdf');
                  }}
                  className="flex w-full items-center gap-2.5 rounded px-2.5 py-2 text-left text-xs text-ink-primary hover:bg-surface-hover"
                >
                  <FileText className="h-3.5 w-3.5 text-red-600 dark:text-red-400" />
                  Ekspor PDF (.pdf)
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
