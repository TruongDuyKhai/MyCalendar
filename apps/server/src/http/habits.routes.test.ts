import type { ApiErrorBody, HabitDto, HabitListResponse } from '@mc/shared';
import { describe, expect, it } from 'vitest';
import { hashPassword } from '../lib/password';
import { createTestContext } from '../test/helpers';
import { createHttpApp } from './app';

const PASSWORD = 'test-password-123';

async function setup() {
  const { ctx, runtime } = createTestContext({
    passwordHash: await hashPassword(PASSWORD),
    now: () => new Date('2026-12-17T13:00:00Z'),
  });
  const app = createHttpApp(ctx, runtime, { serveWeb: false });
  const login = await app.request('/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ password: PASSWORD }),
  });
  const cookie = (login.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  const req = (url: string, init: RequestInit = {}) =>
    app.request(url, {
      ...init,
      headers: { cookie, 'content-type': 'application/json', ...(init.headers ?? {}) },
    });
  return { app, req };
}

describe('API /api/habits', () => {
  it('cần đăng nhập', async () => {
    const { app } = await setup();
    expect((await app.request('/api/habits')).status).toBe(401);
  });

  it('tạo, check-in, sửa, lưu trữ, xoá', async () => {
    const { req } = await setup();
    const created = await req('/api/habits', {
      method: 'POST',
      body: JSON.stringify({ name: 'Thiền', emoji: '🧘', weekdays: [1, 2, 3, 4, 5] }),
    });
    expect(created.status).toBe(201);
    const h = (await created.json()) as HabitDto;

    const checked = await req(`/api/habits/${h.id}/checkins/2026-12-17`, {
      method: 'PUT',
      body: JSON.stringify({ done: true }),
    });
    expect(((await checked.json()) as HabitDto).streak).toBe(1);

    const bad = await req(`/api/habits/${h.id}/checkins/2026-12-17`, {
      method: 'PUT',
      body: JSON.stringify({ done: 'yes' }),
    });
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as ApiErrorBody).error.code).toBe('VALIDATION_ERROR');

    const future = await req(`/api/habits/${h.id}/checkins/2026-12-25`, {
      method: 'PUT',
      body: JSON.stringify({ done: true }),
    });
    expect(future.status).toBe(400);
    expect(((await future.json()) as ApiErrorBody).error.message).toContain('tương lai');

    const patched = await req(`/api/habits/${h.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ archived: true }),
    });
    expect(((await patched.json()) as HabitDto).archived).toBe(true);

    const list = (await (await req('/api/habits')).json()) as HabitListResponse;
    expect(list).toMatchObject({ today: '2026-12-17', items: [{ id: h.id, archived: true }] });

    expect((await req(`/api/habits/${h.id}`, { method: 'DELETE' })).status).toBe(204);
    expect(((await (await req('/api/habits')).json()) as HabitListResponse).items).toEqual([]);
  });
});
