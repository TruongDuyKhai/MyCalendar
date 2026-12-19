import { describe, expect, it } from 'vitest';
import { normalizeVi, parseVnDate, parseVnDateWithLunar, parseVnTime } from './vn-datetime';

// 17/12/2026 là Thứ Năm
const TODAY = '2026-12-17';

describe('parseVnDate', () => {
  it.each([
    ['hôm nay', '2026-12-17'],
    ['Mai', '2026-12-18'],
    ['mốt', '2026-12-19'],
    ['ngày kia', '2026-12-19'],
    ['hôm qua', '2026-12-16'],
    ['thứ 6', '2026-12-18'],
    ['T5', '2026-12-17'],
    ['thứ hai', '2026-12-21'],
    ['tới thứ 7', '2026-12-19'],
    ['chủ nhật', '2026-12-20'],
    ['CN', '2026-12-20'],
    ['25/12', '2026-12-25'],
    ['ngày 25/12', '2026-12-25'],
    ['25-12', '2026-12-25'],
    ['17/12', '2026-12-17'],
    ['16/12', '2027-12-16'],
    ['1/1', '2027-01-01'],
    ['25/12/2027', '2027-12-25'],
    ['25/12/27', '2027-12-25'],
    ['2026-12-25', '2026-12-25'],
  ])('"%s" → %s', (input, expected) => {
    expect(parseVnDate(input, TODAY)).toBe(expected);
  });

  it.each(['', 'abc', '30/2', '32/1', '29/2/2027', 'thứ 8'])('"%s" → null', (input) => {
    expect(parseVnDate(input, TODAY)).toBeNull();
  });
});

describe('parseVnTime', () => {
  it.each([
    ['9h', '09:00'],
    ['9h30', '09:30'],
    ['9h30p', '09:30'],
    ['09:30', '09:30'],
    ['21:00', '21:00'],
    ['9', '09:00'],
    ['9g15', '09:15'],
    ['9 giờ 30', '09:30'],
    ['3h chiều', '15:00'],
    ['8h tối', '20:00'],
    ['11h đêm', '23:00'],
    ['2h đêm', '02:00'],
    ['12h trưa', '12:00'],
    ['1h trưa', '13:00'],
    ['12h sáng', '00:00'],
    ['9:30 sáng', '09:30'],
    ['2pm', '14:00'],
  ])('"%s" → %s', (input, expected) => {
    expect(parseVnTime(input)).toBe(expected);
  });

  it.each(['', 'abc', '25h', '9h75', '15h chiều', '9h30 chiều tối'])('"%s" → null', (input) => {
    expect(parseVnTime(input)).toBeNull();
  });
});

describe('normalizeVi', () => {
  it('bỏ dấu, chữ thường, gộp khoảng trắng', () => {
    expect(normalizeVi('  Thứ   Sáu  ĐÊM ')).toBe('thu sau dem');
  });
});

describe('parseVnDateWithLunar', () => {
  it('ngày âm lịch', () => {
    // 17/12/2026 = 9/11 âm Bính Ngọ; rằm tháng 11 = 23/12/2026
    expect(parseVnDateWithLunar('15/11 âm', '2026-12-17')).toEqual({
      date: '2026-12-23',
      lunar: { day: 15, month: 11, year: 2026, leap: false },
    });
    expect(parseVnDateWithLunar('1/1 âm lịch', '2026-12-17')?.date).toBe('2027-02-06');
    expect(parseVnDateWithLunar('10/3/2027 âl', '2026-12-17')?.lunar).toMatchObject({
      day: 10,
      month: 3,
    });
    expect(parseVnDateWithLunar('mai', '2026-12-17')).toEqual({ date: '2026-12-18', lunar: null });
    expect(parseVnDateWithLunar('32/1 âm', '2026-12-17')).toBeNull();
  });

  it('cụm tự nhiên: rơi về bộ hiểu câu', () => {
    expect(parseVnDateWithLunar('thứ 6 tuần sau', TODAY)).toEqual({
      date: '2026-12-25',
      lunar: null,
    });
    expect(parseVnDateWithLunar('cuối tháng', TODAY)?.date).toBe('2026-12-31');
    expect(parseVnDateWithLunar('rằm tháng 8', TODAY)?.lunar).toMatchObject({ day: 15, month: 8 });
    expect(parseVnDateWithLunar('mùng 5 tháng giêng âm', TODAY)?.date).toBe('2027-02-10');
    expect(parseVnDateWithLunar('mai họp', TODAY)).toBeNull();
  });
});
