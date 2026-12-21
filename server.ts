import path from 'node:path';
import express from 'express';
import { createApiApp } from './server/createApp.ts';
import { ensureStorageFolderInitialized } from './server/r2Storage.ts';

const PORT = Number(process.env['PORT'] || 3000);

async function startServer() {
  const app = createApiApp();
  const retentionSweep = app.locals['runRetentionMaintenance'];
  if (typeof retentionSweep === 'function') {
    const configuredInterval = Number(process.env['RETENTION_SWEEP_INTERVAL_MS']);
    const intervalMs = Number.isFinite(configuredInterval) && configuredInterval > 0
      ? Math.min(24 * 60 * 60 * 1000, Math.max(60 * 1000, configuredInterval))
      : 60 * 60 * 1000;
    void Promise.resolve(retentionSweep()).catch((error: unknown) => {
      console.error('Initial card-retention sweep failed:', error);
    });
    const retentionTimer = setInterval(() => {
      void Promise.resolve(retentionSweep()).catch((error: unknown) => {
        console.error('Scheduled card-retention sweep failed:', error);
      });
    }, intervalMs);
    retentionTimer.unref();
  }

  app.use('/embed', (_req, res, next) => {
    res.removeHeader('X-Frame-Options');
    res.setHeader('Content-Security-Policy', 'frame-ancestors *');
    next();
  });

  if (process.env['NODE_ENV'] !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  void ensureStorageFolderInitialized().catch((err) => {
    console.warn('Storage folder initialization skipped:', err);
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`LogToCard server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
