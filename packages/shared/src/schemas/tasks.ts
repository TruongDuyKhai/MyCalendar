import { z } from 'zod';
import { recurrenceSchema, type Recurrence } from './recurrence';
import { makeExcerpt, markdownToPlain } from '../text';
import { WALL_DATE_REGEX, WALL_DATETIME_REGEX } from './events';

/*
 * Việc cần làm (task). Thời gian theo quy ước "wall time" như sự kiện (xem schemas/events.ts):
 *   due:      'YYYY-MM-DD' (hạn trong ngày) hoặc 'YYYY-MM-DDTHH:mm' (hạn có giờ)
 *   remindAt: 'YYYY-MM-DDTHH:mm' (nhắc một lần qua Discord; độc lập với hạn)
 */

export const TASK_TITLE_MAX = 200;
export const TASK_DESCRIPTION_MAX = 5000;

export const TASK_PRIORITIES = ['high', 'normal', 'low'] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];
export const TASK_PRIORITY_LABELS: Record<TaskPriority, string> = {
  high: 'Cao',
  normal: 'Bình thường',
  low: 'Thấp',
};

export const TASK_SOURCES = ['web', 'discord'] as const;
export type TaskSource = (typeof TASK_SOURCES)[number];

/** open: chưa xong · done: đã xong */
export const TASK_STATUSES = ['open', 'done'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

/** Hoãn nhắc việc tối đa 1 ngày. */
export const MAX_TASK_SNOOZE_MINUTES = 24 * 60;

const dueSchema = z
  .string()
  .refine(
    (v) => WALL_DATE_REGEX.test(v) || WALL_DATETIME_REGEX.test(v),
    'Hạn phải có dạng YYYY-MM-DD hoặc YYYY-MM-DDTHH:mm',
  );

/**
 * Dữ liệu tạo/sửa việc. Mọi trường đều tuỳ chọn:
 * - POST: bắt buộc có `title`, trường thiếu lấy mặc định.
 * - PATCH: chỉ trường có mặt mới được đổi (`done` = đánh dấu xong / mở lại).
 * Cố ý KHÔNG dùng `.default()` (zod 4 điền default cả trong trường optional, phá ngữ nghĩa PATCH).
 */
export const taskInputSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Tên việc không được để trống')
    .max(TASK_TITLE_MAX, `Tên việc tối đa ${TASK_TITLE_MAX} ký tự`)
    .transform((v) => v.normalize('NFC'))
    .optional(),
  description: z
    .string()
    .trim()
    .max(TASK_DESCRIPTION_MAX, `Ghi chú của việc tối đa ${TASK_DESCRIPTION_MAX} ký tự`)
    .nullable()
    .transform((v) => (v ? v.normalize('NFC') : null))
    .optional(),
  priority: z.enum(TASK_PRIORITIES).optional(),
  /** null = bỏ hạn */
  due: dueSchema.nullable().optional(),
  /** null = không nhắc */
  remindAt: z
    .string()
    .regex(WALL_DATETIME_REGEX, 'Giờ nhắc phải có dạng YYYY-MM-DDTHH:mm')
    .nullable()
    .optional(),
  done: z.boolean().optional(),
  /** Lặp lại (cần có hạn). Xong thì việc mới được tạo ở hạn kế tiếp. null = không lặp. */
  recurrence: recurrenceSchema.nullable().optional(),
});

export type TaskInput = z.input<typeof taskInputSchema>;
export type TaskInputParsed = z.output<typeof taskInputSchema>;

export interface TaskDto {
  id: number;
  title: string;
  description: string | null;
  priority: TaskPriority;
  /** Giờ địa phương: 'YYYY-MM-DD' hoặc 'YYYY-MM-DDTHH:mm'; null = không có hạn */
  due: string | null;
  /** Giờ địa phương 'YYYY-MM-DDTHH:mm'; null = không nhắc */
  remindAt: string | null;
  /** Nhắc đã gửi (hoặc giờ nhắc đã qua lúc đặt) */
  reminded: boolean;
  /** Quy tắc lặp (null = không lặp) */
  recurrence: Recurrence | null;
  done: boolean;
  /** ISO 8601 */
  completedAt: string | null;
  source: TaskSource;
  createdAt: string;
  updatedAt: string;
}

export interface TaskListResponse {
  items: TaskDto[];
  total: number;
}

export interface TasksSummary {
  /** Số việc chưa xong */
  open: number;
  overdue: number;
  /** Đến hạn hôm nay (chưa quá giờ) */
  today: number;
}

/** GET /api/tasks?status=open|done&limit=&offset= */
export const listTasksQuerySchema = z.object({
  status: z.enum(TASK_STATUSES).default('open'),
  limit: z.coerce.number().int().min(1).max(500).default(200),
  offset: z.coerce.number().int().min(0).default(0),
});
export type ListTasksQuery = z.input<typeof listTasksQuerySchema>;

/** overdue: quá hạn · today: hạn hôm nay · upcoming: hạn sau hôm nay · someday: không hạn */
export type TaskBucket = 'overdue' | 'today' | 'upcoming' | 'someday' | 'done';

/**
 * Phân nhóm một việc theo thời điểm hiện tại `nowWall` ('YYYY-MM-DDTHH:mm', giờ địa phương).
 * Hạn trong ngày chỉ quá hạn từ ngày hôm sau; hạn có giờ quá hạn ngay sau giờ đó.
 */
export function taskBucket(
  task: { due: string | null; done: boolean },
  nowWall: string,
): TaskBucket {
  if (task.done) return 'done';
  if (!task.due) return 'someday';
  const today = nowWall.slice(0, 10);
  const dueDate = task.due.slice(0, 10);
  if (dueDate < today) return 'overdue';
  if (dueDate > today) return 'upcoming';
  return task.due.length > 10 && task.due < nowWall ? 'overdue' : 'today';
}

const PRIORITY_RANK: Record<TaskPriority, number> = { high: 0, normal: 1, low: 2 };

/**
 * Thứ tự việc chưa xong: hạn sớm trước (không hạn xếp cuối; cùng ngày thì hạn cả ngày trước
 * hạn có giờ), rồi ưu tiên cao trước, rồi việc tạo trước.
 */
export function compareOpenTasks(
  a: { id: number; due: string | null; priority: TaskPriority },
  b: { id: number; due: string | null; priority: TaskPriority },
): number {
  if (a.due !== b.due) {
    if (a.due === null) return 1;
    if (b.due === null) return -1;
    return a.due < b.due ? -1 : 1;
  }
  return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || a.id - b.id;
}

const WEEKDAYS_VI = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
const pad2 = (n: number) => String(n).padStart(2, '0');

function wallDateToUtc(date: string): Date {
  return new Date(
    Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))),
  );
}

/** Số ngày từ ngày `from` đến ngày `to` ('YYYY-MM-DD'). */
export function wallDayDiff(from: string, to: string): number {
  return Math.round((wallDateToUtc(to).getTime() - wallDateToUtc(from).getTime()) / 86_400_000);
}

/** Nhãn hạn: "Hôm nay 14:00", "Ngày mai", "Hôm qua", "Thứ Sáu, 18/12", "Thứ Hai, 04/01/2027". */
export function formatDueLabel(due: string, today: string): string {
  const date = due.slice(0, 10);
  const time = due.length > 10 ? due.slice(11, 16) : null;
  const diff = wallDayDiff(today, date);
  let day: string;
  if (diff === 0) day = 'Hôm nay';
  else if (diff === 1) day = 'Ngày mai';
  else if (diff === -1) day = 'Hôm qua';
  else {
    const d = wallDateToUtc(date);
    day = `${WEEKDAYS_VI[d.getUTCDay()]}, ${pad2(d.getUTCDate())}/${pad2(d.getUTCMonth() + 1)}`;
    if (date.slice(0, 4) !== today.slice(0, 4)) day += `/${d.getUTCFullYear()}`;
  }
  return time ? `${day} ${time}` : day;
}

/**
 * Tên + ghi chú của việc khi chuyển từ một ghi chú (Hộp thư):
 * tiêu đề của ghi chú, hoặc dòng có chữ đầu tiên (phần còn lại thành ghi chú của việc).
 */
export function taskFieldsFromNote(note: { id: number; title: string | null; body: string }): {
  title: string;
  description: string | null;
} {
  const body = note.body.trim();
  // Tiêu đề ghi chú tối đa 200 ký tự = TASK_TITLE_MAX nên dùng nguyên được.
  if (note.title) return { title: note.title, description: body || null };
  const lines = note.body.split(/\r?\n/);
  const i = lines.findIndex((line) => markdownToPlain(line) !== '');
  if (i < 0) return { title: `Ghi chú #${note.id}`, description: body || null };
  const first = markdownToPlain(lines[i] ?? '');
  if (first.length > TASK_TITLE_MAX) {
    // makeExcerpt có thể thêm "…" sau đúng `max` ký tự nên chừa 1 ký tự.
    return { title: makeExcerpt(first, [], TASK_TITLE_MAX - 1), description: body };
  }
  return {
    title: first,
    description:
      lines
        .slice(i + 1)
        .join('\n')
        .trim() || null,
  };
}
