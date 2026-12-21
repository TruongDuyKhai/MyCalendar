import { describe, expect, it } from 'vitest';
import type { Notifier, NotifyMessage } from '../../notifier/notifier';
import { createTestContext } from '../../test/helpers';
import type { WeatherClient } from '../weather/weather-client';

const at = (wall: string) => Date.parse(`${wall}:00+07:00`);

function setup(startWall = '2026-12-17T06:00', weather?: WeatherClient) {
  const clock = { now: at(startWall) };
  const { ctx } = createTestContext({
    now: () => new Date(clock.now),
    ...(weather ? { weather } : {}),
  });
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
  const s = ctx.services;
  return {
    s,
    sent,
    state,
    setNow: (wall: string) => (clock.now = at(wall)),
    dispatch: () => s.digest.dispatchDue(notifier),
    notifier,
  };
}

describe('digest.service: nội dung', () => {
  it('bản tin sáng: thời tiết, lịch hôm nay, việc quá hạn / hôm nay, Hộp thư, nút Xong', async () => {
    const weather: WeatherClient = {
      forecast: async () => ({ weatherCode: 1, tempMax: 24, tempMin: 17, precipitationChance: 10 }),
      report: async () => null,
    };
    const t = setup('2026-12-17T07:00', weather);
    t.s.settings.update({ weather: { enabled: true } });
    t.s.events.create({ title: 'Họp nhóm', allDay: false, start: '2026-12-17T09:00' }, 'web');
    t.s.events.create({ title: 'Ngày mai mới có', allDay: true, start: '2026-12-18' }, 'web');
    const late = t.s.tasks.create(
      { title: 'Nộp báo cáo', due: '2026-12-16', priority: 'high' },
      'web',
    );
    const today = t.s.tasks.create({ title: 'Mua quà', due: '2026-12-17T14:00' }, 'web');
    t.s.tasks.create({ title: 'Không hạn' }, 'web');
    t.s.notes.quickCapture('ý tưởng', 'discord');

    const m = await t.s.digest.build('morning');
    expect(m.text).toContain('☀️ **Chào buổi sáng! Hôm nay Thứ Năm, 17/12**');
    expect(m.text).toContain('🌤️ Hà Nội: Ít mây · 17–24°C · khả năng mưa 10%');
    expect(m.text).toContain('09:00–10:00 **Họp nhóm**');
    expect(m.text).not.toContain('Ngày mai mới có');
    expect(m.text).toContain('⚠️ Quá hạn (1):');
    expect(m.text).toContain(`\`#${late.id}\` 🔴 **Nộp báo cáo** · 🗓️ Hôm qua`);
    expect(m.text).toContain(`\`#${today.id}\` **Mua quà** · 🗓️ 14:00`);
    expect(m.text).not.toContain('Không hạn');
    expect(m.text).toContain('📥 Hộp thư còn **1** ghi chú');
    expect(m.actions?.map((a) => a.id)).toEqual([`task:done:${late.id}`, `task:done:${today.id}`]);
  });

  it('bản tin sáng khi không có gì; thời tiết tắt hoặc lỗi thì bỏ dòng thời tiết', async () => {
    const t = setup('2026-12-17T07:00');
    const m = await t.s.digest.build('morning');
    expect(m.text).toContain('_Không có lịch nào._');
    expect(m.text).toContain('_Không có việc nào đến hạn._');
    expect(m.text).not.toContain('Hộp thư');
    expect(m.text).not.toContain('°C');
    expect(m.actions).toEqual([]);
  });

  it('tổng kết tối: đã xong hôm nay, còn lại, ngày mai (lịch + việc)', async () => {
    const t = setup('2026-12-17T08:00');
    const a = t.s.tasks.create({ title: 'Đã làm', due: '2026-12-17' }, 'web');
    const b = t.s.tasks.create({ title: 'Chưa làm', due: '2026-12-17' }, 'web');
    t.s.tasks.create({ title: 'Việc mai', due: '2026-12-18T10:00' }, 'web');
    t.s.events.create({ title: 'Khám răng', allDay: false, start: '2026-12-18T08:00' }, 'web');
    t.setNow('2026-12-17T15:00');
    t.s.tasks.complete(a.id);
    t.setNow('2026-12-17T21:00');

    const m = await t.s.digest.build('evening');
    expect(m.text).toContain('🌙 **Tổng kết Thứ Năm, 17/12**');
    expect(m.text).toContain('✅ **Đã xong hôm nay** (1)');
    expect(m.text).toContain(`\`#${a.id}\` ~~Đã làm~~`);
    expect(m.text).toContain('⏳ **Còn lại** (1)');
    expect(m.text).toContain('📅 **Ngày mai · Thứ Sáu, 18/12**');
    expect(m.text).toContain('08:00–09:00 **Khám răng**');
    expect(m.text).toContain('**Việc mai** · 🗓️ 10:00');
    expect(m.actions?.map((x) => x.id)).toEqual([`task:done:${b.id}`]);
  });

  it('xem trước trả text + nhãn nút', async () => {
    const t = setup('2026-12-17T07:00');
    t.s.tasks.create({ title: 'Việc hôm nay', due: '2026-12-17' }, 'web');
    const p = await t.s.digest.preview('morning');
    expect(p.kind).toBe('morning');
    expect(p.buttons).toEqual(['✓ #1 Việc hôm nay']);
  });
});

describe('digest.service: lịch gửi', () => {
  it('gửi đúng giờ, mỗi loại một lần mỗi ngày', async () => {
    const t = setup('2026-12-17T06:59');
    expect((await t.dispatch()).sent).toBe(0);
    t.setNow('2026-12-17T07:00');
    expect((await t.dispatch()).sent).toBe(1);
    expect(t.sent[0]?.text).toContain('Chào buổi sáng');
    t.setNow('2026-12-17T07:05');
    expect((await t.dispatch()).sent).toBe(0);

    t.setNow('2026-12-17T21:00');
    expect((await t.dispatch()).sent).toBe(1);
    expect(t.sent[1]?.text).toContain('Tổng kết');
    expect((await t.dispatch()).sent).toBe(0);

    t.setNow('2026-12-18T07:00');
    expect((await t.dispatch()).sent).toBe(1);
  });

  it('server tắt qua giờ gửi: gửi bù trong 3 giờ, quá thì bỏ', async () => {
    const t = setup('2026-12-17T09:59');
    expect((await t.dispatch()).sent).toBe(1);
    const u = setup('2026-12-17T10:01');
    expect((await u.dispatch()).sent).toBe(0);
  });

  it('tắt bản tin thì không gửi; vừa đổi sang giờ đã qua thì đợi ngày mai', async () => {
    const t = setup('2026-12-17T08:00');
    t.s.settings.update({ eveningDigest: { enabled: false }, morningDigest: { time: '07:30' } });
    expect((await t.dispatch()).sent).toBe(0);
    t.setNow('2026-12-17T21:00');
    expect((await t.dispatch()).sent).toBe(0);
    t.setNow('2026-12-18T07:30');
    expect((await t.dispatch()).sent).toBe(1);

    // Đổi sang một giờ còn ở phía trước thì gửi bình thường trong ngày.
    t.setNow('2026-12-18T08:00');
    t.s.settings.update({ eveningDigest: { enabled: true, time: '20:00' } });
    t.setNow('2026-12-18T20:00');
    expect((await t.dispatch()).sent).toBe(1);
  });

  it('gửi lỗi thì thử lại tối đa 3 lần; kênh chưa sẵn sàng thì đợi', async () => {
    const t = setup('2026-12-17T07:00');
    t.state.ready = false;
    expect((await t.dispatch()).notReady).toBe(true);
    t.state.ready = true;
    t.state.failing = true;
    expect((await t.dispatch()).failed).toBe(1);
    t.setNow('2026-12-17T07:01');
    expect((await t.dispatch()).failed).toBe(1);
    t.setNow('2026-12-17T07:02');
    expect((await t.dispatch()).failed).toBe(1);
    t.state.failing = false;
    t.setNow('2026-12-17T07:03');
    expect((await t.dispatch()).sent).toBe(0);
  });

  it('gửi thử: không ảnh hưởng lịch gửi trong ngày', async () => {
    const t = setup('2026-12-17T06:00');
    await t.s.digest.sendNow('morning', t.notifier);
    expect(t.sent).toHaveLength(1);
    t.setNow('2026-12-17T07:00');
    expect((await t.dispatch()).sent).toBe(1);
    t.state.ready = false;
    await expect(t.s.digest.sendNow('evening', t.notifier)).rejects.toMatchObject({ status: 503 });
  });
});
