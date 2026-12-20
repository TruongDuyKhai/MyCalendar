import type { HabitDto } from '@mc/shared';
import { describe, expect, it } from 'vitest';
import { formatHabitDone, formatHabitLine, habitDoneAction, isHabitButton } from './habit-message';

const habit = (over: Partial<HabitDto> = {}): HabitDto => ({
  id: 7,
  name: 'Thiền',
  emoji: '🧘',
  weekdays: [1, 2, 3, 4, 5, 6, 7],
  startDate: '2026-12-01',
  archived: false,
  dueToday: true,
  doneToday: false,
  streak: 0,
  bestStreak: 0,
  totalDone: 0,
  recent: [],
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  ...over,
});

describe('habit-message', () => {
  it('dòng trạng thái theo đã làm / chuỗi ngày', () => {
    expect(formatHabitLine(habit())).toBe('⬜ 🧘 Thiền');
    expect(formatHabitLine(habit({ doneToday: true, streak: 4, emoji: null }))).toBe(
      '✅ Thiền · 🔥 4',
    );
  });

  it('nút check-in mang id + ngày; nhận diện nút của đúng thói quen', () => {
    const a = habitDoneAction(habit(), '2026-12-17');
    expect(a).toEqual({ id: 'habit:done:7:2026-12-17', label: '✓ 🧘 Thiền', style: 'success' });
    expect(isHabitButton(a.id, 7)).toBe(true);
    expect(isHabitButton(a.id, 8)).toBe(false);
    expect(isHabitButton('task:done:7', 7)).toBe(false);
  });

  it('thông báo sau khi check-in: ghi rõ ngày khi bấm bù', () => {
    const h = habit({ doneToday: true, streak: 3 });
    expect(formatHabitDone(h, '2026-12-17', '2026-12-17')).toBe(
      '✅ Đã làm **🧘 Thiền** · 🔥 chuỗi **3** ngày',
    );
    expect(formatHabitDone(h, '2026-12-16', '2026-12-17')).toContain('(ngày 16/12)');
  });
});
