import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { serveStatic } from '@hono/node-server/serve-static';
import type { Hono } from 'hono';
import type { HonoEnv } from './types';

/**
 * Production: phục vụ web đã build (apps/web/dist) trên cùng port với API.
 * Đường dẫn không phải /api và không phải file tĩnh → trả index.html (SPA).
 * Trả về false nếu chưa build web.
 */
export function mountWebApp(app: Hono<HonoEnv>, distDir: string): boolean {
  const indexFile = path.join(distDir, 'index.html');
  if (!existsSync(indexFile)) return false;
  const indexHtml = readFileSync(indexFile, 'utf8');

  app.use('/*', serveStatic({ root: distDir }));
  app.get('*', (c) => {
    if (c.req.path === '/api' || c.req.path.startsWith('/api/')) return c.notFound();
    return c.html(indexHtml);
  });
  return true;
}
