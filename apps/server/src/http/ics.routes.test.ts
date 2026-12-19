import type { IcsFeedDto, IcsImportResult } from '@mc/shared';
import { describe, expect, it } from 'vitest';
import { hashPassword } from '../lib/password';
import { createTestContext } from '../test/helpers';
import { createHttpApp } from './app';

const PASSWORD = 'test-password-123';
const SAMPLE = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'BEGIN:VEVENT',
  'UID:a@x',
  'DTSTART:20261220T020000Z',
  'DTEND:20261220T030000Z',
  'SUMMARY:Khám răng',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

async function setup() {
  const { ctx, runtime } = createTestContext({
    passwordHash: await hashPassword(PASSWORD),
    now: () => new Date('2026-12-18T02:00:00Z'),
  });
  const app = createHttpApp(ctx, runtime, { serveWeb: false });
  const login = await app.request('/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ password: PASSWORD }),
  });
  const cookie = (login.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  const req = (url: string, init: RequestInit = {}) =>
    app.request(url, { ...init, headers: { cookie, ...(init.headers ?? {}) } });
  return { app, req };
}

describe('API /api/ics + link đăng ký /ics/<token>.ics', () => {
  it('API cần đăng nhập', async () => {
    const { app } = await setup();
    expect((await app.request('/api/ics/feed')).status).toBe(401);
    expect((await app.request('/api/ics/export')).status).toBe(401);
    expect((await app.request('/api/ics/import', { method: 'POST', body: '{}' })).status).toBe(401);
  });

  it('nhập, tải file, link đăng ký không cần cookie', async () => {
    const { app, req } = await setup();
    const imported = await req('/api/ics/import', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ content: SAMPLE }),
    });
    expect(imported.status).toBe(200);
    expect(((await imported.json()) as IcsImportResult).created).toBe(1);

    const file = await req('/api/ics/export');
    expect(file.headers.get('content-type')).toBe('text/calendar; charset=utf-8');
    expect(file.headers.get('content-disposition')).toBe(
      'attachment; filename="mycelendar-20261218.ics"',
    );
    expect(await file.text()).toContain('SUMMARY:Khám răng');

    // Chưa bật link → 404
    expect((await app.request('/ics/abc.ics')).status).toBe(404);
    const feed = (await (await req('/api/ics/feed', { method: 'POST' })).json()) as IcsFeedDto;
    expect(feed.enabled).toBe(true);
    const ok = await app.request(feed.path ?? '');
    expect(ok.status).toBe(200);
    expect(ok.headers.get('content-type')).toBe('text/calendar; charset=utf-8');
    expect(await ok.text()).toContain('SUMMARY:Khám răng');
    expect((await app.request(`${feed.path?.slice(0, -5)}x.ics`)).status).toBe(404);

    await req('/api/ics/feed', { method: 'DELETE' });
    expect((await app.request(feed.path ?? '')).status).toBe(404);
  });
});
