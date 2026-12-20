import { describe, expect, it } from 'vitest';
import type { TextModel } from '../ai/gemini';
import type { Notifier, NotifyMessage } from '../../notifier/notifier';
import { createTestContext } from '../../test/helpers';

const at = (wall: string) => Date.parse(`${wall}:00+07:00`);

/** Mặc định: 20:00 Chủ Nhật 20/12/2026 (giờ gửi tổng kết tuần mặc định). */
function setup(startWall = '2026-12-20T20:00', reply = '• Tuần này bạn làm tốt.') {
  const clock = { now: at(startWall) };
  const prompts: string[] = [];
  const aiModel: TextModel = {
    provider: 'gemini',
    model: 'fake-model',
    async generate(req) {
      prompts.push(req.prompt);
      return reply;
    },
  };
  const { ctx } = createTestContext({ now: () => new Date(clock.now), aiModel });
  const sent: NotifyMessage[] = [];
  const notifier: Notifier = {
    name: 'fake',
    isReady: () => true,
    async sendToOwner(m) {
      sent.push(m);
    },
  };
  return {
    s: ctx.services,
    sent,
    prompts,
    setNow: (wall: string) => (clock.now = at(wall)),
    dispatch: () => ctx.services.digest.dispatchDue(notifier),
  };
}

describe('tổng kết tuần', () => {
  it('việc xong trong tuần, quá hạn, thói quen, ghi chú, 7 ngày tới, đếm ngược', async () => {
    const t = setup('2026-12-16T10:00');
    const done = t.s.tasks.create({ title: 'Nộp báo cáo' }, 'web');
    t.s.tasks.complete(done.id);
    const late = t.s.tasks.create({ title: 'Gọi điện', due: '2026-12-15' }, 'web');
    t.s.notes.create({ body: 'Ý tưởng mới' }, 'web');
    const h = t.s.habits.create({ name: 'Thiền', emoji: '🧘' });

    t.setNow('2026-12-20T20:00');
    for (const d of ['2026-12-16', '2026-12-17', '2026-12-19', '2026-12-20']) {
      t.s.habits.setDone(h.id, d, true);
    }
    t.s.events.create({ title: 'Họp nhóm', allDay: false, start: '2026-12-22T09:00' }, 'web');
    t.s.events.create({ title: 'Sau 7 ngày', allDay: true, start: '2026-12-28' }, 'web');
    t.s.events.create({ title: 'Noel', allDay: true, start: '2026-12-25', countdown: true }, 'web');
    t.s.tasks.create({ title: 'Mua quà', due: '2026-12-24' }, 'web');

    const m = await t.s.digest.build('weekly');
    expect(m.text).toContain('📊 **Tổng kết tuần · 14/12 – 20/12**');
    expect(m.text).toContain('✅ **Việc đã xong** (1)');
    expect(m.text).toContain('Nộp báo cáo');
    expect(m.text).toContain('⚠️ Còn **1** việc quá hạn:');
    // Theo dõi từ 16/12 (ngày tạo): 5 ngày có lịch, đã làm 4, chuỗi 2 (đứt ngày 18).
    expect(m.text).toContain('🔁 **Thói quen** · 80%');
    expect(m.text).toContain('• 🧘 Thiền: 4/5 ngày · 🔥 2');
    expect(m.text).toContain('📝 Ghi chú: **1** mới');
    expect(m.text).toContain('📅 **7 ngày tới**');
    expect(m.text).toContain('Họp nhóm');
    expect(m.text).not.toContain('Sau 7 ngày');
    expect(m.text).toContain('Mua quà');
    expect(m.text).toContain('• **Noel** · còn 5 ngày');
    // AI tắt mặc định: không gửi gì cho Google.
    expect(m.text).not.toContain('🤖');
    expect(t.prompts).toHaveLength(0);
    expect(m.actions?.map((a) => a.id)).toEqual([`task:done:${late.id}`]);
  });

  it('bật AI: thêm đoạn tóm tắt ở đầu; tuần trống thì không gọi AI', async () => {
    const t = setup();
    t.s.settings.update({ weeklyDigest: { aiSummary: true } });
    const empty = await t.s.digest.build('weekly');
    expect(empty.text).not.toContain('🤖');
    expect(t.prompts).toHaveLength(0);

    t.s.notes.create({ title: 'Kế hoạch', body: 'Học tiếng Nhật mỗi tối' }, 'web');
    const m = await t.s.digest.build('weekly');
    expect(m.text).toContain('🤖 **Tóm tắt bằng AI**\n• Tuần này bạn làm tốt.');
    expect(t.prompts[0]).toContain('Học tiếng Nhật mỗi tối');
  });

  it('chỉ gửi vào đúng thứ đã chọn, một lần', async () => {
    const t = setup('2026-12-19T20:05');
    expect((await t.dispatch()).sent).toBe(0);
    expect(t.sent).toHaveLength(0);

    t.setNow('2026-12-20T20:05');
    await t.dispatch();
    await t.dispatch();
    expect(t.sent.filter((m) => m.text.startsWith('📊'))).toHaveLength(1);

    t.s.settings.update({ weeklyDigest: { day: 1 } });
    t.setNow('2026-12-21T20:05');
    await t.dispatch();
    expect(t.sent.filter((m) => m.text.startsWith('📊'))).toHaveLength(2);
  });

  it('validate cài đặt tổng kết tuần', () => {
    const t = setup();
    expect(() => t.s.settings.update({ weeklyDigest: { day: 8 } })).toThrow();
    expect(t.s.settings.update({ weeklyDigest: { time: '08:30' } }).weeklyDigest).toEqual({
      enabled: true,
      day: 7,
      time: '08:30',
      aiSummary: false,
    });
  });
});
