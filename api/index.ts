import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApiApp } from '../server/createApp.ts';

const app = createApiApp();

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

  return app(req, res);
}
