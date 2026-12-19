import type { NoteDto, NoteListResponse, NotesSummary } from '@mc/shared';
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
  return { app, call };
}

describe('API /api/notes', () => {
  it('cần đăng nhập', async () => {
    const { app } = await setup();
    expect((await app.request('/api/notes')).status).toBe(401);
    expect((await app.request('/api/notes/summary')).status).toBe(401);
  });

  it('CRUD, tìm kiếm và summary', async () => {
    const { call } = await setup();

    const created = await call('/api/notes', {
      method: 'POST',
      body: JSON.stringify({ title: 'Đi chợ', body: 'Mua **rau**', tags: ['#Việc-nhà'] }),
    });
    expect(created.status).toBe(201);
    const note = (await created.json()) as NoteDto;
    expect(note).toMatchObject({ title: 'Đi chợ', tags: ['việc-nhà'], source: 'web' });

    const patched = await call(`/api/notes/${note.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ pinned: true }),
    });
    expect(((await patched.json()) as NoteDto).pinned).toBe(true);

    const found = (await (await call('/api/notes?q=di%20cho&limit=5')).json()) as NoteListResponse;
    expect(found.total).toBe(1);
    expect(found.items[0]).toMatchObject({ id: note.id, excerpt: 'Mua rau' });

    const summary = (await (await call('/api/notes/summary')).json()) as NotesSummary;
    expect(summary).toEqual({
      total: 1,
      inbox: 0,
      pinned: 1,
      tags: [{ name: 'việc-nhà', count: 1 }],
    });

    expect((await call(`/api/notes/${note.id}`, { method: 'DELETE' })).status).toBe(204);
    expect((await call(`/api/notes/${note.id}`)).status).toBe(404);
  });

  it('dữ liệu sai trả 400', async () => {
    const { call } = await setup();
    const bad = await call('/api/notes', { method: 'POST', body: JSON.stringify({ body: '' }) });
    expect(bad.status).toBe(400);
    expect((await call('/api/notes?filter=khac')).status).toBe(400);
    expect((await call('/api/notes?limit=500')).status).toBe(400);
  });
});
