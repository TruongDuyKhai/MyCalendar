import type { NoteDto } from '@mc/shared';
import { describe, expect, it } from 'vitest';
import {
  addTag,
  addTags,
  draftChanges,
  draftFromNote,
  draftToCreateInput,
  emptyNoteDraft,
  hasContent,
  isDirty,
} from './noteDraft';

const note: NoteDto = {
  id: 1,
  title: 'Họp',
  body: 'nội dung',
  tags: ['a', 'b'],
  pinned: false,
  inbox: true,
  event: { id: 9, title: 'X', allDay: true, start: '2026-12-20' },
  source: 'discord',
  createdAt: '2026-12-17T00:00:00.000Z',
  updatedAt: '2026-12-17T00:00:00.000Z',
};

describe('noteDraft', () => {
  it('draftFromNote / emptyNoteDraft', () => {
    expect(draftFromNote(note)).toEqual({
      title: 'Họp',
      body: 'nội dung',
      tags: ['a', 'b'],
      pinned: false,
      inbox: true,
      eventId: 9,
    });
    expect(emptyNoteDraft(['học'])).toMatchObject({ title: '', body: '', tags: ['học'] });
  });

  it('hasContent cần tiêu đề hoặc nội dung có chữ', () => {
    expect(hasContent(emptyNoteDraft())).toBe(false);
    expect(hasContent({ ...emptyNoteDraft(), body: '  \n ' })).toBe(false);
    expect(hasContent({ ...emptyNoteDraft(), title: 'a' })).toBe(true);
  });

  it('draftChanges chỉ trả trường đổi; khoảng trắng thừa ở tiêu đề hay thứ tự tag không tính', () => {
    const saved = draftFromNote(note);
    expect(draftChanges({ ...saved, title: ' Họp  ', tags: ['b', 'a'] }, saved)).toEqual({});
    expect(isDirty(saved, saved)).toBe(false);
    expect(
      draftChanges({ ...saved, title: '  ', inbox: false, eventId: null, tags: ['a'] }, saved),
    ).toEqual({ title: null, inbox: false, eventId: null, tags: ['a'] });
  });

  it('draftToCreateInput', () => {
    expect(draftToCreateInput({ ...emptyNoteDraft(['x']), title: '  ', body: 'b' })).toEqual({
      title: null,
      body: 'b',
      tags: ['x'],
      pinned: false,
      inbox: false,
      eventId: null,
    });
  });

  it('addTag chuẩn hoá, bỏ trùng, báo lỗi', () => {
    expect(addTag(['a'], '#Học')).toEqual({ tags: ['a', 'học'], error: null });
    expect(addTag(['a'], 'A')).toEqual({ tags: ['a'], error: null });
    expect(addTag([], 'có cách').error).toBeTruthy();
    const ten = Array.from({ length: 10 }, (_, i) => `t${i}`);
    expect(addTag(ten, 'mới').error).toBe('Tối đa 10 tag');
  });

  it('addTags thêm nhiều tag, dừng ở tag sai đầu tiên', () => {
    expect(addTags(['a'], ['#Thử-Nghiệm', 'học', 'a'])).toEqual({
      tags: ['a', 'thử-nghiệm', 'học'],
      error: null,
      remaining: [],
    });
    const r = addTags([], ['x', 'sai!', 'y']);
    expect(r.tags).toEqual(['x']);
    expect(r.remaining).toEqual(['sai!', 'y']);
    expect(r.error).toBeTruthy();
  });
});
