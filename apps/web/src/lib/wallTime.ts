/*
 * Giờ "wall" = giờ địa phương theo APP_TIMEZONE của server, dạng chuỗi:
 *   'YYYY-MM-DD' (ngày)  |  'YYYY-MM-DDTHH:mm' (ngày giờ)
 *
 * FullCalendar được chạy với timeZone 'UTC' và nhận thẳng các chuỗi wall, nên Date của nó
 * mang giờ wall ở các trường UTC (getUTCHours…). Nhờ vậy lịch luôn hiển thị đúng giờ của
 * APP_TIMEZONE, bất kể trình duyệt đặt múi giờ nào. Chỉ các hàm nowWall/todayWall cần biết múi giờ.
 */

const WALL_RE = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/;
const pad = (n: number) => String(n).padStart(2, '0');

/** Date (giờ wall ở trường UTC) → 'YYYY-MM-DD' */
export function dateToWallDate(d: Date): string {
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** Date (giờ wall ở trường UTC) → 'YYYY-MM-DDTHH:mm' */
export function dateToWallDateTime(d: Date): string {
  return `${dateToWallDate(d)}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** Chuỗi wall → Date (trường UTC = giờ wall); null nếu sai định dạng hoặc không tồn tại (30/02). */
export function parseWall(value: string): Date | null {
  const m = WALL_RE.exec(value);
  if (!m) return null;
  const hasTime = m[4] !== undefined;
  const d = new Date(
    Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4] ?? 0), Number(m[5] ?? 0)),
  );
  const back = hasTime ? dateToWallDateTime(d) : dateToWallDate(d);
  return back === value ? d : null;
}

export const isValidWall = (value: string) => parseWall(value) !== null;

function mustParse(value: string): Date {
  const d = parseWall(value);
  if (!d) throw new Error(`Thời gian không hợp lệ: ${value}`);
  return d;
}

export function addDays(date: string, days: number): string {
  const d = mustParse(date);
  d.setUTCDate(d.getUTCDate() + days);
  return dateToWallDate(d);
}

export function addMinutes(dateTime: string, minutes: number): string {
  return dateToWallDateTime(new Date(mustParse(dateTime).getTime() + minutes * 60_000));
}

/** Số phút từ a đến b (null nếu chuỗi không hợp lệ). */
export function diffMinutes(a: string, b: string): number | null {
  const da = parseWall(a);
  const db = parseWall(b);
  return da && db ? Math.round((db.getTime() - da.getTime()) / 60_000) : null;
}

/** Số ngày từ a đến b ('YYYY-MM-DD'); null nếu không hợp lệ. */
export function diffDays(a: string, b: string): number | null {
  const m = diffMinutes(a, b);
  return m === null ? null : Math.round(m / 1440);
}

/** Giờ hiện tại theo múi giờ, dạng 'YYYY-MM-DDTHH:mm:ss' (dùng cho option `now` của FullCalendar). */
export function nowWall(timeZone: string, now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '00';
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}:${get('second')}`;
}

export function todayWall(timeZone: string, now: Date = new Date()): string {
  return nowWall(timeZone, now).slice(0, 10);
}

const WEEKDAYS = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

/** 'YYYY-MM-DD' → "Thứ Năm, 17/12" (thêm năm nếu khác năm của `today`) */
export function formatWallDay(date: string, today?: string): string {
  const d = mustParse(date.slice(0, 10));
  const base = `${WEEKDAYS[d.getUTCDay()]}, ${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}`;
  return today && today.slice(0, 4) !== date.slice(0, 4) ? `${base}/${d.getUTCFullYear()}` : base;
}

/** "Hôm nay" / "Ngày mai" / null */
export function relativeDayLabel(date: string, today: string): string | null {
  if (date === today) return 'Hôm nay';
  if (date === addDays(today, 1)) return 'Ngày mai';
  return null;
}
