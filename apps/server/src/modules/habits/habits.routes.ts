import { habitCheckinSchema } from '@mc/shared';
import { Hono } from 'hono';
import type { AppContext } from '../../context';
import type { HonoEnv } from '../../http/types';
import { parseBody, parseIdParam, readJson } from '../../http/validate';

export function habitsRoutes(ctx: AppContext) {
  const r = new Hono<HonoEnv>();
  const svc = ctx.services.habits;

  r.get('/', (c) => c.json(svc.list()));

  // Service tự validate bằng habitInputSchema / habitPatchSchema.
  r.post('/', async (c) => c.json(svc.create(await readJson(c)), 201));

  r.patch('/:id', async (c) =>
    c.json(svc.update(parseIdParam(c.req.param('id')), await readJson(c))),
  );

  r.delete('/:id', (c) => {
    svc.remove(parseIdParam(c.req.param('id')));
    return c.body(null, 204);
  });

  /** Đánh dấu đã làm / bỏ đánh dấu một ngày. Body: { done: boolean } */
  r.put('/:id/checkins/:date', async (c) => {
    const { done } = await parseBody(c, habitCheckinSchema);
    const { habit } = svc.setDone(parseIdParam(c.req.param('id')), c.req.param('date'), done);
    return c.json(habit);
  });

  return r;
}
