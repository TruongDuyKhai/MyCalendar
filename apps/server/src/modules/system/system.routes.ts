import { Hono } from 'hono';
import type { HealthResponse, SystemStatusResponse } from '@mc/shared';
import type { AppContext, Runtime } from '../../context';
import type { HonoEnv } from '../../http/types';
import { badRequest } from '../../lib/errors';
import { APP_VERSION } from '../../lib/version';

export function systemRoutes(ctx: AppContext, runtime: Runtime) {
  const r = new Hono<HonoEnv>();
  const uptimeSec = () => Math.floor((Date.now() - ctx.startedAt.getTime()) / 1000);

  // Công khai (xem PUBLIC_API_PATHS): chỉ thông tin tối thiểu.
  r.get('/health', (c) => {
    const body: HealthResponse = {
      status: 'ok',
      version: APP_VERSION,
      uptimeSec: uptimeSec(),
      serverTime: new Date().toISOString(),
    };
    return c.json(body);
  });

  r.get('/status', (c) => {
    const body: SystemStatusResponse = {
      version: APP_VERSION,
      environment: ctx.env.nodeEnv,
      timezone: ctx.env.timezone,
      uptimeSec: uptimeSec(),
      serverTime: new Date().toISOString(),
      discord: runtime.discord.getStatus(),
      scheduler: { jobs: runtime.scheduler.list() },
      notifier: ctx.notifier.name,
      ai: ctx.services.ai.status(),
    };
    return c.json(body);
  });

  /** Khởi động lại server (ví dụ để áp dụng bản khôi phục). Chỉ khi chạy dưới pm2. */
  r.post('/restart', (c) => {
    if (!runtime.restart.supported) {
      throw badRequest(
        'Server không chạy dưới pm2 nên không tự khởi động lại được: hãy dừng rồi chạy lại server.',
      );
    }
    ctx.logger.warn('Khởi động lại server theo yêu cầu từ web');
    runtime.restart.request();
    return c.json({ ok: true });
  });

  return r;
}
