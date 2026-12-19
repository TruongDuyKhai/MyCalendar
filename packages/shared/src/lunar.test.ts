import { describe, expect, it } from 'vitest';
import { holidaysOn } from './holidays';
import {
  canChiOfDay,
  canChiOfYear,
  formatLunarLong,
  leapMonthOf,
  lunarMonthLength,
  lunarToSolar,
  nextSolarOfLunar,
  solarToLunar,
} from './lunar';
import { addWallDays, isoWeekday, isValidWallDate, wallDaysBetween } from './wall-date';

describe('wall-date', () => {
  it('cộng ngày, thứ trong tuần, kiểm tra ngày', () => {
    expect(addWallDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addWallDays('2028-03-01', -1)).toBe('2028-02-29');
    expect(wallDaysBetween('2026-01-01', '2027-01-01')).toBe(365);
    expect(isoWeekday('2026-12-17')).toBe(4); // Thứ Năm
    expect(isoWeekday('2026-12-20')).toBe(7); // Chủ Nhật
    expect(isValidWallDate('2026-02-29')).toBe(false);
    expect(isValidWallDate('2028-02-29')).toBe(true);
  });
});

describe('âm lịch', () => {
  // Mùng 1 Tết theo lịch Việt Nam
  const TET: Record<number, string> = {
    1985: '1985-01-21', // Việt Nam ăn Tết sớm hơn Trung Quốc (20/2) một tháng
    2007: '2007-02-17', // Trung Quốc: 18/2
    2020: '2020-01-25',
    2021: '2021-02-12',
    2022: '2022-02-01',
    2023: '2023-01-22',
    2024: '2024-02-10',
    2025: '2025-01-29',
    2026: '2026-02-17',
    2027: '2027-02-06',
    2028: '2028-01-26',
    2030: '2030-02-02', // Sóc 23:07 ngày 2/2 giờ VN (Trung Quốc: 3/2)
  };

  it('mùng 1 Tết các năm', () => {
    for (const [year, date] of Object.entries(TET)) {
      expect(solarToLunar(date), `${year}`).toEqual({
        day: 1,
        month: 1,
        year: Number(year),
        leap: false,
      });
      expect(lunarToSolar({ day: 1, month: 1, year: Number(year), leap: false })).toBe(date);
    }
  });

  it('tháng nhuận', () => {
    expect(leapMonthOf(2023)).toBe(2);
    expect(leapMonthOf(2025)).toBe(6);
    expect(leapMonthOf(2026)).toBe(0);
    expect(leapMonthOf(2028)).toBe(5);
    // 2025: tháng 6 nhuận bắt đầu 25/7/2025
    expect(solarToLunar('2025-07-25')).toEqual({ day: 1, month: 6, year: 2025, leap: true });
    expect(lunarToSolar({ day: 1, month: 6, year: 2025, leap: true })).toBe('2025-07-25');
    expect(lunarToSolar({ day: 1, month: 7, year: 2026, leap: true })).toBeNull();
  });

  it('ngày cụ thể và độ dài tháng', () => {
    expect(solarToLunar('2026-12-17')).toEqual({ day: 9, month: 11, year: 2026, leap: false });
    // Trung thu 2026: 25/9/2026
    expect(lunarToSolar({ day: 15, month: 8, year: 2026, leap: false })).toBe('2026-09-25');
    const len = lunarMonthLength(12, 2026)!;
    expect([29, 30]).toContain(len);
    // Ngày 30 của tháng thiếu
    const short = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].find(
      (m) => lunarMonthLength(m, 2026) === 29,
    )!;
    expect(lunarToSolar({ day: 30, month: short, year: 2026, leap: false })).toBeNull();
    expect(lunarToSolar({ day: 30, month: short, year: 2026, leap: false }, { clamp: true })).toBe(
      lunarToSolar({ day: 29, month: short, year: 2026, leap: false }),
    );
  });

  it('khứ hồi dương → âm → dương cho mọi ngày 2024–2030', () => {
    let date = '2024-01-01';
    while (date < '2031-01-01') {
      expect(lunarToSolar(solarToLunar(date))).toBe(date);
      date = addWallDays(date, 1);
    }
  });

  it('ngày dương kế tiếp của một ngày âm', () => {
    expect(nextSolarOfLunar(10, 3, '2026-12-17')).toBe(
      lunarToSolar({ day: 10, month: 3, year: 2027, leap: false }),
    );
    expect(nextSolarOfLunar(9, 11, '2026-12-17')).toBe('2026-12-17');
  });

  it('Can Chi và cách đọc', () => {
    expect(canChiOfYear(2024)).toBe('Giáp Thìn');
    expect(canChiOfYear(2026)).toBe('Bính Ngọ');
    expect(canChiOfDay('2024-02-10')).toBe('Giáp Thìn');
    expect(formatLunarLong({ day: 15, month: 8, year: 2026, leap: false })).toBe(
      'Rằm tháng Tám năm Bính Ngọ',
    );
    expect(formatLunarLong({ day: 1, month: 1, year: 2027, leap: false })).toBe(
      'Mùng 1 tháng Giêng năm Đinh Mùi',
    );
  });
});

describe('ngày lễ', () => {
  it('dương lịch và âm lịch', () => {
    expect(holidaysOn('2026-09-02').map((h) => h.name)).toEqual(['Quốc khánh']);
    expect(holidaysOn('2026-02-17')).toEqual([{ name: 'Mùng 1 Tết', kind: 'lunar', dayOff: true }]);
    expect(holidaysOn('2026-02-16').map((h) => h.name)).toEqual(['Giao thừa']);
    expect(holidaysOn('2026-09-25').map((h) => h.name)).toEqual(['Tết Trung thu']);
    expect(holidaysOn('2026-12-18')).toEqual([]);
  });
});
