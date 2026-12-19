import {
  makeExcerpt,
  noteDisplayTitle,
  normalizeTag,
  type EventRef,
  type NoteDto,
  type NoteFilter,
  type NoteListResponse,
} from '@mc/shared';
import { escapeMarkdown } from 'discord.js';
import { MESSAGE_LIMIT, truncateMessage } from '../lib/text';

interface NoteHeaderInput {
  id: number;
  title: string | null;
  body?: string;
  displayTitle?: string;
  pinned: boolean;
  inbox: boolean;
  tags: string[];
}

/** "#a, b  #C" → ['a', 'b', 'c'] (kiểm tra hợp lệ do schema làm) */
export function splitTagInput(input: string | null | undefined): string[] {
  if (!input) return [];
  return [
    ...new Set(
      input
        .split(/[\s,;]+/)
        .map(normalizeTag)
        .filter(Boolean),
    ),
  ];
}

export const FILTER_HEADINGS: Record<NoteFilter, string> = {
  all: '🗂️ **Ghi chú**',
  inbox: '📥 **Hộp thư**',
  pinned: '📌 **Ghi chú đã ghim**',
};

export function formatTags(tags: readonly string[]): string {
  return tags.map((t) => `#${t}`).join(' ');
}

/** "📅 Họp nhóm · 18/12 09:00 `#3`" */
export function formatEventRef(ref: EventRef): string {
  const [, month, day] = ref.start.slice(0, 10).split('-');
  const when = ref.allDay ? `${day}/${month}` : `${day}/${month} ${ref.start.slice(11, 16)}`;
  return `📅 ${escapeMarkdown(ref.title)} · ${when} \`#${ref.id}\``;
}

/** "`#12` 📌 **Tiêu đề** · #tag" */
export function formatNoteHeader(note: NoteHeaderInput): string {
  const title = note.displayTitle ?? noteDisplayTitle({ title: note.title, body: note.body ?? '' });
  const badges = `${note.pinned ? '📌 ' : ''}${note.inbox ? '📥 ' : ''}`;
  const tags = note.tags.length ? ` · ${formatTags(note.tags)}` : '';
  return `\`#${note.id}\` ${badges}**${escapeMarkdown(title)}**${tags}`;
}

/** Danh sách ngắn gọn; cắt bớt để vừa một tin nhắn Discord. */
export function formatNoteList(res: NoteListResponse, heading: string, emptyText: string): string {
  if (res.items.length === 0) return `${heading}\n${emptyText}`;
  const lines = [`${heading} (${res.total})`];
  let length = lines[0]!.length;
  let shown = 0;
  for (const item of res.items) {
    const excerpt = item.excerpt ? `\n   ${escapeMarkdown(makeExcerpt(item.excerpt, [], 90))}` : '';
    const line = formatNoteHeader(item) + excerpt;
    if (length + line.length + 1 > MESSAGE_LIMIT - 80) break;
    lines.push(line);
    length += line.length + 1;
    shown++;
  }
  const rest = res.total - shown;
  if (rest > 0) lines.push(`_… và ${rest} ghi chú khác, xem đầy đủ trên web._`);
  return lines.join('\n');
}

/** Toàn bộ ghi chú (nội dung markdown giữ nguyên, cắt nếu quá dài). */
export function formatNoteFull(note: NoteDto): string {
  const header = [`📝 ${formatNoteHeader(note)}`];
  if (note.event) header.push(formatEventRef(note.event));
  const head = header.join('\n');
  const body = note.body.trim() ? note.body.trim() : '_(không có nội dung)_';
  return `${head}\n\n${truncateMessage(body, MESSAGE_LIMIT - head.length - 2)}`;
}

/** Trả lời khi lưu nhanh từ DM. */
export function formatCaptureReply(note: NoteDto, droppedAttachments: boolean): string {
  const lines = [`📥 Đã lưu vào Hộp thư \`#${note.id}\``];
  if (note.tags.length) lines[0] += ` · ${formatTags(note.tags)}`;
  if (droppedAttachments) lines.push('⚠️ Tệp đính kèm chưa được hỗ trợ nên không được lưu.');
  return lines.join('\n');
}
