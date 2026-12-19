import { z } from 'zod';
import { makeExcerpt, markdownToPlain } from '../text';
import type { EventRef } from './events';

export const NOTE_TITLE_MAX = 200;
export const NOTE_BODY_MAX = 50_000;
export const MAX_TAGS_PER_NOTE = 10;
export const TAG_MAX_LENGTH = 32;
/** Tag: chữ (có dấu), số, "-", "_", "/" — không khoảng trắng. Lưu dạng chữ thường. */
export const TAG_REGEX = /^[\p{L}\p{N}_\-/]+$/u;

export const NOTE_SOURCES = ['web', 'discord'] as const;
export type NoteSource = (typeof NOTE_SOURCES)[number];

/** all: mọi ghi chú · inbox: Hộp thư (lưu nhanh, chưa xử lý) · pinned: đã ghim */
export const NOTE_FILTERS = ['all', 'inbox', 'pinned'] as const;
export type NoteFilter = (typeof NOTE_FILTERS)[number];

/** "#Việc-Nhà " → "việc-nhà" */
export function normalizeTag(raw: string): string {
  return raw.trim().replace(/^#+/, '').normalize('NFC').toLowerCase();
}

export const tagNameSchema = z
  .string()
  .transform(normalizeTag)
  .pipe(
    z
      .string()
      .min(1, 'Tag không được trống')
      .max(TAG_MAX_LENGTH, `Tag tối đa ${TAG_MAX_LENGTH} ký tự`)
      .regex(TAG_REGEX, 'Tag chỉ gồm chữ, số và - _ /'),
  );

/**
 * Dữ liệu tạo/sửa ghi chú. Mọi trường đều tuỳ chọn:
 * - POST: trường thiếu lấy mặc định (cần có tiêu đề hoặc nội dung).
 * - PATCH: chỉ trường có mặt mới được đổi.
 * Cố ý KHÔNG dùng `.default()`: zod 4 điền default cả trong trường optional, sẽ phá ngữ nghĩa PATCH.
 */
export const noteInputSchema = z.object({
  title: z
    .string()
    .trim()
    .max(NOTE_TITLE_MAX, `Tiêu đề tối đa ${NOTE_TITLE_MAX} ký tự`)
    .nullable()
    .transform((v) => (v ? v.normalize('NFC') : null))
    .optional(),
  body: z
    .string()
    .max(NOTE_BODY_MAX, `Nội dung tối đa ${NOTE_BODY_MAX} ký tự`)
    .transform((v) => v.normalize('NFC'))
    .optional(),
  tags: z.array(tagNameSchema).max(MAX_TAGS_PER_NOTE, `Tối đa ${MAX_TAGS_PER_NOTE} tag`).optional(),
  pinned: z.boolean().optional(),
  inbox: z.boolean().optional(),
  /** Gắn với sự kiện (null = bỏ gắn) */
  eventId: z.number().int().positive().nullable().optional(),
});

export type NoteInput = z.input<typeof noteInputSchema>;

export interface NoteDto {
  id: number;
  title: string | null;
  /** Markdown */
  body: string;
  tags: string[];
  pinned: boolean;
  inbox: boolean;
  /** Sự kiện được gắn (null nếu không gắn hoặc sự kiện đã bị xoá) */
  event: EventRef | null;
  source: NoteSource;
  createdAt: string;
  updatedAt: string;
}

/** Một dòng trong danh sách: không kèm toàn bộ nội dung, chỉ có đoạn trích. */
export interface NoteListItem extends Omit<NoteDto, 'body'> {
  displayTitle: string;
  excerpt: string;
}

export interface NoteListResponse {
  items: NoteListItem[];
  total: number;
}

export interface TagCount {
  name: string;
  count: number;
}

export interface NotesSummary {
  total: number;
  inbox: number;
  pinned: number;
  tags: TagCount[];
}

/** GET /api/notes?q=&tag=&filter=&eventId=&limit=&offset= */
export const listNotesQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  tag: tagNameSchema.optional(),
  filter: z.enum(NOTE_FILTERS).default('all'),
  eventId: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
  offset: z.coerce.number().int().min(0).default(0),
});

export type ListNotesQuery = z.input<typeof listNotesQuerySchema>;

/** Tiêu đề hiển thị: tiêu đề, hoặc dòng có chữ đầu tiên của nội dung. */
export function noteDisplayTitle(note: { title: string | null; body: string }, max = 80): string {
  if (note.title) return note.title;
  for (const line of note.body.split(/\r?\n/)) {
    const plain = markdownToPlain(line);
    if (plain) return makeExcerpt(plain, [], max);
  }
  return 'Ghi chú trống';
}
