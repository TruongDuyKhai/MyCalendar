import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeDiscord, FAKE_WEBHOOK_URL } from '../../test/fake-discord';
import { createTestContext } from '../../test/helpers';
import { assembleGroup, groupNames } from './archive';

const NOW = new Date('2026-12-18T02:00:00Z');
let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'mc-backup-'));
});
afterEach(() => {
  vi.useRealTimers();
  rmSync(dir, { recursive: true, force: true });
});

function setup(configured = true) {
  const discord = createFakeDiscord();
  const { ctx } = createTestContext({
    now: () => NOW,
    backup: {
      ...(configured ? { webhookUrl: FAKE_WEBHOOK_URL } : {}),
      fetch: discord.fetch,
      dir,
    },
  });
  writeFileSync(path.join(dir, '.env'), 'NODE_ENV=production\nWEB_PASSWORD_HASH=x\n');
  return { ctx, svc: ctx.services.backup, discord, restoreDir: path.join(dir, 'restore') };
}

describe('backup.service (sao lưu lên Discord như template-discord-bot)', () => {
  it('chưa đặt WEBHOOK_BACKUP: không hẹn giờ, "Sao lưu ngay" báo rõ', async () => {
    const { svc, discord } = setup(false);
    svc.start();
    expect(svc.status()).toMatchObject({ configured: false, nextRunAt: null, recent: [] });
    expect(await svc.backupOnce('manual')).toMatchObject({
      ok: false,
      error: 'Chưa đặt WEBHOOK_BACKUP trong .env',
    });
    expect(discord.messages.size).toBe(0);
  });

  it('một lượt = một tin nhắn: env.txt + mảnh gzip; giải ra đúng database đang chạy', async () => {
    const { ctx, svc, discord } = setup();
    ctx.services.events.create({ title: 'Họp nhóm', allDay: true, start: '2026-12-20' }, 'web');

    const run = await svc.backupOnce('manual');
    expect(run).toMatchObject({ ok: true, trigger: 'manual', pieces: 1, env: true, error: null });
    expect(run.key).toMatch(/^20261218-0200__[0-9a-f]{8}$/);

    const [message] = [...discord.messages.values()];
    expect(message?.content).toMatch(/^Backup • 2026-12-18 02:00 UTC\n/);
    const names = [...(message?.files.keys() ?? [])];
    expect(names).toEqual([`${run.key}__env.txt`, `${run.key}__000-of-001.gz`]);
    expect(message?.files.get(`${run.key}__env.txt`)?.toString()).toContain('NODE_ENV=production');

    // Giải các mảnh như lúc khôi phục: đúng dữ liệu.
    const group = groupNames(names).groups[0]!;
    const assembled = assembleGroup(group, (n) => message?.files.get(n) ?? Buffer.alloc(0));
    expect(assembled.ok).toBe(true);
    if (!assembled.ok) return;
    const file = path.join(dir, 'check.db');
    writeFileSync(file, assembled.data);
    const db = new Database(file, { readonly: true });
    expect(db.prepare('SELECT title FROM events').pluck().all()).toEqual(['Họp nhóm']);
    db.close();

    // Thư mục tạm được dọn; danh sách + lượt gần nhất có link tin nhắn.
    expect(existsSync(path.join(dir, 'backup-tmp'))).toBe(false);
    const status = svc.status();
    expect(status.lastRun).toEqual(run);
    expect(status.recent).toEqual([
      expect.objectContaining({
        key: run.key,
        at: '2026-12-18T02:00:00.000Z',
        messageId: message?.id,
        messageUrl: discord.link(message?.id ?? ''),
      }),
    ]);
    expect(run.messageUrl).toBe(discord.link(message?.id ?? ''));
  });

  it('webhook lỗi: không ném, ghi lại lỗi, server chạy tiếp', async () => {
    const { svc, discord } = setup();
    discord.failNextPost(404);
    const run = await svc.backupOnce('auto');
    expect(run).toMatchObject({ ok: false, error: expect.stringMatching(/Webhook trả về 404/) });
    expect(svc.status().lastRun).toEqual(run);
    expect(svc.status().recent).toEqual([]);
  });

  it('hẹn giờ: lần đầu sau 1 phút, sau đó mỗi BACKUP_INTERVAL_HOURS giờ; stop() huỷ', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { svc, discord } = setup();
    svc.start();
    expect(svc.status().nextRunAt).toBe('2026-12-18T02:01:00.000Z');
    await vi.advanceTimersByTimeAsync(59_000);
    expect(discord.messages.size).toBe(0);
    await vi.advanceTimersByTimeAsync(1_000);
    await vi.waitFor(() => expect(discord.messages.size).toBe(1));
    await vi.waitFor(() => expect(svc.status().nextRunAt).toBe('2026-12-18T03:00:00.000Z'));
    svc.stop();
    expect(svc.status().nextRunAt).toBeNull();
    await vi.advanceTimersByTimeAsync(2 * 60 * 60 * 1000);
    expect(discord.messages.size).toBe(1);
  });

  it('chuẩn bị khôi phục từ link tin nhắn: kiểm tra rồi đặt file vào restore/ (mặc định bỏ env.txt)', async () => {
    const { svc, discord, restoreDir } = setup();
    const run = await svc.backupOnce('manual');
    const id = [...discord.messages.keys()][0] ?? '';

    const staged = await svc.stage({ source: discord.link(id) });
    expect(staged).toMatchObject({ key: run.key, pieces: 1, env: false });
    expect(readdirSync(restoreDir)).toEqual([`${run.key}__000-of-001.gz`]);
    expect(svc.status().pending).toMatchObject({ key: run.key, env: false, problem: null });

    // Chọn lại kèm .env (dùng ID tin nhắn): thay các file đang chờ.
    const withEnv = await svc.stage({ source: id, includeEnv: true });
    expect(withEnv.env).toBe(true);
    expect(readdirSync(restoreDir).sort()).toEqual([
      `${run.key}__000-of-001.gz`,
      `${run.key}__env.txt`,
    ]);

    expect(svc.clearPending()).toHaveLength(2);
    expect(svc.status().pending).toBeNull();
  });

  it('chuẩn bị khôi phục: link sai, tin không đọc được, tin không có file backup, thiếu mảnh', async () => {
    const { svc, discord, restoreDir } = setup();
    await expect(svc.stage({ source: 'https://example.com/x' })).rejects.toThrow(
      /Không nhận ra link tin nhắn/,
    );
    await expect(svc.stage({ source: discord.link('900000000000000999') })).rejects.toThrow(
      /chỉ đọc được tin do chính webhook này gửi/,
    );
    const noFiles = discord.addMessage(new Map([['anh.png', Buffer.from('x')]]));
    await expect(svc.stage({ source: noFiles })).rejects.toThrow(/không có file sao lưu/);
    const partial = discord.addMessage(
      new Map([['20261218-0200__aaaaaaaa__001-of-002.gz', Buffer.from('x')]]),
    );
    await expect(svc.stage({ source: partial })).rejects.toThrow(/thiếu mảnh 000/);
    expect(existsSync(restoreDir) ? readdirSync(restoreDir) : []).toEqual([]);
  });
});
