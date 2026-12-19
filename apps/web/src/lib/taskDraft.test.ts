import type { TaskDto } from '@mc/shared';
import { describe, expect, it } from 'vitest';
import {
  draftFromTask,
  draftToChanges,
  draftToCreateInput,
  duePresets,
  emptyTaskDraft,
  remindPresets,
} from './taskDraft';

const task: TaskDto = {
  id: 1,
  title: 'Nộp báo cáo',
  description: null,
  priority: 'normal',
  due: '2026-12-18T14:00',
  remindAt: '2026-12-18T13:00',
  reminded: false,
  recurrence: null,
  done: false,
  completedAt: null,
  source: 'web',
  createdAt: '2026-12-17T00:00:00.000Z',
  updatedAt: '2026-12-17T00:00:00.000Z',
};

describe('taskDraft', () => {
  it('form → dữ liệu tạo việc', () => {
    expect(draftToCreateInput(emptyTaskDraft({ title: '  Mua sữa ' }))).toEqual({
      title: 'Mua sữa',
      description: null,
      priority: 'normal',
      due: null,
      remindAt: null,
      recurrence: null,
    });
    expect(
      draftToCreateInput(
        emptyTaskDraft({ title: 'A', dueDate: '2026-12-18', dueTime: '09:30', priority: 'high' }),
      ),
    ).toMatchObject({ due: '2026-12-18T09:30', priority: 'high' });
    expect(draftToCreateInput(emptyTaskDraft({ title: 'A', dueDate: '2026-12-18' }))).toMatchObject(
      {
        due: '2026-12-18',
      },
    );
  });

  it('báo lỗi dễ hiểu', () => {
    expect(draftToCreateInput(emptyTaskDraft())).toBe('Nhập tên việc');
    expect(draftToCreateInput(emptyTaskDraft({ title: 'A', dueTime: '09:00' }))).toBe(
      'Chọn ngày hạn trước khi chọn giờ',
    );
    expect(draftToCreateInput(emptyTaskDraft({ title: 'A', remindDate: '2026-12-18' }))).toBe(
      'Giờ nhắc cần cả ngày và giờ',
    );
    expect(draftToCreateInput(emptyTaskDraft({ title: 'A', dueDate: '2026-02-30' }))).toBe(
      'Hạn không hợp lệ',
    );
  });

  it('sửa: chỉ gửi trường đã đổi', () => {
    const d = draftFromTask(task);
    expect(d).toMatchObject({ dueDate: '2026-12-18', dueTime: '14:00', remindTime: '13:00' });
    expect(draftToChanges(d, task)).toEqual({});
    expect(draftToChanges({ ...d, dueTime: '', remindDate: '', remindTime: '' }, task)).toEqual({
      due: '2026-12-18',
      remindAt: null,
    });
    expect(draftToChanges({ ...d, description: ' ghi chú ' }, task)).toEqual({
      description: 'ghi chú',
    });
  });

  it('gợi ý hạn và giờ nhắc', () => {
    expect(duePresets('2026-12-31').map((p) => p.value)).toEqual([
      '2026-12-31',
      '2027-01-01',
      '2027-01-07',
    ]);
    expect(remindPresets(emptyTaskDraft())).toEqual([]);
    expect(
      remindPresets(emptyTaskDraft({ dueDate: '2026-12-18', dueTime: '00:10' })).map(
        (p) => p.value,
      ),
    ).toEqual(['2026-12-18T00:10', '2026-12-17T23:55', '2026-12-17T23:10', '2026-12-17T00:10']);
    expect(remindPresets(emptyTaskDraft({ dueDate: '2026-12-01' })).map((p) => p.value)).toEqual([
      '2026-12-01T08:00',
      '2026-11-30T20:00',
    ]);
  });
});

describe('việc lặp lại', () => {
  it('cần có hạn; chỉ gửi recurrence khi đổi', () => {
    const rule = { freq: 'weekly', interval: 1 } as const;
    expect(draftToCreateInput(emptyTaskDraft({ title: 'x', recurrence: { ...rule } }))).toBe(
      'Việc lặp lại cần có hạn',
    );
    expect(
      draftToCreateInput(
        emptyTaskDraft({ title: 'x', dueDate: '2026-12-18', recurrence: { ...rule } }),
      ),
    ).toMatchObject({ due: '2026-12-18', recurrence: rule });
    const repeating = { ...task, recurrence: { ...rule } };
    expect(draftToChanges(draftFromTask(repeating), repeating)).toEqual({});
    expect(draftToChanges({ ...draftFromTask(repeating), recurrence: null }, repeating)).toEqual({
      recurrence: null,
    });
  });
});
