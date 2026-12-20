import {
  ALL_WEEKDAYS,
  HABIT_BACKFILL_DAYS,
  HABIT_HISTORY_DAYS,
  habitDateSchema,
  habitInputSchema,
  habitPatchSchema,
  isoWeekday,
  isValidWallDate,
  MAX_ACTIVE_HABITS,
  wallDaysBetween,
  type HabitDto,
  type HabitListResponse,
} from '@mc/shared';
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { habitCheckins, habits, type HabitRow } from '../../db/schema/index';
import { badRequest, fromZodError, notFound, validationError } from '../../lib/errors';
import type { Logger } from '../../lib/logger';
import { addDaysToWallDate, todayWallDate } from '../../lib/time';
import { habitStreaks, scheduledDays } from './habit-streak';

export interface HabitsServiceDeps {
  db: Db;
  logger: Logger;
  timezone: string;
  now?: () => Date;
}

/** Kết quả của một thói quen trong một khoảng ngày (tổng kết tuần). */
export interface HabitPeriodStat {
  habit: HabitDto;
  /** Số ngày có lịch trong khoảng (tính từ ngày bắt đầu theo dõi) */
  scheduled: number;
  /** Số ngày đã làm trong khoảng */
  done: number;
}

export function createHabitsService(deps: HabitsServiceDeps) {
  const { db, timezone: tz } = deps;
  const now = deps.now ?? (() => new Date());
  const today = () => todayWallDate(tz, now().getTime());

  function findRow(id: number): HabitRow {
    const row = db.select().from(habits).where(eq(habits.id, id)).get();
    if (!row) throw notFound(`Không tìm thấy thói quen #${id}`);
    return row;
  }

  /** Các ngày đã làm của từng thói quen (tăng dần). */
  function doneDates(ids: readonly number[]): Map<number, string[]> {
    const map = new Map<number, string[]>(ids.map((id) => [id, []]));
    if (ids.length === 0) return map;
    const rows = db
      .select({ habitId: habitCheckins.habitId, date: habitCheckins.date })
      .from(habitCheckins)
      .where(inArray(habitCheckins.habitId, [...ids]))
      .orderBy(asc(habitCheckins.date))
      .all();
    for (const r of rows) map.get(r.habitId)?.push(r.date);
    return map;
  }

  function toDto(row: HabitRow, dates: readonly string[], todayDate: string): HabitDto {
    const done = new Set(dates);
    const { current, best } = habitStreaks({
      weekdays: row.weekdays,
      startDate: row.startDate,
      done,
      today: todayDate,
    });
    const historyFrom = addDaysToWallDate(todayDate, -(HABIT_HISTORY_DAYS - 1));
    return {
      id: row.id,
      name: row.name,
      emoji: row.emoji,
      weekdays: [...row.weekdays],
      startDate: row.startDate,
      archived: row.archivedAt !== null,
      dueToday: row.weekdays.includes(isoWeekday(todayDate)),
      doneToday: done.has(todayDate),
      streak: current,
      bestStreak: best,
      totalDone: dates.length,
      recent: dates.filter((d) => d >= historyFrom && d <= todayDate),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  function toDtos(rows: readonly HabitRow[]): HabitDto[] {
    const todayDate = today();
    const dates = doneDates(rows.map((r) => r.id));
    return rows.map((r) => toDto(r, dates.get(r.id) ?? [], todayDate));
  }

  function activeCount(): number {
    return (
      db
        .select({ n: sql<number>`count(*)` })
        .from(habits)
        .where(isNull(habits.archivedAt))
        .get()?.n ?? 0
    );
  }

  function assertCanActivate(): void {
    if (activeCount() >= MAX_ACTIVE_HABITS) {
      throw badRequest(
        `Chỉ theo dõi tối đa ${MAX_ACTIVE_HABITS} thói quen cùng lúc. Lưu trữ bớt thói quen cũ trước.`,
      );
    }
  }

  const service = {
    today,

    /** Toàn bộ thói quen: đang theo dõi trước (theo thứ tự tạo), đã lưu trữ sau. */
    list(): HabitListResponse {
      const rows = db
        .select()
        .from(habits)
        .orderBy(sql`${habits.archivedAt} IS NOT NULL`, asc(habits.id))
        .all();
      return { today: today(), items: toDtos(rows) };
    },

    /** Thói quen đang theo dõi, có lịch hôm nay hoặc hôm nay đã làm (bản tin, lệnh Discord). */
    forToday(): HabitDto[] {
      return service.list().items.filter((h) => !h.archived && (h.dueToday || h.doneToday));
    },

    get(id: number): HabitDto {
      return toDtos([findRow(id)])[0] as HabitDto;
    },

    create(input: unknown): HabitDto {
      const parsed = habitInputSchema.safeParse(input);
      if (!parsed.success) throw fromZodError(parsed.error);
      assertCanActivate();
      const p = parsed.data;
      const ts = now();
      const row = db
        .insert(habits)
        .values({
          name: p.name,
          emoji: p.emoji,
          weekdays: p.weekdays ?? [...ALL_WEEKDAYS],
          startDate: today(),
          archivedAt: null,
          createdAt: ts,
          updatedAt: ts,
        })
        .returning()
        .all()[0];
      if (!row) throw new Error('Không tạo được thói quen');
      deps.logger.info({ habitId: row.id }, 'Đã tạo thói quen');
      return service.get(row.id);
    },

    update(id: number, input: unknown): HabitDto {
      const row = findRow(id);
      const parsed = habitPatchSchema.safeParse(input);
      if (!parsed.success) throw fromZodError(parsed.error);
      const p = parsed.data;
      const values: Partial<typeof habits.$inferInsert> = { updatedAt: now() };
      if (p.name !== undefined) values.name = p.name;
      if (p.emoji !== undefined) values.emoji = p.emoji;
      if (p.weekdays !== undefined) values.weekdays = p.weekdays;
      if (p.archived === true && row.archivedAt === null) values.archivedAt = now();
      if (p.archived === false && row.archivedAt !== null) {
        assertCanActivate();
        values.archivedAt = null;
      }
      db.update(habits).set(values).where(eq(habits.id, id)).run();
      return service.get(id);
    },

    remove(id: number): void {
      findRow(id);
      db.delete(habits).where(eq(habits.id, id)).run();
      deps.logger.info({ habitId: id }, 'Đã xoá thói quen');
    },

    /**
     * Đánh dấu đã làm / bỏ đánh dấu ngày `date` (mặc định hôm nay). Chỉ cho phép từ hôm nay
     * lùi lại HABIT_BACKFILL_DAYS ngày. Check-in trước ngày bắt đầu thì lùi ngày bắt đầu.
     * Trả về `changed` = có thay đổi (bấm lại nút đã bấm thì false).
     */
    setDone(id: number, date: string, done: boolean): { habit: HabitDto; changed: boolean } {
      const row = findRow(id);
      if (row.archivedAt !== null) throw badRequest(`Thói quen #${id} đã được lưu trữ`);
      if (!habitDateSchema.safeParse(date).success || !isValidWallDate(date)) {
        throw validationError([{ path: 'date', message: 'Ngày không hợp lệ' }]);
      }
      const back = wallDaysBetween(date, today());
      if (back < 0) throw badRequest('Không thể đánh dấu cho ngày trong tương lai');
      if (back > HABIT_BACKFILL_DAYS) {
        throw badRequest(`Chỉ đánh dấu bù được trong ${HABIT_BACKFILL_DAYS} ngày gần nhất`);
      }

      let changed: boolean;
      if (done) {
        changed =
          db
            .insert(habitCheckins)
            .values({ habitId: id, date, createdAt: now() })
            .onConflictDoNothing()
            .returning({ id: habitCheckins.id })
            .all().length > 0;
        if (date < row.startDate) {
          db.update(habits).set({ startDate: date }).where(eq(habits.id, id)).run();
        }
      } else {
        changed =
          db
            .delete(habitCheckins)
            .where(and(eq(habitCheckins.habitId, id), eq(habitCheckins.date, date)))
            .run().changes > 0;
      }
      return { habit: service.get(id), changed };
    },

    /** Kết quả từng thói quen đang theo dõi trong [from, to] (cả hai đầu). */
    stats(from: string, to: string): HabitPeriodStat[] {
      return service
        .list()
        .items.filter((h) => !h.archived)
        .map((habit) => {
          const start = habit.startDate > from ? habit.startDate : from;
          const doneInRange = doneDates([habit.id])
            .get(habit.id)
            ?.filter((d) => d >= from && d <= to).length;
          return {
            habit,
            scheduled: start <= to ? scheduledDays(habit.weekdays, start, to) : 0,
            done: doneInRange ?? 0,
          };
        });
    },
  };

  return service;
}

export type HabitsService = ReturnType<typeof createHabitsService>;
