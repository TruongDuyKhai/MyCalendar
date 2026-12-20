import {
  COUNTDOWN_HORIZON_DAYS,
  DEFAULT_EVENT_DURATION_MINUTES,
  DEFAULT_REMINDERS_ALL_DAY,
  DEFAULT_REMINDERS_TIMED,
  eventPayloadSchema,
  isOccurrenceDate,
  MAX_COUNTDOWNS,
  recurrenceProblem,
  wallDaysBetween,
  type CountdownDto,
  type EventDto,
  type EventEditScope,
  type EventPayload,
  type EventRef,
  type EventSource,
  type Recurrence,
  type ValidationIssue,
} from '@mc/shared';
import { and, eq, gt, inArray, isNotNull, isNull, lt } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { events, type EventRow } from '../../db/schema/index';
import { AppError, badRequest, fromZodError, notFound, validationError } from '../../lib/errors';
import type { Logger } from '../../lib/logger';
import { expandEvent, type Occurrence } from './occurrences';
import {
  addDaysToWallDate,
  DAY_MS,
  inZone,
  parseWallDate,
  parseWallDateTime,
  startOfWallDate,
  toWallDate,
  toWallDateTime,
  todayWallDate,
} from '../../lib/time';

export interface EventsServiceDeps {
  db: Db;
  logger: Logger;
  timezone: string;
  now?: () => Date;
}

export interface DayEvents {
  /** 'YYYY-MM-DD' */
  date: string;
  events: EventDto[];
}

const MAX_EVENT_SPAN_DAYS = 366;
const MAX_QUERY_RANGE_DAYS = 400;

interface NormalizedEvent {
  title: string;
  description: string | null;
  location: string | null;
  color: EventRow['color'];
  allDay: boolean;
  startAt: Date;
  endAt: Date;
  reminderOffsets: number[];
  recurrence: Recurrence | null;
  /** undefined = không gửi (tạo mới: tắt, sửa: giữ giá trị cũ) */
  countdown: boolean | undefined;
}

export function createEventsService(deps: EventsServiceDeps) {
  const { db, timezone: tz } = deps;
  const now = deps.now ?? (() => new Date());

  const wallStart = (ms: number, allDay: boolean) =>
    allDay ? toWallDate(ms, tz) : toWallDateTime(ms, tz);
  const wallEnd = (ms: number, allDay: boolean) =>
    allDay ? inZone(ms, tz).minus({ days: 1 }).toFormat('yyyy-MM-dd') : toWallDateTime(ms, tz);

  /** DTO của chuỗi (occ bỏ trống) hoặc của một lần diễn ra. */
  function toDto(row: EventRow, occ?: Occurrence): EventDto {
    const startMs = occ?.startMs ?? row.startAt.getTime();
    const endMs = occ?.endMs ?? row.endAt.getTime();
    return {
      id: row.id,
      title: row.title,
      description: row.description,
      location: row.location,
      color: row.color,
      allDay: row.allDay,
      start: wallStart(startMs, row.allDay),
      end: wallEnd(endMs, row.allDay),
      startAt: new Date(startMs).toISOString(),
      endAt: new Date(endMs).toISOString(),
      reminders: [...row.reminderOffsets].sort((a, b) => a - b),
      recurrence: row.recurrence,
      exdates: row.recurrence ? [...row.exdates].sort() : [],
      countdown: row.countdown,
      occurrenceDate: row.recurrence && occ ? occ.date : null,
      series: row.recurrence
        ? {
            start: wallStart(row.startAt.getTime(), row.allDay),
            end: wallEnd(row.endAt.getTime(), row.allDay),
          }
        : null,
      source: row.source,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  /** Validate + quy đổi giờ địa phương sang UTC. Ném AppError VALIDATION_ERROR nếu sai. */
  function normalize(input: EventPayload): NormalizedEvent {
    const parsed = eventPayloadSchema.safeParse(input);
    if (!parsed.success) throw fromZodError(parsed.error);
    const p = parsed.data;

    let startAt: number;
    let endAt: number;
    if (p.allDay) {
      const startDay = parseWallDate(p.start, tz);
      const lastDay = parseWallDate(p.end ?? p.start, tz);
      if (!startDay)
        throw validationError([{ path: 'start', message: 'Ngày bắt đầu không tồn tại' }]);
      if (!lastDay)
        throw validationError([{ path: 'end', message: 'Ngày kết thúc không tồn tại' }]);
      if (lastDay.toMillis() < startDay.toMillis()) {
        throw validationError([
          { path: 'end', message: 'Ngày kết thúc phải từ ngày bắt đầu trở đi' },
        ]);
      }
      startAt = startDay.toMillis();
      endAt = lastDay.plus({ days: 1 }).toMillis();
    } else {
      const start = parseWallDateTime(p.start, tz);
      if (!start)
        throw validationError([{ path: 'start', message: 'Thời gian bắt đầu không tồn tại' }]);
      const end = p.end
        ? parseWallDateTime(p.end, tz)
        : start.plus({ minutes: DEFAULT_EVENT_DURATION_MINUTES });
      if (!end)
        throw validationError([{ path: 'end', message: 'Thời gian kết thúc không tồn tại' }]);
      if (end.toMillis() <= start.toMillis()) {
        throw validationError([{ path: 'end', message: 'Giờ kết thúc phải sau giờ bắt đầu' }]);
      }
      startAt = start.toMillis();
      endAt = end.toMillis();
    }
    if (endAt - startAt > MAX_EVENT_SPAN_DAYS * DAY_MS) {
      throw validationError([
        { path: 'end', message: `Sự kiện dài tối đa ${MAX_EVENT_SPAN_DAYS} ngày` },
      ]);
    }

    if (p.recurrence) {
      const problem = recurrenceProblem(p.recurrence, p.start.slice(0, 10));
      if (problem) throw validationError([{ path: 'recurrence.until', message: problem }]);
    }

    const defaults = p.allDay ? DEFAULT_REMINDERS_ALL_DAY : DEFAULT_REMINDERS_TIMED;
    const reminderOffsets = [...new Set(p.reminders ?? defaults)].sort((a, b) => a - b);

    return {
      title: p.title,
      description: p.description,
      location: p.location,
      color: p.color,
      allDay: p.allDay,
      startAt: new Date(startAt),
      endAt: new Date(endAt),
      reminderOffsets,
      recurrence: p.recurrence,
      countdown: p.countdown,
    };
  }

  function findRow(id: number): EventRow {
    const row = db.select().from(events).where(eq(events.id, id)).get();
    if (!row) throw notFound(`Không tìm thấy sự kiện #${id}`);
    return row;
  }

  /** Sự kiện (đã bung các lần của sự kiện lặp) giao với khoảng [fromMs, toMs). */
  function queryOverlapping(fromMs: number, toMs: number): EventDto[] {
    const single = db
      .select()
      .from(events)
      .where(
        and(
          isNull(events.recurrence),
          lt(events.startAt, new Date(toMs)),
          gt(events.endAt, new Date(fromMs)),
        ),
      )
      .all()
      .map((row) => toDto(row));
    const repeated = db
      .select()
      .from(events)
      .where(and(isNotNull(events.recurrence), lt(events.startAt, new Date(toMs))))
      .all()
      .flatMap((row) => expandEvent(row, fromMs, toMs, tz).map((occ) => toDto(row, occ)));
    return [...single, ...repeated].sort(
      (a, b) =>
        Date.parse(a.startAt) - Date.parse(b.startAt) ||
        Number(b.allDay) - Number(a.allDay) ||
        a.id - b.id,
    );
  }

  /** Kiểm tra `date` là một lần diễn ra (chưa bị bỏ) của sự kiện lặp. */
  function assertOccurrence(
    row: EventRow,
    date: string,
  ): asserts row is EventRow & { recurrence: Recurrence } {
    if (!row.recurrence) throw badRequest(`Sự kiện #${row.id} không lặp lại`);
    assertDate(date, 'occurrence');
    const startDate = toWallDate(row.startAt.getTime(), tz);
    if (!isOccurrenceDate(row.recurrence, startDate, date, row.exdates)) {
      throw notFound(`Sự kiện #${row.id} không diễn ra ngày ${date}`);
    }
  }

  function saveRow(id: number, values: Partial<typeof events.$inferInsert>): EventRow {
    const row = db
      .update(events)
      .set({ ...values, updatedAt: now() })
      .where(eq(events.id, id))
      .returning()
      .all()[0];
    if (!row) throw notFound(`Không tìm thấy sự kiện #${id}`);
    return row;
  }

  /** Cắt chuỗi lặp: chỉ giữ các lần trước `date`. Trả false nếu không còn lần nào (nên xoá). */
  function truncateBefore(row: EventRow & { recurrence: Recurrence }, date: string): boolean {
    const startDate = toWallDate(row.startAt.getTime(), tz);
    if (date <= startDate) return false;
    const { count: _count, ...rest } = row.recurrence;
    saveRow(row.id, {
      recurrence: { ...rest, until: addDaysToWallDate(date, -1) },
      exdates: row.exdates.filter((d) => d < date),
    });
    return true;
  }

  function assertDate(value: string, field: string): void {
    if (!parseWallDate(value, tz))
      throw validationError([{ path: field, message: 'Ngày không tồn tại' }]);
  }

  const service = {
    /** Hôm nay theo APP_TIMEZONE. */
    today(): string {
      return todayWallDate(tz, now().getTime());
    },

    /** Sự kiện giao với các ngày từ `from` đến `to` (cả hai ngày đều tính). */
    list(from: string, to: string): EventDto[] {
      assertDate(from, 'from');
      assertDate(to, 'to');
      if (to < from) throw badRequest('"to" phải từ "from" trở đi');
      const fromMs = startOfWallDate(from, tz);
      const toMs = startOfWallDate(addDaysToWallDate(to, 1), tz);
      if (toMs - fromMs > MAX_QUERY_RANGE_DAYS * DAY_MS) {
        throw badRequest(`Khoảng thời gian tối đa ${MAX_QUERY_RANGE_DAYS} ngày`);
      }
      return queryOverlapping(fromMs, toMs);
    },

    /** Sự kiện chưa kết thúc, bắt đầu trước hết ngày thứ `days` (tính cả hôm nay). */
    upcoming(days: number): EventDto[] {
      const nowMs = now().getTime();
      const until = startOfWallDate(addDaysToWallDate(service.today(), days), tz);
      return queryOverlapping(nowMs, until);
    },

    /** Lịch theo từng ngày (sự kiện nhiều ngày xuất hiện ở mọi ngày nó đi qua). */
    listDays(from: string, days: number): DayEvents[] {
      const to = addDaysToWallDate(from, days - 1);
      const all = service.list(from, to);
      const result: DayEvents[] = [];
      for (let i = 0; i < days; i++) {
        const date = addDaysToWallDate(from, i);
        const dayStart = startOfWallDate(date, tz);
        const dayEnd = startOfWallDate(addDaysToWallDate(date, 1), tz);
        result.push({
          date,
          events: all.filter(
            (e) => Date.parse(e.startAt) < dayEnd && Date.parse(e.endAt) > dayStart,
          ),
        });
      }
      return result;
    },

    get(id: number): EventDto {
      return toDto(findRow(id));
    },

    /**
     * Sự kiện bật đếm ngược, mỗi sự kiện lấy lần diễn ra kế tiếp chưa kết thúc (sự kiện lặp: tìm
     * trong COUNTDOWN_HORIZON_DAYS ngày tới). Gần nhất trước.
     */
    countdowns(limit: number = MAX_COUNTDOWNS): CountdownDto[] {
      const nowMs = now().getTime();
      const today = service.today();
      const horizonMs = startOfWallDate(addDaysToWallDate(today, COUNTDOWN_HORIZON_DAYS), tz);
      const rows = db.select().from(events).where(eq(events.countdown, true)).all();
      const result: CountdownDto[] = [];
      for (const row of rows) {
        const toMs = row.recurrence ? horizonMs : Number.MAX_SAFE_INTEGER;
        const next = expandEvent(row, nowMs, toMs, tz).sort((a, b) => a.startMs - b.startMs)[0];
        if (!next) continue;
        const event = toDto(row, next);
        result.push({
          event,
          daysLeft: Math.max(0, wallDaysBetween(today, event.start.slice(0, 10))),
        });
      }
      return result
        .sort(
          (a, b) =>
            Date.parse(a.event.startAt) - Date.parse(b.event.startAt) || a.event.id - b.event.id,
        )
        .slice(0, limit);
    },

    /** Thông tin ngắn của các sự kiện theo id (id không tồn tại thì bỏ qua). */
    refs(ids: readonly number[]): Map<number, EventRef> {
      const unique = [...new Set(ids)];
      if (unique.length === 0) return new Map();
      const rows = db.select().from(events).where(inArray(events.id, unique)).all();
      return new Map(
        rows.map((row) => [
          row.id,
          { id: row.id, title: row.title, allDay: row.allDay, start: toDto(row).start },
        ]),
      );
    },

    create(input: EventPayload, source: EventSource): EventDto {
      const data = normalize(input);
      const ts = now();
      const row = db
        .insert(events)
        .values({
          ...data,
          countdown: data.countdown ?? false,
          source,
          createdAt: ts,
          updatedAt: ts,
        })
        .returning()
        .all()[0];
      if (!row) throw new Error('Không tạo được sự kiện');
      deps.logger.info({ eventId: row.id, source }, 'Đã tạo sự kiện');
      return toDto(row);
    },

    /** Thay toàn bộ nội dung sự kiện (với sự kiện lặp: cả chuỗi). */
    update(id: number, input: EventPayload): EventDto {
      const old = findRow(id);
      const data = normalize(input);
      // Đổi quy tắc lặp hoặc bỏ lặp thì danh sách lần bị bỏ không còn ý nghĩa.
      const sameRule = JSON.stringify(old.recurrence) === JSON.stringify(data.recurrence);
      return toDto(
        saveRow(id, {
          ...data,
          countdown: data.countdown ?? old.countdown,
          exdates: sameRule ? old.exdates : [],
        }),
      );
    },

    /**
     * Sửa một lần của sự kiện lặp.
     * - this: bỏ lần đó khỏi chuỗi và tạo một sự kiện riêng (không lặp) từ `input`.
     * - following: cắt chuỗi trước lần đó và tạo chuỗi mới từ `input` (giữ quy tắc lặp trong input).
     * - all: như update.
     * Trả về sự kiện vừa tạo / vừa sửa.
     */
    updateOccurrence(
      id: number,
      date: string,
      scope: EventEditScope,
      input: EventPayload,
    ): EventDto {
      if (scope === 'all') return service.update(id, input);
      const row = findRow(id);
      assertOccurrence(row, date);
      const data = normalize(input);
      const countdown = data.countdown ?? row.countdown;
      return db.transaction(() => {
        if (scope === 'this') {
          saveRow(id, { exdates: [...new Set([...row.exdates, date])] });
          return service.create({ ...input, recurrence: null, countdown }, row.source);
        }
        if (!truncateBefore(row, date)) {
          return toDto(saveRow(id, { ...data, countdown, exdates: [] }));
        }
        return service.create({ ...input, countdown }, row.source);
      });
    },

    /** Xoá một lần (this), từ lần đó trở đi (following) hoặc cả chuỗi (all). */
    removeOccurrence(id: number, date: string, scope: EventEditScope): void {
      if (scope === 'all') {
        service.remove(id);
        return;
      }
      const row = findRow(id);
      assertOccurrence(row, date);
      if (scope === 'this') {
        saveRow(id, { exdates: [...new Set([...row.exdates, date])] });
      } else if (!truncateBefore(row, date)) {
        service.remove(id);
        return;
      }
      deps.logger.info({ eventId: id, date, scope }, 'Đã xoá lần diễn ra của sự kiện lặp');
    },

    /** Kiểm tra dữ liệu như khi tạo nhưng không ghi gì. Trả về lý do nếu không hợp lệ. */
    checkPayload(input: EventPayload): string | null {
      try {
        normalize(input);
        return null;
      } catch (err) {
        if (!(err instanceof AppError)) throw err;
        const issues = Array.isArray(err.details) ? (err.details as ValidationIssue[]) : [];
        return issues.length ? issues.map((i) => i.message).join('; ') : err.message;
      }
    },

    /** Tạo sự kiện nhập từ file .ics (source 'ics', nhớ UID để lần nhập sau không tạo trùng). */
    createImported(input: EventPayload, extra: { icsUid: string; exdates: string[] }): EventDto {
      const data = normalize(input);
      const ts = now();
      const exdates = data.recurrence ? [...new Set(extra.exdates)].sort() : [];
      const row = db
        .insert(events)
        .values({
          ...data,
          countdown: data.countdown ?? false,
          exdates,
          icsUid: extra.icsUid,
          source: 'ics',
          createdAt: ts,
          updatedAt: ts,
        })
        .returning()
        .all()[0];
      if (!row) throw new Error('Không tạo được sự kiện');
      return toDto(row);
    },

    /** UID nào trong danh sách đã được nhập trước đó. */
    existingIcsUids(uids: readonly string[]): Set<string> {
      const found = new Set<string>();
      const unique = [...new Set(uids)];
      for (let i = 0; i < unique.length; i += 500) {
        const chunk = unique.slice(i, i + 500);
        const rows = db
          .select({ uid: events.icsUid })
          .from(events)
          .where(inArray(events.icsUid, chunk))
          .all();
        for (const r of rows) if (r.uid) found.add(r.uid);
      }
      return found;
    },

    /** Toàn bộ sự kiện dạng dòng DB (xuất file .ics). */
    allRows(): EventRow[] {
      return db.select().from(events).orderBy(events.id).all();
    },

    /** Xoá sự kiện (nhật ký nhắc bị xoá theo nhờ ON DELETE CASCADE). */
    remove(id: number): EventDto {
      const dto = toDto(findRow(id));
      db.delete(events).where(eq(events.id, id)).run();
      deps.logger.info({ eventId: id }, 'Đã xoá sự kiện');
      return dto;
    },
  };

  return service;
}

export type EventsService = ReturnType<typeof createEventsService>;
