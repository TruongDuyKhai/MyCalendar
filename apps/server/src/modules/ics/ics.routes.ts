import { ICS_MAX_BYTES } from '@mc/shared';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { AppContext } from '../../context';
import type { HonoEnv } from '../../http/types';
import { readJson } from '../../http/validate';
import { badRequest } from '../../lib/errors';
import { todayWallDate } from '../../lib/time';

const CALENDAR_HEADERS = { 'content-type': 'text/calendar; charset=utf-8' } as const;

/** /api/ics/*: cần đăng nhập. */
export function icsRoutes(ctx: AppContext) {
  const r = new Hono<HonoEnv>();
  const svc = ctx.services.ics;

  r.get('/feed', (c) => c.json(svc.feed()));
  /** Bật hoặc đổi link đăng ký (link cũ hết hiệu lực). */
  r.post('/feed', (c) => c.json(svc.enableFeed()));
  r.delete('/feed', (c) => c.json(svc.disableFeed()));

  /** Tải toàn bộ lịch dạng file .ics. */
  r.get('/export', (c) => {
    const date = todayWallDate(ctx.env.timezone).replaceAll('-', '');
    return c.body(svc.exportCalendar(), 200, {
      ...CALENDAR_HEADERS,
      'content-disposition': `attachment; filename="mycelendar-${date}.ics"`,
      'cache-control': 'no-store',
    });
  });

  /** Nhập từ file .ics: { content, skipPast?, defaultReminders?, dryRun? }. */
  r.post(
    '/import',
    // JSON escape làm nội dung dài thêm (xuống dòng → \r\n): cho dư gấp đôi.
    bodyLimit({
      maxSize: ICS_MAX_BYTES * 2,
      onError: () => {
        throw badRequest(`File quá lớn (tối đa ${ICS_MAX_BYTES / 1024 / 1024} MB)`);
      },
    }),
    async (c) => c.json(svc.import(await readJson(c))),
  );

  return r;
}

/**
 * GET /ics/<token>.ics: link đăng ký lịch cho Google Calendar / điện thoại. Nằm NGOÀI /api và
 * không cần đăng nhập (ứng dụng lịch không có cookie); chỉ token bí mật mới đọc được.
 */
export function icsFeedRoute(ctx: AppContext) {
  const r = new Hono<HonoEnv>();
  r.get('/:file', (c) => {
    const token = /^(.+)\.ics$/.exec(c.req.param('file'))?.[1];
    const body = token ? ctx.services.ics.renderFeed(token) : null;
    if (body === null) return c.text('Not found', 404);
    return c.body(body, 200, {
      ...CALENDAR_HEADERS,
      'content-disposition': 'inline; filename="mycelendar.ics"',
      'cache-control': 'no-cache',
    });
  });
  return r;
}
