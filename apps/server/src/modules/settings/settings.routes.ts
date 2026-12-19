import { Hono } from 'hono';
import type { AppContext } from '../../context';
import type { HonoEnv } from '../../http/types';
import { readJson } from '../../http/validate';

export function settingsRoutes(ctx: AppContext) {
  const r = new Hono<HonoEnv>();
  const svc = ctx.services.settings;

  r.get('/', (c) => c.json(svc.get()));

  // Service tự validate bằng settingsPatchSchema.
  r.patch('/', async (c) => c.json(svc.update(await readJson(c))));

  return r;
}
