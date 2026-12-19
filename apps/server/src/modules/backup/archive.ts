import { createHash } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';

/*
 * Định dạng bản sao lưu: giống hệt template-discord-bot (handlers/backup.js, BACKUP.md), nên file
 * của MyCelendar và của các bot khác cùng một kiểu, khôi phục cùng một cách.
 *
 *   <ts>__<hash8>__env.txt
 *   <ts>__<hash8>__000-of-004.gz   …   <ts>__<hash8>__003-of-004.gz
 *
 * - ts: thời điểm UTC 'YYYYMMDD-HHmm' (sắp theo tên = đúng thứ tự thời gian)
 * - hash8: 8 ký tự hex đầu của SHA-256 database CHƯA nén (kiểm tra được cả chuỗi
 *   nén → cắt → gửi → tải → nối → giải nén)
 * - các mảnh: luồng gzip (mức 6) cắt thành mảnh 9 MB; một tin Discord nhận tối đa 10 file,
 *   chừa 1 chỗ cho env.txt nên tối đa 9 mảnh (~81 MB nén).
 * File này thuần (chỉ Buffer), không đọc / ghi đĩa.
 */

export const CHUNK_SIZE = 9 * 1024 * 1024;
export const MAX_CHUNKS = 9;
export const NAME_RE = /^(\d{8}-\d{4})__([0-9a-f]{8})__(?:env\.txt|(\d{3})-of-(\d{3})\.gz)$/;
const SQLITE_HEADER = Buffer.from('SQLite format 3\0', 'latin1');

export interface ArchiveFile {
  name: string;
  data: Buffer;
}

export interface Archive {
  ts: string;
  hash8: string;
  /** '<ts>__<hash8>' */
  key: string;
  rawSize: number;
  gzSize: number;
  pieces: number;
  env: boolean;
  /** env.txt (nếu có) đứng đầu, rồi các mảnh theo thứ tự */
  files: ArchiveFile[];
  /** Nội dung tin nhắn cho người đọc */
  content: string;
}

const pad = (n: number, width = 2) => String(n).padStart(width, '0');

/** Thời điểm UTC dạng 'YYYYMMDD-HHmm'. */
export function stamp(date: Date): string {
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `-${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}`
  );
}

/** 'YYYYMMDD-HHmm' (UTC) → Date. */
export function stampToDate(ts: string): Date {
  return new Date(
    Date.UTC(
      Number(ts.slice(0, 4)),
      Number(ts.slice(4, 6)) - 1,
      Number(ts.slice(6, 8)),
      Number(ts.slice(9, 11)),
      Number(ts.slice(11, 13)),
    ),
  );
}

export const sha8 = (data: Buffer) => createHash('sha256').update(data).digest('hex').slice(0, 8);
export const isSqlite = (data: Buffer) =>
  data.length >= 512 && data.subarray(0, 16).equals(SQLITE_HEADER);
const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(2)} MB`;

/** Đóng gói một bản sao lưu: hash → nén → cắt mảnh → đặt tên. Ném lỗi khi quá 9 mảnh. */
export function buildArchive(input: {
  /** Ảnh chụp database (chưa nén) */
  db: Buffer;
  /** Nội dung .env (null = không có) */
  env: Buffer | null;
  now: Date;
  /** Chỉ để test */
  chunkSize?: number;
  maxChunks?: number;
}): Archive {
  const chunkSize = input.chunkSize ?? CHUNK_SIZE;
  const maxChunks = input.maxChunks ?? MAX_CHUNKS;
  const hash8 = sha8(input.db);
  const gz = gzipSync(input.db, { level: 6 });

  const chunks: Buffer[] = [];
  for (let at = 0; at < gz.length; at += chunkSize) chunks.push(gz.subarray(at, at + chunkSize));
  if (!chunks.length) chunks.push(Buffer.alloc(0));
  if (chunks.length > maxChunks) {
    throw new Error(
      `Database quá lớn: ${mb(input.db.length)} → ${chunks.length} mảnh, vượt giới hạn ` +
        `${maxChunks} mảnh của một tin nhắn Discord. Cần chuyển sang cách lưu trữ khác.`,
    );
  }

  const ts = stamp(input.now);
  const key = `${ts}__${hash8}`;
  const total = pad(chunks.length, 3);
  const files: ArchiveFile[] = chunks.map((data, i) => ({
    name: `${key}__${pad(i, 3)}-of-${total}.gz`,
    data,
  }));
  if (input.env) files.unshift({ name: `${key}__env.txt`, data: input.env });

  const content =
    `Backup • ${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)} ` +
    `${ts.slice(9, 11)}:${ts.slice(11, 13)} UTC\n` +
    `DB ${mb(input.db.length)} → ${mb(gz.length)} (${chunks.length} mảnh)\n` +
    `SHA-256 ${hash8}…`;

  return {
    ts,
    hash8,
    key,
    rawSize: input.db.length,
    gzSize: gz.length,
    pieces: chunks.length,
    env: Boolean(input.env),
    files,
    content,
  };
}

/** Một bản sao lưu gom từ danh sách tên file. */
export interface ArchiveGroup {
  key: string;
  ts: string;
  hash8: string;
  /** Tên file env.txt (nếu có) */
  env: string | null;
  /** index → tên file mảnh */
  parts: Map<number, string>;
  /** Số mảnh cần có (0 = không có mảnh nào) */
  total: number;
}

/** Gom tên file theo bản sao lưu. Tên không đúng mẫu nằm trong `unknown`. */
export function groupNames(names: string[]): {
  groups: ArchiveGroup[];
  recognized: string[];
  unknown: string[];
} {
  const map = new Map<string, ArchiveGroup>();
  const recognized: string[] = [];
  const unknown: string[] = [];
  for (const name of names) {
    const m = NAME_RE.exec(name);
    if (!m) {
      unknown.push(name);
      continue;
    }
    recognized.push(name);
    const [, ts = '', hash8 = '', index, total] = m;
    const key = `${ts}__${hash8}`;
    let group = map.get(key);
    if (!group) {
      group = { key, ts, hash8, env: null, parts: new Map(), total: 0 };
      map.set(key, group);
    }
    if (index === undefined) group.env = name;
    else {
      group.parts.set(Number(index), name);
      group.total = Number(total);
    }
  }
  const groups = [...map.values()].sort((a, b) => a.key.localeCompare(b.key));
  return { groups, recognized, unknown };
}

/** Lý do không khôi phục được vì thiếu mảnh (null nếu đủ). */
export function missingProblem(group: ArchiveGroup): string | null {
  if (!group.total) return `Bản ${group.key} không có mảnh database nào`;
  const missing: string[] = [];
  for (let i = 0; i < group.total; i++) if (!group.parts.has(i)) missing.push(pad(i, 3));
  if (missing.length) {
    return `Bản ${group.key} thiếu mảnh ${missing.join(', ')} (cần đủ ${group.total} mảnh)`;
  }
  return null;
}

/**
 * Nối các mảnh → giải nén → đối chiếu checksum → kiểm tra là file SQLite.
 * Không ném lỗi: trả về lý do nếu không dùng được.
 */
export function assembleGroup(
  group: ArchiveGroup,
  read: (name: string) => Buffer,
): { ok: true; data: Buffer } | { ok: false; reason: string } {
  const missing = missingProblem(group);
  if (missing) return { ok: false, reason: missing };
  const parts: Buffer[] = [];
  for (let i = 0; i < group.total; i++) parts.push(read(group.parts.get(i) ?? ''));

  let data: Buffer;
  try {
    data = gunzipSync(Buffer.concat(parts));
  } catch (err) {
    return { ok: false, reason: `Giải nén thất bại (${(err as Error).message})` };
  }
  const actual = sha8(data);
  if (actual !== group.hash8) {
    return {
      ok: false,
      reason:
        `Checksum không khớp (tên file ${group.hash8}, thực tế ${actual}): ` +
        'file hỏng hoặc tải thiếu',
    };
  }
  if (!isSqlite(data)) return { ok: false, reason: 'Dữ liệu không phải database SQLite' };
  return { ok: true, data };
}
