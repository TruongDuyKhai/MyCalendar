import type { NoteSource } from '@mc/shared';
import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';
import { events } from './events';

/**
 * Ghi chú (markdown).
 * - inbox: lưu nhanh (DM Discord) và chưa được xử lý.
 * - event_id: gắn với một sự kiện; sự kiện bị xoá thì tự về NULL.
 * Chỉ mục tìm kiếm toàn văn nằm ở bảng ảo FTS5 `notes_fts` (migration 0003, do notes.service cập nhật).
 */
export const notes = sqliteTable(
  'notes',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    title: text('title'),
    body: text('body').notNull(),
    pinned: integer('pinned', { mode: 'boolean' }).notNull(),
    inbox: integer('inbox', { mode: 'boolean' }).notNull(),
    eventId: integer('event_id').references(() => events.id, { onDelete: 'set null' }),
    source: text('source').$type<NoteSource>().notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [index('notes_updated_at_idx').on(t.updatedAt), index('notes_event_id_idx').on(t.eventId)],
);

/** Tag dùng chung (tên chữ thường, duy nhất). Tag không còn ghi chú nào sẽ bị dọn. */
export const tags = sqliteTable(
  'tags',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    name: text('name').notNull(),
  },
  (t) => [uniqueIndex('tags_name_uq').on(t.name)],
);

export const noteTags = sqliteTable(
  'note_tags',
  {
    noteId: integer('note_id')
      .notNull()
      .references(() => notes.id, { onDelete: 'cascade' }),
    tagId: integer('tag_id')
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.noteId, t.tagId] }), index('note_tags_tag_id_idx').on(t.tagId)],
);

export type NoteRow = typeof notes.$inferSelect;
