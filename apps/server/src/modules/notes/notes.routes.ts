import { listNotesQuerySchema, type NoteInput } from '@mc/shared';
import { Hono } from 'hono';
import type { AppContext } from '../../context';
import type { HonoEnv } from '../../http/types';
import { parseIdParam, parseQuery, readJson } from '../../http/validate';

export function notesRoutes(ctx: AppContext) {
  const r = new Hono<HonoEnv>();
  const svc = ctx.services.notes;

  r.get('/', (c) => c.json(svc.list(parseQuery(c, listNotesQuerySchema))));

  // Khai báo trước '/:id' để "summary" không bị hiểu là id.
  r.get('/summary', (c) => c.json(svc.summary()));

  r.get('/:id', (c) => c.json(svc.get(parseIdParam(c.req.param('id')))));

  // Service tự validate bằng noteInputSchema (dùng chung với lệnh Discord).
  r.post('/', async (c) => c.json(svc.create((await readJson(c)) as NoteInput, 'web'), 201));

  r.patch('/:id', async (c) =>
    c.json(svc.update(parseIdParam(c.req.param('id')), (await readJson(c)) as NoteInput)),
  );

  r.delete('/:id', (c) => {
    svc.remove(parseIdParam(c.req.param('id')));
    return c.body(null, 204);
  });

  return r;
}
