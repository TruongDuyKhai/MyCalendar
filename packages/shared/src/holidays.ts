import { lunarFromJd, lunarMonthLength } from './lunar';
import { addWallDays, jdFromWallDate } from './wall-date';

export interface Holiday {
  name: string;
  kind: 'solar' | 'lunar';
  /** Ngày nghỉ lễ chính thức (hiển thị nổi bật) */
  dayOff: boolean;
}

type Def = [month: number, day: number, name: string, dayOff?: boolean];

/** Ngày lễ, kỷ niệm dương lịch thường gặp. */
const SOLAR: Def[] = [
  [1, 1, 'Tết Dương lịch', true],
  [2, 3, 'Ngày thành lập Đảng'],
  [2, 14, 'Lễ Tình nhân'],
  [3, 8, 'Quốc tế Phụ nữ'],
  [4, 30, 'Giải phóng miền Nam', true],
  [5, 1, 'Quốc tế Lao động', true],
  [6, 1, 'Quốc tế Thiếu nhi'],
  [7, 27, 'Thương binh Liệt sĩ'],
  [9, 2, 'Quốc khánh', true],
  [10, 20, 'Phụ nữ Việt Nam'],
  [11, 20, 'Nhà giáo Việt Nam'],
  [12, 22, 'Thành lập QĐND'],
  [12, 24, 'Đêm Giáng sinh'],
  [12, 25, 'Giáng sinh'],
];

/** Ngày lễ âm lịch (chỉ tính tháng thường, không tính tháng nhuận). Giao thừa xử lý riêng. */
const LUNAR: Def[] = [
  [1, 1, 'Mùng 1 Tết', true],
  [1, 2, 'Mùng 2 Tết', true],
  [1, 3, 'Mùng 3 Tết', true],
  [1, 15, 'Rằm tháng Giêng'],
  [3, 3, 'Tết Hàn thực'],
  [3, 10, 'Giỗ Tổ Hùng Vương', true],
  [4, 15, 'Lễ Phật đản'],
  [5, 5, 'Tết Đoan ngọ'],
  [7, 15, 'Vu Lan'],
  [8, 15, 'Tết Trung thu'],
  [12, 23, 'Ông Công Ông Táo'],
];

/** Ngày lễ rơi vào ngày 'YYYY-MM-DD'. */
export function holidaysOn(date: string): Holiday[] {
  const month = Number(date.slice(5, 7));
  const day = Number(date.slice(8, 10));
  const result: Holiday[] = [];
  for (const [m, d, name, off] of SOLAR) {
    if (m === month && d === day) result.push({ name, kind: 'solar', dayOff: off ?? false });
  }
  const l = lunarFromJd(jdFromWallDate(date));
  if (!l.leap) {
    for (const [m, d, name, off] of LUNAR) {
      if (m === l.month && d === l.day) result.push({ name, kind: 'lunar', dayOff: off ?? false });
    }
    if (l.month === 12 && l.day >= 29 && l.day === lunarMonthLength(12, l.year)) {
      result.push({ name: 'Giao thừa', kind: 'lunar', dayOff: true });
    }
  }
  return result;
}

/** Ngày lễ trong `days` ngày kể từ `from` (tính cả `from`). */
export function upcomingHolidays(from: string, days: number): { date: string; holiday: Holiday }[] {
  const result: { date: string; holiday: Holiday }[] = [];
  for (let i = 0; i < days; i++) {
    const date = addWallDays(from, i);
    for (const holiday of holidaysOn(date)) result.push({ date, holiday });
  }
  return result;
}
