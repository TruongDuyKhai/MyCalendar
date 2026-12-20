import {
  extractHashtags,
  foldVi,
  listNotesQuerySchema,
  makeExcerpt,
  markdownToPlain,
  noteDisplayTitle,
  noteInputSchema,
  searchTerms,
  type EventRef,
  type ListNotesQuery,
  type NoteDto,
  type NoteInput,
  type NoteListItem,
  type NoteListResponse,
  type NoteSource,
  type NotesSummary,
  type TagCount,
} from '@mc/shared';
import { and, count, desc, eq, gte, inArray, lt, notInArray, sql, type SQL } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { notes, noteTags, tags, type NoteRow } from '../../db/schema/index';
import { fromZodError, notFound, validationError } from '../../lib/errors';
import type { Logger } from '../../lib/logger';
import type { EventsService } from '../events/events.service';

export interface NotesServiceDeps {
  db: Db;
  logger: Logger;
  /** Để kiểm tra/hiển thị sự kiện được gắn */
  events: Pick<EventsService, 'refs'>;
  now?: () => Date;
}

/** Số kết quả khớp tối đa lấy từ FTS trước khi lọc + phân trang. */
const SEARCH_LIMIT = 1000;
const EXCERPT_LENGTH = 160;

const collator = new Intl.Collator('vi');

/** Nội dung sau dòng đầu tiên có chữ (dòng đó đã dùng làm tiêu đề khi ghi chú không có tiêu đề). */
function bodyAfterTitleLine(body: string): string {
  const lines = body.split(/\r?\n/);
  const i = lines.findIndex((line) => markdownToPlain(line) !== '');
  return i < 0 ? '' : lines.slice(i + 1).join('\n');
}

/**
 * Biểu thức MATCH của FTS5: mọi từ đều phải có (AND). Chỉ từ cuối khớp tiền tố (người dùng
 * có thể đang gõ dở); các từ trước phải khớp nguyên từ, nếu không "di cho" sẽ khớp cả "định chốt".
 */
export function ftsQuery(terms: readonly string[]): string {
  // searchTerms() chỉ trả chữ/số nên không cần thoát dấu ngoặc kép.
  return terms.map((t, i) => (i === terms.length - 1 ? `"${t}"*` : `"${t}"`)).join(' ');
}

/** Trọng số BM25 theo cột (title, body, tags): khớp tiêu đề quan trọng nhất. */
const RANK_EXPR = 'bm25(notes_fts, 10.0, 1.0, 5.0)';

export function createNotesService(deps: NotesServiceDeps) {
  const { db } = deps;
  const now = deps.now ?? (() => new Date());

  // ---- tag --------------------------------------------------------------

  function tagsFor(noteIds: readonly number[]): Map<number, string[]> {
    const map = new Map<number, string[]>();
    if (noteIds.length === 0) return map;
    const rows = db
      .select({ noteId: noteTags.noteId, name: tags.name })
      .from(noteTags)
      .innerJoin(tags, eq(tags.id, noteTags.tagId))
      .where(inArray(noteTags.noteId, [...noteIds]))
      .all();
    for (const r of rows) {
      const list = map.get(r.noteId) ?? [];
      list.push(r.name);
      map.set(r.noteId, list);
    }
    for (const list of map.values()) list.sort(collator.compare);
    return map;
  }

  function setTags(noteId: number, names: readonly string[]): void {
    db.delete(noteTags).where(eq(noteTags.noteId, noteId)).run();
    const unique = [...new Set(names)];
    if (unique.length === 0) return;
    db.insert(tags)
      .values(unique.map((name) => ({ name })))
      .onConflictDoNothing()
      .run();
    const ids = db.select({ id: tags.id }).from(tags).where(inArray(tags.name, unique)).all();
    db.insert(noteTags)
      .values(ids.map((t) => ({ noteId, tagId: t.id })))
      .run();
  }

  /** Xoá tag không còn ghi chú nào dùng. */
  function removeOrphanTags(): void {
    db.delete(tags)
      .where(notInArray(tags.id, db.select({ id: noteTags.tagId }).from(noteTags)))
      .run();
  }

  // ---- chỉ mục tìm kiếm (bảng ảo FTS5 notes_fts, rowid = notes.id) ------

  function unindex(noteId: number): void {
    db.run(sql`delete from notes_fts where rowid = ${noteId}`);
  }

  function writeIndex(
    row: Pick<NoteRow, 'id' | 'title' | 'body'>,
    tagNames: readonly string[],
  ): void {
    unindex(row.id);
    db.run(
      sql`insert into notes_fts (rowid, title, body, tags) values (${row.id}, ${foldVi(
        row.title ?? '',
      )}, ${foldVi(row.body)}, ${foldVi(tagNames.join(' '))})`,
    );
  }

  /** Dựng lại chỉ mục nếu số dòng lệch với bảng notes (ví dụ DB được sửa tay). */
  function ensureSearchIndex(): void {
    const noteCount = db.select({ n: count() }).from(notes).get()?.n ?? 0;
    const indexed = db.get<{ n: number }>(sql`select count(*) as n from notes_fts`)?.n ?? 0;
    if (noteCount === indexed) return;
    db.transaction(() => {
      db.run(sql`delete from notes_fts`);
      const rows = db
        .select({ id: notes.id, title: notes.title, body: notes.body })
        .from(notes)
        .all();
      const tagMap = tagsFor(rows.map((r) => r.id));
      for (const row of rows) writeIndex(row, tagMap.get(row.id) ?? []);
    });
    deps.logger.info(
      { notes: noteCount, indexedBefore: indexed },
      'Đã dựng lại chỉ mục tìm kiếm ghi chú',
    );
  }

  // ---- chuyển đổi -------------------------------------------------------

  function findRow(id: number): NoteRow {
    const row = db.select().from(notes).where(eq(notes.id, id)).get();
    if (!row) throw notFound(`Không tìm thấy ghi chú #${id}`);
    return row;
  }

  function eventRefs(rows: readonly NoteRow[]): Map<number, EventRef> {
    const ids = rows.map((r) => r.eventId).filter((id): id is number => id !== null);
    return deps.events.refs(ids);
  }

  function toDto(row: NoteRow, tagNames: string[], event: EventRef | null): NoteDto {
    return {
      id: row.id,
      title: row.title,
      body: row.body,
      tags: tagNames,
      pinned: row.pinned,
      inbox: row.inbox,
      event,
      source: row.source,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  function toListItems(rows: readonly NoteRow[], terms: readonly string[]): NoteListItem[] {
    const tagMap = tagsFor(rows.map((r) => r.id));
    const refs = eventRefs(rows);
    return rows.map((row) => {
      const { body, ...dto } = toDto(
        row,
        tagMap.get(row.id) ?? [],
        row.eventId === null ? null : (refs.get(row.eventId) ?? null),
      );
      const source = row.title ? body : bodyAfterTitleLine(body);
      return {
        ...dto,
        displayTitle: noteDisplayTitle(row),
        excerpt: makeExcerpt(markdownToPlain(source), terms, EXCERPT_LENGTH),
      };
    });
  }

  function parseInput(input: NoteInput) {
    const parsed = noteInputSchema.safeParse(input);
    if (!parsed.success) throw fromZodError(parsed.error);
    const p = parsed.data;
    if (p.eventId != null && !deps.events.refs([p.eventId]).has(p.eventId)) {
      throw validationError([{ path: 'eventId', message: `Không có sự kiện #${p.eventId}` }]);
    }
    return p;
  }

  function assertHasContent(title: string | null, body: string): void {
    if (!title && body.trim() === '') {
      throw validationError([{ path: 'body', message: 'Cần có tiêu đề hoặc nội dung' }]);
    }
  }

  ensureSearchIndex();

  const service = {
    get(id: number): NoteDto {
      const row = findRow(id);
      const event = row.eventId === null ? null : (eventRefs([row]).get(row.eventId) ?? null);
      return toDto(row, tagsFor([id]).get(id) ?? [], event);
    },

    /**
     * Danh sách ghi chú. Có `q` thì xếp theo độ khớp (FTS5, không phân biệt dấu, khớp tiền tố);
     * không có thì ghi chú ghim lên đầu, còn lại theo lần sửa gần nhất.
     */
    list(query: ListNotesQuery = {}): NoteListResponse {
      const parsed = listNotesQuerySchema.safeParse(query);
      if (!parsed.success) throw fromZodError(parsed.error);
      const q = parsed.data;

      const conditions: SQL[] = [];
      if (q.filter === 'inbox') conditions.push(eq(notes.inbox, true));
      if (q.filter === 'pinned') conditions.push(eq(notes.pinned, true));
      if (q.eventId !== undefined) conditions.push(eq(notes.eventId, q.eventId));
      if (q.tag !== undefined) {
        conditions.push(
          inArray(
            notes.id,
            db
              .select({ id: noteTags.noteId })
              .from(noteTags)
              .innerJoin(tags, eq(tags.id, noteTags.tagId))
              .where(eq(tags.name, q.tag)),
          ),
        );
      }

      const terms = q.q ? searchTerms(q.q) : [];
      if (terms.length === 0) {
        const where = and(...conditions);
        const total = db.select({ n: count() }).from(notes).where(where).get()?.n ?? 0;
        const rows = db
          .select()
          .from(notes)
          .where(where)
          .orderBy(desc(notes.pinned), desc(notes.updatedAt), desc(notes.id))
          .limit(q.limit)
          .offset(q.offset)
          .all();
        return { items: toListItems(rows, []), total };
      }

      const ranked = db
        .all<{ id: number }>(
          sql`select rowid as id from notes_fts where notes_fts match ${ftsQuery(terms)} order by ${sql.raw(RANK_EXPR)} limit ${SEARCH_LIMIT}`,
        )
        .map((r) => r.id);
      if (ranked.length === 0) return { items: [], total: 0 };

      const allowed = new Set(
        db
          .select({ id: notes.id })
          .from(notes)
          .where(and(inArray(notes.id, ranked), ...conditions))
          .all()
          .map((r) => r.id),
      );
      const ordered = ranked.filter((id) => allowed.has(id));
      const pageIds = ordered.slice(q.offset, q.offset + q.limit);
      const byId = new Map(
        pageIds.length === 0
          ? []
          : db
              .select()
              .from(notes)
              .where(inArray(notes.id, pageIds))
              .all()
              .map((r) => [r.id, r] as const),
      );
      const rows = pageIds.map((id) => byId.get(id)).filter((r): r is NoteRow => r !== undefined);
      return { items: toListItems(rows, terms), total: ordered.length };
    },

    /** Ghi chú tạo hoặc sửa trong [fromMs, toMs), mới sửa trước (tổng kết tuần, tóm tắt AI). */
    changedBetween(fromMs: number, toMs: number, limit = 50): NoteDto[] {
      const rows = db
        .select()
        .from(notes)
        .where(and(gte(notes.updatedAt, new Date(fromMs)), lt(notes.updatedAt, new Date(toMs))))
        .orderBy(desc(notes.updatedAt), desc(notes.id))
        .limit(limit)
        .all();
      const tagMap = tagsFor(rows.map((r) => r.id));
      const refs = eventRefs(rows);
      return rows.map((r) =>
        toDto(r, tagMap.get(r.id) ?? [], r.eventId === null ? null : (refs.get(r.eventId) ?? null)),
      );
    },

    /** Số lượng cho bộ lọc + danh sách tag (nhiều ghi chú nhất trước). */
    summary(): NotesSummary {
      const counts = db
        .select({
          total: count(),
          inbox: sql<number>`coalesce(sum(${notes.inbox}), 0)`,
          pinned: sql<number>`coalesce(sum(${notes.pinned}), 0)`,
        })
        .from(notes)
        .get();
      const tagCounts: TagCount[] = db
        .select({ name: tags.name, count: count(noteTags.noteId) })
        .from(tags)
        .innerJoin(noteTags, eq(noteTags.tagId, tags.id))
        .groupBy(tags.id)
        .all()
        .sort((a, b) => b.count - a.count || collator.compare(a.name, b.name));
      return {
        total: counts?.total ?? 0,
        inbox: Number(counts?.inbox ?? 0),
        pinned: Number(counts?.pinned ?? 0),
        tags: tagCounts,
      };
    },

    create(input: NoteInput, source: NoteSource): NoteDto {
      const p = parseInput(input);
      const title = p.title ?? null;
      const body = p.body ?? '';
      assertHasContent(title, body);
      const ts = now();

      const id = db.transaction(() => {
        const row = db
          .insert(notes)
          .values({
            title,
            body,
            pinned: p.pinned ?? false,
            inbox: p.inbox ?? false,
            eventId: p.eventId ?? null,
            source,
            createdAt: ts,
            updatedAt: ts,
          })
          .returning()
          .all()[0];
        if (!row) throw new Error('Không tạo được ghi chú');
        setTags(row.id, p.tags ?? []);
        writeIndex(row, p.tags ?? []);
        return row.id;
      });
      deps.logger.info({ noteId: id, source }, 'Đã tạo ghi chú');
      return service.get(id);
    },

    /**
     * Sửa một phần: chỉ trường có mặt mới đổi. `updatedAt` chỉ đổi khi nội dung
     * (tiêu đề, nội dung, tag, sự kiện gắn) đổi; ghim/bỏ khỏi Hộp thư không tính.
     */
    update(id: number, input: NoteInput): NoteDto {
      const current = findRow(id);
      const p = parseInput(input);
      const title = p.title !== undefined ? p.title : current.title;
      const body = p.body ?? current.body;
      assertHasContent(title, body);
      const contentChanged =
        p.title !== undefined ||
        p.body !== undefined ||
        p.tags !== undefined ||
        p.eventId !== undefined;

      db.transaction(() => {
        const row = db
          .update(notes)
          .set({
            title,
            body,
            pinned: p.pinned ?? current.pinned,
            inbox: p.inbox ?? current.inbox,
            eventId: p.eventId !== undefined ? p.eventId : current.eventId,
            updatedAt: contentChanged ? now() : current.updatedAt,
          })
          .where(eq(notes.id, id))
          .returning()
          .all()[0];
        if (!row) throw notFound(`Không tìm thấy ghi chú #${id}`);
        if (p.tags !== undefined) {
          setTags(id, p.tags);
          removeOrphanTags();
        }
        writeIndex(row, p.tags ?? tagsFor([id]).get(id) ?? []);
      });
      return service.get(id);
    },

    remove(id: number): NoteDto {
      const dto = service.get(id);
      db.transaction(() => {
        db.delete(notes).where(eq(notes.id, id)).run();
        unindex(id);
        removeOrphanTags();
      });
      deps.logger.info({ noteId: id }, 'Đã xoá ghi chú');
      return dto;
    },

    /** Lưu nhanh vào Hộp thư (tin nhắn DM Discord): #tag trong nội dung thành tag. */
    quickCapture(text: string, source: NoteSource): NoteDto {
      return service.create(
        { body: text.trim(), tags: extractHashtags(text), inbox: true },
        source,
      );
    },
  };

  return service;
}

export type NotesService = ReturnType<typeof createNotesService>;
