import { describe, expect, it } from 'vitest';
import type { EventPayload } from '@mc/shared';
import { createSilentLogger } from '../../lib/logger';
import type { Notifier, NotifyMessage } from '../../notifier/notifier';
import { createTestContext } from '../../test/helpers';
import { createRemindersService } from './reminders.service';

const MIN = 60_000;
const HOUR = 60 * MIN;
const at = (wall: string) => Date.parse(`${wall}:00+07:00`);

function fakeNotifier() {
  const sent: NotifyMessage[] = [];
  const state = { ready: true, failing: false };
  const notifier: Notifier = {
    name: 'fake',
    isReady: () => state.ready,
    async sendToOwner(m) {
      if (state.failing) throw new Error('Discord lỗi');
      sent.push(m);
    },
  };
  return { notifier, sent, state };
}

/** Môi trường test với đồng hồ điều khiển được. */
function setup(startWall = '2026-12-17T09:00') {
  const clock = { now: at(startWall) };
  const { ctx, database } = createTestContext({ now: () => new Date(clock.now) });
  const fake = fakeNotifier();
  const svc = ctx.services;
  return {
    clock,
    ctx,
    database,
    ...fake,
    setNow: (wall: string) => (clock.now = at(wall)),
    create: (payload: EventPayload) => svc.events.create(payload, 'web'),
    dispatch: () => svc.reminders.dispatchDue(fake.notifier),
    deliveryIdOf: (m: NotifyMessage) => Number(m.actions?.[0]?.id.split(':')[2]),
  };
}

describe('reminders.service', () => {
  it('gửi đúng giờ, đúng một lần (kể cả sau khi "khởi động lại")', async () => {
    const t = setup();
    t.create({ title: 'Họp', allDay: false, start: '2026-12-17T10:00', reminders: [15] });

    expect((await t.dispatch()).sent).toBe(0);
    t.setNow('2026-12-17T09:45');
    expect(await t.dispatch()).toMatchObject({ sent: 1, failed: 0 });
    expect(t.sent[0]?.text).toContain('**Họp**');
    expect(t.sent[0]?.actions).toHaveLength(3);

    expect((await t.dispatch()).sent).toBe(0);
    t.setNow('2026-12-17T09:46');
    expect((await t.dispatch()).sent).toBe(0);

    // Service mới trên cùng DB = server khởi động lại → không gửi lại
    const restarted = createRemindersService({
      db: t.database.db,
      logger: createSilentLogger(),
      timezone: 'Asia/Ho_Chi_Minh',
      now: () => new Date(t.clock.now),
    });
    expect((await restarted.dispatchDue(t.notifier)).sent).toBe(0);
    expect(t.sent).toHaveLength(1);
  });

  it('server tắt qua giờ nhắc → gửi bù 1 lần khi bật lại (trong 6 giờ)', async () => {
    const t = setup();
    t.create({ title: 'Khám răng', allDay: false, start: '2026-12-17T11:00', reminders: [15] });
    t.setNow('2026-12-17T11:30');
    expect((await t.dispatch()).sent).toBe(1);
    expect(t.sent[0]?.text).toContain('Gửi bù');
    expect((await t.dispatch()).sent).toBe(0);
  });

  it('lỡ quá 6 giờ thì không gửi bù', async () => {
    const t = setup();
    t.create({ title: 'Cũ', allDay: false, start: '2026-12-17T10:00', reminders: [0] });
    t.setNow('2026-12-17T16:01');
    expect((await t.dispatch()).sent).toBe(0);
  });

  it('kênh chưa sẵn sàng → đợi, không đánh dấu gì', async () => {
    const t = setup('2026-12-17T09:45');
    t.create({ title: 'Họp', allDay: false, start: '2026-12-17T10:00', reminders: [15] });
    // Tạo lúc 09:45 đúng mốc → vẫn hợp lệ vì fireAt ≥ updatedAt
    t.state.ready = false;
    expect(await t.dispatch()).toMatchObject({ notReady: true, sent: 0 });
    t.state.ready = true;
    t.setNow('2026-12-17T09:46');
    expect((await t.dispatch()).sent).toBe(1);
  });

  it('gửi lỗi → thử lại tối đa 3 lần', async () => {
    const t = setup();
    t.create({ title: 'Họp', allDay: false, start: '2026-12-17T10:00', reminders: [15] });
    t.state.failing = true;
    for (const wall of ['09:45', '09:46', '09:47']) {
      t.setNow(`2026-12-17T${wall}`);
      expect((await t.dispatch()).failed).toBe(1);
    }
    t.setNow('2026-12-17T09:48');
    expect(await t.dispatch()).toMatchObject({ sent: 0, failed: 0 });
  });

  it('gửi lỗi rồi thành công ở lượt sau', async () => {
    const t = setup();
    t.create({ title: 'Họp', allDay: false, start: '2026-12-17T10:00', reminders: [15] });
    t.setNow('2026-12-17T09:45');
    t.state.failing = true;
    expect((await t.dispatch()).failed).toBe(1);
    t.state.failing = false;
    t.setNow('2026-12-17T09:46');
    expect((await t.dispatch()).sent).toBe(1);
    expect((await t.dispatch()).sent).toBe(0);
  });

  it('Hoãn 10 phút → nhắc lại đúng lúc; Đã biết → không gửi nữa', async () => {
    const t = setup();
    t.create({ title: 'Họp', allDay: false, start: '2026-12-17T10:00', reminders: [15] });
    t.setNow('2026-12-17T09:45');
    await t.dispatch();
    const id = t.deliveryIdOf(t.sent[0]!);

    const { until } = t.ctx.services.reminders.snooze(id, 10);
    expect(until.getTime()).toBe(at('2026-12-17T09:55'));
    t.setNow('2026-12-17T09:50');
    expect((await t.dispatch()).sent).toBe(0);
    t.setNow('2026-12-17T09:55');
    expect((await t.dispatch()).sent).toBe(1);
    expect(t.sent[1]?.text).toContain('Nhắc lại: Họp');

    t.ctx.services.reminders.acknowledge(id);
    t.setNow('2026-12-17T10:30');
    expect((await t.dispatch()).sent).toBe(0);
    expect(() => t.ctx.services.reminders.snooze(id, 0)).toThrowError(
      expect.objectContaining({ status: 400 }),
    );
    expect(() => t.ctx.services.reminders.snooze(99999, 10)).toThrowError(
      expect.objectContaining({ status: 404 }),
    );
  });

  it('sửa tiêu đề sau khi đã nhắc → không nhắc lại; dời giờ → nhắc theo giờ mới', async () => {
    const t = setup();
    const e = t.create({ title: 'Họp', allDay: false, start: '2026-12-17T10:00', reminders: [15] });
    t.setNow('2026-12-17T09:45');
    await t.dispatch();

    t.setNow('2026-12-17T09:50');
    t.ctx.services.events.update(e.id, {
      title: 'Họp (đổi tên)',
      allDay: false,
      start: '2026-12-17T10:00',
      reminders: [15],
    });
    expect((await t.dispatch()).sent).toBe(0);

    t.ctx.services.events.update(e.id, {
      title: 'Họp',
      allDay: false,
      start: '2026-12-17T11:00',
      reminders: [15],
    });
    t.setNow('2026-12-17T10:45');
    expect((await t.dispatch()).sent).toBe(1);
  });

  it('mốc nhắc đã qua lúc tạo sự kiện thì không gửi', async () => {
    const t = setup('2026-12-17T09:50');
    t.create({ title: 'Gấp', allDay: false, start: '2026-12-17T10:00', reminders: [15, 0] });
    t.setNow('2026-12-17T09:51');
    expect((await t.dispatch()).sent).toBe(0);
    t.setNow('2026-12-17T10:00');
    expect((await t.dispatch()).sent).toBe(1);
  });

  it('xoá sự kiện đang được hoãn → không gửi, không lỗi', async () => {
    const t = setup();
    const e = t.create({ title: 'Họp', allDay: false, start: '2026-12-17T10:00', reminders: [15] });
    t.setNow('2026-12-17T09:45');
    await t.dispatch();
    t.ctx.services.reminders.snooze(t.deliveryIdOf(t.sent[0]!), 10);
    t.ctx.services.events.remove(e.id);
    t.setNow('2026-12-17T10:00');
    expect(await t.dispatch()).toMatchObject({ sent: 0, failed: 0 });
  });

  it('sự kiện cả ngày: nhắc lúc 8:00 cùng ngày và 8:00 hôm trước', async () => {
    const t = setup('2026-12-17T07:00');
    t.create({ title: 'Sinh nhật mẹ', allDay: true, start: '2026-12-19', reminders: [0, 1440] });
    t.setNow('2026-12-18T07:59');
    expect((await t.dispatch()).sent).toBe(0);
    t.setNow('2026-12-18T08:00');
    expect((await t.dispatch()).sent).toBe(1);
    expect(t.sent[0]?.text).toContain('Ngày mai');
    t.setNow('2026-12-19T08:00');
    expect((await t.dispatch()).sent).toBe(1);
    expect(t.sent[1]?.text).toContain('Đang diễn ra');
  });

  it('không xử lý nhắc của sự kiện ở quá xa (ngoài cửa sổ truy vấn)', async () => {
    const t = setup();
    t.create({ title: 'Năm sau', allDay: false, start: '2027-12-17T10:00', reminders: [0] });
    expect((await t.dispatch()).sent).toBe(0);
    expect(HOUR).toBeGreaterThan(0);
  });
});
