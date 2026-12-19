import type { Context } from 'hono';
import type { z } from 'zod';
import { badRequest, fromZodError } from '../lib/errors';

/** Đọc body JSON thô; ném AppError 400 nếu không phải JSON. */
export async function readJson(c: Context): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    throw badRequest('Body phải là JSON hợp lệ');
  }
}

/** Đọc body JSON và validate bằng schema zod; ném AppError 400 nếu sai. */
export async function parseBody<S extends z.ZodType>(c: Context, schema: S): Promise<z.output<S>> {
  const result = schema.safeParse(await readJson(c));
  if (!result.success) throw fromZodError(result.error);
  return result.data;
}

/** Validate query string (?a=1&b=2) bằng schema zod; dùng z.coerce cho số/ngày. */
export function parseQuery<S extends z.ZodType>(c: Context, schema: S): z.output<S> {
  const result = schema.safeParse(c.req.query());
  if (!result.success) throw fromZodError(result.error);
  return result.data;
}

/** Lấy tham số :id dạng số nguyên dương; sai thì coi như không tìm thấy. */
export function parseIdParam(value: string | undefined): number {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw badRequest('ID không hợp lệ');
  return id;
}
