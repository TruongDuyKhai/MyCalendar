/*
 * Định dạng iCalendar (RFC 5545) mức thấp: escape chữ, gập/mở dòng, tách component và property.
 * Không phụ thuộc múi giờ: phần hiểu ngày giờ nằm ở ics-write.ts / ics-import.ts.
 */

export const CRLF = '\r\n';

/** Escape giá trị TEXT (SUMMARY, DESCRIPTION, LOCATION…). */
export function escapeText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');
}

export function unescapeText(value: string): string {
  return value.replace(/\\([\\;,nN])/g, (_, c: string) => (c === 'n' || c === 'N' ? '\n' : c));
}

/** Gập dòng dài quá 75 byte (dòng tiếp theo bắt đầu bằng 1 dấu cách), không cắt giữa ký tự UTF-8. */
export function foldLine(line: string): string {
  if (Buffer.byteLength(line) <= 75) return line;
  const parts: string[] = [];
  let current = '';
  let bytes = 0;
  let limit = 75;
  for (const ch of line) {
    const size = Buffer.byteLength(ch);
    if (bytes + size > limit) {
      parts.push(current);
      current = '';
      bytes = 0;
      limit = 74; // dấu cách đầu dòng tiếp theo chiếm 1 byte
    }
    current += ch;
    bytes += size;
  }
  parts.push(current);
  return parts.join(`${CRLF} `);
}

export interface IcsProperty {
  /** Tên property, viết hoa (DTSTART, SUMMARY…) */
  name: string;
  /** Tham số, tên viết hoa (TZID, VALUE…); giá trị đã bỏ ngoặc kép */
  params: Record<string, string>;
  /** Giá trị thô (chưa unescape) */
  value: string;
}

export interface IcsComponent {
  /** VCALENDAR, VEVENT, VALARM… */
  name: string;
  props: IcsProperty[];
  components: IcsComponent[];
}

/** Mở các dòng đã gập (dòng bắt đầu bằng dấu cách / tab là phần nối của dòng trước). */
export function unfoldLines(text: string): string[] {
  const lines: string[] = [];
  for (const raw of text.replace(/^﻿/, '').split(/\r\n|\n|\r/)) {
    if ((raw.startsWith(' ') || raw.startsWith('\t')) && lines.length > 0) {
      lines[lines.length - 1] += raw.slice(1);
    } else if (raw.trim() !== '') {
      lines.push(raw);
    }
  }
  return lines;
}

/** Tách theo `sep` nhưng bỏ qua phần trong ngoặc kép. */
function splitOutsideQuotes(text: string, sep: string): string[] {
  const parts: string[] = [];
  let current = '';
  let quoted = false;
  for (const ch of text) {
    if (ch === '"') quoted = !quoted;
    if (ch === sep && !quoted) {
      parts.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  parts.push(current);
  return parts;
}

/** 'DTSTART;TZID="Asia/Ho_Chi_Minh":20261218T090000' → property (null nếu không đúng dạng). */
export function parseProperty(line: string): IcsProperty | null {
  let quoted = false;
  let colon = -1;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') quoted = !quoted;
    else if (ch === ':' && !quoted) {
      colon = i;
      break;
    }
  }
  if (colon <= 0) return null;
  const [name = '', ...rawParams] = splitOutsideQuotes(line.slice(0, colon), ';');
  const params: Record<string, string> = {};
  for (const p of rawParams) {
    const eq = p.indexOf('=');
    if (eq <= 0) continue;
    params[p.slice(0, eq).trim().toUpperCase()] = p
      .slice(eq + 1)
      .trim()
      .replace(/^"(.*)"$/, '$1');
  }
  return { name: name.trim().toUpperCase(), params, value: line.slice(colon + 1) };
}

/** Đọc cây component. Trả về các component cấp cao nhất (thường là một VCALENDAR). */
export function parseIcs(text: string): IcsComponent[] {
  const root: IcsComponent = { name: '', props: [], components: [] };
  const stack: IcsComponent[] = [root];
  for (const line of unfoldLines(text)) {
    const prop = parseProperty(line);
    if (!prop) continue;
    const top = stack[stack.length - 1] ?? root;
    if (prop.name === 'BEGIN') {
      const child: IcsComponent = {
        name: prop.value.trim().toUpperCase(),
        props: [],
        components: [],
      };
      top.components.push(child);
      stack.push(child);
    } else if (prop.name === 'END') {
      const name = prop.value.trim().toUpperCase();
      // END lệch cặp (file lỗi): đóng tới component cùng tên gần nhất, nếu có.
      const idx = stack.map((c) => c.name).lastIndexOf(name);
      if (idx > 0) stack.length = idx;
    } else {
      top.props.push(prop);
    }
  }
  return root.components;
}

/** Property đầu tiên theo tên. */
export const firstProp = (c: IcsComponent, name: string) => c.props.find((p) => p.name === name);
