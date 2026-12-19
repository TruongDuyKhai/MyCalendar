import { describe, expect, it } from 'vitest';
import { QUICK_ERROR_NO_TIME, QUICK_ERROR_NO_TITLE } from '@mc/shared';
import { AppError } from '../../lib/errors';
import { createTestContext } from '../../test/helpers';
import { QUICK_WARNING_REMIND_PASSED } from './quick.service';

const at = (wall: string) => Date.parse(`${wall}:00+07:00`);

function setup(startWall = '2026-12-17T10:00') {
  const clock = { now: at(startWall) };
  const { ctx } = createTestContext({ now: () => new Date(clock.now) });
  return { ctx, svc: ctx.services.quick, setNow: (wall: string) => (clock.now = at(wall)) };
}

function errorOf(fn: () => unknown): AppError {
  try {
    fn();
  } catch (e) {
    if (e instanceof AppError) return e;
    throw e;
  }
  throw new Error('Không ném lỗi');
}

describe('quick.service', () => {
  it('tạo sự kiện: thời lượng và nhắc mặc định', () => {
    const { svc } = setup();
    const r = svc.create({ text: 'mai 9h họp nhóm ở phòng 301' }, 'web');
    expect(r.kind).toBe('event');
    if (r.kind !== 'event') return;
    expect(r.event).toMatchObject({
      title: 'Họp nhóm',
      location: 'phòng 301',
      allDay: false,
      start: '2026-12-18T09:00',
      end: '2026-12-18T10:00',
      reminders: [15],
    });
  });

  it('tạo sự kiện lặp âm lịch cả ngày', () => {
    const { svc } = setup();
    const r = svc.create({ text: 'giỗ ông 10/3 âm hằng năm' }, 'discord');
    expect(r).toMatchObject({
      kind: 'event',
      event: {
        title: 'Giỗ ông',
        allDay: true,
        start: '2027-04-16',
        recurrence: { freq: 'yearly', calendar: 'lunar' },
        reminders: [0],
      },
    });
  });

  it('tạo việc: nhắc đúng giờ, hoặc 08:00 khi remindDateOnly', () => {
    const { svc } = setup();
    expect(svc.create({ text: '30 phút nữa gọi mẹ' }, 'web')).toMatchObject({
      kind: 'task',
      task: { title: 'Gọi mẹ', due: '2026-12-17T10:30', remindAt: '2026-12-17T10:30' },
    });
    expect(svc.create({ text: 'nộp báo cáo 25/12' }, 'web')).toMatchObject({
      task: { due: '2026-12-25', remindAt: null },
    });
    expect(
      svc.create({ text: 'nộp báo cáo 25/12' }, 'discord', { remindDateOnly: true }),
    ).toMatchObject({ task: { due: '2026-12-25', remindAt: '2026-12-25T08:00' } });
  });

  it('ép loại', () => {
    const { svc } = setup();
    expect(svc.create({ text: 'mai 9h họp', kind: 'task' }, 'web')).toMatchObject({
      kind: 'task',
      task: { due: '2026-12-18T09:00' },
    });
    expect(svc.create({ text: 'mua sữa 25/12', kind: 'event' }, 'web')).toMatchObject({
      kind: 'event',
      event: { allDay: true, start: '2026-12-25' },
    });
  });

  it('giờ nhắc đã qua → cảnh báo', () => {
    const { svc } = setup();
    const r = svc.create({ text: 'hôm nay mua sữa' }, 'discord', { remindDateOnly: true });
    expect(r.parse.warnings).toContain(QUICK_WARNING_REMIND_PASSED);
    if (r.kind === 'task') expect(r.task.reminded).toBe(true);
  });

  it('lỗi: rỗng, thiếu tiêu đề, sự kiện thiếu thời gian', () => {
    const { svc } = setup();
    expect(errorOf(() => svc.create({ text: '  ' }, 'web')).status).toBe(400);
    expect(errorOf(() => svc.create({ text: 'mai 9h' }, 'web')).message).toBe(QUICK_ERROR_NO_TITLE);
    expect(errorOf(() => svc.create({ text: 'lịch: gặp khách' }, 'web')).message).toBe(
      QUICK_ERROR_NO_TIME,
    );
    expect(errorOf(() => svc.create({ text: 'x'.repeat(301) }, 'web')).status).toBe(400);
  });

  it('chuyển ghi chú: "bây giờ" là lúc ghi chú được tạo, ghi chú bị xoá', () => {
    const { ctx, svc, setNow } = setup('2026-12-17T21:00');
    const note = ctx.services.notes.quickCapture('mai 9h khám răng', 'discord');
    setNow('2026-12-18T07:00'); // bấm nút sáng hôm sau
    const r = svc.createFromNote(note.id);
    expect(r).toMatchObject({ kind: 'event', event: { start: '2026-12-18T09:00' } });
    expect(errorOf(() => ctx.services.notes.get(note.id)).status).toBe(404);
  });

  it('chuyển ghi chú lỗi → giữ nguyên ghi chú', () => {
    const { ctx, svc } = setup();
    const note = ctx.services.notes.quickCapture('lịch: chưa có giờ', 'discord');
    expect(errorOf(() => svc.createFromNote(note.id)).message).toBe(QUICK_ERROR_NO_TIME);
    expect(ctx.services.notes.get(note.id).body).toBe('lịch: chưa có giờ');
  });

  it('hoàn tác', () => {
    const { ctx, svc } = setup();
    const e = svc.create({ text: 'mai 9h họp' }, 'web');
    const t = svc.create({ text: 'mua sữa' }, 'web');
    if (e.kind !== 'event' || t.kind !== 'task') throw new Error('sai loại');
    svc.undo('event', e.event.id);
    svc.undo('task', t.task.id);
    expect(errorOf(() => ctx.services.events.get(e.event.id)).status).toBe(404);
    expect(errorOf(() => ctx.services.tasks.get(t.task.id)).status).toBe(404);
  });
});
