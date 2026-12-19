import {
  compareOpenTasks,
  listTasksQuerySchema,
  nextOccurrenceDate,
  recurrenceProblem,
  MAX_TASK_SNOOZE_MINUTES,
  taskBucket,
  taskFieldsFromNote,
  taskInputSchema,
  type ListTasksQuery,
  type TaskDto,
  type TaskInputParsed,
  type TaskListResponse,
  type TaskSource,
  type TasksSummary,
  type Recurrence,
} from '@mc/shared';
import { and, asc, count, desc, eq, gte, isNotNull, isNull, lt, lte } from 'drizzle-orm';
import type { SQLiteUpdateSetSource } from 'drizzle-orm/sqlite-core';
import type { Db } from '../../db/client';
import { tasks, type TaskRow } from '../../db/schema/index';
import { badRequest, fromZodError, notFound, validationError } from '../../lib/errors';
import type { Logger } from '../../lib/logger';
import {
  MINUTE_MS,
  parseWallDate,
  parseWallDateTime,
  toWallDate,
  toWallDateTime,
  todayWallDate,
} from '../../lib/time';
import type { Notifier } from '../../notifier/notifier';
import type { NotesService } from '../notes/notes.service';
import { MAX_SEND_ATTEMPTS, REMINDER_CATCHUP_MS } from '../reminders/reminders.service';
import { buildTaskReminderText, taskReminderActions } from './task-message';

export interface TasksServiceDeps {
  db: Db;
  logger: Logger;
  timezone: string;
  /** Để chuyển ghi chú (Hộp thư) thành việc */
  notes: Pick<NotesService, 'get' | 'remove'>;
  now?: () => Date;
  catchupMs?: number;
}

export interface TaskReminderResult {
  sent: number;
  failed: number;
  /** Kênh thông báo chưa sẵn sàng → bỏ qua lượt này */
  notReady: boolean;
}

export function createTasksService(deps: TasksServiceDeps) {
  const { db, logger, timezone: tz } = deps;
  const now = deps.now ?? (() => new Date());
  const catchupMs = deps.catchupMs ?? REMINDER_CATCHUP_MS;

  function toDto(row: TaskRow): TaskDto {
    const dueMs = row.dueAt?.getTime();
    return {
      id: row.id,
      title: row.title,
      description: row.description,
      priority: row.priority,
      due:
        dueMs === undefined
          ? null
          : row.dueHasTime
            ? toWallDateTime(dueMs, tz)
            : toWallDate(dueMs, tz),
      remindAt: row.remindAt ? toWallDateTime(row.remindAt.getTime(), tz) : null,
      reminded: row.remindSentAt !== null,
      recurrence: row.recurrence,
      done: row.completedAt !== null,
      completedAt: row.completedAt?.toISOString() ?? null,
      source: row.source,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  function findRow(id: number): TaskRow {
    const row = db.select().from(tasks).where(eq(tasks.id, id)).get();
    if (!row) throw notFound(`Không tìm thấy việc #${id}`);
    return row;
  }

  function parse(input: unknown): TaskInputParsed {
    const parsed = taskInputSchema.safeParse(input);
    if (!parsed.success) throw fromZodError(parsed.error);
    return parsed.data;
  }

  function resolveDue(due: string): { dueAt: Date; dueHasTime: boolean } {
    const hasTime = due.length > 10;
    const dt = hasTime ? parseWallDateTime(due, tz) : parseWallDate(due, tz);
    if (!dt) throw validationError([{ path: 'due', message: 'Hạn không tồn tại' }]);
    return { dueAt: dt.toJSDate(), dueHasTime: hasTime };
  }

  function resolveRemind(value: string): Date {
    const dt = parseWallDateTime(value, tz);
    if (!dt) throw validationError([{ path: 'remindAt', message: 'Giờ nhắc không tồn tại' }]);
    return dt.toJSDate();
  }

  /** Giờ nhắc mới đã qua thì coi như đã nhắc: không nhắc "hồi tố" (giống nhắc sự kiện). */
  const initialSentAt = (remindAt: Date | null, ts: Date): Date | null =>
    remindAt && remindAt.getTime() <= ts.getTime() ? ts : null;

  function checkRecurrence(recurrence: Recurrence | null | undefined, due: string | null) {
    if (!recurrence) return;
    if (!due) {
      throw validationError([{ path: 'recurrence', message: 'Việc lặp lại cần có hạn' }]);
    }
    const problem = recurrenceProblem(recurrence, due.slice(0, 10));
    if (problem) throw validationError([{ path: 'recurrence.until', message: problem }]);
  }

  /**
   * Việc lặp vừa xong: tạo việc mới ở lần kế tiếp sau max(hạn, hôm nay), giờ nhắc dời theo cùng
   * khoảng cách với hạn. Quy tắc chuyển sang việc mới (count giảm 1) để mở lại việc cũ không sinh trùng.
   */
  function spawnNext(row: TaskRow, ts: Date): TaskDto | null {
    const rule = row.recurrence;
    const due = toDto(row).due;
    if (!rule || !due || !row.dueAt) return null;
    if (rule.count !== undefined && rule.count <= 1) return null;
    const dueDate = due.slice(0, 10);
    const today = todayWallDate(tz, ts.getTime());
    // Với việc, count là số lần CÒN LẠI (giảm mỗi lần sinh), không tính từ hạn hiện tại.
    const { count: _remaining, ...open } = rule;
    const nextDate = nextOccurrenceDate(open, dueDate, dueDate > today ? dueDate : today);
    if (!nextDate) return null;
    const nextDue = row.dueHasTime ? `${nextDate}${due.slice(10)}` : nextDate;
    const nextDueMs = resolveDue(nextDue).dueAt.getTime();
    const remindAt = row.remindAt
      ? toWallDateTime(nextDueMs + (row.remindAt.getTime() - row.dueAt.getTime()), tz)
      : null;
    db.update(tasks).set({ recurrence: null }).where(eq(tasks.id, row.id)).run();
    const next = insertTask(
      {
        title: row.title,
        description: row.description,
        priority: row.priority,
        due: nextDue,
        remindAt,
        recurrence: rule.count !== undefined ? { ...rule, count: rule.count - 1 } : rule,
      },
      row.source,
    );
    logger.info(
      { taskId: row.id, nextId: next.id, due: nextDue },
      'Đã tạo lần kế tiếp của việc lặp',
    );
    return next;
  }

  function insertTask(p: TaskInputParsed, source: TaskSource): TaskDto {
    if (!p.title) {
      throw validationError([{ path: 'title', message: 'Tên việc không được để trống' }]);
    }
    checkRecurrence(p.recurrence, p.due ?? null);
    const ts = now();
    const due = p.due ? resolveDue(p.due) : { dueAt: null, dueHasTime: false };
    const remindAt = p.remindAt ? resolveRemind(p.remindAt) : null;
    const row = db
      .insert(tasks)
      .values({
        title: p.title,
        description: p.description ?? null,
        priority: p.priority ?? 'normal',
        ...due,
        remindAt,
        remindSentAt: initialSentAt(remindAt, ts),
        remindAttempts: 0,
        completedAt: p.done ? ts : null,
        recurrence: p.recurrence ?? null,
        source,
        createdAt: ts,
        updatedAt: ts,
      })
      .returning()
      .all()[0];
    if (!row) throw new Error('Không tạo được việc');
    logger.info({ taskId: row.id, source }, 'Đã tạo việc');
    return toDto(row);
  }

  /** Việc chưa xong, đã sắp xếp (hạn sớm trước, rồi ưu tiên). */
  function openTasks(): TaskDto[] {
    return db
      .select()
      .from(tasks)
      .where(isNull(tasks.completedAt))
      .all()
      .map(toDto)
      .sort(compareOpenTasks);
  }

  const service = {
    /** Giờ hiện tại theo APP_TIMEZONE, 'YYYY-MM-DDTHH:mm' (để phân nhóm bằng taskBucket). */
    nowWall(): string {
      return toWallDateTime(now().getTime(), tz);
    },

    openTasks,

    /** Việc được đánh dấu xong trong khoảng [fromMs, toMs), xong trước xếp trước. */
    completedBetween(fromMs: number, toMs: number): TaskDto[] {
      return db
        .select()
        .from(tasks)
        .where(and(gte(tasks.completedAt, new Date(fromMs)), lt(tasks.completedAt, new Date(toMs))))
        .orderBy(asc(tasks.completedAt), asc(tasks.id))
        .all()
        .map(toDto);
    },

    list(query: ListTasksQuery = {}): TaskListResponse {
      const parsed = listTasksQuerySchema.safeParse(query);
      if (!parsed.success) throw fromZodError(parsed.error);
      const q = parsed.data;
      if (q.status === 'open') {
        const all = openTasks();
        return { items: all.slice(q.offset, q.offset + q.limit), total: all.length };
      }
      const total =
        db.select({ n: count() }).from(tasks).where(isNotNull(tasks.completedAt)).get()?.n ?? 0;
      const items = db
        .select()
        .from(tasks)
        .where(isNotNull(tasks.completedAt))
        .orderBy(desc(tasks.completedAt), desc(tasks.id))
        .limit(q.limit)
        .offset(q.offset)
        .all()
        .map(toDto);
      return { items, total };
    },

    summary(): TasksSummary {
      const open = openTasks();
      const nowWall = service.nowWall();
      let overdue = 0;
      let today = 0;
      for (const t of open) {
        const bucket = taskBucket(t, nowWall);
        if (bucket === 'overdue') overdue += 1;
        else if (bucket === 'today') today += 1;
      }
      return { open: open.length, overdue, today };
    },

    get(id: number): TaskDto {
      return toDto(findRow(id));
    },

    create(input: unknown, source: TaskSource): TaskDto {
      return insertTask(parse(input), source);
    },

    /** Sửa một phần (PATCH): chỉ trường có mặt mới được đổi. `done` = đánh dấu xong / mở lại. */
    update(id: number, input: unknown): TaskDto {
      return service.updateWithNext(id, input).task;
    },

    /** Như update, kèm việc mới được tạo nếu vừa hoàn thành một việc lặp. */
    updateWithNext(id: number, input: unknown): { task: TaskDto; next: TaskDto | null } {
      const row = findRow(id);
      const p = parse(input);
      const ts = now();
      const set: SQLiteUpdateSetSource<typeof tasks> = { updatedAt: ts };
      if (p.title !== undefined) set.title = p.title;
      if (p.description !== undefined) set.description = p.description;
      if (p.priority !== undefined) set.priority = p.priority;
      if (p.due !== undefined) {
        Object.assign(set, p.due === null ? { dueAt: null, dueHasTime: false } : resolveDue(p.due));
      }
      if (p.recurrence !== undefined) set.recurrence = p.recurrence;
      // Bỏ hạn thì bỏ luôn lặp lại; còn lại kiểm tra quy tắc với hạn sau khi sửa.
      const finalDue = p.due !== undefined ? p.due : toDto(row).due;
      if (finalDue === null) set.recurrence = null;
      else checkRecurrence(p.recurrence !== undefined ? p.recurrence : row.recurrence, finalDue);

      let remindAt = row.remindAt;
      let remindSentAt = row.remindSentAt;
      if (p.remindAt !== undefined) {
        const next = p.remindAt === null ? null : resolveRemind(p.remindAt);
        if ((next?.getTime() ?? null) !== (row.remindAt?.getTime() ?? null)) {
          remindAt = next;
          remindSentAt = initialSentAt(next, ts);
          Object.assign(set, { remindAt, remindSentAt, remindAttempts: 0 });
        }
      }

      if (p.done === true && !row.completedAt) set.completedAt = ts;
      if (p.done === false && row.completedAt) {
        set.completedAt = null;
        // Mở lại việc: giờ nhắc đã trôi qua trong lúc việc "đã xong" thì không nhắc bù.
        if (remindAt && !remindSentAt && remindAt.getTime() <= ts.getTime()) set.remindSentAt = ts;
      }

      return db.transaction(() => {
        const updated = db.update(tasks).set(set).where(eq(tasks.id, id)).returning().all()[0];
        if (!updated) throw notFound(`Không tìm thấy việc #${id}`);
        const next = p.done === true && !row.completedAt ? spawnNext(updated, ts) : null;
        return { task: toDto(next ? findRow(id) : updated), next };
      });
    },

    /**
     * Đánh dấu xong (nút Discord, /task done). changed = false nếu việc đã xong từ trước.
     * next: việc mới nếu đây là việc lặp lại.
     */
    complete(id: number): { task: TaskDto; changed: boolean; next: TaskDto | null } {
      const row = findRow(id);
      if (row.completedAt) return { task: toDto(row), changed: false, next: null };
      return { ...service.updateWithNext(id, { done: true }), changed: true };
    },

    remove(id: number): TaskDto {
      const dto = toDto(findRow(id));
      db.delete(tasks).where(eq(tasks.id, id)).run();
      logger.info({ taskId: id }, 'Đã xoá việc');
      return dto;
    },

    /**
     * Chuyển ghi chú thành việc rồi xoá ghi chú (một transaction). Trường không gửi lên thì lấy
     * từ ghi chú: tiêu đề hoặc dòng đầu → tên việc, phần còn lại → ghi chú của việc.
     */
    createFromNote(noteId: number, input: unknown, source: TaskSource): TaskDto {
      return db.transaction(() => {
        const note = deps.notes.get(noteId);
        const p = parse(input ?? {});
        const fromNote = taskFieldsFromNote(note);
        // Kiểm tra lại cả phần lấy từ ghi chú (ví dụ nội dung quá dài so với giới hạn của việc).
        const fields = parse({
          title: p.title ?? fromNote.title,
          description: p.description !== undefined ? p.description : fromNote.description,
        });
        const task = insertTask({ ...p, ...fields }, source);
        deps.notes.remove(noteId);
        logger.info({ taskId: task.id, noteId }, 'Đã chuyển ghi chú thành việc');
        return task;
      });
    },

    /** Gửi nhắc việc đã đến giờ. Được job `task-reminders` gọi mỗi phút. */
    async dispatchReminders(notifier: Notifier): Promise<TaskReminderResult> {
      const result: TaskReminderResult = { sent: 0, failed: 0, notReady: false };
      if (!notifier.isReady()) {
        result.notReady = true;
        return result;
      }
      const ts = now();
      const nowMs = ts.getTime();
      const due = db
        .select()
        .from(tasks)
        .where(
          and(
            isNull(tasks.completedAt),
            isNull(tasks.remindSentAt),
            lte(tasks.remindAt, ts),
            gte(tasks.remindAt, new Date(nowMs - catchupMs)),
          ),
        )
        .orderBy(asc(tasks.remindAt), asc(tasks.id))
        .all();

      for (const row of due) {
        // Nhận việc TRƯỚC khi gửi: chỉ một lượt cập nhật được dòng này → không gửi trùng.
        const claimed = db
          .update(tasks)
          .set({ remindSentAt: ts })
          .where(and(eq(tasks.id, row.id), isNull(tasks.remindSentAt), isNull(tasks.completedAt)))
          .returning({ id: tasks.id })
          .all()[0];
        if (!claimed) continue;

        const text = buildTaskReminderText(toDto(row), {
          today: toWallDate(nowMs, tz),
          nowWall: toWallDateTime(nowMs, tz),
          lateMs: nowMs - (row.remindAt?.getTime() ?? nowMs),
        });
        try {
          await notifier.sendToOwner({ text, actions: taskReminderActions(row.id) });
          result.sent += 1;
        } catch (err) {
          const attempts = row.remindAttempts + 1;
          const giveUp = attempts >= MAX_SEND_ATTEMPTS;
          // Còn lượt thì trả về "chưa gửi" để lượt sau gửi lại.
          db.update(tasks)
            .set(
              giveUp
                ? { remindAttempts: attempts }
                : { remindAttempts: attempts, remindSentAt: null },
            )
            .where(eq(tasks.id, row.id))
            .run();
          logger.warn({ err, taskId: row.id, attempts, giveUp }, 'Gửi nhắc việc thất bại');
          result.failed += 1;
        }
      }

      if (result.sent > 0 || result.failed > 0) logger.info(result, 'Đã xử lý nhắc việc');
      return result;
    },

    /** Nút "Hoãn" trên tin nhắc việc: nhắc lại sau `minutes` phút (làm tròn lên phút). */
    snoozeReminder(id: number, minutes: number): { task: TaskDto; until: Date } {
      if (!Number.isInteger(minutes) || minutes < 1 || minutes > MAX_TASK_SNOOZE_MINUTES) {
        throw badRequest('Thời gian hoãn không hợp lệ');
      }
      const row = findRow(id);
      if (row.completedAt) throw badRequest(`Việc #${id} đã xong rồi`);
      const until = new Date(
        Math.ceil((now().getTime() + minutes * MINUTE_MS) / MINUTE_MS) * MINUTE_MS,
      );
      const updated = db
        .update(tasks)
        .set({ remindAt: until, remindSentAt: null, remindAttempts: 0 })
        .where(eq(tasks.id, id))
        .returning()
        .all()[0];
      if (!updated) throw notFound(`Không tìm thấy việc #${id}`);
      return { task: toDto(updated), until };
    },
  };

  return service;
}

export type TasksService = ReturnType<typeof createTasksService>;
