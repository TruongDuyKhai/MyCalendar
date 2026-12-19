import type { EventDto } from '@mc/shared';
import { describe, expect, it } from 'vitest';
import { hashPassword } from '../lib/password';
import { createTestContext } from '../test/helpers';
import { createHttpApp } from './app';

const PASSWORD = 'test-password-123';
const NOW = Date.parse('2026-12-17T08:00:00+07:00');

async function setup() {
  const { ctx, runtime } = createTestContext({
    passwordHash: await hashPassword(PASSWORD),
    now: () => new Date(NOW),
  });
  const app = createHttpApp(ctx, runtime, { serveWeb: false });
  const login = await app.request('/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ password: PASSWORD }),
  });
  const cookie = (login.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  const call = (path: string, init: RequestInit = {}) =>
    app.request(path, {
      ...init,
      headers: { cookie, 'content-type': 'application/json', ...(init.headers ?? {}) },
    });
  return { app, call };
}

describe('API /api/events', () => {
  it('cần đăng nhập', async () => {
    const { app } = await setup();
    expect((await app.request('/api/events?from=2026-12-01&to=2026-12-31')).status).toBe(401);
  });

  it('CRUD đầy đủ', async () => {
    const { call } = await setup();

    const created = await call('/api/events', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Họp',
        allDay: false,
        start: '2026-12-17T10:00',
        reminders: [15],
      }),
    });
    expect(created.status).toBe(201);
    const event = (await created.json()) as EventDto;
    expect(event).toMatchObject({ title: 'Họp', end: '2026-12-17T11:00' });

    const list = (await (
      await call('/api/events?from=2026-12-01&to=2026-12-31')
    ).json()) as EventDto[];
    expect(list.map((e) => e.id)).toEqual([event.id]);

    const upcoming = (await (await call('/api/events/upcoming?days=3')).json()) as EventDto[];
    expect(upcoming).toHaveLength(1);

    const updated = await call(`/api/events/${event.id}`, {
      method: 'PUT',
      body: JSON.stringify({ title: 'Họp mới', allDay: true, start: '2026-12-18' }),
    });
    expect(updated.status).toBe(200);
    expect(await updated.json()).toMatchObject({ title: 'Họp mới', allDay: true, reminders: [0] });

    expect((await call(`/api/events/${event.id}`, { method: 'DELETE' })).status).toBe(204);
    expect((await call(`/api/events/${event.id}`)).status).toBe(404);
  });

  it('dữ liệu sai → 400 kèm chi tiết từng trường', async () => {
    const { call } = await setup();
    const res = await call('/api/events', {
      method: 'POST',
      body: JSON.stringify({ title: '', allDay: false, start: '17/12/2026' }),
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { code: string; details: { path: string }[] } };
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(body.error.details.map((d) => d.path).sort()).toEqual(['start', 'title']);

    expect((await call('/api/events?from=abc&to=2026-12-31')).status).toBe(400);
    expect((await call('/api/events/abc')).status).toBe(400);
  });
});
