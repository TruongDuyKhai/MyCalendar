import { describe, expect, it } from 'vitest';
import { listNotesQuerySchema, noteDisplayTitle, noteInputSchema } from './notes';

describe('noteInputSchema', () => {
  it('chuẩn hoá tag và tiêu đề rỗng', () => {
    expect(noteInputSchema.parse({ title: '   ', tags: ['#Việc-Nhà', ' học '] })).toEqual({
      title: null,
      tags: ['việc-nhà', 'học'],
    });
  });

  it('trường thiếu vẫn thiếu (ngữ nghĩa PATCH)', () => {
    expect(noteInputSchema.parse({ pinned: true })).toEqual({ pinned: true });
  });

  it('từ chối tag sai và quá nhiều tag', () => {
    expect(noteInputSchema.safeParse({ tags: ['có khoảng trắng'] }).success).toBe(false);
    expect(
      noteInputSchema.safeParse({ tags: Array.from({ length: 11 }, (_, i) => `t${i}`) }).success,
    ).toBe(false);
    expect(noteInputSchema.safeParse({ eventId: 0 }).success).toBe(false);
  });
});

describe('listNotesQuerySchema', () => {
  it('mặc định và ép kiểu từ query string', () => {
    expect(listNotesQuerySchema.parse({ limit: '10', tag: '#Học' })).toEqual({
      tag: 'học',
      filter: 'all',
      limit: 10,
      offset: 0,
    });
  });
});

describe('noteDisplayTitle', () => {
  it('ưu tiên tiêu đề, sau đó dòng có chữ đầu tiên', () => {
    expect(noteDisplayTitle({ title: 'Họp', body: 'x' })).toBe('Họp');
    expect(noteDisplayTitle({ title: null, body: '\n\n## **Mua sữa** cho bé\nchi tiết' })).toBe(
      'Mua sữa cho bé',
    );
    expect(noteDisplayTitle({ title: null, body: '   ' })).toBe('Ghi chú trống');
  });
});
