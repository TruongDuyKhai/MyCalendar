import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { events } from './events';

/**
 * - sending: đã nhận việc, đang gửi
 * - sent:    đã gửi
 * - failed:  gửi lỗi (sẽ thử lại tới khi attempts đạt giới hạn)
 * - snoozed: người dùng bấm "Hoãn", gửi lại khi tới fire_at
 * - done:    người dùng bấm "Đã biết" hoặc nhắc đã lỗi thời
 */
export type DeliveryStatus = 'sending' | 'sent' | 'failed' | 'snoozed' | 'done';

/**
 * Nhật ký gửi nhắc. Khoá UNIQUE (event_id, offset_minutes, occurrence_start) đảm bảo mỗi mốc
 * nhắc của mỗi lần diễn ra chỉ được gửi một lần, kể cả khi server khởi động lại.
 */
export const reminderDeliveries = sqliteTable(
  'reminder_deliveries',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    eventId: integer('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    offsetMinutes: integer('offset_minutes').notNull(),
    /** Giờ bắt đầu của lần diễn ra được nhắc (Phase 4: sự kiện lặp có nhiều lần) */
    occurrenceStart: integer('occurrence_start', { mode: 'timestamp_ms' }).notNull(),
    /** Thời điểm cần gửi (lần kế tiếp; bị đẩy lùi khi hoãn) */
    fireAt: integer('fire_at', { mode: 'timestamp_ms' }).notNull(),
    status: text('status').$type<DeliveryStatus>().notNull(),
    attempts: integer('attempts').notNull(),
    lastError: text('last_error'),
    sentAt: integer('sent_at', { mode: 'timestamp_ms' }),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [
    uniqueIndex('reminder_deliveries_key_uq').on(t.eventId, t.offsetMinutes, t.occurrenceStart),
    index('reminder_deliveries_status_idx').on(t.status, t.fireAt),
  ],
);

export type DeliveryRow = typeof reminderDeliveries.$inferSelect;
