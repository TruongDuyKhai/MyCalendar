import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { ErrorCode, type ApiErrorBody } from '@mc/shared';
import { WEB_DIST_DIR } from '../config/paths';
import type { AppContext, Runtime } from '../context';
import { AppError } from '../lib/errors';
import { authRoutes } from '../modules/auth/auth.routes';
import { backupRoutes } from '../modules/backup/backup.routes';
import { digestRoutes } from '../modules/digest/digest.routes';
import { eventsRoutes } from '../modules/events/events.routes';
import { habitsRoutes } from '../modules/habits/habits.routes';
import { icsFeedRoute, icsRoutes } from '../modules/ics/ics.routes';
import { notesRoutes } from '../modules/notes/notes.routes';
import { quickRoutes } from '../modules/quick/quick.routes';
import { settingsRoutes } from '../modules/settings/settings.routes';
import { systemRoutes } from '../modules/system/system.routes';
import { tasksRoutes } from '../modules/tasks/tasks.routes';
import { weatherRoutes } from '../modules/weather/weather.routes';
import { requireAuth } from './middleware/auth';
import { mountWebApp } from './static';
import type { HonoEnv } from './types';

function errorBody(code: string, message: string, details?: unknown): ApiErrorBody {
  return { error: details === undefined ? { code, message } : { code, message, details } };
}

export function createHttpApp(ctx: AppContext, runtime: Runtime, options: { serveWeb: boolean }) {
  const app = new Hono<HonoEnv>();
  const log = ctx.logger.child({ module: 'http' });

  app.onError((err, c) => {
    if (err instanceof AppError) {
      return c.json(errorBody(err.code, err.message, err.details), err.status);
    }
    if (err instanceof HTTPException) {
      return c.json(
        errorBody(ErrorCode.BadRequest, err.message || 'Yêu cầu không hợp lệ'),
        err.status,
      );
    }
    log.error({ err, method: c.req.method, path: c.req.path }, 'Lỗi không xử lý được');
    return c.json(errorBody(ErrorCode.Internal, 'Lỗi máy chủ'), 500);
  });

  app.notFound((c) =>
    c.json(errorBody(ErrorCode.NotFound, `Không tìm thấy ${c.req.method} ${c.req.path}`), 404),
  );

  app.use('*', async (c, next) => {
    const start = performance.now();
    await next();
    log.debug(
      {
        method: c.req.method,
        path: c.req.path,
        status: c.res.status,
        ms: Math.round(performance.now() - start),
      },
      'request',
    );
  });

  // Bảo mật mặc định: mọi /api/* cần đăng nhập, trừ PUBLIC_API_PATHS.
  app.use('/api/*', requireAuth(ctx.services.auth));

  app.route('/api/system', systemRoutes(ctx, runtime));
  app.route('/api/auth', authRoutes(ctx));
  app.route('/api/events', eventsRoutes(ctx));
  app.route('/api/notes', notesRoutes(ctx));
  app.route('/api/tasks', tasksRoutes(ctx));
  app.route('/api/habits', habitsRoutes(ctx));
  app.route('/api/settings', settingsRoutes(ctx));
  app.route('/api/digest', digestRoutes(ctx));
  app.route('/api/weather', weatherRoutes(ctx));
  app.route('/api/quick', quickRoutes(ctx));
  app.route('/api/backups', backupRoutes(ctx));
  app.route('/api/ics', icsRoutes(ctx));

  // Công khai, ngoài /api: link đăng ký lịch, bảo vệ bằng token bí mật (xem ics.routes.ts).
  app.route('/ics', icsFeedRoute(ctx));

  if (options.serveWeb) {
    if (mountWebApp(app, WEB_DIST_DIR)) log.info('Đang phục vụ web từ apps/web/dist');
    else log.warn('Chưa có apps/web/dist: chạy `npm run build` để phục vụ web từ server');
  }

  return app;
}
