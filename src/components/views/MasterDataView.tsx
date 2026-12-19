import React, { useMemo, useState } from 'react';
import { Plus, Search, Pencil, Trash2 } from 'lucide-react';
import { authFetch } from '../../lib/auth.ts';
import type { AllMasterData, RoleCode } from '../../shared/types.ts';
import { ConfirmDialog, Panel } from '../ui/Primitives.tsx';

type EntityKey =
  | 'products'
  | 'brands'
  | 'categories'
  | 'units'
  | 'warehouses'
  | 'sales-categories';

const ENTITY_TABS: Array<{ key: EntityKey; label: string }> = [
  { key: 'products', label: 'Product / SKU' },
  { key: 'brands', label: 'Brand' },
  { key: 'categories', label: 'Category' },
  { key: 'units', label: 'Unit' },
  { key: 'warehouses', label: 'Warehouse' },
  { key: 'sales-categories', label: 'Sales Category' },
];

export function MasterDataView({
  master,
  roleCode,
  onChanged,
  onNotify,
}: {
  master: AllMasterData;
  roleCode: RoleCode;
  onChanged: () => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}) {
  const isAdmin = roleCode === 'admin';
  const [entity, setEntity] = useState<EntityKey>('products');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: number; name: string } | null>(null);
  const [saving, setSaving] = useState(false);

  // Dynamic form state
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [brandId, setBrandId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [unitId, setUnitId] = useState('');
  const [minStock, setMinStock] = useState('0');
  const [location, setLocation] = useState('');
  const [colorHex, setColorHex] = useState('#38bdf8');
  const [sortOrder, setSortOrder] = useState('1');

  const openCreate = () => {
    setEditId(null);
    setCode('');
    setName('');
    setIsActive(true);
    setBrandId(String(master.brands[0]?.id ?? ''));
    setCategoryId(String(master.categories[0]?.id ?? ''));
    setUnitId(String(master.units[0]?.id ?? ''));
    setMinStock('0');
    setLocation('');
    setColorHex('#38bdf8');
    setSortOrder(String(master.salesCategories.length + 1));
    setModalOpen(true);
  };

  const openEdit = (row: Record<string, unknown>) => {
    setEditId(Number(row.id));
    setCode(String(row.skuCode ?? row.code ?? ''));
    setName(String(row.name ?? ''));
    setIsActive(Boolean(row.isActive ?? true));
    setBrandId(String(row.brandId ?? master.brands[0]?.id ?? ''));
    setCategoryId(String(row.categoryId ?? master.categories[0]?.id ?? ''));
    setUnitId(String(row.unitId ?? master.units[0]?.id ?? ''));
    setMinStock(String(row.minStockThreshold ?? 0));
    setLocation(String(row.location ?? ''));
    setColorHex(String(row.colorHex ?? '#38bdf8'));
    setSortOrder(String(row.sortOrder ?? 1));
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      let body: Record<string, unknown> = { code, name, isActive };
      if (entity === 'products') {
        body = {
          skuCode: code,
          name,
          brandId: Number(brandId),
          categoryId: Number(categoryId),
          unitId: Number(unitId),
          minStockThreshold: Number(minStock || 0),
          isActive,
        };
      } else if (entity === 'warehouses') {
        body = { code, name, location, isActive };
      } else if (entity === 'sales-categories') {
        body = { code, name, colorHex, sortOrder: Number(sortOrder || 0), isActive };
      }

      const url = editId ? `/api/v1/master/${entity}/${editId}` : `/api/v1/master/${entity}`;
      const res = await authFetch(url, {
        method: editId ? 'PUT' : 'POST',
        body: JSON.stringify(body),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        onNotify('error', json.error ?? 'Gagal menyimpan master data.');
        return;
      }

      setModalOpen(false);
      onNotify('success', editId ? 'Master data diperbarui.' : 'Master data baru ditambahkan.');
      onChanged();
    } catch (err) {
      console.error('Master save failed:', err);
      onNotify('error', 'Terjadi kesalahan saat menyimpan master data.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      const res = await authFetch(`/api/v1/master/${entity}/${deleteTarget.id}`, {
        method: 'DELETE',
      });
      const json = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) {
        onNotify('error', json.error ?? 'Gagal menghapus data.');
        return;
      }
      setDeleteTarget(null);
      onNotify('success', json.message ?? 'Data berhasil dihapus.');
      onChanged();
    } catch (err) {
      console.error('Master delete failed:', err);
      onNotify('error', 'Gagal menghapus master data.');
    } finally {
      setSaving(false);
    }
  };

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list =
      entity === 'products'
        ? master.products
        : entity === 'brands'
          ? master.brands
          : entity === 'categories'
            ? master.categories
            : entity === 'units'
              ? master.units
              : entity === 'warehouses'
                ? master.warehouses
                : master.salesCategories;
    if (!q) return list;
    return list.filter((item) => JSON.stringify(item).toLowerCase().includes(q));
  }, [entity, master, search]);

  const inputCls =
    'h-9 w-full rounded-md border border-border-subtle bg-canvas px-3 text-xs text-ink-primary focus:border-sky-500 focus:outline-none';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-1 rounded-lg border border-border-subtle bg-surface p-1.5">
        {ENTITY_TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setEntity(t.key)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
              entity === t.key
                ? 'bg-sky-600 text-white'
                : 'text-ink-secondary hover:bg-surface-hover hover:text-ink-primary'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <Panel
        title={ENTITY_TABS.find((t) => t.key === entity)?.label ?? 'Master Data'}
        subtitle={
          isAdmin
            ? 'Penghapusan otomatis menggunakan soft delete jika data sudah terhubung dengan transaksi historis.'
            : 'Mode lihat saja · Perubahan hanya dapat dilakukan oleh Administrator.'
        }
        action={
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-ink-muted" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari data..."
                className="h-8 w-44 rounded-md border border-border-subtle bg-canvas pl-8 pr-2.5 text-xs text-ink-primary focus:border-sky-500 focus:outline-none"
              />
            </div>
            {isAdmin && (
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex h-8 items-center gap-1.5 rounded-md bg-sky-600 px-3 text-xs font-medium text-white hover:bg-sky-500 whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                Tambah Baru
              </button>
            )}
          </div>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-border-subtle text-ink-secondary">
                <th className="py-2 pr-3 font-medium">Kode</th>
                <th className="py-2 pr-3 font-medium">Nama</th>
                {entity === 'products' && (
                  <>
                    <th className="py-2 pr-3 font-medium">Brand · Category</th>
                    <th className="py-2 pr-3 font-medium">Unit</th>
                    <th className="py-2 pr-3 text-right font-medium">Safety Stock</th>
                  </>
                )}
                {entity === 'warehouses' && <th className="py-2 pr-3 font-medium">Lokasi</th>}
                {entity === 'sales-categories' && (
                  <th className="py-2 pr-3 font-medium">Warna Grafik</th>
                )}
                <th className="py-2 pr-3 font-medium">Status</th>
                {isAdmin && <th className="py-2 text-right font-medium">Aksi</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle/50">
              {rows.map((raw) => {
                const r = raw as unknown as Record<string, unknown>;
                return (
                  <tr key={Number(r.id)} className="hover:bg-surface-hover/60">
                    <td className="py-2.5 pr-3 font-mono text-sky-600 dark:text-sky-400 whitespace-nowrap">
                      {String(r.skuCode ?? r.code)}
                    </td>
                    <td className="py-2.5 pr-3 text-ink-primary whitespace-nowrap">
                      {String(r.name)}
                    </td>
                    {entity === 'products' && (
                      <>
                        <td className="py-2.5 pr-3 text-ink-secondary whitespace-nowrap">
                          {String(r.brandName)} · {String(r.categoryName)}
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-ink-secondary">
                          {String(r.unitCode)}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-red-600 dark:text-red-400">
                          {String(r.minStockThreshold ?? 0)}
                        </td>
                      </>
                    )}
                    {entity === 'warehouses' && (
                      <td className="py-2.5 pr-3 text-ink-secondary">{String(r.location ?? '')}</td>
                    )}
                    {entity === 'sales-categories' && (
                      <td className="py-2.5 pr-3">
                        <div className="flex items-center gap-2 font-mono text-[11px] text-ink-secondary">
                          <span
                            className="inline-block h-3 w-3 rounded-xs"
                            style={{ backgroundColor: String(r.colorHex ?? '#38bdf8') }}
                          />
                          {String(r.colorHex ?? '#38bdf8')}
                        </div>
                      </td>
                    )}
                    <td
                      className={`py-2.5 pr-3 font-medium ${
                        r.isActive
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-ink-muted'
                      }`}
                    >
                      {r.isActive ? 'Aktif' : 'Nonaktif'}
                    </td>
                    {isAdmin && (
                      <td className="py-2.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEdit(r)}
                          className="mr-2 inline-flex items-center rounded p-1.5 text-ink-secondary hover:bg-surface-hover hover:text-sky-600 dark:hover:text-sky-400"
                          title="Edit"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setDeleteTarget({ id: Number(r.id), name: String(r.name) })
                          }
                          className="inline-flex items-center rounded p-1.5 text-ink-secondary hover:bg-surface-hover hover:text-red-600 dark:hover:text-red-400"
                          title="Hapus / Nonaktifkan"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>

      {/* Create / Edit modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
          <form
            onSubmit={handleSave}
            className="w-full max-w-md space-y-4 rounded-lg border border-border-strong bg-surface-elevated p-6 shadow-2xl"
          >
            <h3 className="font-display text-base font-semibold text-ink-primary">
              {editId ? 'Edit' : 'Tambah'} {ENTITY_TABS.find((t) => t.key === entity)?.label}
            </h3>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-ink-secondary">
                  {entity === 'products' ? 'Kode SKU' : 'Kode'}
                </label>
                <input
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  className={`${inputCls} font-mono`}
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-ink-secondary">Nama</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className={inputCls}
                  required
                />
              </div>
            </div>

            {entity === 'products' && (
              <>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs text-ink-secondary">Brand</label>
                    <select
                      value={brandId}
                      onChange={(e) => setBrandId(e.target.value)}
                      className={inputCls}
                    >
                      {master.brands.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-ink-secondary">Category</label>
                    <select
                      value={categoryId}
                      onChange={(e) => setCategoryId(e.target.value)}
                      className={inputCls}
                    >
                      {master.categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs text-ink-secondary">Unit</label>
                    <select
                      value={unitId}
                      onChange={(e) => setUnitId(e.target.value)}
                      className={inputCls}
                    >
                      {master.units.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} ({u.code})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-ink-secondary">Safety Stock</label>
                    <input
                      type="number"
                      min="0"
                      value={minStock}
                      onChange={(e) => setMinStock(e.target.value)}
                      className={`${inputCls} font-mono`}
                    />
                  </div>
                </div>
              </>
            )}

            {entity === 'warehouses' && (
              <div>
                <label className="mb-1 block text-xs text-ink-secondary">Lokasi</label>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className={inputCls}
                />
              </div>
            )}

            {entity === 'sales-categories' && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-ink-secondary">Warna Grafik (Hex)</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={colorHex}
                      onChange={(e) => setColorHex(e.target.value)}
                      className="h-9 w-12 cursor-pointer rounded border border-border-subtle bg-canvas p-0.5"
                    />
                    <input
                      type="text"
                      value={colorHex}
                      onChange={(e) => setColorHex(e.target.value)}
                      className={`${inputCls} font-mono`}
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-ink-secondary">Urutan Tampil</label>
                  <input
                    type="number"
                    min="0"
                    value={sortOrder}
                    onChange={(e) => setSortOrder(e.target.value)}
                    className={`${inputCls} font-mono`}
                  />
                </div>
              </div>
            )}

            <label className="flex items-center gap-2 text-xs text-ink-secondary">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="accent-sky-500"
              />
              Aktif
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-md border border-border-strong px-4 py-2 text-xs font-medium text-ink-secondary hover:bg-surface-hover hover:text-ink-primary"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-md bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
              >
                {saving ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus / Nonaktifkan Master Data"
        description={`Apakah Anda yakin ingin menghapus "${deleteTarget?.name ?? ''}"? Jika sudah terhubung dengan transaksi historis, data akan dinonaktifkan (soft delete) secara aman.`}
        confirmLabel="Lanjutkan"
        danger
        loading={saving}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
