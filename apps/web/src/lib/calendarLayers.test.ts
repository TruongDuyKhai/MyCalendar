import type { EventDto, TaskDto } from '@mc/shared';
import { describe, expect, it } from 'vitest';
import { eventInput, eventKey, holidayInputs, lunarDayLabel, taskInputs } from './calendarLayers';

const event: EventDto = {
  id: 3,
  title: 'Chạy bộ',
  description: null,
  location: null,
  color: null,
  allDay: false,
  start: '2026-12-21T06:00',
  end: '2026-12-21T07:00',
  startAt: '2026-12-20T23:00:00.000Z',
  endAt: '2026-12-21T00:00:00.000Z',
  reminders: [15],
  recurrence: { freq: 'weekly', interval: 1 },
  exdates: [],
  countdown: false,
  occurrenceDate: '2026-12-21',
  series: { start: '2026-12-14T06:00', end: '2026-12-14T07:00' },
  source: 'web',
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

const task = (over: Partial<TaskDto>): TaskDto => ({
  id: 1,
  title: 'Nộp báo cáo',
  description: null,
  priority: 'normal',
  due: null,
  remindAt: null,
  reminded: false,
  recurrence: null,
  done: false,
  completedAt: null,
  source: 'web',
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  ...over,
});

describe('calendarLayers', () => {
  it('sự kiện lặp: khoá theo lần diễn ra, không kéo thả', () => {
    expect(eventKey(event)).toBe('3:2026-12-21');
    expect(eventInput(event)).toMatchObject({
      id: '3:2026-12-21',
      title: '↻ Chạy bộ',
      editable: false,
    });
    const single = { ...event, recurrence: null, occurrenceDate: null, series: null };
    expect(eventInput(single)).toMatchObject({ id: '3', title: 'Chạy bộ', editable: true });
  });

  it('nhãn âm lịch trong ô ngày', () => {
    expect(lunarDayLabel('2026-12-17')).toEqual({ text: '9', highlight: false });
    expect(lunarDayLabel('2026-12-23')).toEqual({ text: '15', highlight: true }); // rằm
    expect(lunarDayLabel('2027-02-06')).toEqual({ text: '1/1', highlight: true }); // Tết Đinh Mùi
  });

  it('ngày lễ trong khoảng', () => {
    const titles = holidayInputs('2026-12-20', '2026-12-26').map((h) => [h.start, h.title]);
    expect(titles).toContainEqual(['2026-12-25', '🎉 Giáng sinh']);
    expect(holidayInputs('2026-09-02', '2026-09-02')[0]).toMatchObject({
      title: '🎌 Quốc khánh',
      allDay: true,
    });
  });

  it('việc có hạn trong khoảng, bỏ việc đã xong / không hạn', () => {
    const inputs = taskInputs(
      [
        task({ id: 1, due: '2026-12-18' }),
        task({ id: 2, due: '2026-12-18T09:30', priority: 'high' }),
        task({ id: 6, due: '2026-12-19T23:45' }),
        task({ id: 3, due: '2027-01-05' }),
        task({ id: 4, due: '2026-12-19', done: true }),
        task({ id: 5 }),
      ],
      '2026-12-14',
      '2026-12-20',
    );
    expect(inputs.map((i) => [i.id, i.allDay, i.end])).toEqual([
      ['t:1', true, undefined],
      ['t:2', false, '2026-12-18T10:00'],
      ['t:6', false, '2026-12-19T23:59'], // không tràn sang ngày hôm sau
    ]);
    expect(inputs[1]).toMatchObject({ borderColor: '#f87171', extendedProps: { taskId: 2 } });
  });
});
