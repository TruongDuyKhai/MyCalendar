import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { ApiErrorBody, BackupRunDto, BackupStageResult, BackupStatusDto } from '@mc/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { hashPassword } from '../lib/password';
import { createFakeDiscord, FAKE_WEBHOOK_URL } from '../test/fake-discord';
import { createTestContext } from '../test/helpers';
import { createHttpApp } from './app';

const PASSWORD = 'test-password-123';
const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

async function setup(configured = true) {
  const dir = mkdtempSync(path.join(tmpdir(), 'mc-backup-routes-'));
  dirs.push(dir);
  const discord = createFakeDiscord();
  const { ctx, runtime } = createTestContext({
    passwordHash: await hashPassword(PASSWORD),
    now: () => new Date('2026-12-18T02:00:00Z'),
    backup: { ...(configured ? { webhookUrl: FAKE_WEBHOOK_URL } : {}), fetch: discord.fetch, dir },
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
  return { app, req, discord };
}

describe('API /api/backups', () => {
  it('cần đăng nhập', async () => {
    const { app } = await setup();
    expect((await app.request('/api/backups')).status).toBe(401);
    expect((await app.request('/api/backups/run', { method: 'POST' })).status).toBe(401);
  });

  it('sao lưu ngay → chọn bản để khôi phục → xoá file chờ', async () => {
    const { req, discord } = await setup();
    const run = await req('/api/backups/run', { method: 'POST' });
    expect(run.status).toBe(201);
    const result = (await run.json()) as BackupRunDto;
    expect(result.ok).toBe(true);

    const status = (await (await req('/api/backups')).json()) as BackupStatusDto;
    expect(status).toMatchObject({ configured: true, intervalHours: 1, canRestart: false });
    expect(status.recent[0]?.key).toBe(result.key);

    const staged = await req('/api/backups/stage', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ source: discord.link(status.recent[0]?.messageId ?? '') }),
    });
    expect(staged.status).toBe(201);
    expect(((await staged.json()) as BackupStageResult).key).toBe(result.key);
    const after = (await (await req('/api/backups')).json()) as BackupStatusDto;
    expect(after.pending).toMatchObject({ key: result.key, problem: null });

    expect((await req('/api/backups/pending', { method: 'DELETE' })).status).toBe(204);
    const cleared = (await (await req('/api/backups')).json()) as BackupStatusDto;
    expect(cleared.pending).toBeNull();
  });

  it('chưa đặt WEBHOOK_BACKUP → 503 NOT_CONFIGURED; restart khi không chạy dưới pm2 → 400', async () => {
    const { req } = await setup(false);
    const run = await req('/api/backups/run', { method: 'POST' });
    expect(run.status).toBe(503);
    expect(((await run.json()) as ApiErrorBody).error.code).toBe('NOT_CONFIGURED');
    const stage = await req('/api/backups/stage', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ source: '900000000000000001' }),
    });
    expect(stage.status).toBe(503);
    expect((await req('/api/system/restart', { method: 'POST' })).status).toBe(400);
  });
});
