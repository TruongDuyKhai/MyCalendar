import type { Recurrence, TaskPriority, TaskSource } from '@mc/shared';
import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * Việc cần làm.
 * - due_at: hạn (UTC). due_has_time = false: hạn trong ngày, due_at = 00:00 của ngày đó (APP_TIMEZONE).
 * - remind_at: giờ nhắc (một lần). remind_sent_at khác NULL = đã gửi / đã nhận việc gửi, hoặc giờ
 *   nhắc đã qua lúc đặt (không nhắc "hồi tố"). Đổi giờ nhắc hoặc hoãn thì remind_sent_at về NULL.
 * - completed_at: khác NULL = đã xong.
 * - recurrence: việc lặp lại (cần có hạn). Xong thì tạo việc mới ở hạn kế tiếp, quy tắc chuyển sang việc mới.
 */
export const tasks = sqliteTable(
  'tasks',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    title: text('title').notNull(),
    description: text('description'),
    priority: text('priority').$type<TaskPriority>().notNull(),
    dueAt: integer('due_at', { mode: 'timestamp_ms' }),
    dueHasTime: integer('due_has_time', { mode: 'boolean' }).notNull(),
    remindAt: integer('remind_at', { mode: 'timestamp_ms' }),
    remindSentAt: integer('remind_sent_at', { mode: 'timestamp_ms' }),
    /** Số lần gửi nhắc lỗi liên tiếp của giờ nhắc hiện tại */
    remindAttempts: integer('remind_attempts').notNull(),
    completedAt: integer('completed_at', { mode: 'timestamp_ms' }),
    recurrence: text('recurrence', { mode: 'json' }).$type<Recurrence>(),
    source: text('source').$type<TaskSource>().notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [
    index('tasks_completed_at_idx').on(t.completedAt),
    index('tasks_due_at_idx').on(t.dueAt),
    index('tasks_remind_at_idx').on(t.remindAt),
  ],
);

export type TaskRow = typeof tasks.$inferSelect;
