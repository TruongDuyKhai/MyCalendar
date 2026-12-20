import type { EventDto } from '@mc/shared';
import { describe, expect, it } from 'vitest';
import {
  recurrenceChanged,
  toSeriesPayload,
  changeStart,
  draftForNextHour,
  draftFromEvent,
  draftFromRange,
  draftToPayload,
  movedEventPayload,
  toggleAllDay,
  toggleReminder,
} from './eventDraft';

const utc = (y: number, mo: number, d: number, h = 0, mi = 0) =>
  new Date(Date.UTC(y, mo - 1, d, h, mi));

const timedEvent: EventDto = {
  id: 7,
  title: 'Họp',
  description: 'Chuẩn bị slide',
  location: 'Phòng 301',
  color: 'sky',
  allDay: false,
  start: '2026-12-17T10:00',
  end: '2026-12-17T11:30',
  startAt: '2026-12-17T03:00:00.000Z',
  endAt: '2026-12-17T04:30:00.000Z',
  reminders: [10, 60],
  recurrence: null,
  exdates: [],
  countdown: false,
  occurrenceDate: null,
  series: null,
  source: 'web',
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

describe('eventDraft', () => {
  it('sự kiện → bản nháp → payload giữ nguyên nội dung', () => {
    const payload = draftToPayload(draftFromEvent(timedEvent));
    expect(payload).toEqual({
      title: 'Họp',
      description: 'Chuẩn bị slide',
      location: 'Phòng 301',
      color: 'sky',
      reminders: [10, 60],
      recurrence: null,
      countdown: false,
      allDay: false,
      start: '2026-12-17T10:00',
      end: '2026-12-17T11:30',
    });
    // Bật đếm ngược trong form → payload mang theo.
    const on = draftToPayload({ ...draftFromEvent(timedEvent), countdown: true });
    expect(on).toMatchObject({ countdown: true });
  });

  it('báo lỗi khi thiếu tiêu đề hoặc giờ kết thúc không hợp lệ', () => {
    const d = draftFromRange('2026-12-17T10:00', '2026-12-17T11:00', false);
    expect(draftToPayload(d)).toBe('Nhập tiêu đề sự kiện');
    expect(draftToPayload({ ...d, title: 'x', endTime: '09:00' })).toBe(
      'Giờ kết thúc phải sau giờ bắt đầu',
    );
    expect(draftToPayload({ ...d, title: 'x', startDate: '' })).toBe('Chọn đầy đủ ngày và giờ');
    const allDay = draftFromRange('2026-12-20', '2026-12-19', true);
    expect(draftToPayload({ ...allDay, title: 'x' })).toBe(
      'Ngày kết thúc không được trước ngày bắt đầu',
    );
  });

  it('chuỗi trống ở địa điểm/ghi chú gửi lên là null', () => {
    const d = { ...draftFromRange('2026-12-17', '2026-12-17', true), title: ' A ', location: '  ' };
    expect(draftToPayload(d)).toMatchObject({ title: 'A', location: null, description: null });
  });

  it('đổi giờ bắt đầu giữ nguyên thời lượng / số ngày', () => {
    const d = draftFromEvent(timedEvent);
    expect(changeStart(d, '2026-12-17', '23:00')).toMatchObject({
      endDate: '2026-12-18',
      endTime: '00:30',
    });
    const allDay = draftFromRange('2026-12-20', '2026-12-22', true);
    expect(changeStart(allDay, '2026-12-30', allDay.startTime).endDate).toBe('2027-01-01');
  });

  it('bật/tắt cả ngày: mốc nhắc về mặc định của loại mới', () => {
    const d = draftFromEvent(timedEvent);
    const allDay = toggleAllDay(d, true);
    expect(allDay.reminders).toEqual([0]);
    expect(toggleAllDay(allDay, false).reminders).toEqual([15]);
  });

  it('toggleReminder: sắp tăng dần, tối đa 5', () => {
    expect(toggleReminder([15], 5)).toEqual([5, 15]);
    expect(toggleReminder([5, 15], 15)).toEqual([5]);
    expect(toggleReminder([1, 2, 3, 4, 5], 6)).toEqual([1, 2, 3, 4, 5]);
  });

  it('sự kiện mới: giờ chẵn kế tiếp, kéo dài 60 phút', () => {
    expect(draftForNextHour('2026-12-17T23:40:12')).toMatchObject({
      startDate: '2026-12-18',
      startTime: '00:00',
      endDate: '2026-12-18',
      endTime: '01:00',
      reminders: [15],
    });
  });

  it('kéo thả sự kiện có giờ', () => {
    expect(
      movedEventPayload(timedEvent, false, utc(2026, 12, 18, 14), utc(2026, 12, 18, 15, 30)),
    ).toMatchObject({
      allDay: false,
      start: '2026-12-18T14:00',
      end: '2026-12-18T15:30',
      reminders: [10, 60],
    });
  });

  it('kéo sự kiện có giờ sang hàng cả ngày: end null, bỏ mốc nhắc cũ', () => {
    const p = movedEventPayload(timedEvent, true, utc(2026, 12, 19), null);
    expect(p).toMatchObject({ allDay: true, start: '2026-12-19', end: '2026-12-19' });
    expect(p).not.toHaveProperty('reminders');
  });

  it('kéo giãn sự kiện cả ngày: end của FullCalendar không tính', () => {
    const allDayEvent = {
      ...timedEvent,
      allDay: true,
      start: '2026-12-19',
      end: '2026-12-19',
      reminders: [0],
    };
    expect(
      movedEventPayload(allDayEvent, true, utc(2026, 12, 19), utc(2026, 12, 22)),
    ).toMatchObject({
      start: '2026-12-19',
      end: '2026-12-21',
      reminders: [0],
    });
  });

  it('kéo sự kiện cả ngày vào khung giờ: mặc định 60 phút', () => {
    const allDayEvent = { ...timedEvent, allDay: true, start: '2026-12-19', end: '2026-12-19' };
    expect(movedEventPayload(allDayEvent, false, utc(2026, 12, 19, 9), null)).toMatchObject({
      allDay: false,
      start: '2026-12-19T09:00',
      end: '2026-12-19T10:00',
    });
  });
});

describe('sự kiện lặp', () => {
  // Lần diễn ra ngày 24/12 của chuỗi hằng tuần bắt đầu 17/12
  const occurrence: EventDto = {
    ...timedEvent,
    start: '2026-12-24T10:00',
    end: '2026-12-24T11:30',
    recurrence: { freq: 'weekly', interval: 1 },
    occurrenceDate: '2026-12-24',
    series: { start: '2026-12-17T10:00', end: '2026-12-17T11:30' },
  };

  it('payload luôn mang quy tắc lặp của bản nháp', () => {
    const payload = draftToPayload(draftFromEvent(occurrence));
    expect(payload).toMatchObject({
      start: '2026-12-24T10:00',
      recurrence: { freq: 'weekly', interval: 1 },
    });
    const bad = draftToPayload({
      ...draftFromEvent(occurrence),
      recurrence: { freq: 'daily', interval: 1, until: '2026-12-01' },
    });
    expect(bad).toBe('Ngày kết thúc lặp phải từ ngày bắt đầu trở đi');
  });

  it('sửa "tất cả" từ một lần: dời về đầu chuỗi, giữ giờ mới', () => {
    const payload = draftToPayload(draftFromEvent(occurrence));
    if (typeof payload === 'string') throw new Error(payload);
    const moved = toSeriesPayload(occurrence, {
      ...payload,
      start: '2026-12-25T14:00',
      end: '2026-12-25T15:00',
    });
    expect(moved).toMatchObject({ start: '2026-12-18T14:00', end: '2026-12-18T15:00' });
    // Sự kiện thường / lần đầu chuỗi: giữ nguyên
    expect(toSeriesPayload(timedEvent, payload)).toBe(payload);
  });

  it('cả ngày: dời theo ngày', () => {
    const allDay: EventDto = {
      ...occurrence,
      allDay: true,
      start: '2027-02-06',
      end: '2027-02-08',
      occurrenceDate: '2027-02-06',
      series: { start: '2026-02-17', end: '2026-02-19' },
      recurrence: { freq: 'yearly', interval: 1, calendar: 'lunar' },
    };
    expect(
      toSeriesPayload(allDay, {
        title: 'Tết',
        allDay: true,
        start: '2027-02-06',
        end: '2027-02-09',
      }),
    ).toMatchObject({ start: '2026-02-17', end: '2026-02-20' });
  });

  it('so sánh quy tắc', () => {
    expect(recurrenceChanged(null, null)).toBe(false);
    expect(recurrenceChanged({ freq: 'daily', interval: 1 }, { freq: 'daily', interval: 1 })).toBe(
      false,
    );
    expect(recurrenceChanged({ freq: 'daily', interval: 1 }, null)).toBe(true);
  });
});
