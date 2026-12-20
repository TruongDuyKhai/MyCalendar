import { formatDaysLeft } from '@mc/shared';
import { describe, expect, it } from 'vitest';
import { createTestContext } from '../../test/helpers';

// "Bây giờ" = 08:00 ngày 17/12/2026 giờ Việt Nam
const NOW = Date.parse('2026-12-17T08:00:00+07:00');

function setup() {
  const { ctx } = createTestContext({ now: () => new Date(NOW) });
  return ctx.services;
}

describe('đếm ngược sự kiện', () => {
  it('chỉ lấy sự kiện bật đếm ngược, chưa kết thúc, gần nhất trước', () => {
    const { events } = setup();
    events.create(
      { title: 'Sinh nhật', allDay: true, start: '2026-12-30', countdown: true },
      'web',
    );
    events.create({ title: 'Không đếm', allDay: true, start: '2026-12-20' }, 'web');
    events.create({ title: 'Đã qua', allDay: true, start: '2026-12-10', countdown: true }, 'web');
    events.create(
      { title: 'Họp', allDay: false, start: '2026-12-18T09:00', countdown: true },
      'web',
    );

    const list = events.countdowns();
    expect(list.map((c) => [c.event.title, c.daysLeft])).toEqual([
      ['Họp', 1],
      ['Sinh nhật', 13],
    ]);
    expect(list[0]?.event.countdown).toBe(true);
  });

  it('sự kiện đang diễn ra: còn 0 ngày (hôm nay)', () => {
    const { events } = setup();
    events.create(
      {
        title: 'Hội thảo',
        allDay: true,
        start: '2026-12-16',
        end: '2026-12-18',
        countdown: true,
      },
      'web',
    );
    expect(events.countdowns().map((c) => c.daysLeft)).toEqual([0]);
    expect(formatDaysLeft(0)).toBe('hôm nay');
  });

  it('lặp hằng năm theo âm lịch: lấy lần kế tiếp (Tết 2027 = 06/02/2027)', () => {
    const { events } = setup();
    events.create(
      {
        title: 'Tết Nguyên Đán',
        allDay: true,
        start: '2026-02-17',
        recurrence: { freq: 'yearly', calendar: 'lunar' },
        countdown: true,
      },
      'web',
    );
    const [tet] = events.countdowns();
    expect(tet?.event.start).toBe('2027-02-06');
    expect(tet?.event.occurrenceDate).toBe('2027-02-06');
    expect(tet?.daysLeft).toBe(51);
    expect(formatDaysLeft(51)).toBe('còn 51 ngày');
  });

  it('sửa không gửi countdown thì giữ nguyên; gửi false thì tắt', () => {
    const { events } = setup();
    const e = events.create(
      { title: 'Thi', allDay: true, start: '2026-12-25', countdown: true },
      'web',
    );
    expect(
      events.update(e.id, { title: 'Thi cuối kỳ', allDay: true, start: '2026-12-26' }),
    ).toMatchObject({ title: 'Thi cuối kỳ', countdown: true });
    expect(events.countdowns()).toHaveLength(1);

    events.update(e.id, {
      title: 'Thi cuối kỳ',
      allDay: true,
      start: '2026-12-26',
      countdown: false,
    });
    expect(events.countdowns()).toHaveLength(0);
  });

  it('sửa riêng một lần của chuỗi lặp: lần tách ra giữ cờ đếm ngược', () => {
    const { events } = setup();
    const e = events.create(
      {
        title: 'Học tiếng Anh',
        allDay: false,
        start: '2026-12-21T19:00',
        recurrence: { freq: 'weekly' },
        countdown: true,
      },
      'web',
    );
    const moved = events.updateOccurrence(e.id, '2026-12-28', 'this', {
      title: 'Học tiếng Anh (bù)',
      allDay: false,
      start: '2026-12-29T19:00',
    });
    expect(moved.countdown).toBe(true);
  });

  it('bản tin sáng có mục Đếm ngược, bỏ sự kiện của hôm nay', async () => {
    const s = setup();
    s.events.create(
      { title: 'Hôm nay', allDay: false, start: '2026-12-17T20:00', countdown: true },
      'web',
    );
    s.events.create({ title: 'Noel', allDay: true, start: '2026-12-25', countdown: true }, 'web');
    const m = await s.digest.build('morning');
    expect(m.text).toContain('⏳ **Đếm ngược**');
    expect(m.text).toContain('• **Noel** · còn 8 ngày (Thứ Sáu, 25/12)');
    expect(m.text).not.toMatch(/• \*\*Hôm nay\*\*/);
  });

  it('không có sự kiện đếm ngược: bản tin không có mục này', async () => {
    const s = setup();
    const m = await s.digest.build('morning');
    expect(m.text).not.toContain('Đếm ngược');
  });
});
