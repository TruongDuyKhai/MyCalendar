/*
 * Âm lịch Việt Nam, theo thuật toán thiên văn của Hồ Ngọc Đức
 * (https://www.informatik.uni-leipzig.de/~duc/amlich/), tính theo múi giờ UTC+7.
 * Múi giờ ảnh hưởng tới ngày Sóc, nên kết quả khác lịch Trung Quốc ở vài năm (ví dụ Tết 1985, 2007).
 */
import { jdFromWallDate, wallDateFromJd } from './wall-date';

const VN_TZ = 7;
const PI = Math.PI;
const INT = Math.floor;

export interface LunarDate {
  day: number;
  month: number;
  year: number;
  /** Tháng nhuận */
  leap: boolean;
}

/** Ngày Julius (có phần thập phân) của điểm Sóc thứ k tính từ 1/1/1900. */
function newMoon(k: number): number {
  const T = k / 1236.85;
  const T2 = T * T;
  const T3 = T2 * T;
  const dr = PI / 180;
  let jd1 = 2415020.75933 + 29.53058868 * k + 0.0001178 * T2 - 0.000000155 * T3;
  jd1 += 0.00033 * Math.sin((166.56 + 132.87 * T - 0.009173 * T2) * dr);
  const M = 359.2242 + 29.10535608 * k - 0.0000333 * T2 - 0.00000347 * T3;
  const Mpr = 306.0253 + 385.81691806 * k + 0.0107306 * T2 + 0.00001236 * T3;
  const F = 21.2964 + 390.67050646 * k - 0.0016528 * T2 - 0.00000239 * T3;
  let C1 = (0.1734 - 0.000393 * T) * Math.sin(M * dr) + 0.0021 * Math.sin(2 * dr * M);
  C1 = C1 - 0.4068 * Math.sin(Mpr * dr) + 0.0161 * Math.sin(dr * 2 * Mpr);
  C1 = C1 - 0.0004 * Math.sin(dr * 3 * Mpr);
  C1 = C1 + 0.0104 * Math.sin(dr * 2 * F) - 0.0051 * Math.sin(dr * (M + Mpr));
  C1 = C1 - 0.0074 * Math.sin(dr * (M - Mpr)) + 0.0004 * Math.sin(dr * (2 * F + M));
  C1 = C1 - 0.0004 * Math.sin(dr * (2 * F - M)) - 0.0006 * Math.sin(dr * (2 * F + Mpr));
  C1 = C1 + 0.001 * Math.sin(dr * (2 * F - Mpr)) + 0.0005 * Math.sin(dr * (2 * Mpr + M));
  const deltat =
    T < -11
      ? 0.001 + 0.000839 * T + 0.0002261 * T2 - 0.00000845 * T3 - 0.000000081 * T * T3
      : -0.000278 + 0.000265 * T + 0.000262 * T2;
  return jd1 + C1 - deltat;
}

/** Kinh độ Mặt Trời (radian) tại ngày Julius jdn. */
function sunLongitude(jdn: number): number {
  const T = (jdn - 2451545.0) / 36525;
  const T2 = T * T;
  const dr = PI / 180;
  const M = 357.5291 + 35999.0503 * T - 0.0001559 * T2 - 0.00000048 * T * T2;
  const L0 = 280.46645 + 36000.76983 * T + 0.0003032 * T2;
  let DL = (1.9146 - 0.004817 * T - 0.000014 * T2) * Math.sin(dr * M);
  DL = DL + (0.019993 - 0.000101 * T) * Math.sin(dr * 2 * M) + 0.00029 * Math.sin(dr * 3 * M);
  let L = (L0 + DL) * dr;
  L = L - PI * 2 * INT(L / (PI * 2));
  return L;
}

/** Cung (0..11) của kinh độ Mặt Trời lúc nửa đêm đầu ngày. */
function sunSector(dayNumber: number): number {
  return INT((sunLongitude(dayNumber - 0.5 - VN_TZ / 24) / PI) * 6);
}

function newMoonDay(k: number): number {
  return INT(newMoon(k) + 0.5 + VN_TZ / 24);
}

/** Ngày bắt đầu tháng 11 âm lịch (tháng chứa Đông chí) của năm dương lịch `year`. */
function lunarMonth11(year: number): number {
  const off = jdFromWallDate(`${year}-12-31`) - 2415021;
  const k = INT(off / 29.530588853);
  const nm = newMoonDay(k);
  return sunSector(nm) >= 9 ? newMoonDay(k - 1) : nm;
}

/** Vị trí tháng nhuận tính từ tháng 11 (năm có 13 tháng). */
function leapMonthOffset(a11: number): number {
  const k = INT((a11 - 2415021.076998695) / 29.530588853 + 0.5);
  let last: number;
  let i = 1;
  let arc = sunSector(newMoonDay(k + i));
  do {
    last = arc;
    i++;
    arc = sunSector(newMoonDay(k + i));
  } while (arc !== last && i < 14);
  return i - 1;
}

/** Âm lịch của một ngày Julius. */
export function lunarFromJd(dayNumber: number): LunarDate {
  const year = wallDateFromJdYear(dayNumber);
  const k = INT((dayNumber - 2415021.076998695) / 29.530588853);
  let monthStart = newMoonDay(k + 1);
  if (monthStart > dayNumber) monthStart = newMoonDay(k);
  let a11 = lunarMonth11(year);
  let b11 = a11;
  let lunarYear: number;
  if (a11 >= monthStart) {
    lunarYear = year;
    a11 = lunarMonth11(year - 1);
  } else {
    lunarYear = year + 1;
    b11 = lunarMonth11(year + 1);
  }
  const day = dayNumber - monthStart + 1;
  const diff = INT((monthStart - a11) / 29);
  let leap = false;
  let month = diff + 11;
  if (b11 - a11 > 365) {
    const leapDiff = leapMonthOffset(a11);
    if (diff >= leapDiff) {
      month = diff + 10;
      if (diff === leapDiff) leap = true;
    }
  }
  if (month > 12) month -= 12;
  if (month >= 11 && diff < 4) lunarYear -= 1;
  return { day, month, year: lunarYear, leap };
}

function wallDateFromJdYear(jd: number): number {
  return Number(wallDateFromJd(jd).slice(0, 4));
}

/** Ngày Julius của mùng 1 tháng âm lịch; null nếu năm đó không có tháng nhuận này. */
function lunarMonthStartJd(month: number, year: number, leap: boolean): number | null {
  let a11: number;
  let b11: number;
  if (month < 11) {
    a11 = lunarMonth11(year - 1);
    b11 = lunarMonth11(year);
  } else {
    a11 = lunarMonth11(year);
    b11 = lunarMonth11(year + 1);
  }
  const k = INT(0.5 + (a11 - 2415021.076998695) / 29.530588853);
  let off = month - 11;
  if (off < 0) off += 12;
  if (b11 - a11 > 365) {
    const leapOff = leapMonthOffset(a11);
    let leapMonth = leapOff - 2;
    if (leapMonth < 0) leapMonth += 12;
    if (leap && month !== leapMonth) return null;
    if (leap || off >= leapOff) off += 1;
  } else if (leap) {
    return null;
  }
  return newMoonDay(k + off);
}

/** Số ngày (29 hoặc 30) của một tháng âm lịch; null nếu tháng nhuận không tồn tại. */
export function lunarMonthLength(month: number, year: number, leap = false): 29 | 30 | null {
  const start = lunarMonthStartJd(month, year, leap);
  if (start === null) return null;
  return lunarFromJd(start + 29).day === 30 ? 30 : 29;
}

/** Tháng nhuận của năm âm lịch (0 nếu không có). */
export function leapMonthOf(year: number): number {
  for (let m = 1; m <= 12; m++) if (lunarMonthStartJd(m, year, true) !== null) return m;
  return 0;
}

/** Dương lịch 'YYYY-MM-DD' → âm lịch. */
export function solarToLunar(date: string): LunarDate {
  return lunarFromJd(jdFromWallDate(date));
}

/**
 * Âm lịch → dương lịch 'YYYY-MM-DD'. Trả null nếu tháng nhuận không tồn tại hoặc ngày vượt quá
 * độ dài tháng (trừ khi `clamp`: ngày 30 của tháng thiếu thành ngày 29).
 */
export function lunarToSolar(l: LunarDate, options: { clamp?: boolean } = {}): string | null {
  const start = lunarMonthStartJd(l.month, l.year, l.leap);
  if (start === null || l.day < 1 || l.day > 30) return null;
  const length = lunarFromJd(start + 29).day === 30 ? 30 : 29;
  if (l.day > length && !options.clamp) return null;
  return wallDateFromJd(start + Math.min(l.day, length) - 1);
}

/**
 * Ngày dương lịch đầu tiên ≥ `from` ứng với ngày `day` tháng `month` âm lịch (không tính tháng
 * nhuận; ngày 30 của tháng thiếu tính là ngày 29).
 */
export function nextSolarOfLunar(day: number, month: number, from: string): string {
  const startYear = solarToLunar(from).year;
  for (let y = startYear - 1; y <= startYear + 2; y++) {
    const date = lunarToSolar({ day, month, year: y, leap: false }, { clamp: true });
    if (date && date >= from) return date;
  }
  throw new Error('Không tìm được ngày dương lịch tương ứng');
}

const CAN = ['Giáp', 'Ất', 'Bính', 'Đinh', 'Mậu', 'Kỷ', 'Canh', 'Tân', 'Nhâm', 'Quý'] as const;
const CHI = [
  'Tý',
  'Sửu',
  'Dần',
  'Mão',
  'Thìn',
  'Tỵ',
  'Ngọ',
  'Mùi',
  'Thân',
  'Dậu',
  'Tuất',
  'Hợi',
] as const;

/** Can Chi của năm âm lịch, ví dụ 2026 → "Bính Ngọ". */
export function canChiOfYear(year: number): string {
  return `${CAN[(year + 6) % 10]} ${CHI[(year + 8) % 12]}`;
}

/** Can Chi của ngày dương lịch 'YYYY-MM-DD'. */
export function canChiOfDay(date: string): string {
  const jd = jdFromWallDate(date);
  return `${CAN[(jd + 9) % 10]} ${CHI[(jd + 1) % 12]}`;
}

const MONTH_NAMES = [
  '',
  'Giêng',
  'Hai',
  'Ba',
  'Tư',
  'Năm',
  'Sáu',
  'Bảy',
  'Tám',
  'Chín',
  'Mười',
  'Mười Một',
  'Chạp',
] as const;

/** "Giêng", "Tám", "Chạp", "Sáu nhuận". */
export function lunarMonthName(month: number, leap = false): string {
  return `${MONTH_NAMES[month] ?? month}${leap ? ' nhuận' : ''}`;
}

/** "mùng 1", "rằm", "ngày 23". */
export function lunarDayName(day: number): string {
  if (day <= 10) return `mùng ${day}`;
  if (day === 15) return 'rằm';
  return `ngày ${day}`;
}

/** Ngắn gọn: "15/8", "1/6n" (n = nhuận). */
export function formatLunarShort(l: LunarDate): string {
  return `${l.day}/${l.month}${l.leap ? 'n' : ''}`;
}

/** Đầy đủ: "Rằm tháng Tám năm Bính Ngọ". */
export function formatLunarLong(l: LunarDate): string {
  const day = lunarDayName(l.day);
  return `${day[0]!.toUpperCase()}${day.slice(1)} tháng ${lunarMonthName(l.month, l.leap)} năm ${canChiOfYear(l.year)}`;
}
