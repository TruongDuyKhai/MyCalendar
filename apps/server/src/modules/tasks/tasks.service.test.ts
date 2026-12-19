import { describe, expect, it } from 'vitest';
import type { TaskInput } from '@mc/shared';
import { AppError } from '../../lib/errors';
import type { Notifier, NotifyMessage } from '../../notifier/notifier';
import { createTestContext } from '../../test/helpers';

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

function setup(startWall = '2026-12-17T09:00') {
  const clock = { now: at(startWall) };
  const { ctx } = createTestContext({ now: () => new Date(clock.now) });
  const fake = fakeNotifier();
  const svc = ctx.services.tasks;
  return {
    ctx,
    svc,
    ...fake,
    setNow: (wall: string) => (clock.now = at(wall)),
    create: (input: TaskInput) => svc.create(input, 'web'),
    dispatch: () => svc.dispatchReminders(fake.notifier),
  };
}

function expectAppError(fn: () => unknown, status: number) {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).status).toBe(status);
    return err as AppError;
  }
  throw new Error('Không ném lỗi');
}

describe('tasks.service', () => {
  it('tạo việc: mặc định, hạn trong ngày / có giờ theo múi giờ', () => {
    const t = setup();
    const a = t.create({ title: 'Nộp báo cáo' });
    expect(a).toMatchObject({
      title: 'Nộp báo cáo',
      description: null,
      priority: 'normal',
      due: null,
      remindAt: null,
      reminded: false,
      done: false,
      completedAt: null,
      source: 'web',
    });
    const b = t.create({ title: 'Họp', due: '2026-12-18T14:00', priority: 'high' });
    expect(b.due).toBe('2026-12-18T14:00');
    const c = t.create({ title: 'Đóng tiền điện', due: '2026-12-20' });
    expect(c.due).toBe('2026-12-20');

    expect(expectAppError(() => t.create({}), 400).details).toEqual([
      { path: 'title', message: 'Tên việc không được để trống' },
    ]);
    expectAppError(() => t.create({ title: 'x', due: '2026-02-30' }), 400);
    expectAppError(() => t.svc.get(999), 404);
  });

  it('danh sách việc chưa xong: hạn sớm trước, không hạn cuối; summary đếm quá hạn / hôm nay', () => {
    const t = setup('2026-12-17T10:30');
    const someday = t.create({ title: 'Đọc sách' });
    const tomorrow = t.create({ title: 'Mai', due: '2026-12-18' });
    const late = t.create({ title: 'Trễ giờ', due: '2026-12-17T09:00' });
    const today = t.create({ title: 'Hôm nay', due: '2026-12-17' });
    const yesterday = t.create({ title: 'Hôm qua', due: '2026-12-16', priority: 'low' });
    const done = t.create({ title: 'Xong rồi', done: true });

    const open = t.svc.list({ status: 'open' });
    expect(open.total).toBe(5);
    expect(open.items.map((x) => x.id)).toEqual([
      yesterday.id,
      today.id,
      late.id,
      tomorrow.id,
      someday.id,
    ]);
    expect(t.svc.list({ status: 'done' }).items.map((x) => x.id)).toEqual([done.id]);
    expect(t.svc.summary()).toEqual({ open: 5, overdue: 2, today: 1 });
    expect(t.svc.list({ status: 'open', limit: 2, offset: 1 }).items.map((x) => x.id)).toEqual([
      today.id,
      late.id,
    ]);
  });

  it('PATCH từng phần, đánh dấu xong / mở lại, bỏ hạn', () => {
    const t = setup();
    const a = t.create({ title: 'Việc', due: '2026-12-18', description: 'mô tả' });
    t.setNow('2026-12-17T11:00');
    const b = t.svc.update(a.id, { priority: 'high' });
    expect(b).toMatchObject({
      title: 'Việc',
      priority: 'high',
      due: '2026-12-18',
      description: 'mô tả',
    });

    const done = t.svc.update(a.id, { done: true });
    expect(done.done).toBe(true);
    expect(done.completedAt).toBe(new Date(at('2026-12-17T11:00')).toISOString());
    expect(t.svc.complete(a.id).changed).toBe(false);

    const reopened = t.svc.update(a.id, { done: false, due: null, description: null });
    expect(reopened).toMatchObject({
      done: false,
      completedAt: null,
      due: null,
      description: null,
    });
    expect(t.svc.complete(a.id)).toMatchObject({ changed: true, task: { done: true } });

    t.svc.remove(a.id);
    expectAppError(() => t.svc.get(a.id), 404);
  });

  it('nhắc việc: đúng giờ, đúng một lần, không nhắc việc đã xong', async () => {
    const t = setup();
    const a = t.create({
      title: 'Gọi điện',
      remindAt: '2026-12-17T10:00',
      due: '2026-12-17T10:30',
    });
    const b = t.create({ title: 'Đã xong', remindAt: '2026-12-17T10:00' });
    t.svc.update(b.id, { done: true });

    expect((await t.dispatch()).sent).toBe(0);
    t.setNow('2026-12-17T10:00');
    expect(await t.dispatch()).toMatchObject({ sent: 1, failed: 0 });
    expect(t.sent[0]?.text).toContain('🔔 **Gọi điện**');
    expect(t.sent[0]?.text).toContain('Hạn: Hôm nay 10:30');
    expect(t.sent[0]?.actions?.map((x) => x.id)).toEqual([
      `task:done:${a.id}`,
      `task:snooze:${a.id}:60`,
      `task:snooze:${a.id}:1440`,
    ]);
    expect((await t.dispatch()).sent).toBe(0);
    expect(t.svc.get(a.id).reminded).toBe(true);
  });

  it('giờ nhắc đã qua lúc đặt thì không nhắc; đổi giờ nhắc thì nhắc lại', async () => {
    const t = setup('2026-12-17T09:00');
    const a = t.create({ title: 'Việc', remindAt: '2026-12-17T08:30' });
    expect(a.reminded).toBe(true);
    expect((await t.dispatch()).sent).toBe(0);

    const b = t.svc.update(a.id, { remindAt: '2026-12-17T09:30' });
    expect(b.reminded).toBe(false);
    t.setNow('2026-12-17T09:30');
    expect((await t.dispatch()).sent).toBe(1);

    // Gửi lại đúng giờ cũ (form web lưu nguyên) → không đổi, không nhắc lại.
    t.svc.update(a.id, { remindAt: '2026-12-17T09:30', title: 'Việc 2' });
    expect((await t.dispatch()).sent).toBe(0);
  });

  it('mở lại việc sau giờ nhắc thì không nhắc bù', async () => {
    const t = setup('2026-12-17T09:00');
    const a = t.create({ title: 'Việc', remindAt: '2026-12-17T10:00' });
    t.svc.update(a.id, { done: true });
    t.setNow('2026-12-17T10:30');
    expect((await t.dispatch()).sent).toBe(0);
    expect(t.svc.update(a.id, { done: false }).reminded).toBe(true);
    expect((await t.dispatch()).sent).toBe(0);
  });

  it('server tắt qua giờ nhắc: gửi bù trong 6 giờ, kèm ghi chú trễ; quá 6 giờ thì bỏ', async () => {
    const t = setup('2026-12-17T08:00');
    t.create({ title: 'Bù', remindAt: '2026-12-17T09:00' });
    t.create({ title: 'Quá cũ', remindAt: '2026-12-17T08:01' });
    t.setNow('2026-12-17T14:30');
    expect((await t.dispatch()).sent).toBe(1);
    expect(t.sent[0]?.text).toContain('**Bù**');
    expect(t.sent[0]?.text).toContain('Gửi bù: trễ 5 giờ 30 phút');
  });

  it('gửi lỗi thì thử lại, tối đa 3 lần; kênh chưa sẵn sàng thì đợi', async () => {
    const t = setup('2026-12-17T10:00');
    const a = t.create({ title: 'Việc', remindAt: '2026-12-17T10:01' });
    t.setNow('2026-12-17T10:01');
    t.state.ready = false;
    expect((await t.dispatch()).notReady).toBe(true);
    t.state.ready = true;
    t.state.failing = true;
    expect((await t.dispatch()).failed).toBe(1);
    expect(t.svc.get(a.id).reminded).toBe(false);
    expect((await t.dispatch()).failed).toBe(1);
    expect((await t.dispatch()).failed).toBe(1);
    expect(t.svc.get(a.id).reminded).toBe(true);
    t.state.failing = false;
    expect((await t.dispatch()).sent).toBe(0);
  });

  it('hoãn nhắc: nhắc lại sau N phút (làm tròn lên phút)', async () => {
    const t = setup('2026-12-17T10:00');
    const a = t.create({ title: 'Việc', remindAt: '2026-12-17T10:00' });
    t.setNow('2026-12-17T10:00');
    expect((await t.dispatch()).sent).toBe(0); // đặt đúng lúc này = đã qua, không nhắc
    const { task, until } = t.svc.snoozeReminder(a.id, 60);
    expect(task).toMatchObject({ remindAt: '2026-12-17T11:00', reminded: false });
    expect(until.getTime()).toBe(at('2026-12-17T11:00'));
    t.setNow('2026-12-17T11:00');
    expect((await t.dispatch()).sent).toBe(1);

    expectAppError(() => t.svc.snoozeReminder(a.id, 0), 400);
    t.svc.update(a.id, { done: true });
    expectAppError(() => t.svc.snoozeReminder(a.id, 10), 400);
  });

  it('chuyển ghi chú thành việc: lấy tên/ghi chú từ ghi chú, xoá ghi chú', () => {
    const t = setup();
    const notes = t.ctx.services.notes;
    const n1 = notes.quickCapture('Mua sữa cho mèo\nloại không đường', 'discord');
    const task = t.svc.createFromNote(n1.id, undefined, 'discord');
    expect(task).toMatchObject({
      title: 'Mua sữa cho mèo',
      description: 'loại không đường',
      source: 'discord',
    });
    expectAppError(() => notes.get(n1.id), 404);

    const n2 = notes.create({ title: 'Tiêu đề', body: 'chi tiết' }, 'web');
    const t2 = t.svc.createFromNote(n2.id, { title: 'Tên khác', due: '2026-12-20' }, 'web');
    expect(t2).toMatchObject({ title: 'Tên khác', description: 'chi tiết', due: '2026-12-20' });

    // Nội dung quá dài cho việc → lỗi, ghi chú còn nguyên.
    const n3 = notes.create({ title: 'Dài', body: 'x'.repeat(6000) }, 'web');
    expectAppError(() => t.svc.createFromNote(n3.id, {}, 'web'), 400);
    expect(notes.get(n3.id).title).toBe('Dài');
    expectAppError(() => t.svc.createFromNote(9999, {}, 'web'), 404);
  });

  it('việc xong trong khoảng thời gian', () => {
    const t = setup('2026-12-17T09:00');
    const a = t.create({ title: 'A' });
    const b = t.create({ title: 'B' });
    t.svc.complete(b.id);
    t.setNow('2026-12-17T23:59');
    t.svc.complete(a.id);
    t.setNow('2026-12-18T00:00');
    const c = t.create({ title: 'C', done: true });
    const ids = t.svc
      .completedBetween(at('2026-12-17T00:00'), at('2026-12-18T00:00'))
      .map((x) => x.id);
    expect(ids).toEqual([b.id, a.id]);
    expect(ids).not.toContain(c.id);
  });
});

describe('việc lặp lại', () => {
  it('xong thì tạo việc mới ở hạn kế tiếp, dời giờ nhắc theo', () => {
    const t = setup('2026-12-17T09:00');
    const task = t.create({
      title: 'Nộp báo cáo tuần',
      due: '2026-12-18T17:00',
      remindAt: '2026-12-18T16:00',
      priority: 'high',
      recurrence: { freq: 'weekly' },
    });
    expect(task.recurrence).toEqual({ freq: 'weekly', interval: 1 });
    const { task: done, next } = t.svc.complete(task.id);
    expect(done.done).toBe(true);
    expect(done.recurrence).toBeNull();
    expect(next).toMatchObject({
      title: 'Nộp báo cáo tuần',
      due: '2026-12-25T17:00',
      remindAt: '2026-12-25T16:00',
      priority: 'high',
      recurrence: { freq: 'weekly', interval: 1 },
      done: false,
    });
    // Mở lại việc cũ rồi xong lần nữa: không sinh trùng
    t.svc.update(task.id, { done: false });
    expect(t.svc.complete(task.id).next).toBeNull();
    expect(t.svc.list({ status: 'open' }).items.map((x) => x.due)).toEqual(['2026-12-25T17:00']);
  });

  it('quá hạn nhiều kỳ thì nhảy tới lần sau hôm nay; count giảm dần; PATCH done cũng sinh việc', () => {
    const t = setup('2026-12-17T09:00');
    const task = t.create({
      title: 'Uống thuốc',
      due: '2026-12-10',
      recurrence: { freq: 'daily', count: 2 },
    });
    const first = t.svc.complete(task.id).next!;
    expect(first.due).toBe('2026-12-18');
    expect(first.recurrence).toEqual({ freq: 'daily', interval: 1, count: 1 });
    t.svc.update(first.id, { done: true });
    expect(t.svc.list({ status: 'open' }).total).toBe(0); // hết số lần
  });

  it('lặp theo âm lịch; cần có hạn; bỏ hạn thì bỏ lặp', () => {
    const t = setup('2026-12-17T09:00');
    // Rằm hằng tháng âm lịch: 15/11 Bính Ngọ = 2026-12-23
    const task = t.create({
      title: 'Cúng rằm',
      due: '2026-12-23',
      recurrence: { freq: 'monthly', calendar: 'lunar' },
    });
    const next = t.svc.complete(task.id).next!;
    expect(next.due).toBe('2027-01-22'); // rằm tháng Chạp
    expectAppError(() => t.create({ title: 'x', recurrence: { freq: 'daily' } }), 400);
    expect(t.svc.update(next.id, { due: null }).recurrence).toBeNull();
  });
});
