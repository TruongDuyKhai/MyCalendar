/*
 * Tiện ích văn bản tiếng Việt dùng chung (server: chỉ mục tìm kiếm, Discord; web: hiển thị).
 * Hàm thuần, không phụ thuộc thư viện.
 */

const COMBINING_MARKS = /[\u0300-\u036f]/g;

/**
 * Chữ thường + bỏ dấu tiếng Việt (kể cả đ → d).
 * Với chuỗi NFC, kết quả có **cùng độ dài** với đầu vào (từng ký tự ánh xạ 1-1),
 * nên vị trí tìm thấy trong chuỗi đã gập dùng được để cắt chuỗi gốc.
 */
export function foldVi(text: string): string {
  let out = '';
  for (const ch of text) {
    const folded =
      ch === 'đ' || ch === 'Đ'
        ? 'd'
        : ch.normalize('NFD').replace(COMBINING_MARKS, '').toLowerCase();
    out += folded.length === ch.length ? folded : ch;
  }
  return out;
}

/** Tách câu tìm kiếm thành các từ đã gập dấu (tối đa 8 từ, bỏ trùng). */
export function searchTerms(query: string): string[] {
  const terms = foldVi(query.normalize('NFC'))
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  return [...new Set(terms)].slice(0, 8);
}

const TABLE_DIVIDER = /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/;

/** Markdown → chữ thuần một dòng (bỏ ký hiệu định dạng, giữ chữ của link/ảnh và ô bảng). */
export function markdownToPlain(md: string): string {
  return md
    .split(/\r?\n/)
    .map((line) =>
      line
        .replace(/^\s*(```|~~~).*$/, '')
        .replace(TABLE_DIVIDER, '')
        .replace(/^\s*\|(.*?)\|?\s*$/, (_, cells: string) => cells.split('|').join(' '))
        .replace(/^\s{0,3}#{1,6}\s+/, '')
        .replace(/^\s*>\s?/, '')
        .replace(/^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/, '')
        .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        .replace(/(\*\*|__|~~|`|\*)/g, ''),
    )
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cutAtWord(text: string, max: number): string {
  if (text.length <= max) return text;
  const space = text.lastIndexOf(' ', max);
  return `${text.slice(0, space > max * 0.6 ? space : max).trimEnd()}…`;
}

/**
 * Đoạn trích ngắn từ chữ thuần. Có `terms` (đã gập dấu) thì lấy quanh từ khớp đầu tiên.
 */
export function makeExcerpt(plain: string, terms: readonly string[] = [], max = 160): string {
  if (plain.length <= max) return plain;
  const folded = foldVi(plain);
  let idx = -1;
  for (const t of terms) {
    const i = folded.indexOf(t);
    if (i >= 0 && (idx < 0 || i < idx)) idx = i;
  }
  if (idx < 0 || idx < max * 0.6) return cutAtWord(plain, max);

  let start = Math.max(0, idx - Math.floor(max / 3));
  const space = plain.indexOf(' ', start);
  if (space >= 0 && space < idx) start = space + 1;
  let end = Math.min(plain.length, start + max);
  if (end < plain.length) {
    const lastSpace = plain.lastIndexOf(' ', end);
    if (lastSpace > idx) end = lastSpace;
  }
  return `…${plain.slice(start, end).trim()}${end < plain.length ? '…' : ''}`;
}

const HASHTAG = /(?:^|\s)#([\p{L}\p{N}_\-/]{1,32})(?=$|[\s.,;:!?)])/gu;

/** Lấy các #tag trong văn bản (chữ thường, cần có ít nhất một chữ cái, tối đa `limit`). */
export function extractHashtags(text: string, limit = 10): string[] {
  const found: string[] = [];
  for (const m of text.normalize('NFC').matchAll(HASHTAG)) {
    const tag = (m[1] ?? '').toLowerCase();
    if (/\p{L}/u.test(tag) && !found.includes(tag)) found.push(tag);
    if (found.length >= limit) break;
  }
  return found;
}

/** Kích thước file dễ đọc, ví dụ "512 B", "1,2 KB", "3,4 MB". */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const rounded = value >= 100 ? Math.round(value).toString() : value.toFixed(1);
  return `${rounded.replace('.', ',')} ${units[unit]}`;
}
