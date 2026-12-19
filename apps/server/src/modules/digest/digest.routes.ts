import { digestKindSchema } from '@mc/shared';
import { Hono } from 'hono';
import type { AppContext } from '../../context';
import type { HonoEnv } from '../../http/types';
import { parseBody, parseQuery } from '../../http/validate';

export function digestRoutes(ctx: AppContext) {
  const r = new Hono<HonoEnv>();
  const svc = ctx.services.digest;

  /** Xem trước nội dung bản tin tại thời điểm hiện tại. */
  r.get('/preview', async (c) => c.json(await svc.preview(parseQuery(c, digestKindSchema).kind)));

  /** Gửi thử ngay qua kênh thông báo (không ảnh hưởng lịch gửi hằng ngày). */
  r.post('/send', async (c) => {
    const { kind } = await parseBody(c, digestKindSchema);
    await svc.sendNow(kind, ctx.notifier);
    return c.json({ ok: true, notifier: ctx.notifier.name });
  });

  return r;
}
