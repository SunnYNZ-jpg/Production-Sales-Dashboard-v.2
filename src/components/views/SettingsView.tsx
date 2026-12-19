import React, { useEffect, useState } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { authFetch } from '../../lib/auth.ts';
import { useTheme } from '../../lib/theme.tsx';
import type { DashboardSettingsMap, ThemeMode } from '../../shared/types.ts';
import { Panel } from '../ui/Primitives.tsx';

export function SettingsView({
  settings,
  onSaved,
  onNotify,
}: {
  settings: DashboardSettingsMap;
  onSaved: (next: DashboardSettingsMap) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}) {
  const { mode, resolvedTheme, setMode } = useTheme();
  const [draft, setDraft] = useState<DashboardSettingsMap>(settings);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const saveScope = async (scope: 'global' | 'production' | 'sales' | 'stock') => {
    setSaving(true);
    try {
      const res = await authFetch(`/api/v1/settings/dashboard/${scope}`, {
        method: 'PUT',
        body: JSON.stringify(draft[scope]),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        onNotify('error', json.error ?? 'Gagal menyimpan konfigurasi global.');
        return;
      }
      onSaved(draft);
      onNotify(
        'success',
        `Pengaturan "${scope}" tersimpan permanen di PostgreSQL dan berlaku global.`,
      );
    } catch (err) {
      console.error(err);
      onNotify('error', 'Terjadi kesalahan saat menyimpan pengaturan.');
    } finally {
      setSaving(false);
    }
  };

  const colorInput = (
    label: string,
    value: string,
    onChange: (val: string) => void,
  ) => (
    <div className="flex items-center justify-between gap-3 rounded-md border border-border-subtle bg-canvas px-3 py-2">
      <span className="text-xs text-ink-primary">{label}</span>
      <div className="flex items-center gap-2">
        <span className="font-mono text-[11px] text-ink-secondary">{value}</span>
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-7 w-9 cursor-pointer rounded border border-border-strong bg-transparent p-0.5"
        />
      </div>
    </div>
  );

  const selectCls =
    'h-9 w-full rounded-md border border-border-subtle bg-canvas px-3 text-xs text-ink-primary focus:border-sky-500 focus:outline-none';

  const themeChoices: Array<{
    key: ThemeMode;
    label: string;
    desc: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { key: 'light', label: 'Putih (Terang)', desc: 'Latar putih bersih untuk ruangan terang', icon: Sun },
    { key: 'dark', label: 'Gelap', desc: 'Tampilan gelap nyaman untuk penggunaan lama', icon: Moon },
    {
      key: 'system',
      label: 'Ikuti Sistem',
      desc: `Otomatis menyesuaikan perangkat (${resolvedTheme === 'dark' ? 'Gelap' : 'Putih'})`,
      icon: Monitor,
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
      <div className="space-y-5">
        <Panel
          title="Tema Tampilan"
          subtitle="Pilih tema putih, gelap, atau mengikuti pengaturan sistem perangkat Anda."
        >
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {themeChoices.map((t) => {
              const Icon = t.icon;
              const active = mode === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setMode(t.key)}
                  className={`flex flex-col items-start gap-1.5 rounded-lg border p-3.5 text-left transition-colors ${
                    active
                      ? 'border-sky-500 bg-sky-500/10 text-sky-700 dark:text-sky-300'
                      : 'border-border-subtle bg-canvas text-ink-primary hover:border-border-strong'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span className="text-xs font-semibold">{t.label}</span>
                  <span className="text-[11px] leading-snug text-ink-secondary">{t.desc}</span>
                </button>
              );
            })}
          </div>
        </Panel>

        <Panel
          title="Indikator Achievement & Variance"
          subtitle="Pengaturan warna status angka achievement dan variance. Warna setiap grafik diatur terpisah melalui tombol Customize di masing-masing grafik."
          action={
            <button
              type="button"
              disabled={saving}
              onClick={() => saveScope('global')}
              className="rounded-md bg-sky-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
            >
              Simpan Global
            </button>
          }
        >
          <div className="space-y-2.5">
            {colorInput('Achievement Tinggi (Hijau)', draft.global.achievementHighColor, (v) =>
              setDraft({ ...draft, global: { ...draft.global, achievementHighColor: v } }),
            )}
            {colorInput('Achievement Menengah (Amber)', draft.global.achievementMidColor, (v) =>
              setDraft({ ...draft, global: { ...draft.global, achievementMidColor: v } }),
            )}
            {colorInput('Achievement Rendah (Merah)', draft.global.achievementLowColor, (v) =>
              setDraft({ ...draft, global: { ...draft.global, achievementLowColor: v } }),
            )}
            {colorInput('Variance Positif', draft.global.variancePositiveColor, (v) =>
              setDraft({ ...draft, global: { ...draft.global, variancePositiveColor: v } }),
            )}
            {colorInput('Variance Negatif', draft.global.varianceNegativeColor, (v) =>
              setDraft({ ...draft, global: { ...draft.global, varianceNegativeColor: v } }),
            )}
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 border-t border-border-subtle pt-4">
            <div>
              <label className="mb-1 block text-xs text-ink-secondary">Ambang Hijau (%)</label>
              <input
                type="number"
                min="1"
                max="200"
                value={draft.global.achievementHighThreshold}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    global: {
                      ...draft.global,
                      achievementHighThreshold: Number(e.target.value),
                    },
                  })
                }
                className={`${selectCls} font-mono`}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-ink-secondary">Ambang Amber (%)</label>
              <input
                type="number"
                min="1"
                max="200"
                value={draft.global.achievementMidThreshold}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    global: {
                      ...draft.global,
                      achievementMidThreshold: Number(e.target.value),
                    },
                  })
                }
                className={`${selectCls} font-mono`}
              />
            </div>
          </div>
        </Panel>
      </div>

      <div className="space-y-5">
        <Panel
          title="Tampilan Tabel & Panel Modul"
          subtitle="Pengaturan kepadatan tabel dan panel analitik global."
          action={
            <button
              type="button"
              disabled={saving}
              onClick={async () => {
                await saveScope('global');
                await saveScope('production');
                await saveScope('sales');
                await saveScope('stock');
              }}
              className="rounded-md bg-sky-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
            >
              Simpan Modul
            </button>
          }
        >
          <div className="space-y-3 text-xs text-ink-primary">
            <div>
              <label className="mb-1 block text-xs text-ink-secondary">Kepadatan Tabel Detail</label>
              <select
                value={draft.global.tableDensity}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    global: {
                      ...draft.global,
                      tableDensity: e.target.value as 'compact' | 'comfortable',
                    },
                  })
                }
                className={selectCls}
              >
                <option value="compact">Padat (Compact Operational)</option>
                <option value="comfortable">Lega (Comfortable)</option>
              </select>
            </div>

            <label className="flex items-center gap-2 pt-1">
              <input
                type="checkbox"
                checked={draft.global.showVarianceColumn}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    global: { ...draft.global, showVarianceColumn: e.target.checked },
                  })
                }
                className="accent-sky-500"
              />
              Tampilkan kolom Variance di tabel detail
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={draft.production.showHeatmap}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    production: { ...draft.production, showHeatmap: e.target.checked },
                  })
                }
                className="accent-sky-500"
              />
              Tampilkan Production Heatmap
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={draft.production.showExceptions}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    production: { ...draft.production, showExceptions: e.target.checked },
                  })
                }
                className="accent-sky-500"
              />
              Tampilkan Panel Production Exceptions
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={draft.sales.showCategoryBreakdown}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    sales: { ...draft.sales, showCategoryBreakdown: e.target.checked },
                  })
                }
                className="accent-sky-500"
              />
              Tampilkan Sales by Category
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={draft.stock.lowStockHighlight}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    stock: { ...draft.stock, lowStockHighlight: e.target.checked },
                  })
                }
                className="accent-sky-500"
              />
              Sorot status stok di bawah safety stock pada tabel Stock
            </label>
          </div>
        </Panel>

        <Panel
          title="Kostumisasi Per Grafik (Chart Studio)"
          subtitle="Setiap grafik di Production, Sales, dan Stock memiliki tombol PNG dan Customize."
        >
          <p className="text-xs leading-relaxed text-ink-secondary">
            Klik tombol <strong className="text-ink-primary">Customize</strong> di pojok kanan atas
            setiap grafik untuk mengubah tipe chart (Bar, Stacked Bar, Horizontal Bar, Line,
            Stepped Chart, Area, Stepped Area, Bar + Line, Bar + Stepped), warna setiap seri/gudang,
            memilih seri mana yang menampilkan label data, grid, posisi legenda, dan format sumbu
            tanpa memengaruhi tema antarmuka. Gunakan tombol <strong className="text-ink-primary">PNG</strong> untuk mengunduh grafik sebagai gambar.
          </p>
        </Panel>
      </div>
    </div>
  );
}
