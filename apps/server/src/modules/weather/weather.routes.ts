import { Hono } from 'hono';
import type { AppContext } from '../../context';
import type { HonoEnv } from '../../http/types';

export function weatherRoutes(ctx: AppContext) {
  const r = new Hono<HonoEnv>();

  /** Thời tiết hiện tại + 24 giờ + 7 ngày tới cho địa điểm trong cài đặt (thẻ trên Tổng quan). */
  r.get('/', async (c) => c.json(await ctx.services.weather.get()));

  return r;
}
