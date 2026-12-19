import type { TaskDto } from '@mc/shared';
import { describe, expect, it } from 'vitest';
import {
  buildTaskReminderText,
  formatTaskLine,
  formatTaskLines,
  isTaskButton,
  taskDoneAction,
} from './task-message';

const base: TaskDto = {
  id: 5,
  title: 'Nộp *báo cáo*',
  description: null,
  priority: 'normal',
  due: null,
  remindAt: null,
  reminded: false,
  recurrence: null,
  done: false,
  completedAt: null,
  source: 'web',
  createdAt: '2026-12-17T00:00:00.000Z',
  updatedAt: '2026-12-17T00:00:00.000Z',
};
const today = '2026-12-17';

describe('task-message', () => {
  it('dòng việc: thoát ký tự markdown, ưu tiên, hạn, giờ nhắc', () => {
    expect(formatTaskLine(base, { today })).toBe('`#5` **Nộp \\*báo cáo\\***');
    expect(
      formatTaskLine(
        { ...base, priority: 'high', due: '2026-12-18T14:00', remindAt: '2026-12-17T20:00' },
        { today },
      ),
    ).toBe('`#5` 🔴 **Nộp \\*báo cáo\\*** · 🗓️ Ngày mai 14:00 · 🔔 20:00');
    expect(formatTaskLine({ ...base, due: '2026-12-17T09:30' }, { today, due: 'time' })).toBe(
      '`#5` **Nộp \\*báo cáo\\*** · 🗓️ 09:30',
    );
    expect(formatTaskLine({ ...base, due: '2026-12-17' }, { today, due: 'time' })).toBe(
      '`#5` **Nộp \\*báo cáo\\***',
    );
    expect(formatTaskLine({ ...base, done: true, due: '2026-12-17' }, { today, due: 'none' })).toBe(
      '`#5` ~~Nộp \\*báo cáo\\*~~',
    );
  });

  it('giới hạn số dòng', () => {
    const list = [1, 2, 3].map((id) => ({ ...base, id }));
    expect(formatTaskLines(list, { today }, 2)).toHaveLength(3);
    expect(formatTaskLines(list, { today }, 2)[2]).toBe('_… và 1 việc khác_');
  });

  it('tin nhắc: hạn / quá hạn, ưu tiên cao, ghi chú, gửi bù', () => {
    const text = buildTaskReminderText(
      { ...base, due: '2026-12-17T09:00', priority: 'high', description: 'chi tiết' },
      { today, nowWall: '2026-12-17T10:00', lateMs: 10 * 60_000 },
    );
    expect(text.split('\n')).toEqual([
      '🔔 **Nộp \\*báo cáo\\***',
      '⚠️ Quá hạn: Hôm nay 09:00',
      '🔴 Ưu tiên cao',
      '📝 chi tiết',
      '⚠️ _Gửi bù: trễ 10 phút so với giờ nhắc_',
    ]);
  });

  it('nút Xong và nhận diện nút của một việc', () => {
    expect(taskDoneAction({ id: 7, title: 'x'.repeat(100) }).label).toHaveLength(80);
    expect(isTaskButton('task:done:7', 7)).toBe(true);
    expect(isTaskButton('task:snooze:7:60', 7)).toBe(true);
    expect(isTaskButton('task:done:17', 7)).toBe(false);
    expect(isTaskButton('note:del:7', 7)).toBe(false);
  });
});
