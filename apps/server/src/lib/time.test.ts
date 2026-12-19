import { describe, expect, it } from 'vitest';
import {
  addDaysToWallDate,
  addMinutesToWallDateTime,
  formatDayVi,
  formatDurationVi,
  parseWallDate,
  parseWallDateTime,
  startOfWallDate,
  toWallDate,
  toWallDateTime,
} from './time';

const TZ = 'Asia/Ho_Chi_Minh';

describe('time', () => {
  it('quy đổi giờ địa phương ↔ UTC theo múi giờ', () => {
    const dt = parseWallDateTime('2026-12-17T09:30', TZ);
    expect(dt?.toUTC().toISO()).toBe('2026-12-17T02:30:00.000Z');
    expect(toWallDateTime(dt!.toMillis(), TZ)).toBe('2026-12-17T09:30');
    expect(toWallDate(Date.parse('2026-12-17T18:00:00Z'), TZ)).toBe('2026-12-18');
  });

  it('từ chối ngày/giờ không tồn tại', () => {
    expect(parseWallDateTime('2026-02-30T10:00', TZ)).toBeNull();
    expect(parseWallDateTime('2026-12-17T24:00', TZ)).toBeNull();
    expect(parseWallDate('2026-13-01', TZ)).toBeNull();
  });

  it('00:00 của một ngày theo giờ Việt Nam', () => {
    expect(new Date(startOfWallDate('2026-12-17', TZ)).toISOString()).toBe(
      '2026-12-16T17:00:00.000Z',
    );
  });

  it('cộng ngày / phút qua tháng, năm, nửa đêm', () => {
    expect(addDaysToWallDate('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDaysToWallDate('2026-03-01', -1)).toBe('2026-02-28');
    expect(addMinutesToWallDateTime('2026-12-31T23:30', 60, TZ)).toBe('2027-01-01T00:30');
  });

  it('định dạng tiếng Việt', () => {
    expect(formatDurationVi(15)).toBe('15 phút');
    expect(formatDurationVi(90)).toBe('1 giờ 30 phút');
    expect(formatDurationVi(1500)).toBe('1 ngày 1 giờ');
    const now = Date.parse('2026-12-17T00:00:00Z');
    expect(formatDayVi(Date.parse('2026-12-17T03:00:00Z'), TZ, now)).toBe('Thứ Năm, 17/12');
    expect(formatDayVi(Date.parse('2027-01-03T03:00:00Z'), TZ, now)).toBe('Chủ Nhật, 03/01/2027');
  });
});
