import { occurrenceDates, wallDaysBetween } from '@mc/shared';
import type { EventRow } from '../../db/schema/index';
import {
  addDaysToWallDate,
  DAY_MS,
  parseWallDateTime,
  startOfWallDate,
  toWallDate,
  toWallDateTime,
} from '../../lib/time';

export interface Occurrence {
  /** Ngày bắt đầu của lần diễn ra ('YYYY-MM-DD', theo APP_TIMEZONE) */
  date: string;
  startMs: number;
  endMs: number;
}

/**
 * Các lần diễn ra của một sự kiện giao với [fromMs, toMs). Sự kiện không lặp trả về chính nó.
 * Giờ bắt đầu và thời lượng của mỗi lần giống lần đầu (tính theo giờ địa phương).
 */
export function expandEvent(row: EventRow, fromMs: number, toMs: number, tz: string): Occurrence[] {
  const startMs = row.startAt.getTime();
  const endMs = row.endAt.getTime();
  const startDate = toWallDate(startMs, tz);
  if (!row.recurrence) {
    return startMs < toMs && endMs > fromMs ? [{ date: startDate, startMs, endMs }] : [];
  }
  const durationMs = endMs - startMs;
  // Lần bắt đầu trước `from` vẫn có thể kéo dài sang khoảng cần lấy.
  const fromDate = toWallDate(fromMs - durationMs - DAY_MS, tz);
  const toDate = toWallDate(toMs, tz);
  const time = toWallDateTime(startMs, tz).slice(11);
  const spanDays = row.allDay ? wallDaysBetween(startDate, toWallDate(endMs, tz)) : 0;

  const result: Occurrence[] = [];
  for (const date of occurrenceDates(row.recurrence, startDate, fromDate, toDate, row.exdates)) {
    let s: number;
    let e: number;
    if (row.allDay) {
      s = startOfWallDate(date, tz);
      e = startOfWallDate(addDaysToWallDate(date, spanDays), tz);
    } else {
      const dt = parseWallDateTime(`${date}T${time}`, tz);
      if (!dt) continue;
      s = dt.toMillis();
      e = s + durationMs;
    }
    if (s < toMs && e > fromMs) result.push({ date, startMs: s, endMs: e });
  }
  return result;
}

/** Thời điểm `occurrenceStartMs` có còn là một lần diễn ra của sự kiện không. */
export function isEventOccurrence(row: EventRow, occurrenceStartMs: number, tz: string): boolean {
  if (!row.recurrence) return row.startAt.getTime() === occurrenceStartMs;
  return expandEvent(row, occurrenceStartMs, occurrenceStartMs + 1, tz).some(
    (o) => o.startMs === occurrenceStartMs,
  );
}
