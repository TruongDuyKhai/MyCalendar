import { createHash } from 'node:crypto';
import {
  addWallDays,
  isoWeekday,
  MAX_RECURRENCE_COUNT,
  MAX_REMINDER_OFFSET_MINUTES,
  MAX_REMINDERS_PER_EVENT,
  nextOccurrenceDate,
  recurrenceSchema,
  type EventPayload,
  type IcsImportStatus,
  type Recurrence,
  type RecurrenceInput,
} from '@mc/shared';
import { DateTime, IANAZone } from 'luxon';
import { DAY_MS, toWallDate, toWallDateTime, todayWallDate } from '../../lib/time';
import {
  firstProp,
  parseIcs,
  unescapeText,
  type IcsComponent,
  type IcsProperty,
} from './ics-format';

/*
 * Chuyển VEVENT trong file .ics (Google Calendar, Outlook, Apple…) thành dữ liệu tạo sự kiện.
 * Hàm thuần (không đụng DB); ics.service lo kiểm tra trùng và tạo.
 * - Giờ quy về APP_TIMEZONE. TZID lạ → thử đoán tên IANA, không được thì coi như APP_TIMEZONE.
 * - RRULE: hỗ trợ phần app biểu diễn được (DAILY/WEEKLY/MONTHLY/YEARLY, INTERVAL, COUNT, UNTIL,
 *   BYDAY của tuần, "thứ X tuần n" của tháng). Không hỗ trợ → chỉ nhập lần đầu, có ghi chú.
 * - Lần sửa riêng (RECURRENCE-ID): ngày đó thành EXDATE của chuỗi, bản sửa thành sự kiện riêng.
 */

export interface IcsImportOptions {
  timezone: string;
  nowMs: number;
  skipPast: boolean;
  defaultReminders: boolean;
}

export interface ImportCandidate {
  /** Khoá chống nhập trùng (UID, hoặc UID#ngày với lần sửa riêng) */
  uid: string;
  status: Exclude<IcsImportStatus, 'exists'>;
  note: string | null;
  title: string;
  allDay: boolean;
  start: string;
  recurring: boolean;
  /** null khi status là invalid / cancelled */
  payload: EventPayload | null;
  exdates: string[];
}

export interface IcsConversion {
  /** Có component VCALENDAR (để báo "không phải file lịch") */
  isCalendar: boolean;
  total: number;
  candidates: ImportCandidate[];
  warnings: string[];
}

type IcsTime = { kind: 'date'; date: string } | { kind: 'datetime'; ms: number };

/** Tên múi giờ Windows hay gặp trong file của Outlook. */
const WINDOWS_ZONES: Record<string, string> = {
  'SE Asia Standard Time': 'Asia/Bangkok',
  'China Standard Time': 'Asia/Shanghai',
  'Singapore Standard Time': 'Asia/Singapore',
  'Tokyo Standard Time': 'Asia/Tokyo',
  'Korea Standard Time': 'Asia/Seoul',
  'India Standard Time': 'Asia/Kolkata',
  'GMT Standard Time': 'Europe/London',
  'W. Europe Standard Time': 'Europe/Berlin',
  'Romance Standard Time': 'Europe/Paris',
  'Eastern Standard Time': 'America/New_York',
  'Central Standard Time': 'America/Chicago',
  'Pacific Standard Time': 'America/Los_Angeles',
  'AUS Eastern Standard Time': 'Australia/Sydney',
  UTC: 'UTC',
};

const WEEKDAY_NUMBERS: Record<string, number> = {
  MO: 1,
  TU: 2,
  WE: 3,
  TH: 4,
  FR: 5,
  SA: 6,
  SU: 7,
};

const MAX_TITLE = 200;
const MAX_DESCRIPTION = 5000;
const MAX_LOCATION = 200;

/** Thời lượng ISO 8601 của iCalendar ('-PT15M', 'P1D', 'P1W'…) → ms (null nếu sai dạng). */
export function parseIcsDuration(value: string): number | null {
  const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(
    value.trim(),
  );
  if (!m || value.trim().replace(/^[+-]/, '') === 'P' || value.trim().endsWith('T')) return null;
  const [, sign, w, d, h, min, s] = m;
  const ms =
    Number(w ?? 0) * 7 * DAY_MS +
    Number(d ?? 0) * DAY_MS +
    Number(h ?? 0) * 3_600_000 +
    Number(min ?? 0) * 60_000 +
    Number(s ?? 0) * 1000;
  return sign === '-' ? -ms : ms;
}

export function convertIcs(text: string, opts: IcsImportOptions): IcsConversion {
  const tz = opts.timezone;
  const warnings: string[] = [];
  const warnOnce = (message: string) => {
    if (!warnings.includes(message)) warnings.push(message);
  };

  function resolveZone(tzid: string): string {
    const clean = tzid.trim();
    if (IANAZone.isValidZone(clean)) return clean;
    const windows = WINDOWS_ZONES[clean];
    if (windows) return windows;
    // Dạng có tiền tố, ví dụ "/mozilla.org/20050126_1/Asia/Ho_Chi_Minh"
    const tail = /([A-Za-z]+(?:\/[A-Za-z0-9_+-]+){1,2})$/.exec(clean)?.[1];
    if (tail && IANAZone.isValidZone(tail)) return tail;
    warnOnce(`Không hiểu múi giờ "${clean}": coi như ${tz}.`);
    return tz;
  }

  function parseTimeValue(value: string, params: Record<string, string>): IcsTime | null {
    const v = value.trim();
    const date = /^(\d{4})(\d{2})(\d{2})$/.exec(v);
    if (date) return { kind: 'date', date: `${date[1]}-${date[2]}-${date[3]}` };
    if (params.VALUE === 'DATE') return null;
    const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/.exec(v);
    if (!m) return null;
    const zone = m[7] ? 'utc' : params.TZID ? resolveZone(params.TZID) : tz;
    const dt = DateTime.fromObject(
      {
        year: Number(m[1]),
        month: Number(m[2]),
        day: Number(m[3]),
        hour: Number(m[4]),
        minute: Number(m[5]),
        second: Number(m[6] ?? 0),
      },
      { zone },
    );
    return dt.isValid ? { kind: 'datetime', ms: dt.toMillis() } : null;
  }

  const parseTime = (p: IcsProperty | undefined) => (p ? parseTimeValue(p.value, p.params) : null);
  /** Ngày (theo APP_TIMEZONE) của một mốc. */
  const dateOf = (t: IcsTime) => (t.kind === 'date' ? t.date : toWallDate(t.ms, tz));

  /** EXDATE (có thể nhiều dòng, mỗi dòng nhiều giá trị) → các ngày. */
  function exdatesOf(c: IcsComponent): string[] {
    const out: string[] = [];
    for (const p of c.props.filter((x) => x.name === 'EXDATE')) {
      for (const v of p.value.split(',')) {
        const t = parseTimeValue(v, p.params);
        if (t) out.push(dateOf(t));
      }
    }
    return out;
  }

  /** RRULE → quy tắc lặp của app, hoặc lý do không hỗ trợ. */
  function toRecurrence(
    value: string,
    startDate: string,
  ): { rule: RecurrenceInput } | { unsupported: string } {
    const map: Record<string, string> = {};
    for (const part of value.split(';')) {
      const [k, v = ''] = part.split('=');
      if (k) map[k.trim().toUpperCase()] = v.trim().toUpperCase();
    }
    const freqs = {
      DAILY: 'daily',
      WEEKLY: 'weekly',
      MONTHLY: 'monthly',
      YEARLY: 'yearly',
    } as const;
    let freq = freqs[map.FREQ as keyof typeof freqs] as RecurrenceInput['freq'] | undefined;
    if (!freq) return { unsupported: `FREQ=${map.FREQ ?? '?'}` };
    for (const key of Object.keys(map)) {
      if (
        !['FREQ', 'INTERVAL', 'COUNT', 'UNTIL', 'BYDAY', 'BYMONTHDAY', 'BYMONTH', 'WKST'].includes(
          key,
        )
      ) {
        return { unsupported: key };
      }
    }
    const interval = map.INTERVAL ? Number(map.INTERVAL) : 1;
    if (!Number.isInteger(interval) || interval < 1 || interval > 99) {
      return { unsupported: `INTERVAL=${map.INTERVAL}` };
    }
    const rule: RecurrenceInput = { freq, interval };
    const startDay = Number(startDate.slice(8, 10));
    const startMonth = Number(startDate.slice(5, 7));
    const startWeekday = isoWeekday(startDate);

    if (map.BYDAY) {
      const days = map.BYDAY.split(',');
      const plain = days.map((d) => WEEKDAY_NUMBERS[d]);
      if ((freq === 'weekly' || (freq === 'daily' && interval === 1)) && plain.every(Boolean)) {
        // DAILY;BYDAY=MO,…,FR = các ngày trong tuần → hằng tuần vào các thứ đó.
        freq = 'weekly';
        rule.freq = 'weekly';
        rule.byWeekday = plain as number[];
      } else if (freq === 'monthly' && days.length === 1) {
        const m = /^([+-]?\d)(MO|TU|WE|TH|FR|SA|SU)$/.exec(days[0] ?? '');
        const n = m ? Number(m[1]) : NaN;
        const nth = Math.ceil(startDay / 7);
        const sameWeekday = m && WEEKDAY_NUMBERS[m[2] ?? ''] === startWeekday;
        if (!sameWeekday || !(n === nth || (n === -1 && nth === 5) || (n === 5 && nth === 5))) {
          return { unsupported: `BYDAY=${map.BYDAY}` };
        }
        rule.monthlyBy = 'weekday';
      } else {
        return { unsupported: `BYDAY=${map.BYDAY}` };
      }
    }
    if (
      map.BYMONTHDAY &&
      !(freq !== 'daily' && freq !== 'weekly' && Number(map.BYMONTHDAY) === startDay)
    ) {
      return { unsupported: `BYMONTHDAY=${map.BYMONTHDAY}` };
    }
    if (map.BYMONTH && !(freq === 'yearly' && Number(map.BYMONTH) === startMonth)) {
      return { unsupported: `BYMONTH=${map.BYMONTH}` };
    }
    if (map.COUNT) {
      const count = Number(map.COUNT);
      if (!Number.isInteger(count) || count < 1 || count > MAX_RECURRENCE_COUNT) {
        return { unsupported: `COUNT=${map.COUNT}` };
      }
      rule.count = count;
    }
    if (map.UNTIL) {
      const until = parseTimeValue(map.UNTIL, {});
      if (!until) return { unsupported: `UNTIL=${map.UNTIL}` };
      rule.until = dateOf(until);
    }
    return { rule };
  }

  function remindersOf(c: IcsComponent, allDay: boolean): number[] | undefined {
    const offsets: number[] = [];
    for (const alarm of c.components.filter((x) => x.name === 'VALARM')) {
      const trigger = firstProp(alarm, 'TRIGGER');
      if (!trigger || trigger.params.VALUE === 'DATE-TIME' || trigger.params.RELATED === 'END') {
        continue;
      }
      const ms = parseIcsDuration(trigger.value);
      if (ms === null || ms > 0) continue;
      const minutes = Math.round(-ms / 60_000);
      // Cả ngày: app nhắc theo mốc 8:00 → làm tròn lên số ngày (ví dụ 9:00 hôm trước → 8:00 hôm trước).
      const offset = allDay ? Math.ceil(minutes / 1440) * 1440 : minutes;
      offsets.push(Math.min(offset, MAX_REMINDER_OFFSET_MINUTES));
    }
    if (offsets.length)
      return [...new Set(offsets)].sort((a, b) => a - b).slice(0, MAX_REMINDERS_PER_EVENT);
    return opts.defaultReminders ? undefined : [];
  }

  const text_ = (c: IcsComponent, name: string, max: number) => {
    const p = firstProp(c, name);
    const v = p ? unescapeText(p.value).trim() : '';
    return v ? v.slice(0, max) : null;
  };

  const roots = parseIcs(text);
  const calendars = roots.filter((c) => c.name === 'VCALENDAR');
  const vevents = [
    ...roots.filter((c) => c.name === 'VEVENT'),
    ...calendars.flatMap((c) => c.components.filter((x) => x.name === 'VEVENT')),
  ];

  // Lần sửa riêng của sự kiện lặp: gom theo UID để thêm EXDATE cho chuỗi.
  const overriddenDates = new Map<string, string[]>();
  for (const ev of vevents) {
    const rid = firstProp(ev, 'RECURRENCE-ID');
    const uid = firstProp(ev, 'UID')?.value.trim();
    const t = parseTime(rid);
    if (uid && t) overriddenDates.set(uid, [...(overriddenDates.get(uid) ?? []), dateOf(t)]);
  }

  const today = todayWallDate(tz, opts.nowMs);
  const candidates: ImportCandidate[] = [];

  for (const ev of vevents) {
    const title = text_(ev, 'SUMMARY', MAX_TITLE) ?? '(Không có tiêu đề)';
    const rawUid = firstProp(ev, 'UID')?.value.trim();
    const rid = parseTime(firstProp(ev, 'RECURRENCE-ID'));
    const dtstart = parseTime(firstProp(ev, 'DTSTART'));
    const base = { title, allDay: dtstart?.kind === 'date', exdates: [] as string[] };
    const uidBase =
      rawUid ||
      `nouid-${createHash('sha1')
        .update(`${firstProp(ev, 'DTSTART')?.value ?? ''}|${title}`)
        .digest('hex')}`;
    const uid = rid ? `${uidBase}#${dateOf(rid).replaceAll('-', '')}` : uidBase;

    if (!dtstart) {
      candidates.push({
        ...base,
        uid,
        start: '',
        recurring: false,
        status: 'invalid',
        note: 'Thiếu hoặc không đọc được giờ bắt đầu (DTSTART)',
        payload: null,
      });
      continue;
    }

    const cancelled = firstProp(ev, 'STATUS')?.value.trim().toUpperCase() === 'CANCELLED';
    const dtend = parseTime(firstProp(ev, 'DTEND'));
    const durationProp = firstProp(ev, 'DURATION');
    const durationMs = durationProp ? parseIcsDuration(durationProp.value) : null;

    let payload: EventPayload;
    let startDate: string;
    let lastMs: number;
    if (dtstart.kind === 'date') {
      startDate = dtstart.date;
      let last = startDate;
      if (dtend?.kind === 'date' && dtend.date > startDate) last = addWallDays(dtend.date, -1);
      else if (!dtend && durationMs && durationMs >= DAY_MS) {
        last = addWallDays(startDate, Math.ceil(durationMs / DAY_MS) - 1);
      }
      payload = { title, allDay: true, start: startDate, end: last };
      lastMs = DateTime.fromISO(addWallDays(last, 1), { zone: tz }).toMillis();
    } else {
      const start = toWallDateTime(dtstart.ms, tz);
      startDate = start.slice(0, 10);
      let endMs: number | null = null;
      if (dtend?.kind === 'datetime') endMs = dtend.ms;
      else if (!dtend && durationMs) endMs = dtstart.ms + durationMs;
      const end = endMs !== null ? toWallDateTime(endMs, tz) : null;
      payload = { title, allDay: false, start, ...(end && end > start ? { end } : {}) };
      lastMs = end && end > start && endMs !== null ? endMs : dtstart.ms + 60 * 60_000;
    }
    payload.description = text_(ev, 'DESCRIPTION', MAX_DESCRIPTION);
    payload.location = text_(ev, 'LOCATION', MAX_LOCATION);
    const reminders = remindersOf(ev, dtstart.kind === 'date');
    if (reminders) payload.reminders = reminders;

    let note: string | null = null;
    let recurrence: Recurrence | null = null;
    const rrule = rid ? undefined : firstProp(ev, 'RRULE');
    if (rrule) {
      const mapped = toRecurrence(rrule.value, startDate);
      const parsed = 'rule' in mapped ? recurrenceSchema.safeParse(mapped.rule) : null;
      if (parsed?.success && !(parsed.data.until && parsed.data.until < startDate)) {
        recurrence = parsed.data;
        payload.recurrence = recurrence;
      } else {
        const why = 'unsupported' in mapped ? mapped.unsupported : 'quy tắc không hợp lệ';
        note = `Quy tắc lặp chưa hỗ trợ (${why}): chỉ nhập lần đầu`;
      }
    }
    const exdates = recurrence
      ? [...new Set([...exdatesOf(ev), ...(overriddenDates.get(uidBase) ?? [])])].sort()
      : [];

    let status: ImportCandidate['status'] = 'new';
    if (cancelled) status = 'cancelled';
    else if (opts.skipPast) {
      const ended = recurrence
        ? nextOccurrenceDate(recurrence, startDate, addWallDays(today, -1), exdates) === null
        : lastMs <= opts.nowMs;
      if (ended) status = 'past';
    }

    candidates.push({
      ...base,
      uid,
      start: typeof payload.start === 'string' ? payload.start : '',
      recurring: recurrence !== null,
      status,
      note,
      payload: status === 'cancelled' ? null : payload,
      exdates,
    });
  }

  return { isCalendar: calendars.length > 0, total: vevents.length, candidates, warnings };
}
