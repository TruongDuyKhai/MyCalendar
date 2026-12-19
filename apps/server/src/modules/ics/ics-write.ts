import {
  addWallDays,
  describeRecurrence,
  isoWeekday,
  nextOccurrenceDate,
  occurrenceDates,
  wallDaysBetween,
  type Recurrence,
} from '@mc/shared';
import { DateTime } from 'luxon';
import { parseWallDateTime, startOfWallDate, toWallDate, toWallDateTime } from '../../lib/time';
import { CRLF, escapeText, foldLine } from './ics-format';

/*
 * Xuất sự kiện ra iCalendar (RFC 5545) cho file .ics và link đăng ký lịch.
 * - Giờ ghi theo TZID = APP_TIMEZONE (múi giờ cố định thì kèm VTIMEZONE).
 * - Lặp dương lịch → RRULE (+ EXDATE). Ngày 29–31 hằng tháng và 29/2 hằng năm dùng BYSETPOS=-1
 *   để khớp cách app lùi về ngày cuối tháng.
 * - Lặp âm lịch không có trong RRULE → liệt kê từng lần trong khoảng LUNAR_EXPAND_* quanh hôm nay.
 */

export interface IcsSourceEvent {
  id: number;
  title: string;
  description: string | null;
  location: string | null;
  allDay: boolean;
  /** Lần đầu tiên (UTC ms); cả ngày: 00:00 ngày đầu → 00:00 ngày sau ngày cuối */
  startMs: number;
  endMs: number;
  recurrence: Recurrence | null;
  exdates: string[];
  createdMs: number;
  updatedMs: number;
}

export interface IcsCalendarOptions {
  timezone: string;
  nowMs: number;
  /** Tên lịch hiển thị trong ứng dụng lịch */
  name: string;
  version: string;
}

export const LUNAR_EXPAND_PAST_DAYS = 366;
export const LUNAR_EXPAND_FUTURE_DAYS = 3 * 366;
const UID_DOMAIN = 'mycelendar';
const WEEKDAY_CODES = ['', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];

const utcStamp = (ms: number) =>
  DateTime.fromMillis(ms, { zone: 'utc' }).toFormat("yyyyMMdd'T'HHmmss'Z'");
const localStamp = (ms: number, tz: string) =>
  DateTime.fromMillis(ms, { zone: tz }).toFormat("yyyyMMdd'T'HHmmss");
const dateStamp = (wallDate: string) => wallDate.replaceAll('-', '');
const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

/** RRULE của quy tắc lặp dương lịch (null với âm lịch). `start` = ngày lần đầu tiên. */
export function toRrule(rule: Recurrence, start: string, until: string | null): string | null {
  if (rule.calendar === 'lunar') return null;
  const parts = [`FREQ=${rule.freq.toUpperCase()}`];
  if (rule.interval > 1) parts.push(`INTERVAL=${rule.interval}`);
  const day = Number(start.slice(8, 10));
  const month = Number(start.slice(5, 7));
  if (rule.freq === 'weekly') {
    // App đếm tuần từ Thứ Hai (cũng là mặc định của RFC, ghi rõ cho chắc).
    if (rule.interval > 1) parts.push('WKST=MO');
    if (rule.byWeekday?.length) {
      parts.push(`BYDAY=${rule.byWeekday.map((d) => WEEKDAY_CODES[d]).join(',')}`);
    }
  } else if (rule.freq === 'monthly') {
    if (rule.monthlyBy === 'weekday') {
      const nth = Math.ceil(day / 7);
      parts.push(`BYDAY=${nth >= 5 ? -1 : nth}${WEEKDAY_CODES[isoWeekday(start)]}`);
    } else if (day > 28) {
      // "ngày 31 hằng tháng": tháng thiếu ngày → ngày cuối tháng (RRULE thường sẽ bỏ qua tháng đó).
      parts.push(`BYMONTHDAY=${range(28, day).join(',')}`, 'BYSETPOS=-1');
    }
  } else if (rule.freq === 'yearly' && month === 2 && day === 29) {
    parts.push('BYMONTH=2', 'BYMONTHDAY=28,29', 'BYSETPOS=-1');
  }
  if (until) parts.push(`UNTIL=${until}`);
  else if (rule.count) parts.push(`COUNT=${rule.count}`);
  return parts.join(';');
}

/** VTIMEZONE cho múi giờ không đổi giờ theo mùa; múi giờ có giờ mùa hè thì để ứng dụng tự hiểu. */
function vtimezone(tz: string, nowMs: number): string[] {
  const year = DateTime.fromMillis(nowMs, { zone: tz }).year;
  const jan = DateTime.fromObject({ year, month: 1, day: 1 }, { zone: tz }).offset;
  const jul = DateTime.fromObject({ year, month: 7, day: 1 }, { zone: tz }).offset;
  if (jan !== jul) return [];
  const sign = jan < 0 ? '-' : '+';
  const abs = Math.abs(jan);
  const hh = String(Math.floor(abs / 60)).padStart(2, '0');
  const mm = String(abs % 60).padStart(2, '0');
  return [
    'BEGIN:VTIMEZONE',
    `TZID:${tz}`,
    `X-LIC-LOCATION:${tz}`,
    'BEGIN:STANDARD',
    `TZOFFSETFROM:${sign}${hh}${mm}`,
    `TZOFFSETTO:${sign}${hh}${mm}`,
    `TZNAME:${sign}${hh}${mm === '00' ? '' : mm}`,
    'DTSTART:19700101T000000',
    'END:STANDARD',
    'END:VTIMEZONE',
  ];
}

function timeLines(allDay: boolean, startMs: number, endMs: number, tz: string): string[] {
  if (allDay) {
    return [
      `DTSTART;VALUE=DATE:${dateStamp(toWallDate(startMs, tz))}`,
      `DTEND;VALUE=DATE:${dateStamp(toWallDate(endMs, tz))}`,
    ];
  }
  return [
    `DTSTART;TZID=${tz}:${localStamp(startMs, tz)}`,
    `DTEND;TZID=${tz}:${localStamp(endMs, tz)}`,
  ];
}

/** Giờ bắt đầu/kết thúc của lần diễn ra vào ngày `date` (giữ giờ + thời lượng của lần đầu). */
function occurrenceAt(e: IcsSourceEvent, date: string, tz: string): [number, number] | null {
  if (e.allDay) {
    const span = wallDaysBetween(toWallDate(e.startMs, tz), toWallDate(e.endMs, tz));
    return [startOfWallDate(date, tz), startOfWallDate(addWallDays(date, span), tz)];
  }
  const time = toWallDateTime(e.startMs, tz).slice(11);
  const dt = parseWallDateTime(`${date}T${time}`, tz);
  if (!dt) return null;
  return [dt.toMillis(), dt.toMillis() + (e.endMs - e.startMs)];
}

function veventLines(
  e: IcsSourceEvent,
  uid: string,
  startMs: number,
  endMs: number,
  tz: string,
  extra: string[],
  descriptionSuffix: string | null,
): string[] {
  const description = [e.description, descriptionSuffix].filter(Boolean).join('\n\n');
  return [
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${utcStamp(e.updatedMs)}`,
    `CREATED:${utcStamp(e.createdMs)}`,
    `LAST-MODIFIED:${utcStamp(e.updatedMs)}`,
    ...timeLines(e.allDay, startMs, endMs, tz),
    ...extra,
    `SUMMARY:${escapeText(e.title)}`,
    ...(description ? [`DESCRIPTION:${escapeText(description)}`] : []),
    ...(e.location ? [`LOCATION:${escapeText(e.location)}`] : []),
    'END:VEVENT',
  ];
}

/** Các VEVENT của một sự kiện (rỗng nếu quy tắc lặp không còn lần nào). */
export function eventToVevents(e: IcsSourceEvent, opts: IcsCalendarOptions): string[] {
  const tz = opts.timezone;
  const rule = e.recurrence;
  if (!rule) return veventLines(e, `event-${e.id}@${UID_DOMAIN}`, e.startMs, e.endMs, tz, [], null);

  const seriesStart = toWallDate(e.startMs, tz);
  if (rule.calendar === 'lunar') {
    const today = toWallDate(opts.nowMs, tz);
    const dates = occurrenceDates(
      rule,
      seriesStart,
      addWallDays(today, -LUNAR_EXPAND_PAST_DAYS),
      addWallDays(today, LUNAR_EXPAND_FUTURE_DAYS),
      e.exdates,
    );
    const note = `${describeRecurrence(rule, seriesStart)} (MyCelendar)`;
    return dates.flatMap((date) => {
      const at = occurrenceAt(e, date, tz);
      if (!at) return [];
      return veventLines(
        e,
        `event-${e.id}-${dateStamp(date)}@${UID_DOMAIN}`,
        at[0],
        at[1],
        tz,
        [],
        note,
      );
    });
  }

  // RRULE coi DTSTART là lần đầu: dời DTSTART tới lần đầu thật (ví dụ lặp T2/T4 mà bắt đầu Chủ nhật).
  const first = nextOccurrenceDate(rule, seriesStart, addWallDays(seriesStart, -1));
  if (!first) return [];
  const at = first === seriesStart ? [e.startMs, e.endMs] : occurrenceAt(e, first, tz);
  if (!at) return [];
  const [startMs = e.startMs, endMs = e.endMs] = at;

  let until: string | null = null;
  if (rule.until) {
    // Có TZID thì UNTIL phải ở dạng UTC; cả ngày thì dạng ngày.
    until = e.allDay
      ? dateStamp(rule.until)
      : utcStamp(DateTime.fromISO(`${rule.until}T23:59:59`, { zone: tz }).toMillis());
  }
  const extra = [`RRULE:${toRrule(rule, first, until)}`];
  const skipped = [...new Set(e.exdates)].filter((d) => d >= first).sort();
  if (skipped.length) {
    if (e.allDay) {
      extra.push(`EXDATE;VALUE=DATE:${skipped.map(dateStamp).join(',')}`);
    } else {
      const time = localStamp(startMs, tz).slice(8); // 'THHmmss'
      extra.push(`EXDATE;TZID=${tz}:${skipped.map((d) => `${dateStamp(d)}${time}`).join(',')}`);
    }
  }
  return veventLines(e, `event-${e.id}@${UID_DOMAIN}`, startMs, endMs, tz, extra, null);
}

/** Toàn bộ file .ics (CRLF, đã gập dòng). */
export function buildIcsCalendar(
  events: readonly IcsSourceEvent[],
  opts: IcsCalendarOptions,
): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:-//MyCelendar//MyCelendar ${opts.version}//VI`,
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(opts.name)}`,
    `X-WR-TIMEZONE:${opts.timezone}`,
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    'X-PUBLISHED-TTL:PT1H',
    ...vtimezone(opts.timezone, opts.nowMs),
    ...events.flatMap((e) => eventToVevents(e, opts)),
    'END:VCALENDAR',
  ];
  return lines.map(foldLine).join(CRLF) + CRLF;
}
