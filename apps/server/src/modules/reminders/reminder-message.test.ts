import { describe, expect, it } from 'vitest';
import { buildReminderText } from './reminder-message';

const TZ = 'Asia/Ho_Chi_Minh';
const MIN = 60_000;
const start = Date.parse('2026-12-17T10:00:00+07:00');

const timed = {
  title: 'Họp nhóm',
  location: 'Phòng 301',
  description: null,
  allDay: false,
  startAt: start,
  endAt: start + 60 * MIN,
  timezone: TZ,
};

describe('buildReminderText', () => {
  it('nhắc đúng giờ: tiêu đề, khung giờ, thời gian còn lại, địa điểm', () => {
    const text = buildReminderText({
      ...timed,
      kind: 'due',
      fireAt: start - 15 * MIN,
      now: start - 15 * MIN,
    });
    expect(text).toContain('⏰ **Họp nhóm**');
    expect(text).toContain('10:00 – 11:00 · Thứ Năm, 17/12');
    expect(text).toContain('Bắt đầu sau 15 phút');
    expect(text).toContain('📍 Phòng 301');
    expect(text).not.toContain('Gửi bù');
  });

  it('gửi trễ thì ghi chú gửi bù', () => {
    const text = buildReminderText({
      ...timed,
      kind: 'due',
      fireAt: start - 15 * MIN,
      now: start + 60 * MIN,
    });
    expect(text).toContain('Gửi bù: trễ 1 giờ 15 phút');
    expect(text).toContain('Đã kết thúc');
  });

  it('nhắc lại sau khi hoãn', () => {
    const text = buildReminderText({
      ...timed,
      kind: 'snoozed',
      fireAt: start - 5 * MIN,
      now: start + 5 * MIN,
    });
    expect(text).toContain('🔁 **Nhắc lại: Họp nhóm**');
    expect(text).toContain('Đang diễn ra');
  });

  it('sự kiện cả ngày', () => {
    const day = Date.parse('2026-12-18T00:00:00+07:00');
    const text = buildReminderText({
      ...timed,
      allDay: true,
      startAt: day,
      endAt: day + 2 * 24 * 60 * MIN,
      kind: 'due',
      fireAt: day - 16 * 60 * MIN,
      now: day - 16 * 60 * MIN,
    });
    expect(text).toContain('Cả ngày · Thứ Sáu, 18/12 → Thứ Bảy, 19/12');
    expect(text).toContain('Ngày mai');
  });
});
