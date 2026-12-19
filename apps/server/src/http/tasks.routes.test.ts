import type {
  AppSettings,
  DigestPreviewResponse,
  TaskDto,
  TaskListResponse,
  TasksSummary,
} from '@mc/shared';
import { describe, expect, it } from 'vitest';
import { hashPassword } from '../lib/password';
import { createTestContext } from '../test/helpers';
import { createHttpApp } from './app';

const PASSWORD = 'test-password-123';

async function setup() {
  const { ctx, runtime } = createTestContext({ passwordHash: await hashPassword(PASSWORD) });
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
  const json = (body: unknown) => JSON.stringify(body);
  return { app, call, json, ctx };
}

describe('API /api/tasks, /api/settings, /api/digest', () => {
  it('cần đăng nhập', async () => {
    const { app } = await setup();
    for (const path of [
      '/api/tasks',
      '/api/tasks/summary',
      '/api/settings',
      '/api/digest/preview?kind=morning',
    ]) {
      expect((await app.request(path)).status).toBe(401);
    }
  });

  it('CRUD việc, lọc theo trạng thái, summary', async () => {
    const { call, json } = await setup();
    const created = await call('/api/tasks', {
      method: 'POST',
      body: json({ title: 'Nộp báo cáo', due: '2020-01-01', priority: 'high' }),
    });
    expect(created.status).toBe(201);
    const task = (await created.json()) as TaskDto;
    expect(task).toMatchObject({
      title: 'Nộp báo cáo',
      due: '2020-01-01',
      priority: 'high',
      done: false,
    });

    expect(((await (await call('/api/tasks/summary')).json()) as TasksSummary).overdue).toBe(1);

    const patched = await call(`/api/tasks/${task.id}`, {
      method: 'PATCH',
      body: json({ done: true }),
    });
    expect(((await patched.json()) as TaskDto).done).toBe(true);
    expect(((await (await call('/api/tasks')).json()) as TaskListResponse).total).toBe(0);
    expect(((await (await call('/api/tasks?status=done')).json()) as TaskListResponse).total).toBe(
      1,
    );

    const bad = await call('/api/tasks', { method: 'POST', body: json({ title: '', due: 'mai' }) });
    expect(bad.status).toBe(400);
    expect((await call('/api/tasks?status=lol')).status).toBe(400);

    expect((await call(`/api/tasks/${task.id}`, { method: 'DELETE' })).status).toBe(204);
    expect((await call(`/api/tasks/${task.id}`)).status).toBe(404);
  });

  it('chuyển ghi chú thành việc', async () => {
    const { call, json, ctx } = await setup();
    const note = ctx.services.notes.quickCapture('Gọi cho mẹ\ncuối tuần', 'discord');
    const res = await call(`/api/tasks/from-note/${note.id}`, {
      method: 'POST',
      body: json({ priority: 'high' }),
    });
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({
      title: 'Gọi cho mẹ',
      description: 'cuối tuần',
      priority: 'high',
    });
    expect((await call(`/api/notes/${note.id}`)).status).toBe(404);
  });

  it('cài đặt: đọc, đổi một phần, từ chối sai', async () => {
    const { call, json } = await setup();
    const before = (await (await call('/api/settings')).json()) as AppSettings;
    expect(before.morningDigest.time).toBe('07:00');
    const res = await call('/api/settings', {
      method: 'PATCH',
      body: json({ morningDigest: { time: '06:45' } }),
    });
    expect(((await res.json()) as AppSettings).morningDigest).toEqual({
      enabled: true,
      time: '06:45',
    });
    const bad = await call('/api/settings', {
      method: 'PATCH',
      body: json({ morningDigest: { time: '6h' } }),
    });
    expect(bad.status).toBe(400);
  });

  it('bản tin: xem trước, gửi thử, kind sai', async () => {
    const { call, json } = await setup();
    const preview = (await (
      await call('/api/digest/preview?kind=evening')
    ).json()) as DigestPreviewResponse;
    expect(preview.kind).toBe('evening');
    expect(preview.text).toContain('Tổng kết');
    const sent = await call('/api/digest/send', {
      method: 'POST',
      body: json({ kind: 'morning' }),
    });
    expect(await sent.json()).toEqual({ ok: true, notifier: 'console' });
    expect((await call('/api/digest/preview?kind=noon')).status).toBe(400);
  });
});
