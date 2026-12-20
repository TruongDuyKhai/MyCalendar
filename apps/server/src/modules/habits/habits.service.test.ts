import { formatWeekdays, MAX_ACTIVE_HABITS } from '@mc/shared';
import { describe, expect, it } from 'vitest';
import { AppError } from '../../lib/errors';
import { createTestContext } from '../../test/helpers';

const at = (wall: string) => Date.parse(`${wall}:00+07:00`);

/** "Bây giờ" có thể đổi trong test; mặc định 20:00 Thứ Năm 17/12/2026 giờ Việt Nam. */
function setup(startWall = '2026-12-17T20:00') {
  const clock = { now: at(startWall) };
  const { ctx } = createTestContext({ now: () => new Date(clock.now) });
  return { s: ctx.services, setNow: (wall: string) => (clock.now = at(wall)) };
}

const errorOf = (fn: () => unknown) => {
  try {
    fn();
  } catch (err) {
    return err as AppError;
  }
  throw new Error('Không ném lỗi');
};

describe('habits.service', () => {
  it('tạo: mặc định hằng ngày, bắt đầu từ hôm nay; validate tên và thứ', () => {
    const { s } = setup();
    const h = s.habits.create({ name: '  Thiền ', emoji: '🧘' });
    expect(h).toMatchObject({
      name: 'Thiền',
      emoji: '🧘',
      weekdays: [1, 2, 3, 4, 5, 6, 7],
      startDate: '2026-12-17',
      archived: false,
      dueToday: true,
      doneToday: false,
      streak: 0,
    });
    expect(errorOf(() => s.habits.create({ name: ' ' })).code).toBe('VALIDATION_ERROR');
    expect(errorOf(() => s.habits.create({ name: 'X', weekdays: [] })).code).toBe(
      'VALIDATION_ERROR',
    );
    expect(s.habits.create({ name: 'Gym', weekdays: [5, 1, 3, 1] }).weekdays).toEqual([1, 3, 5]);
    expect(formatWeekdays([1, 3, 5])).toBe('T2, T4, T6');
  });

  it('check-in hôm nay + bù ngày trước: chuỗi tăng, ngày bắt đầu lùi lại', () => {
    const { s } = setup();
    const h = s.habits.create({ name: 'Đọc sách' });
    s.habits.setDone(h.id, '2026-12-15', true);
    s.habits.setDone(h.id, '2026-12-16', true);
    const { habit, changed } = s.habits.setDone(h.id, '2026-12-17', true);
    expect(changed).toBe(true);
    expect(habit).toMatchObject({
      startDate: '2026-12-15',
      doneToday: true,
      streak: 3,
      bestStreak: 3,
      totalDone: 3,
      recent: ['2026-12-15', '2026-12-16', '2026-12-17'],
    });
    // Bấm lại: không đổi gì.
    expect(s.habits.setDone(h.id, '2026-12-17', true).changed).toBe(false);
    // Bỏ đánh dấu hôm qua: chuỗi chỉ còn hôm nay.
    expect(s.habits.setDone(h.id, '2026-12-16', false).habit.streak).toBe(1);
  });

  it('giới hạn ngày: không đánh dấu tương lai, không bù quá 30 ngày', () => {
    const { s } = setup();
    const h = s.habits.create({ name: 'Chạy bộ' });
    expect(errorOf(() => s.habits.setDone(h.id, '2026-12-18', true)).status).toBe(400);
    expect(errorOf(() => s.habits.setDone(h.id, '2026-11-16', true)).status).toBe(400);
    expect(s.habits.setDone(h.id, '2026-11-17', true).changed).toBe(true);
    expect(errorOf(() => s.habits.setDone(h.id, '2026-02-30', true)).code).toBe('VALIDATION_ERROR');
  });

  it('qua ngày mới: hôm qua có lịch mà không làm thì đứt chuỗi', () => {
    const { s, setNow } = setup();
    const h = s.habits.create({ name: 'Uống nước' });
    s.habits.setDone(h.id, '2026-12-17', true);
    setNow('2026-12-18T07:00');
    expect(s.habits.get(h.id)).toMatchObject({ streak: 1, doneToday: false });
    setNow('2026-12-19T07:00');
    expect(s.habits.get(h.id)).toMatchObject({ streak: 0, bestStreak: 1 });
  });

  it('lưu trữ: không check-in được, xếp cuối danh sách, khôi phục được', () => {
    const { s } = setup();
    const a = s.habits.create({ name: 'A' });
    const b = s.habits.create({ name: 'B' });
    s.habits.update(a.id, { archived: true });
    expect(s.habits.list().items.map((h) => [h.name, h.archived])).toEqual([
      ['B', false],
      ['A', true],
    ]);
    expect(errorOf(() => s.habits.setDone(a.id, '2026-12-17', true)).status).toBe(400);
    expect(s.habits.forToday().map((h) => h.id)).toEqual([b.id]);
    expect(s.habits.update(a.id, { archived: false }).archived).toBe(false);
  });

  it('sửa: chỉ đổi trường được gửi; emoji null = bỏ', () => {
    const { s } = setup();
    const h = s.habits.create({ name: 'Thiền', emoji: '🧘', weekdays: [1, 2] });
    expect(s.habits.update(h.id, { name: 'Thiền sáng' })).toMatchObject({
      name: 'Thiền sáng',
      emoji: '🧘',
      weekdays: [1, 2],
    });
    expect(s.habits.update(h.id, { emoji: null }).emoji).toBeNull();
  });

  it(`tối đa ${MAX_ACTIVE_HABITS} thói quen đang theo dõi`, () => {
    const { s } = setup();
    for (let i = 0; i < MAX_ACTIVE_HABITS; i++) s.habits.create({ name: `H${i}` });
    expect(errorOf(() => s.habits.create({ name: 'Thêm' })).status).toBe(400);
  });

  it('xoá thói quen xoá luôn lịch sử check-in', () => {
    const { s } = setup();
    const h = s.habits.create({ name: 'X' });
    s.habits.setDone(h.id, '2026-12-17', true);
    s.habits.remove(h.id);
    expect(errorOf(() => s.habits.get(h.id)).status).toBe(404);
  });

  it('thống kê khoảng ngày: số ngày có lịch (từ ngày bắt đầu) và số ngày đã làm', () => {
    const { s } = setup();
    const h = s.habits.create({ name: 'Gym', weekdays: [1, 3, 5] });
    s.habits.setDone(h.id, '2026-12-14', true);
    s.habits.setDone(h.id, '2026-12-16', true);
    const [stat] = s.habits.stats('2026-12-14', '2026-12-20');
    expect(stat).toMatchObject({ scheduled: 3, done: 2 });
  });

  it('tổng kết tối: mục thói quen + nút check-in cho thói quen chưa làm', async () => {
    const { s } = setup();
    const a = s.habits.create({ name: 'Thiền', emoji: '🧘' });
    s.habits.create({ name: 'Chạy bộ' });
    s.habits.create({ name: 'Cuối tuần', weekdays: [6, 7] });
    s.habits.setDone(a.id, '2026-12-17', true);
    const m = await s.digest.build('evening');
    expect(m.text).toContain('🔁 **Thói quen hôm nay** (1/2)');
    expect(m.text).toContain('✅ 🧘 Thiền · 🔥 1');
    expect(m.text).toContain('⬜ Chạy bộ');
    expect(m.text).not.toContain('Cuối tuần');
    expect(m.actions?.filter((x) => x.id.startsWith('habit:'))).toEqual([
      {
        id: expect.stringMatching(/^habit:done:\d+:2026-12-17$/),
        label: '✓ Chạy bộ',
        style: 'success',
      },
    ]);

    const morning = await s.digest.build('morning');
    expect(morning.text).toContain('🔁 **Thói quen hôm nay:** 🧘 Thiền, Chạy bộ');
  });
});
