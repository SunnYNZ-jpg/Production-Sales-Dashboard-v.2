import type { RoleCode } from '../shared/types.ts';

export const ROLE_DEFINITIONS: Array<{
  code: RoleCode;
  name: string;
  description: string;
  permissions: string[];
}> = [
  {
    code: 'admin',
    name: 'Administrator',
    description: 'Akses penuh ke seluruh modul, manajemen pengguna, master data, pengaturan global, dan audit log.',
    permissions: [
      'dashboard.production.view',
      'dashboard.sales.view',
      'dashboard.stock.view',
      'production.target.write',
      'production.actual.write',
      'sales.forecast.write',
      'sales.actual.write',
      'stock.replace',
      'master.view',
      'master.write',
      'users.manage',
      'settings.manage',
      'audit.view',
    ],
  },
  {
    code: 'ppic',
    name: 'PPIC',
    description: 'Melihat dashboard produksi & stok, mengelola target produksi dan penggantian stok barang jadi.',
    permissions: [
      'dashboard.production.view',
      'dashboard.stock.view',
      'production.target.write',
      'stock.replace',
      'master.view',
    ],
  },
  {
    code: 'production',
    name: 'Production',
    description: 'Melihat dashboard produksi & stok, menginput dan mengedit aktual produksi.',
    permissions: [
      'dashboard.production.view',
      'dashboard.stock.view',
      'production.actual.write',
      'master.view',
    ],
  },
  {
    code: 'sales',
    name: 'Sales',
    description: 'Melihat dashboard penjualan, mengelola forecast bulanan dan transaksi aktual penjualan.',
    permissions: [
      'dashboard.sales.view',
      'sales.forecast.write',
      'sales.actual.write',
      'master.view',
    ],
  },
  {
    code: 'management',
    name: 'Management',
    description: 'Akses hanya baca ke seluruh dashboard dan laporan operasional.',
    permissions: [
      'dashboard.production.view',
      'dashboard.sales.view',
      'dashboard.stock.view',
      'master.view',
    ],
  },
];

export function hasRole(roleCode: RoleCode | undefined, allowed: RoleCode[]): boolean {
  if (!roleCode) return false;
  return allowed.includes(roleCode);
}
