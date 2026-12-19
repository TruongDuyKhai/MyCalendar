import type { NoteDto, NoteListItem } from '@mc/shared';
import { describe, expect, it } from 'vitest';
import {
  formatCaptureReply,
  formatEventRef,
  formatNoteFull,
  formatNoteHeader,
  formatNoteList,
  splitTagInput,
} from './note-format';

const note: NoteDto = {
  id: 12,
  title: null,
  body: '# Mua sữa\nloại ít đường',
  tags: ['việc-nhà'],
  pinned: true,
  inbox: true,
  event: { id: 3, title: 'Đi chợ', allDay: false, start: '2026-12-18T09:00' },
  source: 'discord',
  createdAt: '2026-12-17T01:00:00.000Z',
  updatedAt: '2026-12-17T01:00:00.000Z',
};

const item = (id: number, excerpt = 'đoạn trích'): NoteListItem => {
  const { body: _body, ...rest } = note;
  return { ...rest, id, displayTitle: `Ghi chú ${id}`, excerpt };
};

describe('note-format', () => {
  it('splitTagInput tách theo dấu cách/phẩy, bỏ #, chữ thường, bỏ trùng', () => {
    expect(splitTagInput(' #Học, việc-nhà  học;X ')).toEqual(['học', 'việc-nhà', 'x']);
    expect(splitTagInput(null)).toEqual([]);
  });

  it('formatNoteHeader dùng dòng đầu khi không có tiêu đề', () => {
    expect(formatNoteHeader(note)).toBe('`#12` 📌 📥 **Mua sữa** · #việc-nhà');
    expect(formatNoteHeader({ ...note, title: 'a*b', pinned: false, inbox: false, tags: [] })).toBe(
      '`#12` **a\\*b**',
    );
  });

  it('formatEventRef', () => {
    expect(formatEventRef({ id: 3, title: 'Họp', allDay: false, start: '2026-12-18T09:00' })).toBe(
      '📅 Họp · 18/12 09:00 `#3`',
    );
    expect(formatEventRef({ id: 4, title: 'Nghỉ', allDay: true, start: '2026-12-24' })).toBe(
      '📅 Nghỉ · 24/12 `#4`',
    );
  });

  it('formatNoteList: rỗng, có dữ liệu, và cắt cho vừa 2000 ký tự', () => {
    expect(formatNoteList({ items: [], total: 0 }, 'H', 'Trống')).toBe('H\nTrống');
    expect(formatNoteList({ items: [item(1)], total: 1 }, 'H', '')).toBe(
      'H (1)\n`#1` 📌 📥 **Ghi chú 1** · #việc-nhà\n   đoạn trích',
    );

    const many = Array.from({ length: 30 }, (_, i) => item(i + 1, 'x'.repeat(150)));
    const text = formatNoteList({ items: many, total: 40 }, 'H', '');
    expect(text.length).toBeLessThanOrEqual(2000);
    expect(text).toMatch(/… và \d+ ghi chú khác/);
  });

  it('formatNoteFull và formatCaptureReply', () => {
    const full = formatNoteFull(note);
    expect(full).toContain('📅 Đi chợ · 18/12 09:00 `#3`');
    expect(full.endsWith('loại ít đường')).toBe(true);
    expect(formatNoteFull({ ...note, body: 'x'.repeat(5000) }).length).toBeLessThanOrEqual(2000);

    expect(formatCaptureReply(note, true)).toBe(
      '📥 Đã lưu vào Hộp thư `#12` · #việc-nhà\n⚠️ Tệp đính kèm chưa được hỗ trợ nên không được lưu.',
    );
  });
});
