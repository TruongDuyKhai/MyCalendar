import { describe, expect, it } from 'vitest';
import { habitStreaks, scheduledDays } from './habit-streak';

const DAILY = [1, 2, 3, 4, 5, 6, 7];
// 14/12/2026 là Thứ Hai.
const streaks = (weekdays: number[], done: string[], today: string, startDate = '2026-12-01') =>
  habitStreaks({ weekdays, startDate, done: new Set(done), today });

describe('habitStreaks', () => {
  it('hằng ngày: đếm các ngày liên tiếp tới hôm nay', () => {
    expect(streaks(DAILY, ['2026-12-15', '2026-12-16', '2026-12-17'], '2026-12-17')).toEqual({
      current: 3,
      best: 3,
    });
  });

  it('hôm nay chưa làm: chưa coi là đứt chuỗi', () => {
    expect(streaks(DAILY, ['2026-12-15', '2026-12-16'], '2026-12-17').current).toBe(2);
  });

  it('bỏ một ngày có lịch: chuỗi về 0, giữ kỷ lục', () => {
    const r = streaks(
      DAILY,
      ['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-14', '2026-12-15'],
      '2026-12-15',
    );
    expect(r).toEqual({ current: 2, best: 3 });
  });

  it('ngày không có lịch thì bỏ qua; làm thêm vẫn được cộng', () => {
    // T2, T4, T6: 14, 16, 18/12. Thứ Ba 15/12 không có lịch.
    const mwf = [1, 3, 5];
    expect(streaks(mwf, ['2026-12-14', '2026-12-16', '2026-12-18'], '2026-12-19').current).toBe(3);
    expect(streaks(mwf, ['2026-12-14', '2026-12-15', '2026-12-16'], '2026-12-17').current).toBe(3);
    // Bỏ Thứ Tư 16/12 (có lịch) → đứt.
    expect(streaks(mwf, ['2026-12-14', '2026-12-18'], '2026-12-18').current).toBe(1);
  });

  it('không tính trước ngày bắt đầu theo dõi', () => {
    expect(streaks(DAILY, [], '2026-12-17', '2026-12-17')).toEqual({ current: 0, best: 0 });
    expect(streaks(DAILY, ['2026-12-17'], '2026-12-17', '2026-12-17').current).toBe(1);
  });
});

describe('scheduledDays', () => {
  it('đếm ngày có lịch trong khoảng (cả hai đầu)', () => {
    expect(scheduledDays(DAILY, '2026-12-14', '2026-12-20')).toBe(7);
    expect(scheduledDays([1, 3, 5], '2026-12-14', '2026-12-20')).toBe(3);
    expect(scheduledDays([6, 7], '2026-12-14', '2026-12-18')).toBe(0);
  });
});
