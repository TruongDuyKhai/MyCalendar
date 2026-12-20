import {
  eventScopeQuerySchema,
  listEventsQuerySchema,
  upcomingEventsQuerySchema,
  type EventPayload,
} from '@mc/shared';
import { Hono } from 'hono';
import type { AppContext } from '../../context';
import type { HonoEnv } from '../../http/types';
import { badRequest } from '../../lib/errors';
import { parseIdParam, parseQuery, readJson } from '../../http/validate';

export function eventsRoutes(ctx: AppContext) {
  const r = new Hono<HonoEnv>();
  const svc = ctx.services.events;

  r.get('/', (c) => {
    const q = parseQuery(c, listEventsQuerySchema);
    return c.json(svc.list(q.from, q.to));
  });

  r.get('/upcoming', (c) => {
    const q = parseQuery(c, upcomingEventsQuerySchema);
    return c.json(svc.upcoming(q.days));
  });

  /** Sự kiện bật đếm ngược (khai báo trước '/:id'). */
  r.get('/countdowns', (c) => c.json(svc.countdowns()));

  r.get('/:id', (c) => c.json(svc.get(parseIdParam(c.req.param('id')))));

  // Service tự validate payload bằng eventPayloadSchema (dùng chung với lệnh Discord).
  r.post('/', async (c) => c.json(svc.create((await readJson(c)) as EventPayload, 'web'), 201));

  /** Sự kiện lặp: ?occurrence=YYYY-MM-DD&scope=this|following|all (mặc định: cả chuỗi). */
  function scopeOf(c: Parameters<typeof parseQuery>[0]) {
    const q = parseQuery(c, eventScopeQuerySchema);
    if (q.scope && q.scope !== 'all' && !q.occurrence) {
      throw badRequest('Cần "occurrence" khi sửa / xoá một lần của sự kiện lặp');
    }
    return q.occurrence && q.scope && q.scope !== 'all'
      ? { occurrence: q.occurrence, scope: q.scope }
      : null;
  }

  r.put('/:id', async (c) => {
    const id = parseIdParam(c.req.param('id'));
    const scope = scopeOf(c);
    const input = (await readJson(c)) as EventPayload;
    return c.json(
      scope
        ? svc.updateOccurrence(id, scope.occurrence, scope.scope, input)
        : svc.update(id, input),
    );
  });

  r.delete('/:id', (c) => {
    const id = parseIdParam(c.req.param('id'));
    const scope = scopeOf(c);
    if (scope) svc.removeOccurrence(id, scope.occurrence, scope.scope);
    else svc.remove(id);
    return c.body(null, 204);
  });

  return r;
}
