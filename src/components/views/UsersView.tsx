import React, { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { authFetch } from '../../lib/auth.ts';
import type { RoleCode, UserManagementItem } from '../../shared/types.ts';
import { ROLE_LABELS } from '../../shared/types.ts';
import { Panel, TableSkeleton } from '../ui/Primitives.tsx';

export function UsersView({
  currentUserId,
  onNotify,
}: {
  currentUserId: number;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}) {
  const [users, setUsers] = useState<UserManagementItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [roleCode, setRoleCode] = useState<RoleCode>('production');
  const [submitting, setSubmitting] = useState(false);

  const loadUsers = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/v1/users');
      const json = (await res.json()) as { users: UserManagementItem[]; error?: string };
      if (!res.ok) {
        onNotify('error', json.error ?? 'Gagal memuat daftar pengguna.');
        return;
      }
      setUsers(json.users);
    } catch (err) {
      console.error(err);
      onNotify('error', 'Gagal memuat daftar pengguna.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadUsers();
  }, []);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await authFetch('/api/v1/users', {
        method: 'POST',
        body: JSON.stringify({ email, fullName, roleCode, isActive: true }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        onNotify('error', json.error ?? 'Gagal menambahkan pengguna.');
        return;
      }
      setEmail('');
      setFullName('');
      onNotify('success', 'Pengguna berhasil didaftarkan dan siap masuk dengan Google.');
      await loadUsers();
    } catch (err) {
      console.error(err);
      onNotify('error', 'Gagal menambahkan pengguna.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdate = async (
    id: number,
    patch: { roleCode?: RoleCode; isActive?: boolean },
  ) => {
    try {
      const res = await authFetch(`/api/v1/users/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        onNotify('error', json.error ?? 'Gagal memperbarui pengguna.');
        return;
      }
      onNotify('success', 'Hak akses pengguna diperbarui dan dicatat di Audit Log.');
      await loadUsers();
    } catch (err) {
      console.error(err);
      onNotify('error', 'Gagal memperbarui pengguna.');
    }
  };

  const inputCls =
    'h-9 rounded-md border border-border-subtle bg-canvas px-3 text-xs text-ink-primary focus:border-sky-500 focus:outline-none';

  return (
    <div className="space-y-5">
      <Panel
        title="Daftarkan Pengguna Baru"
        subtitle="Pra-daftarkan email Google dan tetapkan role RBAC sebelum pengguna login."
      >
        <form onSubmit={handleInvite} className="grid grid-cols-1 gap-3 sm:grid-cols-12">
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="nama@perusahaan.com"
            className={`${inputCls} sm:col-span-4`}
            required
          />
          <input
            type="text"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Nama Lengkap"
            className={`${inputCls} sm:col-span-4`}
            required
          />
          <select
            value={roleCode}
            onChange={(e) => setRoleCode(e.target.value as RoleCode)}
            className={`${inputCls} sm:col-span-2`}
          >
            {Object.entries(ROLE_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md bg-sky-600 px-3 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50 sm:col-span-2 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            Tambah
          </button>
        </form>
      </Panel>

      <Panel
        title="Daftar Pengguna & Hak Akses"
        subtitle={`${users.length} akun terdaftar di database`}
      >
        {loading ? (
          <TableSkeleton rows={5} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border-subtle text-ink-secondary">
                  <th className="py-2 pr-3 font-medium">Nama</th>
                  <th className="py-2 pr-3 font-medium">Email</th>
                  <th className="py-2 pr-3 font-medium">Role RBAC</th>
                  <th className="py-2 pr-3 font-medium">Login Terakhir</th>
                  <th className="py-2 text-right font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle/50">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-surface-hover/60">
                    <td className="py-2.5 pr-3 font-medium text-ink-primary whitespace-nowrap">
                      {u.fullName}
                      {u.id === currentUserId && (
                        <span className="ml-2 text-[11px] font-normal text-sky-600 dark:text-sky-400">
                          (Anda)
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-ink-secondary">{u.email}</td>
                    <td className="py-2.5 pr-3">
                      <select
                        value={u.roleCode}
                        onChange={(e) =>
                          handleUpdate(u.id, { roleCode: e.target.value as RoleCode })
                        }
                        className="h-8 rounded border border-border-subtle bg-canvas px-2 text-xs text-ink-primary focus:border-sky-500 focus:outline-none"
                      >
                        {Object.entries(ROLE_LABELS).map(([k, label]) => (
                          <option key={k} value={k}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2.5 pr-3 font-mono tabular-nums text-ink-muted whitespace-nowrap">
                      {u.lastLoginAt
                        ? u.lastLoginAt.slice(0, 16).replace('T', ' ')
                        : 'Belum pernah login'}
                    </td>
                    <td className="py-2.5 text-right">
                      <button
                        type="button"
                        disabled={u.id === currentUserId}
                        onClick={() => handleUpdate(u.id, { isActive: !u.isActive })}
                        className={`rounded border px-2.5 py-1 text-[11px] font-medium disabled:opacity-40 ${
                          u.isActive
                            ? 'border-emerald-500/35 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40'
                            : 'border-border-strong text-ink-secondary hover:bg-surface-hover'
                        }`}
                      >
                        {u.isActive ? 'Aktif' : 'Nonaktif'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
