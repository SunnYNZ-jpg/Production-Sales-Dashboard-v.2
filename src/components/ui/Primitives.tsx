import React from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

export function DpeLogo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
      <div className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-md border border-border-subtle bg-white p-0.5 shadow-xs">
        <img
          src="/assets/aistudio/1717389605_9e7d5049.jpg"
          alt="Logo DPE Food"
          className="h-full w-full object-contain"
        />
      </div>
      {!compact && (
        <span className="font-display text-base font-bold tracking-tight text-ink-primary">
          DPE Food
        </span>
      )}
    </div>
  );
}

export function Panel({
  title,
  subtitle,
  action,
  children,
  className = '',
}: {
  title?: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-lg border border-border-subtle bg-surface ${className}`}
    >
      {(title || action) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle px-5 py-3.5">
          <div className="min-w-0">
            {title && (
              <h3 className="truncate font-display text-sm font-semibold text-ink-primary">
                {title}
              </h3>
            )}
            {subtitle && (
              <p className="mt-0.5 text-xs text-ink-secondary">{subtitle}</p>
            )}
          </div>
          {action && <div className="flex items-center gap-2 shrink-0">{action}</div>}
        </div>
      )}
      <div className="p-5">{children}</div>
    </section>
  );
}

export interface KpiItem {
  label: string;
  value: string;
  sublabel?: string;
  accentColor?: string;
}

export function KpiRow({ items }: { items: KpiItem[] }) {
  return (
    <div className="grid grid-cols-2 divide-y divide-border-subtle overflow-hidden rounded-lg border border-border-subtle bg-surface sm:grid-cols-3 lg:grid-cols-5 lg:divide-x lg:divide-y-0">
      {items.map((item) => (
        <div key={item.label} className="px-5 py-4">
          <p className="text-xs font-medium text-ink-secondary">{item.label}</p>
          <p
            className="mt-1.5 font-mono text-2xl font-semibold tracking-tight tabular-nums text-ink-primary"
            style={item.accentColor ? { color: item.accentColor } : undefined}
          >
            {item.value}
          </p>
          {item.sublabel && (
            <p className="mt-1 text-xs text-ink-muted">{item.sublabel}</p>
          )}
        </div>
      ))}
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Simpan Perubahan',
  cancelLabel = 'Batal',
  danger = false,
  loading = false,
  children,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  loading?: boolean;
  children?: React.ReactNode;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-lg border border-border-strong bg-surface-elevated p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="font-display text-base font-semibold text-ink-primary">{title}</h3>
            <p className="mt-1 text-sm text-ink-secondary">{description}</p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded p-1 text-ink-secondary hover:bg-surface-hover hover:text-ink-primary"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {children && <div className="mt-4">{children}</div>}
        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="rounded-md border border-border-strong bg-transparent px-4 py-2 text-xs font-medium text-ink-secondary hover:bg-surface-hover hover:text-ink-primary whitespace-nowrap shrink-0"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className={`rounded-md px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 disabled:opacity-50 ${
              danger
                ? 'bg-red-600 hover:bg-red-500'
                : 'bg-sky-600 hover:bg-sky-500'
            }`}
          >
            {loading ? 'Memproses...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function ToastBanner({
  toast,
  onDismiss,
}: {
  toast: { type: 'success' | 'error' | 'info'; message: string } | null;
  onDismiss: () => void;
}) {
  if (!toast) return null;
  const Icon =
    toast.type === 'success'
      ? CheckCircle2
      : toast.type === 'error'
        ? AlertCircle
        : Info;
  const tone =
    toast.type === 'success'
      ? 'border-emerald-500/40 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/90 dark:text-emerald-100'
      : toast.type === 'error'
        ? 'border-red-500/40 bg-red-50 text-red-900 dark:bg-red-950/90 dark:text-red-100'
        : 'border-sky-500/40 bg-sky-50 text-sky-900 dark:bg-slate-900/95 dark:text-sky-100';

  return (
    <div
      className={`fixed bottom-5 right-5 z-50 flex max-w-md items-center gap-3 rounded-lg border px-4 py-3 text-sm shadow-xl ${tone}`}
    >
      <Icon className="h-4 w-4 shrink-0" />
      <span className="flex-1">{toast.message}</span>
      <button
        type="button"
        onClick={onDismiss}
        className="rounded p-0.5 opacity-75 hover:opacity-100"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center py-12 text-center">
      <p className="font-display text-sm font-semibold text-ink-primary">{title}</p>
      <p className="mt-1 max-w-sm text-xs text-ink-secondary">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 rounded-md bg-sky-600 px-4 py-2 text-xs font-medium text-white hover:bg-sky-500 whitespace-nowrap shrink-0"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function TableSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="space-y-2 py-2">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="h-9 w-full animate-pulse rounded bg-surface-hover"
        />
      ))}
    </div>
  );
}

export function FullScreenLoader({ label = 'Memuat DPE Food...' }: { label?: string }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-canvas text-ink-primary">
      <DpeLogo />
      <div className="h-1 w-40 overflow-hidden rounded bg-surface-hover">
        <div className="h-full w-1/2 animate-pulse rounded bg-sky-500" />
      </div>
      <p className="text-xs text-ink-secondary">{label}</p>
    </div>
  );
}
