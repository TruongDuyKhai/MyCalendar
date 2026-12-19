import { Hono } from 'hono';
import type { AppContext } from '../../context';
import type { HonoEnv } from '../../http/types';
import { readJson } from '../../http/validate';

export function quickRoutes(ctx: AppContext) {
  const r = new Hono<HonoEnv>();
  const svc = ctx.services.quick;

  /** Body: { text, kind?: 'auto' | 'event' | 'task' } → { kind, event | task, parse } */
  r.post('/', async (c) => c.json(svc.create(await readJson(c), 'web'), 201));

  return r;
}
