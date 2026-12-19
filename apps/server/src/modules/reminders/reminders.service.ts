import {
  ALL_DAY_REMINDER_ANCHOR_MINUTES,
  MAX_REMINDER_OFFSET_MINUTES,
  type EventDto,
} from '@mc/shared';
import { and, eq, gte, inArray, isNotNull, isNull, lt, lte, or, sql } from 'drizzle-orm';
import type { SQLiteUpdateSetSource } from 'drizzle-orm/sqlite-core';
import type { Db } from '../../db/client';
import { events, reminderDeliveries, type EventRow } from '../../db/schema/index';
import { badRequest, notFound } from '../../lib/errors';
import type { Logger } from '../../lib/logger';
import { DAY_MS, HOUR_MS, inZone, MINUTE_MS } from '../../lib/time';
import { expandEvent, isEventOccurrence } from '../events/occurrences';
import type { Notifier, NotifyAction } from '../../notifier/notifier';
import { computeDueReminders, deliveryKey, type ReminderSource } from './reminder-engine';
import { buildReminderText, type ReminderKind } from './reminder-message';

/** Mốc nhắc bị lỡ (server tắt) được gửi bù nếu chưa quá thời gian này. */
export const REMINDER_CATCHUP_MS = 6 * HOUR_MS;
/** Số lần gửi tối đa cho một mốc nhắc khi gặp lỗi. */
export const MAX_SEND_ATTEMPTS = 3;
/** Bản ghi kẹt ở "sending" lâu hơn mức này (tiến trình chết giữa chừng) sẽ được gửi lại. */
const STALE_SENDING_MS = 2 * MINUTE_MS;
const MAX_SNOOZE_MINUTES = 24 * 60;

export interface DispatchResult {
  sent: number;
  failed: number;
  skipped: number;
  /** Kênh thông báo chưa sẵn sàng → bỏ qua lượt này, không đánh dấu gì */
  notReady: boolean;
}

/** Mốc tính nhắc: giờ bắt đầu (có giờ) hoặc 8:00 ngày đầu tiên (cả ngày). */
export function reminderAnchor(e: { allDay: boolean; startAt: number }, tz: string): number {
  return e.allDay
    ? inZone(e.startAt, tz).plus({ minutes: ALL_DAY_REMINDER_ANCHOR_MINUTES }).toMillis()
    : e.startAt;
}

/** Các mốc nhắc đã trôi qua tại thời điểm `nowMs` (sẽ không được gửi). */
export function missedReminderOffsets(dto: EventDto, tz: string, nowMs: number): number[] {
  const anchor = reminderAnchor({ allDay: dto.allDay, startAt: Date.parse(dto.startAt) }, tz);
  return dto.reminders.filter((m) => anchor - m * MINUTE_MS < nowMs);
}

/** Nút trên tin nhắc. Định dạng id: "rem:<hành động>:<deliveryId>[:<phút>]". */
export function reminderActions(deliveryId: number): NotifyAction[] {
  return [
    { id: `rem:snooze:${deliveryId}:10`, label: 'Hoãn 10 phút', style: 'secondary' },
    { id: `rem:snooze:${deliveryId}:60`, label: 'Hoãn 1 giờ', style: 'secondary' },
    { id: `rem:done:${deliveryId}`, label: 'Đã biết', style: 'success' },
  ];
}

export interface RemindersServiceDeps {
  db: Db;
  logger: Logger;
  timezone: string;
  now?: () => Date;
  catchupMs?: number;
}

export function createRemindersService(deps: RemindersServiceDeps) {
  const { db, logger, timezone: tz } = deps;
  const now = deps.now ?? (() => new Date());
  const catchupMs = deps.catchupMs ?? REMINDER_CATCHUP_MS;

  function setDelivery(id: number, values: SQLiteUpdateSetSource<typeof reminderDeliveries>) {
    db.update(reminderDeliveries).set(values).where(eq(reminderDeliveries.id, id)).run();
  }

  function findDelivery(id: number) {
    const row = db.select().from(reminderDeliveries).where(eq(reminderDeliveries.id, id)).get();
    if (!row) throw notFound('Nhắc lịch này không còn tồn tại (sự kiện có thể đã bị xoá).');
    return row;
  }

  async function send(
    notifier: Notifier,
    delivery: { id: number; fireAt: number },
    event: EventRow,
    /** Giờ bắt đầu của lần diễn ra được nhắc (sự kiện lặp có nhiều lần) */
    occurrenceStart: number,
    kind: ReminderKind,
    nowMs: number,
  ): Promise<boolean> {
    const text = buildReminderText({
      title: event.title,
      location: event.location,
      description: event.description,
      allDay: event.allDay,
      startAt: occurrenceStart,
      endAt: occurrenceStart + (event.endAt.getTime() - event.startAt.getTime()),
      kind,
      fireAt: delivery.fireAt,
      now: nowMs,
      timezone: tz,
    });
    const attempts = sql`${reminderDeliveries.attempts} + 1`;
    try {
      await notifier.sendToOwner({ text, actions: reminderActions(delivery.id) });
      setDelivery(delivery.id, {
        status: 'sent',
        sentAt: new Date(nowMs),
        attempts,
        lastError: null,
        updatedAt: new Date(nowMs),
      });
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setDelivery(delivery.id, {
        status: 'failed',
        attempts,
        lastError: message.slice(0, 500),
        updatedAt: new Date(nowMs),
      });
      logger.warn({ err, deliveryId: delivery.id, eventId: event.id }, 'Gửi nhắc lịch thất bại');
      return false;
    }
  }

  return {
    /** Gửi mọi nhắc đã đến hạn. Được job `reminder-dispatcher` gọi mỗi phút. */
    async dispatchDue(notifier: Notifier): Promise<DispatchResult> {
      const result: DispatchResult = { sent: 0, failed: 0, skipped: 0, notReady: false };
      if (!notifier.isReady()) {
        result.notReady = true;
        return result;
      }
      const nowMs = now().getTime();

      // 1) Gửi lại mốc từ các lượt TRƯỚC: đã hoãn và tới giờ / lỗi còn lượt thử / kẹt ở "sending".
      //    Chạy trước bước 2 để mốc vừa lỗi ở lượt này không bị thử lại ngay lập tức.
      const pending = db
        .select({ d: reminderDeliveries, e: events })
        .from(reminderDeliveries)
        .innerJoin(events, eq(reminderDeliveries.eventId, events.id))
        .where(
          or(
            and(
              eq(reminderDeliveries.status, 'snoozed'),
              lte(reminderDeliveries.fireAt, new Date(nowMs)),
            ),
            and(
              eq(reminderDeliveries.status, 'failed'),
              lt(reminderDeliveries.attempts, MAX_SEND_ATTEMPTS),
              gte(reminderDeliveries.fireAt, new Date(nowMs - catchupMs)),
            ),
            and(
              eq(reminderDeliveries.status, 'sending'),
              lt(reminderDeliveries.updatedAt, new Date(nowMs - STALE_SENDING_MS)),
              gte(reminderDeliveries.fireAt, new Date(nowMs - catchupMs)),
            ),
          ),
        )
        .all();

      for (const { d, e } of pending) {
        const kind: ReminderKind = d.status === 'snoozed' ? 'snoozed' : 'retry';
        // Sự kiện đã đổi giờ sau lần gửi lỗi → mốc nhắc cũ không còn ý nghĩa.
        if (kind === 'retry' && !isEventOccurrence(e, d.occurrenceStart.getTime(), tz)) {
          setDelivery(d.id, { status: 'done', updatedAt: new Date(nowMs) });
          result.skipped += 1;
          continue;
        }
        setDelivery(d.id, { status: 'sending', updatedAt: new Date(nowMs) });
        const delivery = { id: d.id, fireAt: d.fireAt.getTime() };
        if (await send(notifier, delivery, e, d.occurrenceStart.getTime(), kind, nowMs)) {
          result.sent += 1;
        } else {
          result.failed += 1;
        }
      }

      // 2) Mốc nhắc mới đến hạn. Sự kiện lặp được bung thành từng lần trong cửa sổ cần xét.
      const windowFrom = nowMs - catchupMs - DAY_MS;
      const windowTo = nowMs + MAX_REMINDER_OFFSET_MINUTES * MINUTE_MS;
      const single = db
        .select()
        .from(events)
        .where(
          and(
            isNull(events.recurrence),
            gte(events.startAt, new Date(windowFrom)),
            lte(events.startAt, new Date(windowTo)),
          ),
        )
        .all();
      const repeated = db
        .select()
        .from(events)
        .where(and(isNotNull(events.recurrence), lte(events.startAt, new Date(windowTo))))
        .all();
      const candidates = [...single, ...repeated].filter((e) => e.reminderOffsets.length > 0);

      if (candidates.length > 0) {
        const delivered = new Set(
          db
            .select({
              eventId: reminderDeliveries.eventId,
              offsetMinutes: reminderDeliveries.offsetMinutes,
              occurrenceStart: reminderDeliveries.occurrenceStart,
            })
            .from(reminderDeliveries)
            .where(
              inArray(
                reminderDeliveries.eventId,
                candidates.map((e) => e.id),
              ),
            )
            .all()
            .map((d) => deliveryKey(d.eventId, d.offsetMinutes, d.occurrenceStart.getTime())),
        );
        const byId = new Map(candidates.map((e) => [e.id, e]));
        const sources: ReminderSource[] = candidates.flatMap((e) => {
          // Chỉ cần các lần bắt đầu trong [windowFrom, hiện tại + mốc nhắc xa nhất của sự kiện].
          const until = nowMs + Math.max(...e.reminderOffsets) * MINUTE_MS + DAY_MS;
          return expandEvent(e, windowFrom, until, tz)
            .filter((o) => o.startMs >= windowFrom)
            .map((o) => ({
              eventId: e.id,
              anchorAt: reminderAnchor({ allDay: e.allDay, startAt: o.startMs }, tz),
              occurrenceStart: o.startMs,
              updatedAt: e.updatedAt.getTime(),
              offsets: e.reminderOffsets,
            }));
        });

        for (const due of computeDueReminders(sources, { now: nowMs, catchupMs, delivered })) {
          const event = byId.get(due.eventId);
          if (!event) continue;
          // Giữ chỗ TRƯỚC khi gửi: khoá UNIQUE đảm bảo không bao giờ gửi trùng.
          const claimed = db
            .insert(reminderDeliveries)
            .values({
              eventId: due.eventId,
              offsetMinutes: due.offsetMinutes,
              occurrenceStart: new Date(due.occurrenceStart),
              fireAt: new Date(due.fireAt),
              status: 'sending',
              attempts: 0,
              createdAt: new Date(nowMs),
              updatedAt: new Date(nowMs),
            })
            .onConflictDoNothing()
            .returning({ id: reminderDeliveries.id })
            .all()[0];
          if (!claimed) {
            result.skipped += 1;
            continue;
          }
          const delivery = { id: claimed.id, fireAt: due.fireAt };
          if (await send(notifier, delivery, event, due.occurrenceStart, 'due', nowMs)) {
            result.sent += 1;
          } else {
            result.failed += 1;
          }
        }
      }

      if (result.sent > 0 || result.failed > 0) logger.info(result, 'Đã xử lý nhắc lịch');
      return result;
    },

    /** Nút "Hoãn": gửi lại sau `minutes` phút. */
    snooze(deliveryId: number, minutes: number): { until: Date } {
      if (!Number.isInteger(minutes) || minutes < 1 || minutes > MAX_SNOOZE_MINUTES) {
        throw badRequest('Thời gian hoãn không hợp lệ');
      }
      findDelivery(deliveryId);
      const ts = now();
      const until = new Date(ts.getTime() + minutes * MINUTE_MS);
      setDelivery(deliveryId, {
        status: 'snoozed',
        fireAt: until,
        attempts: 0,
        lastError: null,
        updatedAt: ts,
      });
      return { until };
    },

    /** Nút "Đã biết". */
    acknowledge(deliveryId: number): void {
      findDelivery(deliveryId);
      setDelivery(deliveryId, { status: 'done', updatedAt: now() });
    },
  };
}

export type RemindersService = ReturnType<typeof createRemindersService>;
