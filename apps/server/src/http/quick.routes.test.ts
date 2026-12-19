import type { ApiErrorBody, QuickCreateResult } from '@mc/shared';
import { describe, expect, it } from 'vitest';
import { hashPassword } from '../lib/password';
import { createTestContext } from '../test/helpers';
import { createHttpApp } from './app';

const PASSWORD = 'test-password-123';

async function setup() {
  const { ctx, runtime } = createTestContext({
    passwordHash: await hashPassword(PASSWORD),
    now: () => new Date('2026-12-17T03:00:00Z'), // 10:00 giờ Việt Nam
  });
  const app = createHttpApp(ctx, runtime, { serveWeb: false });
  const login = await app.request('/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ password: PASSWORD }),
  });
  const cookie = (login.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  const post = (body: unknown) =>
    app.request('/api/quick', {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  return { app, post };
}

describe('API /api/quick', () => {
  it('cần đăng nhập', async () => {
    const { app } = await setup();
    expect((await app.request('/api/quick', { method: 'POST', body: '{}' })).status).toBe(401);
  });

  it('tạo sự kiện / việc từ câu tiếng Việt', async () => {
    const { post } = await setup();
    const res = await post({ text: 'thứ 6 tuần sau 14h30 đi khám' });
    expect(res.status).toBe(201);
    const body = (await res.json()) as QuickCreateResult;
    expect(body).toMatchObject({
      kind: 'event',
      event: { title: 'Đi khám', start: '2026-12-25T14:30', end: '2026-12-25T15:30' },
      parse: { date: '2026-12-25', time: '14:30' },
    });

    const task = (await (
      await post({ text: 'mua sữa', kind: 'task' })
    ).json()) as QuickCreateResult;
    expect(task).toMatchObject({ kind: 'task', task: { title: 'Mua sữa', due: null } });
  });

  it('lỗi 400 kèm câu hướng dẫn', async () => {
    const { post } = await setup();
    const res = await post({ text: 'mai 9h' });
    expect(res.status).toBe(400);
    const body = (await res.json()) as ApiErrorBody;
    expect(body.error.message).toContain('Thiếu nội dung');
    expect((await post({ text: 'họp', kind: 'xyz' })).status).toBe(400);
  });
});
