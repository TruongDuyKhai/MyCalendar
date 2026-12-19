import { listTasksQuerySchema } from '@mc/shared';
import { Hono } from 'hono';
import type { AppContext } from '../../context';
import type { HonoEnv } from '../../http/types';
import { parseIdParam, parseQuery, readJson } from '../../http/validate';

export function tasksRoutes(ctx: AppContext) {
  const r = new Hono<HonoEnv>();
  const svc = ctx.services.tasks;

  r.get('/', (c) => c.json(svc.list(parseQuery(c, listTasksQuerySchema))));

  // Khai báo trước '/:id' để "summary" không bị hiểu là id.
  r.get('/summary', (c) => c.json(svc.summary()));

  r.get('/:id', (c) => c.json(svc.get(parseIdParam(c.req.param('id')))));

  // Service tự validate bằng taskInputSchema (dùng chung với lệnh Discord).
  r.post('/', async (c) => c.json(svc.create(await readJson(c), 'web'), 201));

  /** Chuyển ghi chú thành việc (ghi chú bị xoá). Body: các trường muốn đặt, có thể rỗng {}. */
  r.post('/from-note/:noteId', async (c) =>
    c.json(svc.createFromNote(parseIdParam(c.req.param('noteId')), await readJson(c), 'web'), 201),
  );

  r.patch('/:id', async (c) =>
    c.json(svc.update(parseIdParam(c.req.param('id')), await readJson(c))),
  );

  r.delete('/:id', (c) => {
    svc.remove(parseIdParam(c.req.param('id')));
    return c.body(null, 204);
  });

  return r;
}
