import type { EventColor, EventSource, Recurrence } from '@mc/shared';
import { sql } from 'drizzle-orm';
import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

/**
 * Sự kiện lịch.
 * - Có giờ: start_at/end_at là thời điểm UTC (end không tính).
 * - Cả ngày: start_at = 00:00 ngày đầu, end_at = 00:00 ngày SAU ngày cuối (theo APP_TIMEZONE).
 * - reminder_offsets: mảng JSON số phút nhắc trước, ví dụ [15, 1440].
 * - recurrence: quy tắc lặp (JSON, NULL = không lặp); start_at/end_at là lần diễn ra đầu tiên.
 * - exdates: ngày ('YYYY-MM-DD') của các lần bị bỏ (xoá / sửa riêng một lần).
 * - ics_uid: UID của sự kiện khi nhập từ file .ics (chống nhập trùng); NULL với sự kiện tạo trong app.
 * - countdown: hiện đếm ngược tới lần diễn ra kế tiếp (Tổng quan, bản tin sáng).
 */
export const events = sqliteTable(
  'events',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    title: text('title').notNull(),
    description: text('description'),
    location: text('location'),
    color: text('color').$type<EventColor>(),
    allDay: integer('all_day', { mode: 'boolean' }).notNull(),
    startAt: integer('start_at', { mode: 'timestamp_ms' }).notNull(),
    endAt: integer('end_at', { mode: 'timestamp_ms' }).notNull(),
    reminderOffsets: text('reminder_offsets', { mode: 'json' }).$type<number[]>().notNull(),
    recurrence: text('recurrence', { mode: 'json' }).$type<Recurrence>(),
    exdates: text('exdates', { mode: 'json' })
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'`),
    countdown: integer('countdown', { mode: 'boolean' }).notNull().default(false),
    source: text('source').$type<EventSource>().notNull(),
    icsUid: text('ics_uid'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [
    index('events_start_at_idx').on(t.startAt),
    index('events_end_at_idx').on(t.endAt),
    uniqueIndex('events_ics_uid_idx').on(t.icsUid),
  ],
);

export type EventRow = typeof events.$inferSelect;
