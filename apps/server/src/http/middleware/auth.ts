import { getCookie } from 'hono/cookie';
import { createMiddleware } from 'hono/factory';
import { unauthorized } from '../../lib/errors';
import type { AuthService } from '../../modules/auth/auth.service';
import type { HonoEnv } from '../types';

export const SESSION_COOKIE = 'mc_session';

/**
 * Endpoint KHÔNG cần đăng nhập. Mọi đường dẫn khác dưới /api đều bị chặn mặc định.
 * So khớp chính xác (không có dấu "/" cuối).
 */
export const PUBLIC_API_PATHS: ReadonlySet<string> = new Set([
  '/api/system/health',
  '/api/auth/login',
  '/api/auth/logout',
]);

export function requireAuth(auth: AuthService) {
  return createMiddleware<HonoEnv>(async (c, next) => {
    if (PUBLIC_API_PATHS.has(c.req.path)) {
      await next();
      return;
    }
    const token = getCookie(c, SESSION_COOKIE);
    const session = token ? auth.validateSession(token) : null;
    if (!session) throw unauthorized();
    c.set('session', session);
    await next();
  });
}
