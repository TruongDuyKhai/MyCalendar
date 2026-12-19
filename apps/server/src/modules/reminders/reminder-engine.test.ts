import { describe, expect, it } from 'vitest';
import { computeDueReminders, deliveryKey, type ReminderSource } from './reminder-engine';

const MIN = 60_000;
const HOUR = 60 * MIN;
const T = Date.parse('2026-12-17T03:00:00Z'); // giờ bắt đầu sự kiện
const base: ReminderSource = {
  eventId: 1,
  anchorAt: T,
  occurrenceStart: T,
  updatedAt: T - 24 * HOUR,
  offsets: [15, 0],
};
const run = (now: number, sources = [base], delivered = new Set<string>()) =>
  computeDueReminders(sources, { now, catchupMs: 6 * HOUR, delivered });

describe('computeDueReminders', () => {
  it('chưa đến giờ thì không có gì', () => {
    expect(run(T - 16 * MIN)).toEqual([]);
  });

  it('đúng mốc thì đến hạn (fireAt = anchor − offset)', () => {
    expect(run(T - 15 * MIN)).toEqual([
      { eventId: 1, offsetMinutes: 15, occurrenceStart: T, fireAt: T - 15 * MIN },
    ]);
  });

  it('nhiều mốc cùng đến hạn được sắp theo fireAt', () => {
    expect(run(T).map((d) => d.offsetMinutes)).toEqual([15, 0]);
  });

  it('bỏ qua mốc đã có trong nhật ký gửi', () => {
    const delivered = new Set([deliveryKey(1, 15, T)]);
    expect(run(T, [base], delivered).map((d) => d.offsetMinutes)).toEqual([0]);
  });

  it('gửi bù trong cửa sổ catch-up, quá cửa sổ thì bỏ', () => {
    expect(run(T + 5 * HOUR).map((d) => d.offsetMinutes)).toEqual([15, 0]);
    expect(run(T + 6 * HOUR + 1)).toEqual([]);
  });

  it('không nhắc "hồi tố" mốc đã qua lúc lưu sự kiện', () => {
    const savedLate = { ...base, updatedAt: T - 10 * MIN };
    expect(run(T, [savedLate]).map((d) => d.offsetMinutes)).toEqual([0]);
  });

  it('offset trùng chỉ tính một lần', () => {
    expect(run(T, [{ ...base, offsets: [0, 0] }])).toHaveLength(1);
  });
});
