import { describe, expect, it } from 'vitest';
import {
  compareOpenTasks,
  formatDueLabel,
  taskBucket,
  taskFieldsFromNote,
  taskInputSchema,
  wallDayDiff,
  type TaskPriority,
} from './tasks';

describe('taskInputSchema', () => {
  it('chấp nhận hạn trong ngày hoặc có giờ, chuẩn hoá chữ', () => {
    const r = taskInputSchema.parse({
      title: '  Nộp báo cáo ',
      description: '   ',
      due: '2026-12-18T14:00',
      remindAt: '2026-12-18T13:00',
    });
    expect(r).toEqual({
      title: 'Nộp báo cáo',
      description: null,
      due: '2026-12-18T14:00',
      remindAt: '2026-12-18T13:00',
    });
    expect(taskInputSchema.parse({ due: '2026-12-18' }).due).toBe('2026-12-18');
    expect(taskInputSchema.parse({ due: null, remindAt: null })).toEqual({
      due: null,
      remindAt: null,
    });
  });

  it('không tự điền mặc định (giữ ngữ nghĩa PATCH)', () => {
    expect(taskInputSchema.parse({})).toEqual({});
    expect(taskInputSchema.parse({ done: true })).toEqual({ done: true });
  });

  it('từ chối dữ liệu sai', () => {
    expect(taskInputSchema.safeParse({ title: '  ' }).success).toBe(false);
    expect(taskInputSchema.safeParse({ due: '18/12/2026' }).success).toBe(false);
    expect(taskInputSchema.safeParse({ remindAt: '2026-12-18' }).success).toBe(false);
    expect(taskInputSchema.safeParse({ priority: 'urgent' }).success).toBe(false);
  });
});

describe('taskBucket', () => {
  const now = '2026-12-17T10:30';
  it('phân nhóm theo hạn', () => {
    expect(taskBucket({ due: null, done: false }, now)).toBe('someday');
    expect(taskBucket({ due: '2026-12-16', done: false }, now)).toBe('overdue');
    expect(taskBucket({ due: '2026-12-17', done: false }, now)).toBe('today');
    expect(taskBucket({ due: '2026-12-17T10:30', done: false }, now)).toBe('today');
    expect(taskBucket({ due: '2026-12-17T10:00', done: false }, now)).toBe('overdue');
    expect(taskBucket({ due: '2026-12-18T00:00', done: false }, now)).toBe('upcoming');
    expect(taskBucket({ due: '2026-12-16', done: true }, now)).toBe('done');
  });
});

describe('compareOpenTasks', () => {
  const t = (id: number, due: string | null, priority: TaskPriority = 'normal') => ({
    id,
    due,
    priority,
  });
  it('hạn sớm trước, không hạn cuối, cùng hạn thì ưu tiên cao trước', () => {
    const list = [
      t(1, null, 'high'),
      t(2, '2026-12-18T09:00'),
      t(3, '2026-12-18'),
      t(4, '2026-12-17', 'low'),
      t(5, '2026-12-17', 'high'),
      t(6, null),
    ];
    expect(list.sort(compareOpenTasks).map((x) => x.id)).toEqual([5, 4, 3, 2, 1, 6]);
  });
});

describe('formatDueLabel', () => {
  const today = '2026-12-17';
  it('ngày tương đối, thứ, năm khác', () => {
    expect(formatDueLabel('2026-12-17T14:00', today)).toBe('Hôm nay 14:00');
    expect(formatDueLabel('2026-12-18', today)).toBe('Ngày mai');
    expect(formatDueLabel('2026-12-16', today)).toBe('Hôm qua');
    expect(formatDueLabel('2026-12-19', today)).toBe('Thứ Bảy, 19/12');
    expect(formatDueLabel('2027-01-04T08:00', today)).toBe('Thứ Hai, 04/01/2027 08:00');
    expect(wallDayDiff('2026-12-31', '2027-01-01')).toBe(1);
  });
});

describe('taskFieldsFromNote', () => {
  it('dùng tiêu đề, hoặc dòng có chữ đầu tiên', () => {
    expect(taskFieldsFromNote({ id: 1, title: 'Mua quà', body: ' chi tiết ' })).toEqual({
      title: 'Mua quà',
      description: 'chi tiết',
    });
    expect(
      taskFieldsFromNote({ id: 2, title: null, body: '\n## Gọi **mẹ**\n- hỏi thăm\n' }),
    ).toEqual({
      title: 'Gọi mẹ',
      description: '- hỏi thăm',
    });
    expect(taskFieldsFromNote({ id: 3, title: null, body: 'mua sữa' })).toEqual({
      title: 'mua sữa',
      description: null,
    });
    expect(taskFieldsFromNote({ id: 4, title: null, body: '---' }).title).toBe('Ghi chú #4');
  });

  it('dòng đầu quá dài: cắt tên, giữ nguyên nội dung làm ghi chú', () => {
    const long = 'chữ '.repeat(80).trim();
    const r = taskFieldsFromNote({ id: 5, title: null, body: long });
    expect(r.title.length).toBeLessThanOrEqual(200);
    expect(r.title.endsWith('…')).toBe(true);
    expect(r.description).toBe(long);
  });
});
