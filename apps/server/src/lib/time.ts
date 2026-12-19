import { DateTime } from 'luxon';

/*
 * Tiện ích thời gian theo múi giờ (Luxon). Mọi chuỗi "wall" là giờ địa phương của `tz`:
 *   wall date     = 'YYYY-MM-DD'
 *   wall datetime = 'YYYY-MM-DDTHH:mm'
 */

export const WALL_DATE_FORMAT = 'yyyy-MM-dd';
export const WALL_DATETIME_FORMAT = "yyyy-MM-dd'T'HH:mm";
export const MINUTE_MS = 60_000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;

export function inZone(ms: number, tz: string): DateTime {
  return DateTime.fromMillis(ms, { zone: tz });
}

/** 'YYYY-MM-DDTHH:mm' → DateTime (null nếu ngày/giờ không tồn tại). */
export function parseWallDateTime(value: string, tz: string): DateTime | null {
  const dt = DateTime.fromFormat(value, WALL_DATETIME_FORMAT, { zone: tz });
  // Kiểm tra khứ hồi: Luxon chấp nhận '24:00' (= 00:00 hôm sau), giờ không tồn tại do DST…
  return dt.isValid && dt.toFormat(WALL_DATETIME_FORMAT) === value ? dt : null;
}

/** 'YYYY-MM-DD' → DateTime lúc 00:00 của ngày đó (null nếu ngày không tồn tại). */
export function parseWallDate(value: string, tz: string): DateTime | null {
  const dt = DateTime.fromFormat(value, WALL_DATE_FORMAT, { zone: tz });
  return dt.isValid && dt.toFormat(WALL_DATE_FORMAT) === value ? dt.startOf('day') : null;
}

export function toWallDateTime(ms: number, tz: string): string {
  return inZone(ms, tz).toFormat(WALL_DATETIME_FORMAT);
}

export function toWallDate(ms: number, tz: string): string {
  return inZone(ms, tz).toFormat(WALL_DATE_FORMAT);
}

/** Ngày hôm nay (giờ địa phương). */
export function todayWallDate(tz: string, nowMs: number = Date.now()): string {
  return toWallDate(nowMs, tz);
}

/** Cộng/trừ ngày trên chuỗi 'YYYY-MM-DD' (không phụ thuộc múi giờ). */
export function addDaysToWallDate(date: string, days: number): string {
  const dt = DateTime.fromFormat(date, WALL_DATE_FORMAT, { zone: 'UTC' });
  if (!dt.isValid) throw new Error(`Ngày không hợp lệ: ${date}`);
  return dt.plus({ days }).toFormat(WALL_DATE_FORMAT);
}

/** Cộng phút vào 'YYYY-MM-DDTHH:mm' theo múi giờ (đúng cả khi qua ngày / đổi giờ DST). */
export function addMinutesToWallDateTime(value: string, minutes: number, tz: string): string {
  const dt = parseWallDateTime(value, tz);
  if (!dt) throw new Error(`Thời gian không hợp lệ: ${value}`);
  return dt.plus({ minutes }).toFormat(WALL_DATETIME_FORMAT);
}

/** Mốc 00:00 của ngày (ms UTC). */
export function startOfWallDate(date: string, tz: string): number {
  const dt = parseWallDate(date, tz);
  if (!dt) throw new Error(`Ngày không hợp lệ: ${date}`);
  return dt.toMillis();
}

/** "15 phút", "1 giờ 30 phút", "2 ngày 3 giờ" */
export function formatDurationVi(totalMinutes: number): string {
  const minutes = Math.max(0, Math.round(totalMinutes));
  const d = Math.floor(minutes / 1440);
  const h = Math.floor((minutes % 1440) / 60);
  const m = minutes % 60;
  if (d > 0) return h > 0 ? `${d} ngày ${h} giờ` : `${d} ngày`;
  if (h > 0) return m > 0 ? `${h} giờ ${m} phút` : `${h} giờ`;
  return `${m} phút`;
}

/** "Thứ Năm, 17/12" (kèm năm nếu khác năm hiện tại) */
export function formatDayVi(ms: number, tz: string, nowMs: number = Date.now()): string {
  const dt = inZone(ms, tz).setLocale('vi');
  const sameYear = dt.year === inZone(nowMs, tz).year;
  return dt.toFormat(sameYear ? 'cccc, dd/MM' : 'cccc, dd/MM/yyyy');
}

export function formatTimeVi(ms: number, tz: string): string {
  return inZone(ms, tz).toFormat('HH:mm');
}
