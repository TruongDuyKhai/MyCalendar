import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

/**
 * Thói quen.
 * - weekdays: các thứ cần làm (JSON, ISO 1 = Thứ Hai … 7 = Chủ Nhật).
 * - start_date: ngày bắt đầu theo dõi 'YYYY-MM-DD' (APP_TIMEZONE); check-in bù trước ngày này thì lùi lại.
 * - archived_at: khác NULL = đã lưu trữ (không hiện trong bản tin, không check-in được).
 */
export const habits = sqliteTable('habits', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  emoji: text('emoji'),
  weekdays: text('weekdays', { mode: 'json' }).$type<number[]>().notNull(),
  startDate: text('start_date').notNull(),
  archivedAt: integer('archived_at', { mode: 'timestamp_ms' }),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
});

export type HabitRow = typeof habits.$inferSelect;

/** Mỗi dòng = đã làm thói quen trong ngày `date` ('YYYY-MM-DD'). Xoá thói quen thì xoá theo. */
export const habitCheckins = sqliteTable(
  'habit_checkins',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    habitId: integer('habit_id')
      .notNull()
      .references(() => habits.id, { onDelete: 'cascade' }),
    date: text('date').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [
    uniqueIndex('habit_checkins_habit_date_uq').on(t.habitId, t.date),
    index('habit_checkins_date_idx').on(t.date),
  ],
);
