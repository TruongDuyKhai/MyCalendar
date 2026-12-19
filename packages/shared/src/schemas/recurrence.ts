import { z } from 'zod';
import {
  formatLunarShort,
  lunarFromJd,
  lunarMonthLength,
  lunarMonthName,
  lunarToSolar,
  type LunarDate,
} from '../lunar';
import {
  addWallDays,
  daysInMonth,
  formatYmd,
  isoWeekday,
  jdFromWallDate,
  WEEKDAY_NAMES_VI,
  wallDateFromJd,
} from '../wall-date';

/*
 * Quy tắc lặp (dùng cho sự kiện và việc cần làm). Lưu dạng JSON có cấu trúc thay vì chuỗi RRULE
 * vì cần lặp theo âm lịch. Các lần diễn ra được tính từ NGÀY bắt đầu (giờ giữ nguyên).
 *
 * - daily / weekly (byWeekday: 1 = Thứ Hai … 7 = Chủ Nhật) / monthly / yearly, cách nhau `interval`.
 * - monthly + monthlyBy 'day': cùng ngày trong tháng (tháng không có ngày đó → ngày cuối tháng);
 *   'weekday': cùng "thứ X tuần thứ n" (n = 5 nghĩa là tuần cuối).
 * - yearly: cùng ngày/tháng (29/2 → 28/2 năm không nhuận).
 * - calendar 'lunar' (chỉ monthly / yearly): cùng ngày âm lịch. Hằng năm thì bỏ qua tháng nhuận;
 *   hằng tháng thì tính cả tháng nhuận. Ngày 30 của tháng thiếu → ngày 29.
 * - Kết thúc: `until` (ngày cuối, có tính) hoặc `count` (số lần, tính cả các lần bị bỏ) hoặc không.
 */

export const RECURRENCE_FREQS = ['daily', 'weekly', 'monthly', 'yearly'] as const;
export type RecurrenceFreq = (typeof RECURRENCE_FREQS)[number];
export const MAX_RECURRENCE_COUNT = 999;
/** Giới hạn số vòng lặp khi tính (chống treo với quy tắc lạ). */
const MAX_ITERATIONS = 50_000;

const wallDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày phải có dạng YYYY-MM-DD');

export const recurrenceSchema = z
  .object({
    freq: z.enum(RECURRENCE_FREQS),
    interval: z.number().int().min(1).max(99).optional(),
    byWeekday: z.array(z.number().int().min(1).max(7)).min(1).max(7).optional(),
    monthlyBy: z.enum(['day', 'weekday']).optional(),
    calendar: z.enum(['solar', 'lunar']).optional(),
    until: wallDate.nullish(),
    count: z.number().int().min(1).max(MAX_RECURRENCE_COUNT).nullish(),
  })
  .transform((r) => {
    const out: Recurrence = { freq: r.freq, interval: r.interval ?? 1 };
    if (r.freq === 'weekly' && r.byWeekday) out.byWeekday = [...new Set(r.byWeekday)].sort();
    if (r.freq === 'monthly' && r.calendar !== 'lunar' && r.monthlyBy === 'weekday') {
      out.monthlyBy = 'weekday';
    }
    if (r.calendar === 'lunar') out.calendar = 'lunar';
    if (r.until) out.until = r.until;
    else if (r.count) out.count = r.count;
    return out;
  })
  .refine((r) => r.calendar !== 'lunar' || r.freq === 'monthly' || r.freq === 'yearly', {
    message: 'Lặp theo âm lịch chỉ hỗ trợ hằng tháng hoặc hằng năm',
    path: ['calendar'],
  });

/** Quy tắc lặp đã chuẩn hoá (dạng lưu DB và trả về API). */
export interface Recurrence {
  freq: RecurrenceFreq;
  interval: number;
  byWeekday?: number[];
  monthlyBy?: 'weekday';
  calendar?: 'lunar';
  until?: string;
  count?: number;
}
export type RecurrenceInput = z.input<typeof recurrenceSchema>;

/** Lỗi ngữ nghĩa giữa quy tắc và ngày bắt đầu (null nếu hợp lệ). */
export function recurrenceProblem(rule: Recurrence, startDate: string): string | null {
  if (rule.until && rule.until < startDate) return 'Ngày kết thúc lặp phải từ ngày bắt đầu trở đi';
  return null;
}

/** Thứ tự tuần trong tháng (1..5) của một ngày. */
const weekOfMonth = (day: number) => Math.ceil(day / 7);

function nthWeekdayOfMonth(year: number, month: number, weekday: number, nth: number): string {
  const first = formatYmd(year, month, 1);
  const offset = (weekday - isoWeekday(first) + 7) % 7;
  let day = 1 + offset + (nth - 1) * 7;
  const dim = daysInMonth(year, month);
  if (nth >= 5 || day > dim) {
    // "tuần cuối": lùi về thứ đó cuối cùng của tháng
    day = 1 + offset + 4 * 7;
    while (day > dim) day -= 7;
  }
  return formatYmd(year, month, day);
}

/**
 * Sinh lần lượt NGÀY bắt đầu các lần diễn ra (tăng dần, gồm cả ngày bắt đầu nếu khớp quy tắc).
 * Dừng khi hết `count`, vượt `until` hoặc vượt `stopAfter`.
 */
function* generate(rule: Recurrence, start: string, stopAfter: string): Generator<string> {
  const interval = Math.max(1, rule.interval);
  let emitted = 0;
  const limit = rule.count ?? Infinity;
  const until = rule.until && rule.until < stopAfter ? rule.until : stopAfter;
  const emit = function* (date: string) {
    if (date < start) return;
    emitted += 1;
    yield date;
  };

  const base = lunarFromJd(jdFromWallDate(start));
  /** Mùng 1 của tháng âm đang xét (lặp hằng tháng âm lịch). */
  let lunarMonthJd = jdFromWallDate(start) - base.day + 1;

  for (let i = 0; i < MAX_ITERATIONS && emitted < limit; i++) {
    let batch: string[];
    if (rule.calendar === 'lunar' && rule.freq === 'yearly') {
      const date = lunarToSolar(
        { day: base.day, month: base.month, year: base.year + i * interval, leap: false },
        { clamp: true },
      );
      batch = date ? [date] : [];
    } else if (rule.calendar === 'lunar') {
      const l = lunarFromJd(lunarMonthJd);
      const len = lunarMonthLength(l.month, l.year, l.leap) ?? 29;
      batch = [wallDateFromJd(lunarMonthJd + Math.min(base.day, len) - 1)];
      for (let k = 0; k < interval; k++) {
        const cur = lunarFromJd(lunarMonthJd);
        lunarMonthJd += lunarMonthLength(cur.month, cur.year, cur.leap) ?? 29;
      }
    } else if (rule.freq === 'daily') {
      batch = [addWallDays(start, i * interval)];
    } else if (rule.freq === 'weekly') {
      const monday = addWallDays(start, 1 - isoWeekday(start) + i * interval * 7);
      batch = (rule.byWeekday ?? [isoWeekday(start)]).map((wd) => addWallDays(monday, wd - 1));
    } else {
      const sy = Number(start.slice(0, 4));
      const sm = Number(start.slice(5, 7));
      const sd = Number(start.slice(8, 10));
      const monthIndex = sy * 12 + (sm - 1) + (rule.freq === 'yearly' ? 12 : 1) * i * interval;
      const y = Math.floor(monthIndex / 12);
      const m = (monthIndex % 12) + 1;
      batch = [
        rule.freq === 'monthly' && rule.monthlyBy === 'weekday'
          ? nthWeekdayOfMonth(y, m, isoWeekday(start), weekOfMonth(sd))
          : formatYmd(y, m, Math.min(sd, daysInMonth(y, m))),
      ];
    }
    for (const date of batch) {
      if (date > until) return;
      if (emitted >= limit) return;
      yield* emit(date);
    }
  }
}

/**
 * Ngày bắt đầu các lần diễn ra nằm trong [from, to] (ngày 'YYYY-MM-DD', cả hai đều tính),
 * đã bỏ các ngày trong `exdates`.
 */
export function occurrenceDates(
  rule: Recurrence,
  start: string,
  from: string,
  to: string,
  exdates: readonly string[] = [],
): string[] {
  const skip = new Set(exdates);
  const result: string[] = [];
  for (const date of generate(rule, start, to)) {
    if (date >= from && !skip.has(date)) result.push(date);
  }
  return result;
}

/** Lần diễn ra đầu tiên sau ngày `after` (không tính `after`), hoặc null nếu quy tắc đã hết. */
export function nextOccurrenceDate(
  rule: Recurrence,
  start: string,
  after: string,
  exdates: readonly string[] = [],
): string | null {
  const skip = new Set(exdates);
  // Tìm trong 10 năm tới là đủ cho mọi quy tắc hợp lệ.
  const horizon = addWallDays(after, 3700);
  for (const date of generate(rule, start, horizon)) {
    if (date > after && !skip.has(date)) return date;
  }
  return null;
}

/** Ngày đó có phải một lần diễn ra (và chưa bị bỏ) không. */
export function isOccurrenceDate(
  rule: Recurrence,
  start: string,
  date: string,
  exdates: readonly string[] = [],
): boolean {
  return occurrenceDates(rule, start, date, date, exdates).length === 1;
}

const UNIT: Record<RecurrenceFreq, string> = {
  daily: 'ngày',
  weekly: 'tuần',
  monthly: 'tháng',
  yearly: 'năm',
};

const formatDm = (date: string) => `${Number(date.slice(8, 10))}/${Number(date.slice(5, 7))}`;
const formatDmy = (date: string) => `${formatDm(date)}/${date.slice(0, 4)}`;

/** Mô tả tiếng Việt, ví dụ "Hằng tuần vào Thứ Hai, Thứ Tư · đến 31/12/2027". */
export function describeRecurrence(rule: Recurrence, start: string): string {
  const every =
    rule.interval > 1 ? `Mỗi ${rule.interval} ${UNIT[rule.freq]}` : `Hằng ${UNIT[rule.freq]}`;
  let text: string;
  if (rule.calendar === 'lunar') {
    const l: LunarDate = lunarFromJd(jdFromWallDate(start));
    text =
      rule.freq === 'yearly'
        ? `${every} theo âm lịch (ngày ${l.day} tháng ${lunarMonthName(l.month)})`
        : `${every} theo âm lịch (ngày ${l.day})`;
  } else if (rule.freq === 'weekly') {
    const days = (rule.byWeekday ?? [isoWeekday(start)]).map((d) => WEEKDAY_NAMES_VI[d]);
    text = `${every} vào ${days.join(', ')}`;
  } else if (rule.freq === 'monthly') {
    const day = Number(start.slice(8, 10));
    if (rule.monthlyBy === 'weekday') {
      const nth = weekOfMonth(day);
      const which = nth >= 5 ? 'cuối cùng' : `thứ ${nth}`;
      text = `${every} vào ${WEEKDAY_NAMES_VI[isoWeekday(start)]} ${which}`;
    } else {
      text = `${every} vào ngày ${day}`;
    }
  } else if (rule.freq === 'yearly') {
    text = `${every} vào ${formatDm(start)}`;
  } else {
    text = every;
  }
  if (rule.until) text += ` · đến ${formatDmy(rule.until)}`;
  else if (rule.count) text += ` · ${rule.count} lần`;
  return text;
}

/** Nhãn âm lịch ngắn của ngày bắt đầu (cho giao diện chọn lặp âm lịch). */
export function lunarLabelOf(date: string): string {
  return formatLunarShort(lunarFromJd(jdFromWallDate(date)));
}

/** Các mẫu lặp hay dùng (lệnh Discord, lựa chọn nhanh trên web). */
export const REPEAT_PRESETS = {
  daily: { freq: 'daily', interval: 1 },
  weekdays: { freq: 'weekly', interval: 1, byWeekday: [1, 2, 3, 4, 5] },
  weekly: { freq: 'weekly', interval: 1 },
  monthly: { freq: 'monthly', interval: 1 },
  yearly: { freq: 'yearly', interval: 1 },
  'lunar-monthly': { freq: 'monthly', interval: 1, calendar: 'lunar' },
  'lunar-yearly': { freq: 'yearly', interval: 1, calendar: 'lunar' },
} as const satisfies Record<string, Recurrence>;
export type RepeatPreset = keyof typeof REPEAT_PRESETS;
export const REPEAT_PRESET_KEYS = Object.keys(REPEAT_PRESETS) as RepeatPreset[];
export const REPEAT_PRESET_LABELS: Record<RepeatPreset, string> = {
  daily: 'Hằng ngày',
  weekdays: 'Các ngày trong tuần (T2–T6)',
  weekly: 'Hằng tuần',
  monthly: 'Hằng tháng',
  yearly: 'Hằng năm',
  'lunar-monthly': 'Hằng tháng (âm lịch)',
  'lunar-yearly': 'Hằng năm (âm lịch)',
};

export function repeatPreset(key: RepeatPreset): Recurrence {
  const p: Recurrence = REPEAT_PRESETS[key];
  return { ...p, ...(p.byWeekday ? { byWeekday: [...p.byWeekday] } : {}) };
}

/** Mẫu khớp đúng quy tắc (không tính until / count), hoặc null nếu là quy tắc tuỳ chỉnh. */
export function presetOf(rule: Recurrence): RepeatPreset | null {
  const { until: _u, count: _c, ...core } = rule;
  const key = JSON.stringify(core);
  return REPEAT_PRESET_KEYS.find((k) => JSON.stringify(repeatPreset(k)) === key) ?? null;
}
