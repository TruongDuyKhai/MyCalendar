import { Hono } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { loginInputSchema, type MeResponse } from '@mc/shared';
import type { AppContext } from '../../context';
import { SESSION_COOKIE } from '../../http/middleware/auth';
import type { HonoEnv } from '../../http/types';
import { parseBody } from '../../http/validate';
import { unauthorized } from '../../lib/errors';

export function authRoutes(ctx: AppContext) {
  const r = new Hono<HonoEnv>();

  r.post('/login', async (c) => {
    const input = await parseBody(c, loginInputSchema);
    const { token, session } = await ctx.services.auth.login(
      input.password,
      c.req.header('user-agent') ?? null,
    );
    setCookie(c, SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: 'Lax',
      secure: ctx.env.cookieSecure,
      path: '/',
      maxAge: Math.floor(ctx.env.sessionTtlMs / 1000),
    });
    const body: MeResponse = { authenticated: true, expiresAt: session.expiresAt.toISOString() };
    return c.json(body);
  });

  r.post('/logout', (c) => {
    const token = getCookie(c, SESSION_COOKIE);
    if (token) ctx.services.auth.logout(token);
    deleteCookie(c, SESSION_COOKIE, { path: '/' });
    return c.json({ ok: true });
  });

  r.get('/me', (c) => {
    const session = c.get('session');
    if (!session) throw unauthorized();
    const body: MeResponse = { authenticated: true, expiresAt: session.expiresAt.toISOString() };
    return c.json(body);
  });

  return r;
}
