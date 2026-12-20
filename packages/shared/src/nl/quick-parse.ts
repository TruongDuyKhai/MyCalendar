import { lunarToSolar, nextSolarOfLunar, solarToLunar, type LunarDate } from '../lunar';
import type { Recurrence, RecurrenceFreq } from '../schemas/recurrence';
import { foldVi } from '../text';
import {
  addWallDays,
  addWallMinutes,
  addWallMonths,
  daysInMonth,
  formatYmd,
  isoWeekday,
  isValidWallDate,
} from '../wall-date';

/*
 * Hiểu câu nhập tự nhiên tiếng Việt: "mai 9h họp nhóm", "thứ 6 tuần sau 14h30 đi khám",
 * "mỗi sáng 7h uống thuốc", "giỗ ông 10/3 âm hằng năm", "30 phút nữa gọi mẹ"…
 *
 * Cách làm: áp lần lượt các luật (regex) lên chuỗi chữ thường. Đoạn nào khớp thì bị "ăn" (đánh dấu
 * đã dùng) để luật sau không khớp lại; phần chữ còn lại là tiêu đề. Mỗi từ khoá chấp nhận cả dạng có
 * dấu lẫn không dấu ("thứ 6" / "thu 6"), trừ các từ dễ nhầm khi bỏ dấu (tối/tôi, mốt/một, sáng/sang,
 * đêm/đem) thì dạng không dấu chỉ được hiểu khi đứng cạnh một mốc thời gian khác.
 *
 * Hàm thuần: "bây giờ" truyền từ ngoài vào (giờ địa phương theo APP_TIMEZONE), dùng được cả ở web
 * (xem trước khi gõ) lẫn server (tạo thật).
 */

export const QUICK_KINDS = ['event', 'task'] as const;
export type QuickKind = (typeof QUICK_KINDS)[number];

export type QuickSpanKind =
  'kind' | 'date' | 'time' | 'duration' | 'remind' | 'repeat' | 'location';
/** Đoạn đã hiểu, vị trí tính trên chuỗi đầu vào đã chuẩn hoá NFC. */
export interface QuickSpan {
  start: number;
  end: number;
  kind: QuickSpanKind;
}

export type DayPeriod = 'sang' | 'trua' | 'chieu' | 'toi' | 'dem';
/** Giờ mặc định khi chỉ ghi buổi ("tối mai", "mỗi sáng"). */
export const PERIOD_DEFAULT_TIME: Record<DayPeriod, string> = {
  sang: '08:00',
  trua: '12:00',
  chieu: '14:00',
  toi: '19:00',
  dem: '22:00',
};
const PERIOD_LABEL: Record<DayPeriod, string> = {
  sang: 'sáng',
  trua: 'trưa',
  chieu: 'chiều',
  toi: 'tối',
  dem: 'đêm',
};

export interface QuickParseOptions {
  /** Giờ hiện tại theo APP_TIMEZONE, 'YYYY-MM-DDTHH:mm' (phần dư phía sau bị bỏ qua). */
  now: string;
  /** Ép loại kết quả; bỏ trống thì tự đoán. */
  kind?: QuickKind;
}

export interface QuickParse {
  /** Phần còn lại sau khi bỏ các cụm đã hiểu, viết hoa chữ đầu ('' nếu không còn gì). */
  title: string;
  kind: QuickKind;
  /** explicit: người dùng ghi rõ ("việc: …"); forced: do tuỳ chọn `kind`; auto: tự đoán. */
  kindSource: 'explicit' | 'forced' | 'auto';
  /** Ngày bắt đầu / hạn 'YYYY-MM-DD' */
  date: string | null;
  /** 'HH:mm' */
  time: string | null;
  /** Ngày cuối của sự kiện nhiều ngày (cả ngày) */
  endDate: string | null;
  /** 'HH:mm' giờ kết thúc (nhỏ hơn giờ bắt đầu nghĩa là sang ngày hôm sau) */
  endTime: string | null;
  durationMinutes: number | null;
  /** Nhắc trước bao nhiêu phút */
  remindBefore: number | null;
  recurrence: Recurrence | null;
  /** Ngày âm lịch của `date` nếu người dùng nhập theo âm lịch */
  lunar: LunarDate | null;
  location: string | null;
  spans: QuickSpan[];
  warnings: string[];
}

// ─── Khối dựng regex ────────────────────────────────────────────────────────────

const LN = '\\p{L}\\p{N}';
/** Đầu từ / cuối từ (ký tự đã dùng '\0' không phải chữ nên cũng là ranh giới). */
const B = `(?<![${LN}])`;
const E = `(?![${LN}])`;

/** Các cách viết của từ khoá (có dấu + không dấu), dài trước để regex ưu tiên cụm dài. */
function alt(words: readonly string[], folded = true): string {
  const forms = new Set<string>();
  for (const w of words) {
    forms.add(w);
    if (folded) forms.add(foldVi(w));
  }
  return `(?:${[...forms]
    .sort((a, b) => b.length - a.length)
    .map((f) => f.replace(/\s+/g, '\\s+'))
    .join('|')})`;
}

const rx = (source: string) => new RegExp(source, 'gu');

const NUMBER_WORDS: Record<string, number> = {
  một: 1,
  hai: 2,
  ba: 3,
  bốn: 4,
  tư: 4,
  năm: 5,
  sáu: 6,
  bảy: 7,
  tám: 8,
  chín: 9,
  mười: 10,
  'mười lăm': 15,
  'hai mươi': 20,
  'ba mươi': 30,
  'bốn lăm': 45,
  'bốn mươi lăm': 45,
  nửa: 0.5,
};
const NUMBER_BY_FOLD = new Map<string, number>(
  Object.entries(NUMBER_WORDS).flatMap(([w, n]) => [
    [w, n],
    [foldVi(w), n],
  ]),
);
const NUM = `(?:\\d{1,3}(?:[.,]5)?|${alt(Object.keys(NUMBER_WORDS))})`;

function numberOf(raw: string | undefined): number | null {
  if (!raw) return null;
  const t = raw.replace(/\s+/g, ' ').trim();
  if (/^\d/.test(t)) return Number(t.replace(',', '.'));
  return NUMBER_BY_FOLD.get(t) ?? NUMBER_BY_FOLD.get(foldVi(t)) ?? null;
}

type Unit = 'minute' | 'hour' | 'day' | 'week' | 'month' | 'year';
const UNIT_ALL = alt(['phút', 'tiếng', 'giờ', 'ngày', 'tuần', 'tháng', 'năm', 'ph', 'p', 'h', 'g']);
const UNIT_MINUTES: Record<Unit, number> = {
  minute: 1,
  hour: 60,
  day: 1440,
  week: 10080,
  month: 43200,
  year: 525600,
};

function unitOf(raw: string | undefined): Unit | null {
  switch (foldVi(raw ?? '').trim()) {
    case 'phut':
    case 'ph':
    case 'p':
      return 'minute';
    case 'tieng':
    case 'gio':
    case 'h':
    case 'g':
      return 'hour';
    case 'ngay':
      return 'day';
    case 'tuan':
      return 'week';
    case 'thang':
      return 'month';
    case 'nam':
      return 'year';
    default:
      return null;
  }
}

const PERIOD_BY_FOLD: Record<string, DayPeriod> = {
  sang: 'sang',
  trua: 'trua',
  chieu: 'chieu',
  toi: 'toi',
  dem: 'dem',
  khuya: 'dem',
};
/** Buổi, kể cả dạng không dấu (dùng khi đứng sát mốc giờ/ngày). */
const PERIOD_ANY = alt(['sáng', 'trưa', 'chiều', 'tối', 'đêm', 'khuya']);
/** Buổi đứng riêng: từ dễ nhầm khi bỏ dấu (sang/tôi/đem) bắt buộc có dấu. */
const PERIOD_STRICT = `(?:${alt(['sáng', 'tối', 'đêm'], false)}|${alt(['trưa', 'chiều', 'khuya'])})`;
const periodOf = (raw: string | undefined): DayPeriod | null =>
  raw ? (PERIOD_BY_FOLD[foldVi(raw).trim()] ?? null) : null;

const LUNAR = alt(['âm lịch', 'âm', 'âl']);
const LUNAR_TAIL = `(?<lunar>\\s*\\(?\\s*${LUNAR}\\s*\\)?)?`;

const MONTH_WORDS: Record<string, number> = {
  giêng: 1,
  chạp: 12,
  một: 1,
  hai: 2,
  ba: 3,
  tư: 4,
  năm: 5,
  sáu: 6,
  bảy: 7,
  tám: 8,
  chín: 9,
  mười: 10,
  'mười một': 11,
  'mười hai': 12,
};
const MONTH_BY_FOLD = new Map<string, number>(
  Object.entries(MONTH_WORDS).flatMap(([w, n]) => [
    [w, n],
    [foldVi(w), n],
  ]),
);
const MONTH_WORD = alt(Object.keys(MONTH_WORDS));
const monthOf = (num: string | undefined, word: string | undefined): number | null =>
  num
    ? Number(num)
    : word
      ? (MONTH_BY_FOLD.get(foldVi(word).replace(/\s+/g, ' ').trim()) ?? null)
      : null;

const WD_NAMES: Record<string, number> = { hai: 1, ba: 2, tu: 3, nam: 4, sau: 5, bay: 6 };
/** Một thứ trong tuần: "thứ 6", "thứ sáu", "t6", "chủ nhật", "cn". */
const WD_ONE = `(?:${alt(['thứ'])}\\s*(?:[2-7]|${alt(['hai', 'ba', 'tư', 'năm', 'sáu', 'bảy'])})|t\\s?[2-7]|${alt(['chủ nhật'])}|cn)(?![${LN}])`;
/** "thứ 2, 4, 6", "t2 t4", "thứ 2 và thứ 5" */
const WD_LIST = `${WD_ONE}(?:\\s*(?:,|&|${alt(['và'])})?\\s*(?:${WD_ONE}|[2-7](?![${LN}])))*`;

function weekdayOf(raw: string): number | null {
  const s = foldVi(raw).replace(/\s+/g, ' ').trim();
  if (s === 'cn' || s === 'chu nhat') return 7;
  const m = /^(?:thu|t) ?([2-7]|hai|ba|tu|nam|sau|bay)$/.exec(s);
  if (!m?.[1]) return null;
  return /^\d$/.test(m[1]) ? Number(m[1]) - 1 : (WD_NAMES[m[1]] ?? null);
}

function weekdaysOfList(raw: string): number[] {
  const out: number[] = [];
  const folded = foldVi(raw);
  for (const m of folded.matchAll(
    /(?:thu|t)\s*(?:[2-7]|hai|ba|tu|nam|sau|bay)|chu\s*nhat|cn|[2-7]/g,
  )) {
    const wd = /^[2-7]$/.test(m[0]) ? Number(m[0]) - 1 : weekdayOf(m[0]);
    if (wd && !out.includes(wd)) out.push(wd);
  }
  return out.sort((a, b) => a - b);
}

const DAY_WORDS: Record<string, number> = {
  'hôm nay': 0,
  'bữa nay': 0,
  nay: 0,
  'ngày mai': 1,
  mai: 1,
  'ngày mốt': 2,
  mốt: 2,
  'ngày kia': 2,
  'hôm qua': -1,
};
const DAY_BY_FOLD = new Map<string, number>(
  Object.entries(DAY_WORDS).map(([w, n]) => [foldVi(w), n]),
);

// ─── Trạng thái khi phân tích ───────────────────────────────────────────────────

interface RecDraft {
  freq: RecurrenceFreq;
  interval: number;
  byWeekday?: number[];
  lunar?: boolean;
  period?: DayPeriod;
  count?: number;
  until?: string;
}

interface Clock {
  minutes: number;
  hasPeriod: boolean;
  early: boolean;
}

interface State {
  src: string;
  /** Chữ thường, cùng độ dài với src; ký tự đã dùng thành '\0'. */
  text: string;
  strict: boolean;
  today: string;
  nowWall: string;
  nowMin: number;
  spans: QuickSpan[];
  warnings: string[];
  explicitKind: QuickKind | null;
  deadline: boolean;
  date: string | null;
  /** weekday: thứ trong tuần không kèm "này/sau" → qua giờ thì sang tuần sau */
  dateMode: 'explicit' | 'weekday' | null;
  endDate: string | null;
  lunarInput: boolean;
  lunarFlag: boolean;
  clock: Clock | null;
  endClock: Clock | null;
  period: DayPeriod | null;
  relative: boolean;
  duration: number | null;
  remind: number | null;
  rec: RecDraft | null;
}

type Groups = Record<string, string | undefined>;
type Rule = (g: Groups, m: RegExpExecArray) => boolean;

function lowerSameLength(text: string): string {
  let out = '';
  for (const ch of text) {
    const l = ch.toLowerCase();
    out += l.length === ch.length ? l : ch;
  }
  return out;
}

function consume(st: State, start: number, end: number, kind: QuickSpanKind) {
  while (start < end && /\s/.test(st.text[start] ?? '')) start++;
  while (end > start && /\s/.test(st.text[end - 1] ?? '')) end--;
  if (end <= start) return;
  st.text = st.text.slice(0, start) + '\0'.repeat(end - start) + st.text.slice(end);
  st.spans.push({ start, end, kind });
}

/** Tìm lần khớp đầu tiên được `fn` chấp nhận, đánh dấu đã dùng. */
function apply(st: State, re: RegExp, kind: QuickSpanKind, fn: Rule): boolean {
  re.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(st.text))) {
    if (m[0].length > 0 && fn(m.groups ?? {}, m)) {
      consume(st, m.index, m.index + m[0].length, kind);
      return true;
    }
    re.lastIndex = m.index + 1;
  }
  return false;
}

const pad2 = (n: number) => String(n).padStart(2, '0');
const hhmm = (minutes: number) => `${pad2(Math.floor(minutes / 60))}:${pad2(minutes % 60)}`;

function applyPeriod(minutes: number, period: DayPeriod): number {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  let hour = h;
  switch (period) {
    case 'sang':
      if (h === 12) hour = 0;
      break;
    case 'trua':
      if (h < 11) hour = h + 12;
      break;
    case 'chieu':
    case 'toi':
      if (h < 12) hour = h + 12;
      break;
    case 'dem':
      if (h >= 6 && h < 12) hour = h + 12;
      else if (h === 12) hour = 0;
      break;
  }
  return hour * 60 + m;
}

/** Dựng giờ từ các nhóm regex: h, m, half (rưỡi), less (kém), ap (am/pm), per (buổi). */
function makeClock(g: Groups): Clock | null {
  const h = Number(g.h);
  const min = g.m ? Number(g.m) : 0;
  if (!Number.isInteger(h) || h > 23 || min > 59) return null;
  let total = h * 60 + min;
  if (g.half) total += 30;
  if (g.less) {
    const less = Number(g.less);
    if (less > 59 || less >= total) return null;
    total -= less;
  }
  if (total >= 24 * 60) return null;
  const ap = g.ap?.toLowerCase();
  if (ap === 'am' && h === 12) total -= 12 * 60;
  if (ap === 'pm' && h < 12) total += 12 * 60;
  const per = periodOf(g.per);
  if (per) total = applyPeriod(total, per);
  const hasPeriod = Boolean(per || ap);
  return {
    minutes: total,
    hasPeriod,
    early: !hasPeriod && h >= 1 && h <= 5 && !(g.h ?? '').startsWith('0'),
  };
}

function solarDate(day: number, month: number, year: number | null, today: string): string | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  if (year !== null) {
    const s = formatYmd(year, month, day);
    return isValidWallDate(s) ? s : null;
  }
  const y0 = Number(today.slice(0, 4));
  for (let y = y0; y <= y0 + 4; y++) {
    const s = formatYmd(y, month, day);
    if (isValidWallDate(s) && s >= today) return s;
  }
  return null;
}

function lunarDate(
  day: number,
  month: number | null,
  year: number | null,
  today: string,
): string | null {
  if (day < 1 || day > 30 || (month !== null && (month < 1 || month > 12))) return null;
  if (month !== null && year !== null) {
    return lunarToSolar({ day, month, year, leap: false }, { clamp: true });
  }
  if (month !== null) return nextSolarOfLunar(day, month, today);
  // Không ghi tháng: ngày âm `day` gần nhất từ hôm nay (ngày 30 của tháng thiếu → ngày 29).
  for (let i = 0; i < 62; i++) {
    const d = addWallDays(today, i);
    const l = solarToLunar(d);
    if (l.day === day) return d;
    if (day === 30 && l.day === 29 && solarToLunar(addWallDays(d, 1)).day === 1) return d;
  }
  return null;
}

const yearOf = (raw: string | undefined): number | null =>
  raw ? (raw.length === 2 ? 2000 + Number(raw) : Number(raw)) : null;

function firstMatching(from: string, pred: (date: string) => boolean): string | null {
  for (let i = 0; i < 400; i++) {
    const d = addWallDays(from, i);
    if (pred(d)) return d;
  }
  return null;
}

/** Thứ Hai của tuần chứa `date`. */
const mondayOf = (date: string) => addWallDays(date, 1 - isoWeekday(date));

function setDate(st: State, date: string | null, mode: State['dateMode'] = 'explicit'): boolean {
  if (!date || st.date) return false;
  st.date = date;
  st.dateMode = mode;
  return true;
}

function setPeriod(st: State, ...raws: (string | undefined)[]) {
  for (const raw of raws) {
    const p = periodOf(raw);
    if (p && !st.period) st.period = p;
  }
}

// ─── Luật ───────────────────────────────────────────────────────────────────────

const KIND_EXPLICIT: Record<string, QuickKind> = {
  viec: 'task',
  todo: 'task',
  task: 'task',
  'can lam': 'task',
  nho: 'task',
  'su kien': 'event',
  lich: 'event',
  event: 'event',
  hen: 'event',
};

const RE_KIND_COLON = rx(
  `^\\s*(?<k>${alt(['việc', 'todo', 'task', 'cần làm', 'nhớ', 'sự kiện', 'lịch', 'event', 'hẹn'])})\\s*[:：]\\s*`,
);
const RE_KIND_WORD = rx(`^\\s*(?<k>${alt(['todo', 'task', 'event', 'nhớ'])})\\s+(?=\\S)`);
/** "nhắc …" ở đầu câu, hoặc ngay sau cụm thời gian đã hiểu ("30p nữa nhắc đi tắm"). */
const RE_NHAC_PREFIX = rx(
  `^[\\s\\0]*${alt(['nhắc'])}(?:\\s+${alt(['tôi', 'mình', 'em', 'anh', 'chị'])})?\\s*[:：]?\\s+(?!${alt(['trước', 'sớm', 'đúng giờ'])}${E})(?=\\S)`,
);

const RE_REMIND = rx(
  `${B}${alt(['nhắc', 'báo'])}\\s+(?:${alt(['tôi', 'mình'])}\\s+)?(?:${alt(['trước', 'sớm'])}\\s+(?<n>${NUM})\\s*(?<u>${UNIT_ALL})(?:\\s*(?<half>${alt(['rưỡi'])}))?|(?<n2>${NUM})\\s*(?<u2>${UNIT_ALL})(?:\\s*(?<half2>${alt(['rưỡi'])}))?\\s+${alt(['trước'])}|(?<ontime>${alt(['đúng giờ', 'lúc bắt đầu'])}))${E}`,
);

const RE_REC_INTERVAL = rx(
  `${B}${alt(['mỗi', 'cứ'])}\\s+(?<n>${NUM})\\s*(?<u>${alt(['ngày', 'tuần', 'tháng', 'năm'])})(?:\\s+(?:${alt(['một'])}|1)\\s+${alt(['lần'])})?${E}`,
);
const RE_REC_INTERVAL2 = rx(
  `${B}(?<n>${NUM})\\s*(?<u>${alt(['ngày', 'tuần', 'tháng', 'năm'])})\\s+(?:${alt(['một'])}|1)\\s+${alt(['lần'])}${E}`,
);
/** "mỗi rằm", "mỗi mùng 1": chỉ ăn chữ "mỗi", ngày do luật ngày xử lý. */
const RE_REC_MONTHDAY = rx(
  `${B}${alt(['mỗi'])}(?=\\s+(?:${alt(['rằm'], false)}|${alt(['mùng', 'mồng'])}\\s+\\d))`,
);
const RE_REC_WEEKDAYS = rx(
  `${B}(?:${alt(['vào'])}\\s+)?(?:(?<cac>${alt(['các', 'mỗi'])})\\s+)?(?<w>${alt(['ngày thường', 'ngày trong tuần', 'ngày làm việc'])}|(?:${alt(['từ'])}\\s+)?(?:${alt(['thứ'])}|t)\\s*2\\s*(?:-|–|${alt(['đến', 'tới'])})\\s*(?:(?:${alt(['thứ'])}|t)\\s*)?6)(?:\\s+(?<mk>${alt(['hằng tuần', 'hàng tuần', 'mỗi tuần'])}))?${E}`,
);
const RE_REC_WEEKEND = rx(
  `${B}(?:${alt(['mỗi', 'các', 'vào các'])}\\s+(?:${alt(['ngày'])}\\s+)?${alt(['cuối tuần'])}|${alt(['cuối tuần'])}\\s+${alt(['hằng tuần', 'hàng tuần', 'mỗi tuần'])})${E}`,
);
const RE_REC_LIST = rx(
  `${B}(?:${alt(['vào'])}\\s+)?(?:(?<pre>${alt(['mỗi', 'các', 'hằng', 'hàng'])})\\s+)?(?<list>${WD_LIST})(?:\\s+(?<mk>${alt(['hằng tuần', 'hàng tuần', 'mỗi tuần'])}))?${E}`,
);
const RE_REC_GENERIC = rx(
  `${B}${alt(['hằng', 'hàng', 'mỗi'])}\\s+(?<u>${alt(['ngày', 'tuần', 'tháng', 'năm'])})(?<l>\\s+(?:${alt(['theo'])}\\s+)?${LUNAR})?${E}`,
);
const RE_REC_EVERYDAY = rx(`${B}${alt(['ngày nào cũng'])}${E}`);
const RE_REC_PERIOD = rx(
  `${B}(?:${alt(['mỗi', 'hằng'])}\\s+(?<p1>${PERIOD_ANY})|(?<p2>${PERIOD_ANY})\\s+${alt(['nào cũng'])})${E}`,
);
const RE_REC_COUNT = rx(`${B}(?:${alt(['trong'])}\\s+)?(?<n>\\d{1,3})\\s+${alt(['lần'])}${E}`);
const RE_REC_UNTIL = rx(
  `${B}${alt(['cho đến', 'đến hết', 'đến', 'tới'])}\\s+(?:${alt(['ngày'])}\\s+)?(?<d>\\d{1,2})\\s*[/.-]\\s*(?<mo>\\d{1,2})(?:\\s*[/.-]\\s*(?<y>\\d{4}|\\d{2}))?${E}`,
);

const RE_DATE_RANGE = rx(
  `${B}(?:${alt(['từ'])}\\s+)?(?:${alt(['ngày'])}\\s+)?(?<d1>\\d{1,2})\\s*/\\s*(?<m1>\\d{1,2})(?:\\s*/\\s*(?<y1>\\d{4}))?\\s*(?:-|–|${alt(['đến', 'tới'])})\\s*(?:${alt(['ngày'])}\\s+)?(?<d2>\\d{1,2})\\s*/\\s*(?<m2>\\d{1,2})(?:\\s*/\\s*(?<y2>\\d{4}))?${E}`,
);
const RE_DAY_RANGE = rx(
  `${B}(?:${alt(['từ'])}\\s+)?(?:${alt(['ngày'])}\\s+)?(?<d1>\\d{1,2})\\s*(?:-|–|${alt(['đến', 'tới'])})\\s*(?<d2>\\d{1,2})\\s*/\\s*(?<m>\\d{1,2})(?:\\s*/\\s*(?<y>\\d{4}))?${E}`,
);

const CLOCK_SIDE = `\\d{1,2}(?:\\s*(?:h|g|${alt(['giờ'])}|:)\\s*(?:\\d{1,2})?)?(?:\\s*${alt(['rưỡi'])})?(?:\\s*${PERIOD_ANY})?`;
const RE_TIME_RANGE = rx(
  `${B}(?:${alt(['từ'])}\\s+)?(?:${alt(['lúc'])}\\s+)?(?<a>${CLOCK_SIDE})\\s*(?:-|–|${alt(['đến', 'tới'])})\\s*(?<b>${CLOCK_SIDE})${E}(?!\\s*(?:${alt(['tiếng', 'phút', 'giờ'])}|ph|p)${E})`,
);
const RE_CLOCK_SIDE = new RegExp(
  `^(?<h>\\d{1,2})(?:\\s*(?<u>h|g|${alt(['giờ'])}|:)\\s*(?<m>\\d{1,2})?)?(?:\\s*(?<half>${alt(['rưỡi'])}))?(?:\\s*(?<per>${PERIOD_ANY}))?$`,
  'u',
);

/** "sau 30p", "30p nữa", "30p sau" (không tính "30p sau đó / sau khi / sau giờ làm"). */
const RE_RELATIVE = rx(
  `${B}(?:(?<sau>${alt(['sau'])})\\s+)?(?<n>${NUM})\\s*(?<u>${UNIT_ALL})(?:\\s*(?<half>${alt(['rưỡi'])}))?(?:\\s+(?:(?<nua>${alt(['nữa'])})|(?<sau2>${alt(['sau'])})(?!\\s+${alt(['đó', 'đấy', 'khi', 'này', 'nữa', 'giờ', 'buổi', 'bữa', 'cùng'])}${E})))?${E}`,
);
/**
 * Ngay trước "N đơn vị sau" là chữ chỉ ngày / giờ thì đó là ngày giờ, không phải khoảng thời gian:
 * "thứ 6 tuần sau", "ngày 3 tháng sau", "tháng 3 năm sau", "25/12 năm sau", "lúc 9h sau đó".
 */
const RE_RELATIVE_SAU_BLOCK = new RegExp(
  `(?:(?<![${LN}])${alt(['thứ', 'ngày', 'mùng', 'mồng', 'hôm', 'tuần', 'tháng', 'năm', 'lúc', 'vào', 'từ', 'đến', 'tới'])}|\\d\\s*[/.:-])\\s*$`,
  'u',
);
const RE_PERIOD_AHEAD = new RegExp(`^\\s+${PERIOD_ANY}${E}`, 'u');

const RE_DURATION = rx(
  `${B}(?:(?<pre>${alt(['trong vòng', 'trong', 'kéo dài', 'mất', 'khoảng'])})\\s+)?(?<n>${NUM})(?:\\s*-\\s*(?<n2>${NUM}))?\\s*(?<u>${alt(['tiếng', 'phút', 'giờ'])}|ph|p|h)(?:\\s*(?<m>\\d{1,2})\\s*(?:${alt(['phút'])}|p)?)?(?:\\s*(?<half>${alt(['rưỡi'])}))?${E}`,
);

const RE_LUNAR_FLAG = rx(
  `${B}(?:\\(\\s*)?(?:${alt(['theo'])}\\s+)?${alt(['âm lịch', 'âl'])}(?:\\s*\\))?${E}|\\(\\s*${alt(['âm'])}\\s*\\)`,
);

const RE_DATE_ISO = rx(`${B}(?<y>\\d{4})-(?<mo>\\d{1,2})-(?<d>\\d{1,2})${E}`);
const RE_DATE_NUM = rx(
  `${B}(?:${alt(['vào'])}\\s+)?(?:${alt(['ngày', 'mùng', 'mồng', 'hôm'])}\\s+)?(?<d>\\d{1,2})\\s*(?<sep>[/.-])\\s*(?<mo>\\d{1,2})(?:\\s*\\k<sep>\\s*(?<y>\\d{4}|\\d{2}))?${LUNAR_TAIL}${E}(?!\\s+${alt(['ngày', 'tuần', 'tháng', 'năm', 'tiếng', 'phút', 'giờ', 'lần'])}${E})`,
);
const RE_DATE_TEXT_MONTH = rx(
  `${B}(?:${alt(['vào'])}\\s+)?(?:${alt(['ngày', 'mùng', 'mồng'])}\\s+)?(?<d>\\d{1,2})\\s+${alt(['tháng'])}\\s+(?:(?<mn>\\d{1,2})|(?<mw>${MONTH_WORD}))(?:\\s+${alt(['năm'])}\\s+(?<y>\\d{4}))?${LUNAR_TAIL}${E}`,
);
const RE_DATE_RAM = rx(
  `${B}(?:${alt(['vào'])}\\s+)?(?:${alt(['ngày'])}\\s+)?(?:${alt(['rằm'], false)}|ram(?=\\s+thang))(?:\\s+${alt(['tháng'])}\\s+(?:(?<mn>\\d{1,2})|(?<mw>${MONTH_WORD})))?${LUNAR_TAIL}${E}`,
);
const RE_DATE_DAY = rx(
  `${B}(?:${alt(['vào'])}\\s+)?${alt(['ngày', 'mùng', 'mồng'])}\\s+(?<d>\\d{1,2})(?!\\s*(?:(?:h|g|${alt(['giờ', 'rưỡi'])})(?![${LN}])|:|\\d))${LUNAR_TAIL}(?:\\s+${alt(['tháng'])}\\s+(?<q>${alt(['này', 'sau', 'tới'])}))?${E}`,
);
const RE_DATE_WEEKDAY = rx(
  `${B}(?:${alt(['vào'])}\\s+)?(?:(?:${alt(['buổi'])}\\s+)?(?<per>${PERIOD_ANY})\\s+)?(?<wd>${WD_ONE})(?:\\s+(?<q>${alt(['tuần sau', 'tuần tới', 'tuần này', 'tuần trước', 'này', 'tới'])}))?(?:\\s+(?<per2>${PERIOD_STRICT}))?${E}`,
);
const RE_DATE_WORD = rx(
  `${B}(?:${alt(['vào'])}\\s+)?(?:(?:${alt(['buổi'])}\\s+)?(?<per>${PERIOD_ANY})\\s+)?(?<day>${alt(Object.keys(DAY_WORDS))})(?:\\s+(?<per2>${PERIOD_STRICT}))?${E}`,
);
const RE_DATE_WEEK_MONTH = rx(
  `${B}(?:${alt(['vào'])}\\s+)?(?:(?<pos>${alt(['đầu', 'cuối', 'giữa'])})\\s+)?(?<u>${alt(['tuần', 'tháng'])})(?:\\s+(?<q>${alt(['này', 'sau', 'tới', 'trước'])}))?${E}`,
);

const KEM = `(?:\\s+${alt(['kém'])}\\s*(?<less>\\d{1,2})(?:\\s*(?:${alt(['phút'])}|p))?)`;
const RE_TIME_UNIT = rx(
  `${B}(?:${alt(['vào lúc', 'lúc', 'vào', 'khoảng'])}\\s+)?(?<h>\\d{1,2})\\s*(?:(?:h|g|${alt(['giờ'])})|:(?=\\s*\\d))\\s*(?<m>\\d{1,2})?(?:\\s*(?:${alt(['phút'])}|p)(?![${LN}]))?(?:\\s*(?<half>${alt(['rưỡi'])})|${KEM})?(?:\\s*(?<ap>am|pm))?(?:\\s*(?<per>${PERIOD_ANY}))?${E}`,
);
const RE_TIME_LUC = rx(
  `${B}${alt(['vào lúc', 'lúc'])}\\s+(?<h>\\d{1,2})(?:\\s*(?<half>${alt(['rưỡi'])}))?(?:\\s*(?<ap>am|pm))?(?:\\s+(?<per>${PERIOD_ANY}))?${E}`,
);
const RE_TIME_BARE = rx(
  `${B}(?<h>\\d{1,2})\\s*(?:(?<half>${alt(['rưỡi'])})|(?<ap>am|pm))(?:\\s+(?<per>${PERIOD_ANY}))?${E}`,
);
const RE_TIME_PERIOD = rx(`${B}(?<h>\\d{1,2})\\s+(?<per>${PERIOD_STRICT})${E}`);

const RE_PERIOD_ALONE = rx(
  `${B}(?:${alt(['buổi'])}\\s+(?<p1>${PERIOD_ANY})|(?<p2>${PERIOD_STRICT}))${E}`,
);

const RE_DEADLINE = new RegExp(
  `(?<![${LN}])(?<k>${alt(['hạn chót', 'hạn', 'deadline', 'chậm nhất', 'trước'])})\\s*:?\\s*$`,
  'u',
);

const CONNECTORS = ['vào lúc', 'lúc', 'vào', 'ngày', 'hôm', 'từ', 'đến', 'và', 'nhé', 'nha', 'để'];
const EDGE_START = new RegExp(`^(?:${alt(CONNECTORS)}(?![${LN}])|[,;:.\\-–]+)\\s*`, 'iu');
const EDGE_END = new RegExp(`\\s*(?:(?<![${LN}])${alt(CONNECTORS)}|[,;:.\\-–]+)$`, 'iu');

// ─── Các bước ───────────────────────────────────────────────────────────────────

function ruleKind(st: State) {
  const set = (g: Groups) => {
    const k =
      KIND_EXPLICIT[
        foldVi(g.k ?? '')
          .replace(/\s+/g, ' ')
          .trim()
      ];
    if (!k) return false;
    st.explicitKind = k;
    return true;
  };
  if (apply(st, RE_KIND_COLON, 'kind', set)) return;
  if (apply(st, RE_KIND_WORD, 'kind', set)) return;
  // "nhắc tôi …": muốn được nhắc đúng lúc → việc cần làm có giờ nhắc.
  apply(st, RE_NHAC_PREFIX, 'kind', () => {
    st.explicitKind = 'task';
    return true;
  });
}

/** "30p nữa nhắc đi tắm", "mai 9h nhắc gọi mẹ": bỏ chữ "nhắc" đứng sau cụm thời gian. */
function ruleNhacAfterTime(st: State) {
  apply(st, RE_NHAC_PREFIX, 'kind', () => {
    st.explicitKind ??= 'task';
    return true;
  });
}

function ruleRemind(st: State) {
  apply(st, RE_REMIND, 'remind', (g) => {
    if (g.ontime) {
      st.remind = 0;
      return true;
    }
    const n = numberOf(g.n ?? g.n2);
    const unit = unitOf(g.u ?? g.u2);
    if (n === null || !unit || unit === 'month' || unit === 'year') return false;
    const minutes = Math.round((n + (g.half || g.half2 ? 0.5 : 0)) * UNIT_MINUTES[unit]);
    if (minutes <= 0) return false;
    st.remind = minutes;
    return true;
  });
}

const FREQ_OF_UNIT: Partial<Record<Unit, RecurrenceFreq>> = {
  day: 'daily',
  week: 'weekly',
  month: 'monthly',
  year: 'yearly',
};

function ruleRecurrence(st: State) {
  const interval = (g: Groups) => {
    const n = numberOf(g.n);
    const freq = FREQ_OF_UNIT[unitOf(g.u) ?? 'minute'];
    if (n === null || !freq || !Number.isInteger(n) || n < 1 || n > 99) return false;
    st.rec = { freq, interval: n };
    return true;
  };
  if (apply(st, RE_REC_INTERVAL, 'repeat', interval)) return;
  if (apply(st, RE_REC_INTERVAL2, 'repeat', interval)) return;
  if (
    apply(st, RE_REC_MONTHDAY, 'repeat', () => {
      st.rec = { freq: 'monthly', interval: 1 };
      return true;
    })
  ) {
    return;
  }
  if (
    apply(st, RE_REC_WEEKDAYS, 'repeat', (g) => {
      // "từ thứ 2 đến thứ 6" chỉ là lặp khi có "các"/"mỗi" hoặc "hằng tuần".
      if (/\d/.test(g.w ?? '') && !g.cac && !g.mk) return false;
      st.rec = { freq: 'weekly', interval: 1, byWeekday: [1, 2, 3, 4, 5] };
      return true;
    })
  ) {
    return;
  }
  if (
    apply(st, RE_REC_WEEKEND, 'repeat', () => {
      st.rec = { freq: 'weekly', interval: 1, byWeekday: [6, 7] };
      return true;
    })
  ) {
    return;
  }
  if (
    apply(st, RE_REC_LIST, 'repeat', (g) => {
      if (!g.pre && !g.mk) return false;
      const days = weekdaysOfList(g.list ?? '');
      if (!days.length) return false;
      st.rec = { freq: 'weekly', interval: 1, byWeekday: days };
      return true;
    })
  ) {
    return;
  }
  if (
    apply(st, RE_REC_GENERIC, 'repeat', (g) => {
      const freq = FREQ_OF_UNIT[unitOf(g.u) ?? 'minute'];
      if (!freq) return false;
      st.rec = { freq, interval: 1, ...(g.l ? { lunar: true } : {}) };
      return true;
    })
  ) {
    return;
  }
  if (
    apply(st, RE_REC_EVERYDAY, 'repeat', () => {
      st.rec = { freq: 'daily', interval: 1 };
      return true;
    })
  ) {
    return;
  }
  apply(st, RE_REC_PERIOD, 'repeat', (g) => {
    const period = periodOf(g.p1 ?? g.p2);
    if (!period) return false;
    st.rec = { freq: 'daily', interval: 1, period };
    return true;
  });
}

function ruleRecurrenceEnd(st: State) {
  const rec = st.rec;
  if (!rec) return;
  apply(st, RE_REC_COUNT, 'repeat', (g) => {
    const n = Number(g.n);
    if (!Number.isInteger(n) || n < 1 || n > 999) return false;
    rec.count = n;
    return true;
  });
  apply(st, RE_REC_UNTIL, 'repeat', (g) => {
    const date = solarDate(Number(g.d), Number(g.mo), yearOf(g.y), st.today);
    if (!date) return false;
    rec.until = date;
    return true;
  });
}

function ruleDateRange(st: State) {
  if (st.lunarFlag) return;
  const finish = (start: string | null, d2: number, m2: number, y2: number | null) => {
    if (!start) return false;
    let end = solarDate(d2, m2, y2 ?? Number(start.slice(0, 4)), st.today);
    if (end && end < start && y2 === null)
      end = solarDate(d2, m2, Number(start.slice(0, 4)) + 1, st.today);
    if (!end || end < start) return false;
    st.date = start;
    st.dateMode = 'explicit';
    st.endDate = end;
    return true;
  };
  if (
    apply(st, RE_DATE_RANGE, 'date', (g) =>
      finish(
        solarDate(Number(g.d1), Number(g.m1), yearOf(g.y1), st.today),
        Number(g.d2),
        Number(g.m2),
        yearOf(g.y2),
      ),
    )
  ) {
    return;
  }
  apply(st, RE_DAY_RANGE, 'date', (g) =>
    finish(
      solarDate(Number(g.d1), Number(g.m), yearOf(g.y), st.today),
      Number(g.d2),
      Number(g.m),
      yearOf(g.y),
    ),
  );
}

function ruleTimeRange(st: State) {
  apply(st, RE_TIME_RANGE, 'time', (g) => {
    const a = RE_CLOCK_SIDE.exec((g.a ?? '').trim())?.groups;
    const b = RE_CLOCK_SIDE.exec((g.b ?? '').trim())?.groups;
    if (!a || !b) return false;
    // Ít nhất một bên phải là giờ rõ ràng ("9-11h"), tránh nhầm "1-2 tiếng" hay "25-12".
    if (!a.u && !b.u && !a.half && !b.half && !a.per && !b.per) return false;
    let start = makeClock(a);
    let end = makeClock(b);
    if (!start || !end) return false;
    const perA = periodOf(a.per);
    const perB = periodOf(b.per);
    if (!perA && perB) {
      const inherited = applyPeriod(start.minutes, perB);
      if (inherited <= end.minutes)
        start = { ...start, minutes: inherited, hasPeriod: true, early: false };
    } else if (perA && !perB) {
      const inherited = applyPeriod(end.minutes, perA);
      if (inherited >= start.minutes)
        end = { ...end, minutes: inherited, hasPeriod: true, early: false };
    }
    if (end.minutes <= start.minutes && !end.hasPeriod && end.minutes < 12 * 60) {
      const pm = end.minutes + 12 * 60;
      if (pm > start.minutes) end = { ...end, minutes: pm, early: false };
    }
    if (end.early && end.minutes < start.minutes) end = { ...end, early: false };
    st.clock = start;
    st.endClock = end;
    return true;
  });
}

function ruleRelative(st: State) {
  apply(st, RE_RELATIVE, 'time', (g, m) => {
    if (st.date || (!g.sau && !g.nua && !g.sau2)) return false;
    if (g.sau2 && RE_RELATIVE_SAU_BLOCK.test(st.text.slice(0, m.index))) return false;
    const unit = unitOf(g.u);
    const n = numberOf(g.n);
    if (!unit || n === null || n <= 0) return false;
    if (g.sau && !g.nua) {
      // "sau 9h" = sau 9 giờ đồng hồ, "sau 2 giờ chiều" cũng vậy → không phải khoảng thời gian.
      if (/^[hg]$/.test(foldVi(g.u ?? ''))) return false;
      if (RE_PERIOD_AHEAD.test(st.text.slice(m.index + m[0].length))) return false;
    }
    const amount = n + (g.half ? 0.5 : 0);
    if (unit === 'minute' || unit === 'hour') {
      const at = addWallMinutes(st.nowWall, amount * UNIT_MINUTES[unit]);
      st.date = at.slice(0, 10);
      st.dateMode = 'explicit';
      st.clock = {
        minutes: Number(at.slice(11, 13)) * 60 + Number(at.slice(14, 16)),
        hasPeriod: true,
        early: false,
      };
      st.relative = true;
      return true;
    }
    if (!Number.isInteger(amount)) return false;
    const date =
      unit === 'day'
        ? addWallDays(st.today, amount)
        : unit === 'week'
          ? addWallDays(st.today, amount * 7)
          : addWallMonths(st.today, unit === 'month' ? amount : amount * 12);
    return setDate(st, date);
  });
}

const RE_CLOCK_BEFORE = new RegExp(`(?<![${LN}])\\d{1,2}\\s*(?:h|g|${alt(['giờ'])})\\s*$`, 'u');

function ruleDuration(st: State) {
  apply(st, RE_DURATION, 'duration', (g, m) => {
    // "8 giờ 30 phút" là giờ đồng hồ.
    if (!g.pre && RE_CLOCK_BEFORE.test(st.text.slice(0, m.index))) return false;
    const unit = unitOf(g.u);
    const pre = foldVi(g.pre ?? '').replace(/\s+/g, ' ');
    const word = foldVi(g.u ?? '');
    if (!unit || (unit !== 'minute' && unit !== 'hour')) return false;
    // "2h", "2 giờ" đứng riêng là giờ đồng hồ; chỉ là thời lượng khi có "trong / kéo dài / mất".
    if ((word === 'h' || word === 'gio') && (!pre || pre === 'khoang')) return false;
    const n = numberOf(g.n2 ?? g.n);
    if (n === null) return false;
    const minutes = Math.round(
      (n + (g.half ? 0.5 : 0)) * UNIT_MINUTES[unit] + (g.m && unit === 'hour' ? Number(g.m) : 0),
    );
    if (minutes <= 0 || minutes > 7 * 1440) return false;
    st.duration = minutes;
    return true;
  });
}

function ruleLunarFlag(st: State) {
  apply(st, RE_LUNAR_FLAG, 'date', () => {
    st.lunarFlag = true;
    return true;
  });
}

function ruleDates(st: State) {
  const lunarWanted = (g: Groups) => Boolean(g.lunar) || st.lunarFlag || Boolean(st.rec?.lunar);
  const done = () => st.date !== null;
  if (done()) return;

  apply(st, RE_DATE_ISO, 'date', (g) =>
    setDate(st, solarDate(Number(g.d), Number(g.mo), Number(g.y), st.today)),
  );
  if (done()) return;

  apply(st, RE_DATE_NUM, 'date', (g) => {
    const d = Number(g.d);
    const mo = Number(g.mo);
    const y = yearOf(g.y);
    if (lunarWanted(g)) {
      st.lunarInput = true;
      return setDate(st, lunarDate(d, mo, y, st.today));
    }
    return setDate(st, solarDate(d, mo, y, st.today));
  });
  if (done()) return;

  apply(st, RE_DATE_TEXT_MONTH, 'date', (g) => {
    // "tháng sau" là tháng tới, không phải "tháng sáu" bỏ dấu; câu có dấu thì tên tháng phải có dấu.
    const word = g.mw?.replace(/\s+/g, ' ');
    if (word === 'sau' || (word && st.strict && !(word in MONTH_WORDS))) return false;
    const mo = monthOf(g.mn, g.mw);
    if (mo === null) return false;
    const y = g.y ? Number(g.y) : null;
    if (lunarWanted(g)) {
      st.lunarInput = true;
      return setDate(st, lunarDate(Number(g.d), mo, y, st.today));
    }
    return setDate(st, solarDate(Number(g.d), mo, y, st.today));
  });
  if (done()) return;

  apply(st, RE_DATE_RAM, 'date', (g) => {
    st.lunarInput = true;
    return setDate(st, lunarDate(15, g.mn || g.mw ? monthOf(g.mn, g.mw) : null, null, st.today));
  });
  if (done()) return;

  apply(st, RE_DATE_DAY, 'date', (g) => {
    const d = Number(g.d);
    if (lunarWanted(g)) {
      st.lunarInput = true;
      return setDate(st, lunarDate(d, null, null, st.today));
    }
    const q = foldVi(g.q ?? '');
    const base = q === 'sau' || q === 'toi' ? addWallMonths(st.today.slice(0, 8) + '01', 1) : null;
    if (base) {
      const y = Number(base.slice(0, 4));
      const mo = Number(base.slice(5, 7));
      return setDate(st, d <= daysInMonth(y, mo) ? formatYmd(y, mo, d) : null);
    }
    const y = Number(st.today.slice(0, 4));
    const mo = Number(st.today.slice(5, 7));
    if (q === 'nay') return setDate(st, d <= daysInMonth(y, mo) ? formatYmd(y, mo, d) : null);
    // Không ghi tháng: ngày đó của tháng này, đã qua thì tháng sau.
    for (let i = 0; i < 3; i++) {
      const first = addWallMonths(`${st.today.slice(0, 8)}01`, i);
      const yy = Number(first.slice(0, 4));
      const mm = Number(first.slice(5, 7));
      if (d <= daysInMonth(yy, mm)) {
        const date = formatYmd(yy, mm, d);
        if (date >= st.today) return setDate(st, date);
      }
    }
    return false;
  });
  if (done()) return;

  apply(st, RE_DATE_WEEKDAY, 'date', (g) => {
    const wd = weekdayOf(g.wd ?? '');
    if (!wd) return false;
    const q = foldVi(g.q ?? '').replace(/\s+/g, ' ');
    const monday = mondayOf(st.today);
    let date: string;
    let mode: State['dateMode'] = 'explicit';
    if (q === 'tuan sau' || q === 'tuan toi') date = addWallDays(monday, 7 + wd - 1);
    else if (q === 'tuan nay' || q === 'nay') date = addWallDays(monday, wd - 1);
    else if (q === 'tuan truoc') date = addWallDays(monday, wd - 8);
    else if (q === 'toi') date = addWallDays(st.today, ((wd - isoWeekday(st.today) + 6) % 7) + 1);
    else {
      date = addWallDays(st.today, (wd - isoWeekday(st.today) + 7) % 7);
      mode = 'weekday';
    }
    if (!setDate(st, date, mode)) return false;
    setPeriod(st, g.per, g.per2);
    return true;
  });
  if (done()) return;

  apply(st, RE_DATE_WORD, 'date', (g, m) => {
    const word = foldVi(g.day ?? '').replace(/\s+/g, ' ');
    const offset = DAY_BY_FOLD.get(word);
    if (offset === undefined) return false;
    const raw = (g.day ?? '').replace(/\s+/g, ' ');
    // "nay" đứng riêng dễ lẫn ("này"); "mot" không dấu là "một" hay "mốt" → cần đi kèm buổi.
    if (word === 'nay' && !g.per) return false;
    if (raw === 'mot' && !g.per) return false;
    // "Mai" viết hoa giữa câu thường là tên người.
    if (word === 'mai') {
      const at = m.index + m[0].lastIndexOf(g.day ?? '');
      if (st.src[at] === 'M' && st.src.slice(0, at).trim() !== '') return false;
    }
    if (!setDate(st, addWallDays(st.today, offset))) return false;
    setPeriod(st, g.per, g.per2);
    return true;
  });
  if (done()) return;

  apply(st, RE_DATE_WEEK_MONTH, 'date', (g) => {
    const pos = foldVi(g.pos ?? '');
    const q = foldVi(g.q ?? '');
    const shift = q === 'sau' || q === 'toi' ? 1 : q === 'truoc' ? -1 : 0;
    if (!pos && shift === 0) return false;
    if (foldVi(g.u ?? '') === 'tuan') {
      const monday = addWallDays(mondayOf(st.today), shift * 7);
      if (pos === 'cuoi') {
        const saturday = addWallDays(monday, 5);
        return setDate(st, shift === 0 && saturday < st.today ? st.today : saturday);
      }
      return setDate(st, pos === 'giua' ? addWallDays(monday, 2) : monday);
    }
    const first = addWallMonths(`${st.today.slice(0, 8)}01`, shift);
    const y = Number(first.slice(0, 4));
    const mo = Number(first.slice(5, 7));
    const day = pos === 'cuoi' ? daysInMonth(y, mo) : pos === 'giua' ? 15 : 1;
    return setDate(st, formatYmd(y, mo, day));
  });
}

function ruleTimes(st: State) {
  if (st.clock) return;
  const set = (g: Groups) => {
    const clock = makeClock(g);
    if (!clock) return false;
    st.clock = clock;
    return true;
  };
  if (apply(st, RE_TIME_UNIT, 'time', set)) return;
  if (apply(st, RE_TIME_LUC, 'time', set)) return;
  if (apply(st, RE_TIME_BARE, 'time', set)) return;
  apply(st, RE_TIME_PERIOD, 'time', set);
}

/** "buổi tối", hoặc buổi đứng sát một mốc đã hiểu / ở cuối câu: "họp lớp tối". */
function rulePeriodAlone(st: State) {
  if (st.period) return;
  apply(st, RE_PERIOD_ALONE, 'time', (g, m) => {
    const period = periodOf(g.p1 ?? g.p2);
    if (!period) return false;
    if (!g.p1) {
      const before = st.text.slice(0, m.index).trimEnd();
      const after = st.text.slice(m.index + m[0].length).trimStart();
      const adjacent = before.endsWith('\0') || after.startsWith('\0');
      const atEnd = /^[\s.,;!?]*$/.test(after);
      if (!adjacent && !atEnd) return false;
      // Đã có giờ mà buổi không đổi được giờ đó ("22h trực đêm") → buổi là một phần tiêu đề.
      if (
        st.clock &&
        (st.clock.hasPeriod || applyPeriod(st.clock.minutes, period) === st.clock.minutes)
      ) {
        return false;
      }
    }
    st.period = period;
    return true;
  });
}

function ruleDeadline(st: State) {
  const anchors = st.spans.filter((s) => s.kind === 'date' || s.kind === 'time');
  if (!anchors.length) return;
  const first = Math.min(...anchors.map((s) => s.start));
  const m = RE_DEADLINE.exec(st.text.slice(0, first));
  if (!m) return;
  consume(st, m.index, first, 'kind');
  st.deadline = true;
}

function ruleLocation(st: State): string | null {
  const markers = st.strict ? alt(['ở', 'tại'], false) : alt(['tai']);
  const re = new RegExp(`(?:${B}${markers}\\s+|@\\s*)(?=[${LN}])`, 'gu');
  let found: { markerStart: number; start: number; end: number } | null = null;
  for (const m of st.text.matchAll(re)) {
    const start = m.index + m[0].length;
    let end = start;
    while (end < st.text.length && !/[\0,;\n]/.test(st.text[end] ?? '')) end++;
    const next = foldVi(st.text.slice(start, end)).trim();
    if (!next || /^(?:vi|sao|dau|day|do)(?:\s|$)/.test(next)) continue;
    found = { markerStart: m.index, start, end };
  }
  if (!found) return null;
  const location = st.src
    .slice(found.start, found.end)
    .replace(/[\s.,;:!?-]+$/u, '')
    .trim();
  if (!location) return null;
  consume(st, found.markerStart, found.end, 'location');
  return location.slice(0, 200);
}

function buildTitle(st: State): string {
  let out = '';
  for (let i = 0; i < st.src.length; i++) out += st.text[i] === '\0' ? ' ' : (st.src[i] ?? '');
  out = out.replace(/\s+/g, ' ').trim();
  for (let i = 0; i < 10; i++) {
    const next = out.replace(EDGE_START, '').replace(EDGE_END, '').trim();
    if (next === out) break;
    out = next;
  }
  out = out.replace(/\s+([,;.!?])/g, '$1').replace(/([,;])(?=[,;])/g, '');
  return out ? out.charAt(0).toUpperCase() + out.slice(1) : '';
}

function decideKind(
  st: State,
  options: QuickParseOptions,
): Pick<QuickParse, 'kind' | 'kindSource'> {
  if (options.kind) return { kind: options.kind, kindSource: 'forced' };
  if (st.explicitKind) return { kind: st.explicitKind, kindSource: 'explicit' };
  if (st.deadline || st.relative) return { kind: 'task', kindSource: 'auto' };
  if (st.clock || st.endClock || st.duration !== null || st.period) {
    return { kind: 'event', kindSource: 'auto' };
  }
  const yearly = st.rec?.freq === 'yearly';
  if (st.date && (st.lunarInput || st.endDate || yearly))
    return { kind: 'event', kindSource: 'auto' };
  return { kind: 'task', kindSource: 'auto' };
}

function buildRecurrence(st: State, date: string | null): Recurrence | null {
  const r = st.rec;
  if (!r) return null;
  const out: Recurrence = { freq: r.freq, interval: r.interval };
  if (r.freq === 'weekly' && r.byWeekday?.length) out.byWeekday = r.byWeekday;
  const lunar = Boolean(r.lunar) || st.lunarInput || st.lunarFlag;
  if (lunar && (r.freq === 'monthly' || r.freq === 'yearly')) out.calendar = 'lunar';
  else if (r.lunar || st.lunarFlag) {
    st.warnings.push('Lặp hằng ngày / hằng tuần không theo âm lịch được, đã bỏ "âm lịch".');
  }
  if (r.until) {
    if (date && r.until < date)
      st.warnings.push('Ngày kết thúc lặp trước ngày bắt đầu, đã bỏ qua.');
    else out.until = r.until;
  } else if (r.count) {
    out.count = r.count;
  }
  return out;
}

/**
 * Phân tích một câu nhập nhanh. Không ném lỗi: phần không hiểu nằm lại trong tiêu đề,
 * các điểm cần lưu ý nằm trong `warnings`.
 */
export function parseQuick(input: string, options: QuickParseOptions): QuickParse {
  const src = input
    .normalize('NFC')
    .replace(/[\r\n\t]+/g, ' ')
    .slice(0, 500);
  const lower = lowerSameLength(src);
  const nowWall = options.now.slice(0, 16);
  const st: State = {
    src,
    text: lower,
    strict: lower !== foldVi(lower),
    today: nowWall.slice(0, 10),
    nowWall,
    nowMin: Number(nowWall.slice(11, 13)) * 60 + Number(nowWall.slice(14, 16)),
    spans: [],
    warnings: [],
    explicitKind: null,
    deadline: false,
    date: null,
    dateMode: null,
    endDate: null,
    lunarInput: false,
    lunarFlag: false,
    clock: null,
    endClock: null,
    period: null,
    relative: false,
    duration: null,
    remind: null,
    rec: null,
  };

  ruleKind(st);
  ruleRemind(st);
  ruleRecurrence(st);
  ruleRecurrenceEnd(st);
  ruleLunarFlag(st);
  ruleDateRange(st);
  ruleTimeRange(st);
  ruleRelative(st);
  ruleDuration(st);
  ruleDates(st);
  ruleTimes(st);
  rulePeriodAlone(st);
  ruleDeadline(st);
  ruleNhacAfterTime(st);

  // Buổi: áp vào giờ chưa rõ sáng/chiều, hoặc lấy giờ mặc định của buổi.
  const period = st.period ?? st.rec?.period ?? null;
  let clock = st.clock;
  let endClock = st.endClock;
  if (period && clock && !clock.hasPeriod) {
    clock = { minutes: applyPeriod(clock.minutes, period), hasPeriod: true, early: false };
    if (endClock && !endClock.hasPeriod) {
      endClock = { minutes: applyPeriod(endClock.minutes, period), hasPeriod: true, early: false };
    }
  }
  if (period && !clock) {
    const time = PERIOD_DEFAULT_TIME[period];
    clock = {
      minutes: Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5)),
      hasPeriod: true,
      early: false,
    };
    st.warnings.push(`Không ghi giờ nên lấy ${time} cho buổi ${PERIOD_LABEL[period]}.`);
  }

  // Ngày: chưa có thì suy ra từ quy tắc lặp hoặc giờ (đã qua giờ hôm nay → ngày mai).
  const passedToday = clock !== null && clock.minutes <= st.nowMin;
  const from = passedToday ? addWallDays(st.today, 1) : st.today;
  let date = st.date;
  if (!date && st.rec) {
    const days = st.rec.freq === 'weekly' ? st.rec.byWeekday : undefined;
    date = days?.length ? (firstMatching(from, (d) => days.includes(isoWeekday(d))) ?? from) : from;
  } else if (!date && clock) {
    date = from;
  } else if (date && st.dateMode === 'weekday' && date === st.today && passedToday) {
    date = addWallDays(date, 7);
  }

  const { kind, kindSource } = decideKind(st, options);
  const location = kind === 'event' ? ruleLocation(st) : null;
  const recurrence = buildRecurrence(st, date);

  if (clock?.early) {
    const h = Math.floor(clock.minutes / 60);
    st.warnings.push(
      `Hiểu là ${hhmm(clock.minutes)} sáng sớm. Nếu ý bạn là buổi chiều, ghi "${h}h chiều" hoặc "${h + 12}h".`,
    );
  }
  if (date && !recurrence) {
    const past = clock ? `${date}T${hhmm(clock.minutes)}` <= st.nowWall : date < st.today;
    if (past) st.warnings.push('Thời gian này đã qua.');
  }
  if (kind === 'task') {
    if (endClock || st.duration !== null || st.endDate) {
      st.warnings.push(
        'Việc cần làm chỉ có hạn, không có giờ kết thúc hay thời lượng nên đã bỏ qua phần đó.',
      );
    }
    if (st.remind !== null && !date) st.warnings.push('Việc không có hạn nên không đặt nhắc được.');
  }

  return {
    title: buildTitle(st),
    kind,
    kindSource,
    date,
    time: clock ? hhmm(clock.minutes) : null,
    endDate: kind === 'event' ? st.endDate : null,
    endTime: kind === 'event' && endClock ? hhmm(endClock.minutes) : null,
    durationMinutes: kind === 'event' ? st.duration : null,
    remindBefore: st.remind,
    recurrence,
    lunar: date && st.lunarInput ? solarToLunar(date) : null,
    location,
    spans: [...st.spans].sort((a, b) => a.start - b.start),
    warnings: st.warnings,
  };
}

/**
 * Hiểu một cụm chỉ gồm ngày ("thứ 6 tuần sau", "cuối tháng", "rằm tháng 8"): trả null nếu còn chữ
 * khác hoặc có giờ / lặp. Dùng cho ô "ngày" của lệnh Discord.
 */
export function parseDatePhrase(
  input: string,
  today: string,
): { date: string; lunar: LunarDate | null } | null {
  const p = parseQuick(input, { now: `${today}T00:00` });
  if (!p.date || p.title || p.time || p.recurrence || p.endDate || p.durationMinutes !== null) {
    return null;
  }
  return { date: p.date, lunar: p.lunar };
}
