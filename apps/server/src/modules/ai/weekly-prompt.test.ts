import type { HabitDto, NoteDto, TaskDto } from '@mc/shared';
import { describe, expect, it } from 'vitest';
import {
  buildWeeklyPrompt,
  hasWeeklyContent,
  MAX_PROMPT_CHARS,
  type WeeklySummaryInput,
} from './weekly-prompt';

const note = (id: number, body: string, over: Partial<NoteDto> = {}): NoteDto => ({
  id,
  title: null,
  body,
  tags: [],
  pinned: false,
  inbox: false,
  event: null,
  source: 'web',
  createdAt: '2026-12-15T00:00:00.000Z',
  updatedAt: '2026-12-15T00:00:00.000Z',
  ...over,
});
const task = (title: string, due: string | null = null) => ({ title, due }) as TaskDto;
const habit = { name: 'Thiền', emoji: '🧘', streak: 3 } as HabitDto;

const empty: WeeklySummaryInput = {
  from: '2026-12-14',
  to: '2026-12-20',
  notes: [],
  doneTasks: [],
  overdue: [],
  habits: [],
  upcoming: [],
};

describe('weekly prompt', () => {
  it('tuần trống thì không cần gọi AI', () => {
    expect(hasWeeklyContent(empty)).toBe(false);
    expect(hasWeeklyContent({ ...empty, habits: [{ habit, scheduled: 0, done: 0 }] })).toBe(false);
    expect(hasWeeklyContent({ ...empty, doneTasks: [task('A')] })).toBe(true);
  });

  it('gồm các phần dữ liệu, ghi chú ở dạng chữ thuần', () => {
    const prompt = buildWeeklyPrompt({
      ...empty,
      notes: [note(1, '# Ý tưởng\n**Học** tiếng Nhật', { tags: ['học'] })],
      doneTasks: [task('Nộp báo cáo')],
      overdue: [task('Gọi điện', '2026-12-12T09:00')],
      habits: [{ habit, scheduled: 7, done: 5 }],
      upcoming: ['Thứ Hai, 21/12 09:00: Họp nhóm'],
    });
    expect(prompt).toContain('Tuần: 14/12/2026 – 20/12/2026');
    expect(prompt).toContain('## Việc đã xong (1)\n- Nộp báo cáo');
    expect(prompt).toContain('- Gọi điện (hạn 12/12)');
    expect(prompt).toContain('- 🧘 Thiền: 5/7, chuỗi hiện tại 3 ngày');
    expect(prompt).toContain('- Thứ Hai, 21/12 09:00: Họp nhóm');
    expect(prompt).toContain('### Ý tưởng [#học]');
    expect(prompt).toContain('Học tiếng Nhật');
    expect(prompt).not.toContain('**');
  });

  it('giới hạn tổng độ dài; ghi chú mới sửa được giữ trước', () => {
    const notes = Array.from({ length: 40 }, (_, i) =>
      note(i, `Ghi chú số ${i} ${'x'.repeat(2000)}`),
    );
    const prompt = buildWeeklyPrompt({ ...empty, notes });
    expect(prompt.length).toBeLessThanOrEqual(MAX_PROMPT_CHARS);
    expect(prompt).toContain('Ghi chú số 0');
    expect(prompt).not.toContain('Ghi chú số 39');
    expect(prompt).toMatch(/bỏ bớt \d+ ghi chú cũ hơn/);
  });
});
