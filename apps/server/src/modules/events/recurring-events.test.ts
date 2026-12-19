import type { EventPayload } from '@mc/shared';
import { lunarToSolar, solarToLunar } from '@mc/shared';
import { describe, expect, it } from 'vitest';
import type { Notifier, NotifyMessage } from '../../notifier/notifier';
import { createTestContext } from '../../test/helpers';

const at = (wall: string) => Date.parse(`${wall}:00+07:00`);

function setup(startWall = '2026-12-17T09:00') {
  const clock = { now: at(startWall) };
  const { ctx } = createTestContext({ now: () => new Date(clock.now) });
  const sent: NotifyMessage[] = [];
  const notifier: Notifier = {
    name: 'fake',
    isReady: () => true,
    sendToOwner: async (m) => void sent.push(m),
  };
  const svc = ctx.services.events;
  return {
    svc,
    sent,
    setNow: (wall: string) => (clock.now = at(wall)),
    create: (p: EventPayload) => svc.create(p, 'web'),
    dispatch: () => ctx.services.reminders.dispatchDue(notifier),
  };
}

const weeklyStandup: EventPayload = {
  title: 'Họp tuần',
  allDay: false,
  start: '2026-12-14T09:00',
  end: '2026-12-14T09:30',
  reminders: [10],
  recurrence: { freq: 'weekly', byWeekday: [1, 3] },
};

describe('sự kiện lặp', () => {
  it('bung các lần trong khoảng, giữ giờ và thời lượng', () => {
    const t = setup();
    const e = t.create(weeklyStandup);
    expect(e.recurrence).toEqual({ freq: 'weekly', interval: 1, byWeekday: [1, 3] });
    expect(e.series).toEqual({ start: '2026-12-14T09:00', end: '2026-12-14T09:30' });
    const list = t.svc.list('2026-12-15', '2026-12-28');
    expect(list.map((x) => [x.start, x.end, x.occurrenceDate])).toEqual([
      ['2026-12-16T09:00', '2026-12-16T09:30', '2026-12-16'],
      ['2026-12-21T09:00', '2026-12-21T09:30', '2026-12-21'],
      ['2026-12-23T09:00', '2026-12-23T09:30', '2026-12-23'],
      ['2026-12-28T09:00', '2026-12-28T09:30', '2026-12-28'],
    ]);
    expect(list.every((x) => x.id === e.id)).toBe(true);
    // listDays (/today, /week, bản tin) cũng thấy
    expect(t.svc.listDays('2026-12-21', 1)[0]!.events).toHaveLength(1);
  });

  it('sự kiện cả ngày nhiều ngày lặp hằng năm theo âm lịch', () => {
    const t = setup();
    const tet = lunarToSolar({ day: 1, month: 1, year: 2027, leap: false })!; // 2027-02-06
    t.create({
      title: 'Nghỉ Tết',
      allDay: true,
      start: tet,
      end: '2027-02-08',
      recurrence: { freq: 'yearly', calendar: 'lunar' },
    });
    const list = t.svc.list('2028-01-01', '2028-12-31');
    expect(list).toHaveLength(1);
    expect(solarToLunar(list[0]!.start)).toMatchObject({ day: 1, month: 1, year: 2028 });
    expect(list[0]!.end).toBe(lunarToSolar({ day: 3, month: 1, year: 2028, leap: false }));
  });

  it('sửa / xoá một lần, từ một lần trở đi, cả chuỗi', () => {
    const t = setup();
    const e = t.create(weeklyStandup);
    // Xoá riêng 16/12
    t.svc.removeOccurrence(e.id, '2026-12-16', 'this');
    // Dời riêng 21/12 sang 10:00
    const moved = t.svc.updateOccurrence(e.id, '2026-12-21', 'this', {
      ...weeklyStandup,
      start: '2026-12-21T10:00',
      end: '2026-12-21T10:30',
    });
    expect(moved.recurrence).toBeNull();
    expect(t.svc.get(e.id).exdates).toEqual(['2026-12-16', '2026-12-21']);
    expect(t.svc.list('2026-12-15', '2026-12-23').map((x) => x.start)).toEqual([
      '2026-12-21T10:00',
      '2026-12-23T09:00',
    ]);
    // Từ 28/12 trở đi đổi sang 8:00 → chuỗi cũ kết thúc 27/12, chuỗi mới bắt đầu 28/12
    const next = t.svc.updateOccurrence(e.id, '2026-12-28', 'following', {
      ...weeklyStandup,
      start: '2026-12-28T08:00',
      end: '2026-12-28T08:30',
    });
    expect(t.svc.get(e.id).recurrence?.until).toBe('2026-12-27');
    expect(t.svc.list('2026-12-28', '2026-12-31').map((x) => [x.id, x.start])).toEqual([
      [next.id, '2026-12-28T08:00'],
      [next.id, '2026-12-30T08:00'],
    ]);
    // Ngày không phải một lần diễn ra → 404
    expect(() => t.svc.removeOccurrence(next.id, '2026-12-29', 'this')).toThrow(/không diễn ra/);
    // Xoá từ lần đầu tiên trở đi = xoá cả chuỗi
    t.svc.removeOccurrence(next.id, '2026-12-28', 'following');
    expect(() => t.svc.get(next.id)).toThrow(/Không tìm thấy/);
  });

  it('until trước ngày bắt đầu bị từ chối; lặp âm lịch hằng tuần bị từ chối', () => {
    const t = setup();
    expect(() =>
      t.create({ ...weeklyStandup, recurrence: { freq: 'daily', until: '2026-12-01' } }),
    ).toThrow();
    expect(() =>
      t.create({ ...weeklyStandup, recurrence: { freq: 'weekly', calendar: 'lunar' } }),
    ).toThrow();
  });

  it('nhắc từng lần của sự kiện lặp, mỗi lần đúng một tin', async () => {
    const t = setup('2026-12-17T08:00');
    const e = t.create({ ...weeklyStandup, recurrence: { freq: 'daily' } });
    t.setNow('2026-12-17T08:50');
    expect((await t.dispatch()).sent).toBe(1);
    expect((await t.dispatch()).sent).toBe(0);
    t.setNow('2026-12-18T08:50');
    expect((await t.dispatch()).sent).toBe(1);
    expect(t.sent.map((m) => m.text.split('\n')[0])).toEqual([
      '⏰ **Họp tuần**',
      '⏰ **Họp tuần**',
    ]);
    expect(t.sent[1]!.text).toContain('09:00');
    // Bỏ lần 19/12 → không nhắc
    t.svc.removeOccurrence(e.id, '2026-12-19', 'this');
    t.setNow('2026-12-19T08:50');
    expect((await t.dispatch()).sent).toBe(0);
  });
});
