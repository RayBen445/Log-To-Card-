import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Express, Request, Response } from 'express';
import { createApiApp } from '../server/createApp.ts';

let cachedApp: Express | null = null;

function getApp(): Express {
  if (!cachedApp) {
    cachedApp = createApiApp();
  }
  return cachedApp;
}

function sendJsonFallbackError(res: ServerResponse, status: number, message: string) {
  if (res.headersSent) {
    res.end();
    return;
  }
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify({ error: message }));
}

export default function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.url) {
    try {
      const parsed = new URL(req.url, 'http://localhost');
      const rewrittenPath = parsed.searchParams.get('__vpath');
      if (rewrittenPath && rewrittenPath.startsWith('/')) {
        parsed.searchParams.delete('__vpath');
        const remainingQuery = parsed.searchParams.toString();
        req.url = remainingQuery
          ? `${rewrittenPath}?${remainingQuery}`
          : rewrittenPath;
      }
    } catch {
      // Keep original req.url if URL parsing fails
    }
  }

  try {
    const app = getApp();
    return app(req as Request, res as Response, (err?: unknown) => {
      if (!err) {
        sendJsonFallbackError(res, 404, 'API endpoint not found.');
        return;
      }
      console.error('Unhandled Express handler error:', err);
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'A server error occurred while processing this request.';
      sendJsonFallbackError(res, 500, message);
    });
  } catch (err) {
    console.error('API function invocation failed:', err);
    const message =
      err instanceof Error && err.message
        ? err.message
        : 'API server failed to initialize.';
    sendJsonFallbackError(res, 500, message);
    return undefined;
  }
}
