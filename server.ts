import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import masterRouter from './src/server/routes/master.ts';
import operationsRouter from './src/server/routes/operations.ts';
import dashboardsRouter from './src/server/routes/dashboards.ts';
import adminRouter from './src/server/routes/admin.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  // Serve favicon cleanly to avoid browser 404 requests
  app.get('/favicon.ico', (_req, res) => {
    res.sendFile(path.resolve(__dirname, 'public/assets/aistudio/1717389605_9e7d5049.jpg'));
  });

  // Lightweight health check (no eager DB probe on boot)
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', app: 'DPE Food' });
  });

  // Public auth provider configuration (publishable key only — never expose secret keys)
  app.get('/api/config/auth', (_req, res) => {
    const publishableKey = (
      process.env.VITE_CLERK_PUBLISHABLE_KEY ||
      process.env.CLERK_PUBLISHABLE_KEY ||
      ''
    ).trim();
    const hasSecret = Boolean((process.env.CLERK_SECRET_KEY || '').trim());
    res.json({
      provider: 'clerk',
      configured: Boolean(publishableKey && hasSecret),
      hasPublishableKey: Boolean(publishableKey),
      hasSecretKey: hasSecret,
      publishableKey: publishableKey || null,
    });
  });

  // Protected API v1 routes
  app.get('/api/v1/auth/me', requireAuth, (req: AuthRequest, res) => {
    res.json({ user: req.appUser });
  });

  app.post('/api/v1/auth/logout', requireAuth, (_req: AuthRequest, res) => {
    res.json({ success: true });
  });

  app.use('/api/v1/master', requireAuth, masterRouter);
  app.use('/api/v1', requireAuth, operationsRouter);
  app.use('/api/v1', requireAuth, dashboardsRouter);
  app.use('/api/v1', requireAuth, adminRouter);

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT ?? 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`DPE Food server running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
