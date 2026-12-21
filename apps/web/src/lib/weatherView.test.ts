import type { WeatherDayDto } from '@mc/shared';
import { describe, expect, it } from 'vitest';
import {
  dayLabel,
  formatTemp,
  hourLabel,
  rainLabel,
  shortDate,
  tempBar,
  wallClock,
  weekRange,
} from './weatherView';

// 21/12/2026 là Thứ Hai.
const TODAY = '2026-12-21';

const day = (date: string, tempMin: number | null, tempMax: number | null): WeatherDayDto => ({
  date,
  weatherCode: 3,
  tempMin,
  tempMax,
  precipitationChance: 0,
  sunrise: null,
  sunset: null,
  uvIndexMax: null,
});

describe('weatherView', () => {
  it('định dạng nhiệt độ, giờ, ngày', () => {
    expect(formatTemp(14.4)).toBe('14°');
    expect(formatTemp(-0.4)).toBe('0°');
    expect(formatTemp(-2.6)).toBe('-3°');
    expect(formatTemp(null)).toBe('–');
    expect(shortDate('2026-12-22')).toBe('22/12');
    expect(wallClock('2026-12-21T06:28')).toBe('06:28');
    expect(wallClock(null)).toBeNull();
    expect(wallClock('')).toBeNull();
  });

  it('nhãn cột giờ: Bây giờ, giờ thường, nửa đêm hiện thứ', () => {
    expect(hourLabel('2026-12-21T18:00', 0)).toBe('Bây giờ');
    expect(hourLabel('2026-12-21T19:00', 1)).toBe('19h');
    expect(hourLabel('2026-12-22T00:00', 6)).toBe('T3');
    expect(hourLabel('2026-12-22T07:00', 13)).toBe('7h');
  });

  it('nhãn ngày: Hôm nay, Ngày mai, thứ', () => {
    expect(dayLabel('2026-12-21', TODAY)).toBe('Hôm nay');
    expect(dayLabel('2026-12-22', TODAY)).toBe('Ngày mai');
    expect(dayLabel('2026-12-23', TODAY)).toBe('T4');
    expect(dayLabel('2026-12-27', TODAY)).toBe('CN');
  });

  it('khả năng mưa chỉ hiện khi từ 10%', () => {
    expect(rainLabel(null)).toBeNull();
    expect(rainLabel(8)).toBeNull();
    expect(rainLabel(10)).toBe('10%');
    expect(rainLabel(67.6)).toBe('68%');
  });

  it('thanh nhiệt độ theo thang chung của tuần', () => {
    const days = [day(TODAY, 10, 20), day('2026-12-22', 15, 30), day('2026-12-23', null, null)];
    const range = weekRange(days);
    expect(range).toEqual({ lo: 10, hi: 30 });
    expect(tempBar(days[0]!, range)).toEqual({ left: 0, width: 50 });
    expect(tempBar(days[1]!, range)).toEqual({ left: 25, width: 75 });
    expect(tempBar(days[2]!, range)).toBeNull();
    // Dao động rất ít vẫn có vạch tối thiểu; nằm ở mép phải không tràn ra ngoài
    expect(tempBar(day(TODAY, 30, 30), range)).toEqual({ left: 96, width: 4 });
    // Cả tuần cùng một nhiệt độ
    expect(tempBar(day(TODAY, 20, 20), { lo: 20, hi: 20 })).toEqual({ left: 0, width: 100 });
    expect(weekRange([day(TODAY, null, null)])).toBeNull();
  });
});
