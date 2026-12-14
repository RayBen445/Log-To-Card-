import path from 'node:path';
import express from 'express';
import { createApiApp } from './server/createApp.ts';
import { ensureStorageFolderInitialized } from './server/r2Storage.ts';

const PORT = Number(process.env['PORT'] || 3000);

async function startServer() {
  const app = createApiApp();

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
