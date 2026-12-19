/*
 * Tính toán ngày dương lịch dạng 'YYYY-MM-DD' qua số ngày Julius (JD), không phụ thuộc múi giờ.
 * Dùng chung cho âm lịch, ngày lễ và quy tắc lặp (cả server lẫn web).
 */

const pad = (n: number, len = 2) => String(n).padStart(len, '0');

/** Số ngày Julius của một ngày dương lịch (lịch Gregory). */
export function jdFromYmd(year: number, month: number, day: number): number {
  const a = Math.floor((14 - month) / 12);
  const y = year + 4800 - a;
  const m = month + 12 * a - 3;
  return (
    day +
    Math.floor((153 * m + 2) / 5) +
    365 * y +
    Math.floor(y / 4) -
    Math.floor(y / 100) +
    Math.floor(y / 400) -
    32045
  );
}

/** Ngày dương lịch của một số ngày Julius. */
export function ymdFromJd(jd: number): { year: number; month: number; day: number } {
  const a = jd + 32044;
  const b = Math.floor((4 * a + 3) / 146097);
  const c = a - Math.floor((146097 * b) / 4);
  const d = Math.floor((4 * c + 3) / 1461);
  const e = c - Math.floor((1461 * d) / 4);
  const m = Math.floor((5 * e + 2) / 153);
  return {
    day: e - Math.floor((153 * m + 2) / 5) + 1,
    month: m + 3 - 12 * Math.floor(m / 10),
    year: 100 * b + d - 4800 + Math.floor(m / 10),
  };
}

export function formatYmd(year: number, month: number, day: number): string {
  return `${pad(year, 4)}-${pad(month)}-${pad(day)}`;
}

/** 'YYYY-MM-DD' → JD (không kiểm tra ngày có tồn tại; dùng isValidWallDate trước nếu cần). */
export function jdFromWallDate(date: string): number {
  return jdFromYmd(Number(date.slice(0, 4)), Number(date.slice(5, 7)), Number(date.slice(8, 10)));
}

export function wallDateFromJd(jd: number): string {
  const { year, month, day } = ymdFromJd(jd);
  return formatYmd(year, month, day);
}

export function daysInMonth(year: number, month: number): number {
  return (
    jdFromYmd(month === 12 ? year + 1 : year, month === 12 ? 1 : month + 1, 1) -
    jdFromYmd(year, month, 1)
  );
}

export function isValidWallDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const month = Number(date.slice(5, 7));
  const day = Number(date.slice(8, 10));
  return (
    month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(Number(date.slice(0, 4)), month)
  );
}

export function addWallDays(date: string, days: number): string {
  return wallDateFromJd(jdFromWallDate(date) + days);
}

/**
 * Cộng phút vào 'YYYY-MM-DDTHH:mm' (lịch thuần: không tính đổi giờ mùa hè, múi giờ Việt Nam không có).
 * Server vẫn kiểm tra lại thời điểm theo APP_TIMEZONE khi lưu.
 */
export function addWallMinutes(dateTime: string, minutes: number): string {
  const total =
    jdFromWallDate(dateTime.slice(0, 10)) * 1440 +
    Number(dateTime.slice(11, 13)) * 60 +
    Number(dateTime.slice(14, 16)) +
    Math.round(minutes);
  const jd = Math.floor(total / 1440);
  const rest = total - jd * 1440;
  return `${wallDateFromJd(jd)}T${pad(Math.floor(rest / 60))}:${pad(rest % 60)}`;
}

/** Cộng tháng, giữ ngày trong tháng (tháng không có ngày đó → ngày cuối tháng). */
export function addWallMonths(date: string, months: number): string {
  const index = Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1 + months;
  const year = Math.floor(index / 12);
  const month = index - year * 12 + 1;
  return formatYmd(year, month, Math.min(Number(date.slice(8, 10)), daysInMonth(year, month)));
}

/** Số ngày từ `a` đến `b` (b − a). */
export function wallDaysBetween(a: string, b: string): number {
  return jdFromWallDate(b) - jdFromWallDate(a);
}

/** Thứ trong tuần theo ISO: 1 = Thứ Hai … 7 = Chủ Nhật. */
export function isoWeekday(date: string): number {
  return (jdFromWallDate(date) % 7) + 1;
}

export const WEEKDAY_NAMES_VI = [
  '',
  'Thứ Hai',
  'Thứ Ba',
  'Thứ Tư',
  'Thứ Năm',
  'Thứ Sáu',
  'Thứ Bảy',
  'Chủ Nhật',
] as const;
export const WEEKDAY_SHORT_VI = ['', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'] as const;
