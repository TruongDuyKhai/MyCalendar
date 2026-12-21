import { addWallDays, isoWeekday, WEEKDAY_SHORT_VI, type WeatherDayDto } from '@mc/shared';

/*
 * Hàm thuần cho thẻ thời tiết trên Tổng quan. Giờ / ngày là chuỗi wall theo APP_TIMEZONE.
 */

/** 14.4 → "14°", null → "–" */
export function formatTemp(t: number | null): string {
  return t === null ? '–' : `${Math.round(t)}°`;
}

/** Nhãn cột giờ: cột đầu "Bây giờ", nửa đêm hiện thứ của ngày mới ("T3"), còn lại "19h". */
export function hourLabel(time: string, index: number): string {
  if (index === 0) return 'Bây giờ';
  const hour = Number(time.slice(11, 13));
  return hour === 0 ? WEEKDAY_SHORT_VI[isoWeekday(time.slice(0, 10))]! : `${hour}h`;
}

/** Nhãn dòng ngày: "Hôm nay", "Ngày mai", hoặc thứ ("T4", "CN"). */
export function dayLabel(date: string, today: string): string {
  if (date === today) return 'Hôm nay';
  if (date === addWallDays(today, 1)) return 'Ngày mai';
  return WEEKDAY_SHORT_VI[isoWeekday(date)]!;
}

/** 'YYYY-MM-DD' → "22/12" */
export function shortDate(date: string): string {
  return `${date.slice(8, 10)}/${date.slice(5, 7)}`;
}

/** 'YYYY-MM-DDTHH:mm' → "06:28", null → null */
export function wallClock(time: string | null): string | null {
  return time && time.length >= 16 ? time.slice(11, 16) : null;
}

/** Khả năng mưa đáng kể để hiện (≥ 10%): "40%"; không đáng kể / không rõ → null. */
export function rainLabel(chance: number | null): string | null {
  return chance !== null && chance >= 10 ? `${Math.round(chance)}%` : null;
}

/** Nhiệt độ thấp nhất / cao nhất của cả tuần (để vẽ thanh nhiệt độ cùng thang); null nếu không có số nào. */
export function weekRange(days: readonly WeatherDayDto[]): { lo: number; hi: number } | null {
  const values = days.flatMap((d) => [d.tempMin, d.tempMax]).filter((v) => v !== null);
  if (values.length === 0) return null;
  return { lo: Math.min(...values), hi: Math.max(...values) };
}

/** Vị trí thanh nhiệt độ của một ngày trên thang [lo, hi] của tuần, theo %. */
export function tempBar(
  day: Pick<WeatherDayDto, 'tempMin' | 'tempMax'>,
  range: { lo: number; hi: number } | null,
): { left: number; width: number } | null {
  if (!range || day.tempMin === null || day.tempMax === null) return null;
  const span = range.hi - range.lo;
  if (span <= 0) return { left: 0, width: 100 };
  const left = ((day.tempMin - range.lo) / span) * 100;
  const width = ((day.tempMax - day.tempMin) / span) * 100;
  // Ngày dao động rất ít vẫn hiện một vạch nhỏ.
  return { left: Math.min(left, 96), width: Math.max(width, 4) };
}
