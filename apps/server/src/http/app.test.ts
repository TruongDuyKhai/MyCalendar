import { describe, expect, it } from 'vitest';
import type { SystemStatusResponse } from '@mc/shared';
import { hashPassword } from '../lib/password';
import { createTestContext } from '../test/helpers';
import { createHttpApp } from './app';

const PASSWORD = 'test-password-123';

async function setup() {
  const { ctx, runtime } = createTestContext({ passwordHash: await hashPassword(PASSWORD) });
  return createHttpApp(ctx, runtime, { serveWeb: false });
}

function sessionCookie(res: Response): string {
  const header = res.headers.get('set-cookie') ?? '';
  const pair = header.split(';')[0] ?? '';
  expect(pair.startsWith('mc_session=')).toBe(true);
  return pair;
}

describe('HTTP API', () => {
  it('/api/system/health công khai', async () => {
    const app = await setup();
    const res = await app.request('/api/system/health');
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: 'ok' });
  });

  it('API khác bị chặn khi chưa đăng nhập (bảo mật mặc định)', async () => {
    const app = await setup();
    for (const path of ['/api/system/status', '/api/auth/me', '/api/khong-ton-tai']) {
      const res = await app.request(path);
      expect(res.status, path).toBe(401);
      expect(await res.json()).toMatchObject({ error: { code: 'UNAUTHORIZED' } });
    }
  });

  it('luồng đăng nhập → gọi API → đăng xuất', async () => {
    const app = await setup();
    const json = { 'content-type': 'application/json' };

    const bad = await app.request('/api/auth/login', {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ password: 'sai' }),
    });
    expect(bad.status).toBe(401);

    const invalid = await app.request('/api/auth/login', {
      method: 'POST',
      headers: json,
      body: JSON.stringify({}),
    });
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toMatchObject({ error: { code: 'VALIDATION_ERROR' } });

    const login = await app.request('/api/auth/login', {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ password: PASSWORD }),
    });
    expect(login.status).toBe(200);
    expect(login.headers.get('set-cookie')).toMatch(/HttpOnly/i);
    const cookie = sessionCookie(login);

    const status = await app.request('/api/system/status', { headers: { cookie } });
    expect(status.status).toBe(200);
    const body = (await status.json()) as SystemStatusResponse;
    expect(body.timezone).toBe('Asia/Ho_Chi_Minh');
    expect(body.discord.enabled).toBe(false);

    const logout = await app.request('/api/auth/logout', { method: 'POST', headers: { cookie } });
    expect(logout.status).toBe(200);

    const after = await app.request('/api/auth/me', { headers: { cookie } });
    expect(after.status).toBe(401);
  });

  it('đường dẫn /api không tồn tại (khi đã đăng nhập) → 404 JSON', async () => {
    const app = await setup();
    const login = await app.request('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ password: PASSWORD }),
    });
    const res = await app.request('/api/khong-ton-tai', {
      headers: { cookie: sessionCookie(login) },
    });
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ error: { code: 'NOT_FOUND' } });
  });
});
