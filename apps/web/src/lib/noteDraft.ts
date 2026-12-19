import { MAX_TAGS_PER_NOTE, tagNameSchema, type NoteDto, type NoteInput } from '@mc/shared';

/** Trạng thái đang soạn của một ghi chú (mọi trường đều được tự lưu). */
export interface NoteDraft {
  title: string;
  body: string;
  tags: string[];
  pinned: boolean;
  inbox: boolean;
  eventId: number | null;
}

export function emptyNoteDraft(tags: readonly string[] = []): NoteDraft {
  return { title: '', body: '', tags: [...tags], pinned: false, inbox: false, eventId: null };
}

export function draftFromNote(note: NoteDto): NoteDraft {
  return {
    title: note.title ?? '',
    body: note.body,
    tags: [...note.tags],
    pinned: note.pinned,
    inbox: note.inbox,
    eventId: note.event?.id ?? null,
  };
}

/** Server chỉ nhận ghi chú có tiêu đề hoặc nội dung. */
export function hasContent(d: NoteDraft): boolean {
  return d.title.trim() !== '' || d.body.trim() !== '';
}

export function draftToCreateInput(d: NoteDraft): NoteInput {
  return {
    title: d.title.trim() || null,
    body: d.body,
    tags: d.tags,
    pinned: d.pinned,
    inbox: d.inbox,
    eventId: d.eventId,
  };
}

const sameTags = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && [...a].sort().join('\n') === [...b].sort().join('\n');

/** Chỉ những trường khác với bản đã lưu (dùng cho PATCH). */
export function draftChanges(d: NoteDraft, saved: NoteDraft): NoteInput {
  const out: NoteInput = {};
  if (d.title.trim() !== saved.title.trim()) out.title = d.title.trim() || null;
  if (d.body !== saved.body) out.body = d.body;
  if (!sameTags(d.tags, saved.tags)) out.tags = d.tags;
  if (d.pinned !== saved.pinned) out.pinned = d.pinned;
  if (d.inbox !== saved.inbox) out.inbox = d.inbox;
  if (d.eventId !== saved.eventId) out.eventId = d.eventId;
  return out;
}

export function isDirty(d: NoteDraft, saved: NoteDraft): boolean {
  return Object.keys(draftChanges(d, saved)).length > 0;
}

/** Thêm tag (chuẩn hoá như server). Trả về lỗi để hiển thị nếu không hợp lệ. */
export function addTag(
  tags: readonly string[],
  raw: string,
): { tags: string[]; error: string | null } {
  const parsed = tagNameSchema.safeParse(raw);
  if (!parsed.success) {
    return { tags: [...tags], error: parsed.error.issues[0]?.message ?? 'Tag không hợp lệ' };
  }
  if (tags.includes(parsed.data)) return { tags: [...tags], error: null };
  if (tags.length >= MAX_TAGS_PER_NOTE) {
    return { tags: [...tags], error: `Tối đa ${MAX_TAGS_PER_NOTE} tag` };
  }
  return { tags: [...tags, parsed.data], error: null };
}

/**
 * Thêm lần lượt nhiều tag (ví dụ khi dán "a b c"). Dừng ở tag sai đầu tiên:
 * `remaining` là tag sai đó và các tag sau nó, để giữ lại trong ô nhập cho người dùng sửa.
 */
export function addTags(
  tags: readonly string[],
  raws: readonly string[],
): { tags: string[]; error: string | null; remaining: string[] } {
  let current = [...tags];
  for (let i = 0; i < raws.length; i++) {
    const result = addTag(current, raws[i] ?? '');
    if (result.error) return { tags: current, error: result.error, remaining: raws.slice(i) };
    current = result.tags;
  }
  return { tags: current, error: null, remaining: [] };
}
