import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * Cài đặt theo nhóm: key = tên nhóm (xem SETTINGS_DEFAULTS trong @mc/shared), value = JSON.
 * Không có dòng = dùng mặc định. updated_at dùng để không gửi bản tin "hồi tố" khi vừa đổi giờ.
 */
export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
});
