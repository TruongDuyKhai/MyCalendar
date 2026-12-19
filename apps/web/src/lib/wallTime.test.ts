import { describe, expect, it } from 'vitest';
import {
  addDays,
  addMinutes,
  dateToWallDate,
  dateToWallDateTime,
  diffDays,
  diffMinutes,
  formatWallDay,
  nowWall,
  parseWall,
  relativeDayLabel,
  todayWall,
} from './wallTime';

describe('wallTime', () => {
  it('Date (trường UTC) ↔ chuỗi wall', () => {
    const d = new Date(Date.UTC(2026, 11, 17, 9, 5));
    expect(dateToWallDate(d)).toBe('2026-12-17');
    expect(dateToWallDateTime(d)).toBe('2026-12-17T09:05');
    expect(parseWall('2026-12-17T09:05')?.getTime()).toBe(d.getTime());
  });

  it('parseWall từ chối giá trị không tồn tại / sai dạng', () => {
    expect(parseWall('2026-02-30')).toBeNull();
    expect(parseWall('2026-12-17T24:00')).toBeNull();
    expect(parseWall('2026-12-17 09:00')).toBeNull();
    expect(parseWall('')).toBeNull();
  });

  it('cộng / trừ qua tháng, năm, nửa đêm', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
    expect(addMinutes('2026-12-31T23:30', 45)).toBe('2027-01-01T00:15');
    expect(diffMinutes('2026-12-17T09:00', '2026-12-17T10:30')).toBe(90);
    expect(diffDays('2026-12-30', '2027-01-02')).toBe(3);
    expect(diffMinutes('x', '2026-12-17T10:30')).toBeNull();
  });

  it('nowWall/todayWall theo múi giờ, không phụ thuộc múi giờ máy', () => {
    const instant = new Date('2026-12-17T18:30:15Z');
    expect(nowWall('Asia/Ho_Chi_Minh', instant)).toBe('2026-12-18T01:30:15');
    expect(todayWall('Asia/Ho_Chi_Minh', instant)).toBe('2026-12-18');
    expect(nowWall('UTC', new Date('2026-12-17T00:00:00Z'))).toBe('2026-12-17T00:00:00');
  });

  it('định dạng ngày tiếng Việt', () => {
    expect(formatWallDay('2026-12-17', '2026-12-17')).toBe('Thứ Năm, 17/12');
    expect(formatWallDay('2027-01-03', '2026-12-17')).toBe('Chủ Nhật, 03/01/2027');
    expect(relativeDayLabel('2026-12-17', '2026-12-17')).toBe('Hôm nay');
    expect(relativeDayLabel('2026-12-18', '2026-12-17')).toBe('Ngày mai');
    expect(relativeDayLabel('2026-12-19', '2026-12-17')).toBeNull();
  });
});
