import type { DigestKind } from '@mc/shared';
import { integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

/** sending: đang gửi · sent: đã gửi · failed: lỗi (thử lại tới khi attempts đạt giới hạn) */
export type DigestDeliveryStatus = 'sending' | 'sent' | 'failed';

/**
 * Nhật ký gửi bản tin. Khoá UNIQUE (kind, date) đảm bảo mỗi loại bản tin chỉ gửi một lần mỗi ngày,
 * kể cả khi server khởi động lại.
 */
export const digestDeliveries = sqliteTable(
  'digest_deliveries',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    kind: text('kind').$type<DigestKind>().notNull(),
    /** Ngày của bản tin, 'YYYY-MM-DD' theo APP_TIMEZONE */
    date: text('date').notNull(),
    status: text('status').$type<DigestDeliveryStatus>().notNull(),
    attempts: integer('attempts').notNull(),
    lastError: text('last_error'),
    sentAt: integer('sent_at', { mode: 'timestamp_ms' }),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [uniqueIndex('digest_deliveries_kind_date_uq').on(t.kind, t.date)],
);

export type DigestDeliveryRow = typeof digestDeliveries.$inferSelect;
