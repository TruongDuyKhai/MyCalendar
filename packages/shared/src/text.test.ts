import { describe, expect, it } from 'vitest';
import {
  extractHashtags,
  foldVi,
  formatBytes,
  makeExcerpt,
  markdownToPlain,
  searchTerms,
} from './text';

describe('foldVi', () => {
  it('bỏ dấu, đ → d, chữ thường', () => {
    expect(foldVi('Đi chợ mua RAU muống, ăn phở')).toBe('di cho mua rau muong, an pho');
  });

  it('giữ nguyên độ dài để ánh xạ vị trí', () => {
    const s = 'Tiếng Việt có dấu 😀 ổn định';
    expect(foldVi(s)).toHaveLength(s.length);
  });
});

describe('searchTerms', () => {
  it('tách từ, gập dấu, bỏ trùng', () => {
    expect(searchTerms('  Ghi chú, ghi CHU — việc-nhà!')).toEqual(['ghi', 'chu', 'viec', 'nha']);
    expect(searchTerms('*** ---')).toEqual([]);
  });
});

describe('markdownToPlain', () => {
  it('bỏ ký hiệu markdown, giữ chữ', () => {
    const md = [
      '# Tiêu đề',
      '- [x] **Mua** sữa',
      '> trích `code`',
      '[Trang chủ](https://example.com) ![ảnh](a.png)',
      '```ts',
      'const a = 1;',
      '```',
    ].join('\n');
    expect(markdownToPlain(md)).toBe('Tiêu đề Mua sữa trích code Trang chủ ảnh const a = 1;');
  });

  it('bảng: bỏ dòng phân cách và dấu |', () => {
    expect(markdownToPlain('| Việc | Ai |\n|---|:---:|\n| API | Khải |')).toBe('Việc Ai API Khải');
  });
});

describe('makeExcerpt', () => {
  const long = `${'mở đầu '.repeat(40)}chỗ có từ khoá cần tìm ${'đoạn sau '.repeat(40)}`.trim();

  it('ngắn thì giữ nguyên', () => {
    expect(makeExcerpt('ngắn gọn', ['gon'])).toBe('ngắn gọn');
  });

  it('dài thì cắt ở ranh giới từ', () => {
    const e = makeExcerpt(long, [], 50);
    expect(e.endsWith('…')).toBe(true);
    expect(e.length).toBeLessThanOrEqual(51);
  });

  it('lấy đoạn quanh từ khớp (không phân biệt dấu)', () => {
    const e = makeExcerpt(long, ['khoa'], 80);
    expect(e.startsWith('…')).toBe(true);
    expect(e).toContain('từ khoá cần tìm');
  });
});

describe('extractHashtags', () => {
  it('lấy #tag, chữ thường, bỏ trùng, cần có chữ cái', () => {
    expect(extractHashtags('Mua sữa #Việc-nhà #viec #việc-nhà, issue #12 và#sai')).toEqual([
      'việc-nhà',
      'viec',
    ]);
  });

  it('không nhầm tiêu đề markdown và giới hạn số lượng', () => {
    expect(extractHashtags('# Tiêu đề\n#a #b #c', 2)).toEqual(['a', 'b']);
  });
});

describe('formatBytes', () => {
  it('B / KB / MB / GB, dấu phẩy thập phân, ≥ 100 thì làm tròn', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1023)).toBe('1023 B');
    expect(formatBytes(1536)).toBe('1,5 KB');
    expect(formatBytes(151_552)).toBe('148 KB');
    expect(formatBytes(1.2 * 1024 * 1024)).toBe('1,2 MB');
    expect(formatBytes(5 * 1024 ** 3)).toBe('5,0 GB');
    expect(formatBytes(2048 * 1024 ** 3)).toBe('2048 GB');
  });
});
