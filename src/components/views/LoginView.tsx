import React, { useMemo } from 'react';
import { SignIn } from '@clerk/react';
import { KeyRound, Loader2, LogOut, RefreshCw } from 'lucide-react';
import { ThemeSwitcher, useTheme } from '../../lib/theme.tsx';
import { DpeLogo } from '../ui/Primitives.tsx';

export function LoginView({
  errorMessage,
  clerkConfigured = true,
  missingPublishable = false,
  missingSecret = false,
  clerkDomain = null,
  signedInError = false,
  onRetry,
  onSignOut,
}: {
  errorMessage?: string | null;
  clerkConfigured?: boolean;
  missingPublishable?: boolean;
  missingSecret?: boolean;
  clerkDomain?: string | null;
  signedInError?: boolean;
  onRetry?: () => void;
  onSignOut?: () => void;
}) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';

  const signInAppearance = useMemo(
    () => ({
      variables: {
        colorPrimary: '#0284c7',
        colorBackground: isDark ? '#111827' : '#ffffff',
        colorForeground: isDark ? '#f1f5f9' : '#0f172a',
        colorMutedForeground: isDark ? '#94a3b8' : '#475569',
        colorInput: isDark ? '#0b0f19' : '#f8fafc',
        colorInputForeground: isDark ? '#f1f5f9' : '#0f172a',
        colorNeutral: isDark ? '#f1f5f9' : '#0f172a',
        borderRadius: '0.5rem',
      },
      elements: {
        cardBox: 'border border-border-subtle shadow-none rounded-lg',
        card: 'shadow-none',
        headerTitle: 'font-display',
        socialButtonsBlockButton:
          'border border-border-strong hover:bg-surface-hover',
        footerActionLink: 'text-sky-600 dark:text-sky-400',
      },
    }),
    [isDark],
  );

  return (
    <div className="grid min-h-screen bg-canvas text-ink-primary lg:grid-cols-12">
      {/* Left branding / operational context column */}
      <div className="relative flex flex-col justify-between overflow-hidden border-b border-border-subtle bg-surface p-8 lg:col-span-7 lg:border-b-0 lg:border-r lg:p-14">
        {/* Theme-matched decorative vector art background */}
        <img
          src={
            isDark
              ? '/src/assets/images/login_bg_geo_dark_1797671441893.jpg'
              : '/src/assets/images/login_bg_geo_light_1797671442338.jpg'
          }
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className={`pointer-events-none absolute inset-0 h-full w-full select-none object-cover object-right-bottom ${
            isDark ? 'opacity-90' : 'opacity-95'
          }`}
        />
        {/* Soft gradient scrim so typography stays crisp across all viewport sizes */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-surface via-surface/80 to-transparent lg:via-surface/40"
        />

        <div className="relative z-10 flex items-center justify-between gap-4">
          <DpeLogo />
          <ThemeSwitcher />
        </div>

        <div className="relative z-10 my-16 max-w-md lg:my-auto">
          <h1 className="font-display text-3xl font-bold leading-tight tracking-tight text-ink-primary sm:text-4xl">
            Production &amp; Sales Dashboard
          </h1>
        </div>

        <p className="relative z-10 text-xs text-ink-muted">
          DPE Food · Internal Operations Platform
        </p>
      </div>

      {/* Right Clerk login / setup column */}
      <div className="flex items-center justify-center p-8 lg:col-span-5 lg:p-14">
        {!clerkConfigured ? (
          <div className="w-full max-w-md rounded-lg border border-border-subtle bg-surface p-7">
            <div className="flex items-center gap-2.5 text-amber-600 dark:text-amber-400">
              <KeyRound className="h-5 w-5 shrink-0" />
              <h2 className="font-display text-lg font-semibold text-ink-primary">
                Konfigurasi Autentikasi Clerk
              </h2>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-ink-secondary">
              {errorMessage ? (
                <>
                  Instance Clerk{' '}
                  {clerkDomain ? (
                    <code className="font-mono font-semibold text-ink-primary">{clerkDomain}</code>
                  ) : null}{' '}
                  tidak dapat diakses atau mengembalikan error{' '}
                  <strong className="text-red-600 dark:text-red-400">{errorMessage}</strong>.
                  Periksa apakah instance masih aktif di dashboard Clerk, lalu perbarui kedua kunci
                  pada panel <strong>Settings → Secrets</strong>.
                </>
              ) : (
                <>
                  Autentikasi aplikasi sudah dialihkan ke <strong>Clerk</strong>. Tambahkan dua
                  kunci berikut dari dashboard Clerk Anda pada panel{' '}
                  <strong>Settings → Secrets</strong>, lalu muat ulang halaman ini.
                </>
              )}
            </p>

            <div className="mt-4 space-y-2.5 text-xs">
              <div
                className={`rounded-md border p-3 ${
                  missingPublishable
                    ? 'border-amber-500/40 bg-amber-50 text-amber-900 dark:bg-amber-950/30 dark:text-amber-200'
                    : 'border-emerald-500/40 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold">VITE_CLERK_PUBLISHABLE_KEY</span>
                  <span className="text-[11px] font-medium">
                    {missingPublishable ? 'Belum diatur' : 'Tersedia'}
                  </span>
                </div>
                <p className="mt-1 text-[11px] opacity-85">
                  Diawali dengan <code className="font-mono">pk_test_...</code> atau{' '}
                  <code className="font-mono">pk_live_...</code>
                </p>
              </div>

              <div
                className={`rounded-md border p-3 ${
                  missingSecret
                    ? 'border-amber-500/40 bg-amber-50 text-amber-900 dark:bg-amber-950/30 dark:text-amber-200'
                    : 'border-emerald-500/40 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold">CLERK_SECRET_KEY</span>
                  <span className="text-[11px] font-medium">
                    {missingSecret ? 'Belum diatur' : 'Tersedia'}
                  </span>
                </div>
                <p className="mt-1 text-[11px] opacity-85">
                  Diawali dengan <code className="font-mono">sk_test_...</code> atau{' '}
                  <code className="font-mono">sk_live_...</code> (hanya di server)
                </p>
              </div>
            </div>

            <ol className="mt-4 list-decimal space-y-1 pl-4 text-xs text-ink-secondary">
              <li>Buat aplikasi di dashboard Clerk (clerk.com).</li>
              <li>Salin Publishable Key dan Secret Key dari menu API Keys.</li>
              <li>Masukkan kedua kunci ke panel Secrets, lalu segarkan pratinjau.</li>
            </ol>

            {onRetry && (
              <div className="mt-4">
                <button
                  type="button"
                  onClick={onRetry}
                  className="inline-flex h-8 items-center gap-2 rounded-md bg-sky-600 px-3.5 text-xs font-semibold text-white hover:bg-sky-500"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Coba Lagi
                </button>
              </div>
            )}

            <p className="mt-4 border-t border-border-subtle pt-3 text-[11px] text-ink-muted">
              Akun Anda yang sudah terdaftar di PostgreSQL (berdasarkan email) akan otomatis
              mempertahankan role dan seluruh data operasionalnya saat masuk melalui Clerk.
            </p>
          </div>
        ) : signedInError ? (
          <div className="w-full max-w-md rounded-lg border border-border-subtle bg-surface p-7">
            <h2 className="font-display text-base font-semibold text-ink-primary">
              Gagal Memuat Profil Pengguna
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-red-700 dark:text-red-300">
              {errorMessage || 'Sesi Anda aktif, tetapi profil DPE Food belum dapat dimuat.'}
            </p>
            <div className="mt-5 flex items-center gap-2.5">
              {onRetry && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="inline-flex h-9 items-center gap-2 rounded-md bg-sky-600 px-4 text-xs font-semibold text-white hover:bg-sky-500"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Coba Lagi
                </button>
              )}
              {onSignOut && (
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex h-9 items-center gap-2 rounded-md border border-border-subtle px-4 text-xs font-medium text-ink-secondary hover:bg-surface-hover hover:text-ink-primary"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Keluar
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="flex w-full max-w-md flex-col items-center">
            {errorMessage && (
              <div className="mb-4 w-full rounded-md border border-red-500/40 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:bg-red-950/50 dark:text-red-200">
                {errorMessage}
              </div>
            )}
            <SignIn
              routing="hash"
              fallbackRedirectUrl="/"
              appearance={signInAppearance}
              fallback={
                <div className="flex h-64 w-full max-w-[400px] items-center justify-center rounded-lg border border-border-subtle bg-surface">
                  <Loader2 className="h-6 w-6 animate-spin text-sky-600" />
                </div>
              }
            />
          </div>
        )}
      </div>
    </div>
  );
}
