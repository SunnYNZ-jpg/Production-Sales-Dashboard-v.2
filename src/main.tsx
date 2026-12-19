import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ClerkProvider } from '@clerk/react';
import { ThemeProvider } from './lib/theme.tsx';
import { FullScreenLoader } from './components/ui/Primitives.tsx';
import { LoginView } from './components/views/LoginView.tsx';
import App from './App.tsx';
import './index.css';

interface AuthConfigResponse {
  provider: string;
  configured: boolean;
  hasPublishableKey: boolean;
  hasSecretKey: boolean;
  publishableKey: string | null;
  clerkDomain?: string | null;
  instanceError?: string | null;
}

function ClerkBootstrap() {
  const buildTimeKey = (import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string | undefined)?.trim();
  const [ready, setReady] = useState(false);
  const [publishableKey, setPublishableKey] = useState<string>(buildTimeKey || '');
  const [hasSecretKey, setHasSecretKey] = useState<boolean>(false);
  const [clerkDomain, setClerkDomain] = useState<string | null>(null);
  const [instanceError, setInstanceError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setReady(false);
    async function loadAuthConfig() {
      try {
        const res = await fetch('/api/config/auth', { cache: 'no-store' });
        if (res.ok) {
          const data = (await res.json()) as AuthConfigResponse;
          if (!cancelled) {
            if (data.publishableKey) {
              setPublishableKey(data.publishableKey);
            }
            setHasSecretKey(Boolean(data.hasSecretKey));
            setClerkDomain(data.clerkDomain ?? null);
            setInstanceError(data.instanceError ?? null);
          }
        }
      } catch (err) {
        console.error('Failed to load auth config:', err);
      } finally {
        if (!cancelled) setReady(true);
      }
    }
    void loadAuthConfig();
    return () => {
      cancelled = true;
    };
  }, [buildTimeKey, attempt]);

  if (!ready) {
    return <FullScreenLoader label="Menyiapkan autentikasi DPE Food..." />;
  }

  if (!publishableKey || !hasSecretKey || instanceError) {
    return (
      <LoginView
        clerkConfigured={false}
        missingPublishable={!publishableKey}
        missingSecret={!hasSecretKey}
        clerkDomain={clerkDomain}
        errorMessage={instanceError}
        onRetry={() => setAttempt((a) => a + 1)}
      />
    );
  }

  return (
    <ClerkProvider
      key={publishableKey}
      publishableKey={publishableKey}
      afterSignOutUrl="/"
      signInFallbackRedirectUrl="/"
      signUpFallbackRedirectUrl="/"
    >
      <App />
    </ClerkProvider>
  );
}

createRoot(document.getElementById('root')!).render(
  <ThemeProvider>
    <ClerkBootstrap />
  </ThemeProvider>,
);
