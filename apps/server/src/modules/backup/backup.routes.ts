import { ErrorCode } from '@mc/shared';
import { Hono } from 'hono';
import type { AppContext } from '../../context';
import type { HonoEnv } from '../../http/types';
import { readJson } from '../../http/validate';
import { AppError, notConfigured } from '../../lib/errors';

export function backupRoutes(ctx: AppContext) {
  const r = new Hono<HonoEnv>();
  const svc = ctx.services.backup;

  /** Lịch sao lưu, lượt gần nhất, các bản đã gửi, file đang chờ trong restore/. */
  r.get('/', (c) => c.json(svc.status()));

  /** Sao lưu ngay (gửi lên kênh Discord). */
  r.post('/run', async (c) => {
    const result = await svc.backupOnce('manual');
    if (result.ok) return c.json(result, 201);
    if (!svc.status().configured) throw notConfigured(result.error ?? 'Chưa đặt WEBHOOK_BACKUP');
    throw new AppError(503, ErrorCode.Internal, `Sao lưu thất bại: ${result.error ?? ''}`);
  });

  /** Tải các file của một tin nhắn backup về restore/ (thay dữ liệu khi khởi động lại). */
  r.post('/stage', async (c) => c.json(await svc.stage(await readJson(c)), 201));

  /** Xoá các file đang chờ trong restore/. */
  r.delete('/pending', (c) => {
    svc.clearPending();
    return c.body(null, 204);
  });

  return r;
}
