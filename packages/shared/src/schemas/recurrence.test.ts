import { describe, expect, it } from 'vitest';
import { lunarToSolar, solarToLunar } from '../lunar';
import {
  describeRecurrence,
  isOccurrenceDate,
  nextOccurrenceDate,
  occurrenceDates,
  recurrenceSchema,
  type Recurrence,
} from './recurrence';

const r = (input: unknown): Recurrence => recurrenceSchema.parse(input);

describe('recurrenceSchema', () => {
  it('chuẩn hoá', () => {
    expect(r({ freq: 'daily' })).toEqual({ freq: 'daily', interval: 1 });
    expect(r({ freq: 'weekly', byWeekday: [5, 1, 1] })).toEqual({
      freq: 'weekly',
      interval: 1,
      byWeekday: [1, 5],
    });
    // trường không hợp với tần suất bị bỏ; until thắng count
    expect(
      r({ freq: 'daily', byWeekday: [1], monthlyBy: 'weekday', until: '2027-01-01', count: 3 }),
    ).toEqual({
      freq: 'daily',
      interval: 1,
      until: '2027-01-01',
    });
    expect(recurrenceSchema.safeParse({ freq: 'weekly', calendar: 'lunar' }).success).toBe(false);
    expect(recurrenceSchema.safeParse({ freq: 'daily', interval: 0 }).success).toBe(false);
  });
});

describe('occurrenceDates', () => {
  it('hằng ngày, cách 2 ngày, có count', () => {
    expect(
      occurrenceDates(r({ freq: 'daily', interval: 2 }), '2026-12-30', '2026-12-30', '2027-01-05'),
    ).toEqual(['2026-12-30', '2027-01-01', '2027-01-03', '2027-01-05']);
    expect(
      occurrenceDates(r({ freq: 'daily', count: 3 }), '2026-12-01', '2026-12-02', '2026-12-31'),
    ).toEqual(['2026-12-02', '2026-12-03']);
  });

  it('hằng tuần nhiều thứ, bỏ ngày (exdates), until', () => {
    const rule = r({ freq: 'weekly', byWeekday: [1, 3], until: '2026-12-30' });
    // 2026-12-16 là Thứ Tư
    expect(occurrenceDates(rule, '2026-12-16', '2026-12-01', '2027-01-31', ['2026-12-21'])).toEqual(
      ['2026-12-16', '2026-12-23', '2026-12-28', '2026-12-30'],
    );
    // cách 2 tuần, mặc định thứ của ngày bắt đầu
    expect(
      occurrenceDates(r({ freq: 'weekly', interval: 2 }), '2026-12-17', '2026-12-17', '2027-01-31'),
    ).toEqual(['2026-12-17', '2026-12-31', '2027-01-14', '2027-01-28']);
  });

  it('hằng tháng theo ngày (ngày 31 → ngày cuối tháng) và theo thứ', () => {
    expect(
      occurrenceDates(r({ freq: 'monthly' }), '2027-01-31', '2027-01-01', '2027-04-30'),
    ).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
    // Thứ Sáu tuần thứ 3 (18/12/2026) → 15/1/2027, 19/2/2027
    expect(
      occurrenceDates(
        r({ freq: 'monthly', monthlyBy: 'weekday' }),
        '2026-12-18',
        '2026-12-01',
        '2027-02-28',
      ),
    ).toEqual(['2026-12-18', '2027-01-15', '2027-02-19']);
    // Thứ Năm cuối cùng (31/12/2026 là tuần thứ 5) → 28/1/2027, 25/2/2027
    expect(
      occurrenceDates(
        r({ freq: 'monthly', monthlyBy: 'weekday' }),
        '2026-12-31',
        '2026-12-01',
        '2027-02-28',
      ),
    ).toEqual(['2026-12-31', '2027-01-28', '2027-02-25']);
  });

  it('hằng năm (29/2 → 28/2)', () => {
    expect(
      occurrenceDates(r({ freq: 'yearly' }), '2028-02-29', '2028-01-01', '2032-12-31'),
    ).toEqual(['2028-02-29', '2029-02-28', '2030-02-28', '2031-02-28', '2032-02-29']);
  });

  it('âm lịch hằng năm: giỗ ngày 10/3 âm', () => {
    const start = lunarToSolar({ day: 10, month: 3, year: 2026, leap: false })!;
    const dates = occurrenceDates(
      r({ freq: 'yearly', calendar: 'lunar' }),
      start,
      '2026-01-01',
      '2030-12-31',
    );
    expect(dates).toHaveLength(5);
    for (const d of dates)
      expect(solarToLunar(d)).toMatchObject({ day: 10, month: 3, leap: false });
  });

  it('âm lịch hằng tháng: rằm, tính cả tháng nhuận', () => {
    // 2025 nhuận tháng 6 → từ rằm tháng 5 đến rằm tháng 8 có 4 lần
    const start = lunarToSolar({ day: 15, month: 5, year: 2025, leap: false })!;
    const end = lunarToSolar({ day: 15, month: 8, year: 2025, leap: false })!;
    const dates = occurrenceDates(r({ freq: 'monthly', calendar: 'lunar' }), start, start, end);
    expect(dates.map((d) => solarToLunar(d))).toEqual([
      { day: 15, month: 5, year: 2025, leap: false },
      { day: 15, month: 6, year: 2025, leap: false },
      { day: 15, month: 6, year: 2025, leap: true },
      { day: 15, month: 7, year: 2025, leap: false },
      { day: 15, month: 8, year: 2025, leap: false },
    ]);
  });

  it('ngày 30 âm lịch hằng tháng → ngày cuối tháng thiếu', () => {
    const start = lunarToSolar({ day: 30, month: 1, year: 2027, leap: false }, { clamp: true })!;
    const dates = occurrenceDates(
      r({ freq: 'monthly', calendar: 'lunar' }),
      start,
      start,
      '2027-12-31',
    );
    for (const d of dates) {
      const l = solarToLunar(d);
      expect(l.day === 30 || (l.day === 29 && solarToLunar(addOne(d)).day === 1)).toBe(true);
    }
  });
});

const addOne = (d: string) => {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + 1);
  return t.toISOString().slice(0, 10);
};

describe('lần kế tiếp và mô tả', () => {
  it('nextOccurrenceDate / isOccurrenceDate', () => {
    const rule = r({ freq: 'weekly', byWeekday: [1, 5] });
    expect(nextOccurrenceDate(rule, '2026-12-14', '2026-12-18')).toBe('2026-12-21');
    expect(nextOccurrenceDate(rule, '2026-12-14', '2026-12-17')).toBe('2026-12-18');
    expect(
      nextOccurrenceDate(r({ freq: 'daily', until: '2026-12-20' }), '2026-12-01', '2026-12-20'),
    ).toBeNull();
    expect(isOccurrenceDate(rule, '2026-12-14', '2026-12-25')).toBe(true);
    expect(isOccurrenceDate(rule, '2026-12-14', '2026-12-25', ['2026-12-25'])).toBe(false);
    expect(isOccurrenceDate(rule, '2026-12-14', '2026-12-24')).toBe(false);
  });

  it('describeRecurrence', () => {
    expect(describeRecurrence(r({ freq: 'daily' }), '2026-12-17')).toBe('Hằng ngày');
    expect(describeRecurrence(r({ freq: 'weekly', byWeekday: [1, 3] }), '2026-12-17')).toBe(
      'Hằng tuần vào Thứ Hai, Thứ Tư',
    );
    expect(
      describeRecurrence(r({ freq: 'monthly', interval: 2, until: '2027-06-30' }), '2026-12-17'),
    ).toBe('Mỗi 2 tháng vào ngày 17 · đến 30/6/2027');
    expect(describeRecurrence(r({ freq: 'monthly', monthlyBy: 'weekday' }), '2026-12-31')).toBe(
      'Hằng tháng vào Thứ Năm cuối cùng',
    );
    expect(
      describeRecurrence(r({ freq: 'yearly', calendar: 'lunar', count: 5 }), '2026-12-17'),
    ).toBe('Hằng năm theo âm lịch (ngày 9 tháng Mười Một) · 5 lần');
  });
});
