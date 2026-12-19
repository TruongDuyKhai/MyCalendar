import type { EventPayload } from '@mc/shared';
import { describe, expect, it } from 'vitest';
import { createTestContext } from '../../test/helpers';

// "Bây giờ" = 08:00 ngày 17/12/2026 giờ Việt Nam
const NOW = Date.parse('2026-12-17T08:00:00+07:00');
const setup = () => createTestContext({ now: () => new Date(NOW) }).ctx.services.events;

describe('events.service', () => {
  it('tạo sự kiện có giờ: mặc định 60 phút, nhắc 15 phút, quy đổi UTC', () => {
    const svc = setup();
    const e = svc.create({ title: '  Họp nhóm ', allDay: false, start: '2026-12-17T10:00' }, 'web');
    expect(e).toMatchObject({
      title: 'Họp nhóm',
      allDay: false,
      start: '2026-12-17T10:00',
      end: '2026-12-17T11:00',
      startAt: '2026-12-17T03:00:00.000Z',
      endAt: '2026-12-17T04:00:00.000Z',
      reminders: [15],
      source: 'web',
      description: null,
      color: null,
    });
  });

  it('tạo sự kiện cả ngày nhiều ngày: end là ngày cuối (có tính)', () => {
    const svc = setup();
    const e = svc.create(
      {
        title: 'Du lịch',
        allDay: true,
        start: '2026-12-24',
        end: '2026-12-26',
        reminders: [1440, 0, 1440],
      },
      'discord',
    );
    expect(e).toMatchObject({
      start: '2026-12-24',
      end: '2026-12-26',
      startAt: '2026-12-23T17:00:00.000Z',
      endAt: '2026-12-26T17:00:00.000Z',
      reminders: [0, 1440],
    });
  });

  const invalid: [string, EventPayload][] = [
    [
      'giờ kết thúc trước giờ bắt đầu',
      { title: 'x', allDay: false, start: '2026-12-17T10:00', end: '2026-12-17T09:00' },
    ],
    ['ngày không tồn tại', { title: 'x', allDay: false, start: '2026-02-30T10:00' }],
    ['tiêu đề trống', { title: '   ', allDay: false, start: '2026-12-17T10:00' }],
    ['sai định dạng cho cả ngày', { title: 'x', allDay: true, start: '2026-12-17T10:00' }],
    [
      'quá nhiều mốc nhắc',
      { title: 'x', allDay: false, start: '2026-12-17T10:00', reminders: [1, 2, 3, 4, 5, 6] },
    ],
    [
      'ngày cuối trước ngày đầu',
      { title: 'x', allDay: true, start: '2026-12-20', end: '2026-12-19' },
    ],
  ];
  it.each(invalid)('từ chối: %s', (_name, payload) => {
    expect(() => setup().create(payload, 'web')).toThrowError(
      expect.objectContaining({ code: 'VALIDATION_ERROR' }),
    );
  });

  it('list trả sự kiện giao với khoảng ngày; listDays đặt sự kiện nhiều ngày vào mọi ngày', () => {
    const svc = setup();
    const a = svc.create(
      { title: 'A', allDay: false, start: '2026-12-17T23:00', end: '2026-12-18T01:00' },
      'web',
    );
    const b = svc.create(
      { title: 'B', allDay: true, start: '2026-12-18', end: '2026-12-19' },
      'web',
    );
    svc.create({ title: 'C', allDay: false, start: '2026-12-25T09:00' }, 'web');

    expect(svc.list('2026-12-18', '2026-12-18').map((e) => e.id)).toEqual(
      [a.id, b.id].sort((x, y) => x - y),
    );
    const days = svc.listDays('2026-12-17', 3);
    expect(days.map((d) => [d.date, d.events.map((e) => e.title)])).toEqual([
      ['2026-12-17', ['A']],
      ['2026-12-18', ['A', 'B'].sort()],
      ['2026-12-19', ['B']],
    ]);
  });

  it('upcoming: bỏ sự kiện đã kết thúc và ngoài số ngày', () => {
    const svc = setup();
    svc.create(
      { title: 'Đã xong', allDay: false, start: '2026-12-17T06:00', end: '2026-12-17T07:00' },
      'web',
    );
    svc.create(
      { title: 'Đang diễn ra', allDay: false, start: '2026-12-17T07:30', end: '2026-12-17T09:00' },
      'web',
    );
    svc.create({ title: 'Tuần sau', allDay: false, start: '2026-12-23T09:00' }, 'web');
    svc.create({ title: 'Xa', allDay: false, start: '2026-12-30T09:00' }, 'web');
    expect(svc.upcoming(7).map((e) => e.title)).toEqual(['Đang diễn ra', 'Tuần sau']);
  });

  it('update thay toàn bộ nội dung; remove xoá hẳn', () => {
    const svc = setup();
    const e = svc.create(
      { title: 'Cũ', allDay: false, start: '2026-12-17T10:00', location: 'A' },
      'web',
    );
    const u = svc.update(e.id, { title: 'Mới', allDay: true, start: '2026-12-20', reminders: [] });
    expect(u).toMatchObject({
      id: e.id,
      title: 'Mới',
      allDay: true,
      location: null,
      reminders: [],
      source: 'web',
    });
    svc.remove(e.id);
    expect(() => svc.get(e.id)).toThrowError(expect.objectContaining({ status: 404 }));
  });

  it('khoảng truy vấn quá dài hoặc ngược thì báo lỗi', () => {
    const svc = setup();
    expect(() => svc.list('2026-01-01', '2027-12-31')).toThrowError(
      expect.objectContaining({ status: 400 }),
    );
    expect(() => svc.list('2026-12-20', '2026-12-10')).toThrowError(
      expect.objectContaining({ status: 400 }),
    );
  });
});
