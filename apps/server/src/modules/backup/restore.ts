import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';
import type { PendingRestoreDto, RestoreResultDto } from '@mc/shared';
import Database from 'better-sqlite3';
import { assembleGroup, groupNames, missingProblem, stamp, type ArchiveGroup } from './archive';

/*
 * Khôi phục lúc khởi động: giống phần RESTORE của template-discord-bot (BACKUP.md, R1–R12).
 * Gọi ĐẦU TIÊN trong index.ts, trước khi đọc .env (env.txt có thể thay .env). Đồng bộ, không ném lỗi.
 *
 * Không có gì trong restore/ → không làm gì. Có file:
 *  - chỉ dùng bản mới nhất; thiếu mảnh, checksum sai, không phải database MyCelendar hoặc thuộc
 *    phiên bản mới hơn → KHÔNG đụng vào gì, server chạy với dữ liệu hiện có, file giữ nguyên;
 *  - đủ và đúng → database cũ (kèm -wal/-shm) và .env cũ (nếu có env.txt) được đổi tên thành
 *    *.bak-<ts>, đặt bản khôi phục vào chỗ, rồi XOÁ file nguồn trong restore/ (tự tháo ngòi cho lần
 *    khởi động sau).
 */

const DEFAULT_DB = 'data/mycelendar.db';

export interface RestoreOptions {
  rootDir: string;
  restoreDir: string;
  envFile: string;
  migrationsDir: string;
  /** Ghi log (mặc định console với tiền tố [backup], vì logger chưa có lúc này) */
  log?: (level: 'info' | 'warn', message: string) => void;
  now?: () => Date;
}

/** `when` của migration mới nhất mà code này biết (null nếu không đọc được journal). */
function latestMigrationWhen(migrationsDir: string): number | null {
  try {
    const journal = JSON.parse(
      readFileSync(path.join(migrationsDir, 'meta', '_journal.json'), 'utf8'),
    ) as { entries?: { when?: number }[] };
    const whens = (journal.entries ?? []).map((e) => e.when ?? 0);
    return whens.length ? Math.max(...whens) : null;
  } catch {
    return null;
  }
}

/** Kiểm tra file có dùng được làm database MyCelendar không. Trả về lý do nếu không. */
export function inspectDatabaseFile(file: string, migrationsDir: string): string | null {
  let db: Database.Database;
  try {
    db = new Database(file, { fileMustExist: true });
  } catch {
    return 'Không mở được file database';
  }
  try {
    const check = db.pragma('integrity_check', { simple: true });
    if (check !== 'ok') return `File database bị hỏng (${String(check)})`;
    const tables = new Set(
      db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").pluck().all() as string[],
    );
    if (!tables.has('__drizzle_migrations') || !tables.has('events')) {
      return 'Đây không phải database của MyCelendar';
    }
    const last = db.prepare('SELECT max(created_at) FROM __drizzle_migrations').pluck().get();
    const latest = latestMigrationWhen(migrationsDir);
    if (last != null && latest != null && Number(last) > latest) {
      return 'Bản sao lưu thuộc phiên bản MyCelendar mới hơn bản đang chạy: hãy cập nhật code trước';
    }
    return null;
  } catch {
    return 'File không phải database SQLite hợp lệ';
  } finally {
    db.close();
  }
}

/** Đọc một biến trong nội dung file .env (null nếu không có / rỗng). */
function envValue(text: string | null, key: string): string | null {
  if (!text) return null;
  try {
    return parseEnv(text)[key]?.trim() || null;
  } catch {
    return null;
  }
}

/**
 * Đường dẫn database SAU khi khôi phục: biến môi trường có sẵn (process.loadEnvFile không ghi đè
 * nó) → DATABASE_PATH trong env.txt sắp được khôi phục → trong .env hiện tại → mặc định.
 */
function resolveDatabasePath(rootDir: string, envFile: string, envTxt: string | null): string {
  const current = existsSync(envFile) ? readFileSync(envFile, 'utf8') : null;
  const value =
    process.env.DATABASE_PATH?.trim() ||
    envValue(envTxt, 'DATABASE_PATH') ||
    envValue(current, 'DATABASE_PATH') ||
    DEFAULT_DB;
  return value === ':memory:' ? value : path.resolve(rootDir, value);
}

/** Tên chưa tồn tại: base, base-2, base-3… */
function freeName(base: string): string {
  if (!existsSync(base)) return base;
  for (let i = 2; ; i++) if (!existsSync(`${base}-${i}`)) return `${base}-${i}`;
}

/** Các file đang nằm trong restore/ và bản sẽ được dùng (không đọc nội dung). */
export function inspectRestoreDir(restoreDir: string): PendingRestoreDto | null {
  if (!existsSync(restoreDir)) return null;
  const names = readdirSync(restoreDir, { withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => e.name);
  const { groups } = groupNames(names);
  if (!groups.length) return null;
  const group = groups[groups.length - 1] as ArchiveGroup;
  const files = names
    .sort()
    .map((name) => ({ name, size: statSync(path.join(restoreDir, name)).size }));
  return { files, key: group.key, env: group.env !== null, problem: missingProblem(group) };
}

/** Xoá các file bản sao lưu (đúng mẫu tên) trong restore/. Trả về tên đã xoá. */
export function clearRestoreDir(restoreDir: string): string[] {
  if (!existsSync(restoreDir)) return [];
  const { recognized } = groupNames(readdirSync(restoreDir));
  for (const name of recognized) rmSync(path.join(restoreDir, name), { force: true });
  return recognized;
}

export function restoreFromDir(opts: RestoreOptions): RestoreResultDto | null {
  const log =
    opts.log ??
    ((level, message) => (level === 'warn' ? console.warn : console.log)(`[backup] ${message}`));
  const now = (opts.now ?? (() => new Date()))();
  const result = (
    status: RestoreResultDto['status'],
    message: string,
    extra: Partial<RestoreResultDto> = {},
  ): RestoreResultDto => {
    log(status === 'restored' ? 'info' : 'warn', message);
    return {
      status,
      at: now.toISOString(),
      key: null,
      env: false,
      message,
      bakFiles: [],
      ...extra,
    };
  };

  // Các lần đổi tên đã làm, để trả lại chỗ cũ nếu lỗi giữa chừng (không bao giờ mất database).
  const moves: [from: string, to: string][] = [];
  const move = (from: string, to: string) => {
    renameSync(from, to);
    moves.push([from, to]);
  };

  try {
    // R1
    if (!existsSync(opts.restoreDir)) {
      mkdirSync(opts.restoreDir, { recursive: true });
      return null;
    }
    // R2, R3
    const names = readdirSync(opts.restoreDir, { withFileTypes: true })
      .filter((e) => e.isFile())
      .map((e) => e.name);
    const { groups, recognized, unknown } = groupNames(names);
    for (const name of unknown) log('warn', `Bỏ qua file không đúng định dạng: ${name}`);
    if (!groups.length) return null;
    const group = groups[groups.length - 1] as ArchiveGroup;
    if (groups.length > 1) {
      log('warn', `Có ${groups.length} bản backup trong restore/, dùng bản mới nhất: ${group.key}`);
    }
    const base = { key: group.key, env: group.env !== null };
    const skip = (reason: string) =>
      result('skipped', `${reason}. Không khôi phục, chạy tiếp với dữ liệu hiện có.`, base);

    // R4–R7: đủ mảnh, giải nén, checksum, là SQLite
    const assembled = assembleGroup(group, (name) =>
      readFileSync(path.join(opts.restoreDir, name)),
    );
    if (!assembled.ok) return skip(assembled.reason);

    const envTxt = group.env ? readFileSync(path.join(opts.restoreDir, group.env), 'utf8') : null;
    const dbFile = resolveDatabasePath(opts.rootDir, opts.envFile, envTxt);
    if (dbFile === ':memory:') return skip('DATABASE_PATH là :memory:');

    // Ghi ra file tạm cạnh database rồi kiểm tra kỹ (bảng của MyCelendar, không mới hơn code).
    mkdirSync(path.dirname(dbFile), { recursive: true });
    const tmp = `${dbFile}.restore-tmp`;
    const removeTmp = () => {
      for (const suffix of ['', '-wal', '-shm']) rmSync(`${tmp}${suffix}`, { force: true });
    };
    removeTmp();
    writeFileSync(tmp, assembled.data);
    const problem = inspectDatabaseFile(tmp, opts.migrationsDir);
    if (problem) {
      removeTmp();
      return skip(problem);
    }

    // R8, R9: cất database cũ (kèm -wal/-shm để bản .bak mở được đầy đủ) và .env cũ.
    const ts = stamp(now);
    const bakFiles: string[] = [];
    if (existsSync(dbFile)) {
      const bak = freeName(`${dbFile}.bak-${ts}`);
      for (const suffix of ['', '-wal', '-shm', '-journal']) {
        if (existsSync(`${dbFile}${suffix}`)) move(`${dbFile}${suffix}`, `${bak}${suffix}`);
      }
      bakFiles.push(path.basename(bak));
    }
    if (group.env && existsSync(opts.envFile)) {
      const bak = freeName(`${opts.envFile}.bak-${ts}`);
      move(opts.envFile, bak);
      bakFiles.push(path.basename(bak));
    }

    // R10
    move(tmp, dbFile);
    removeTmp();
    if (group.env) copyFileSync(path.join(opts.restoreDir, group.env), opts.envFile);
    moves.length = 0;

    // R11: chỉ xoá nguồn sau khi đã ghi xong.
    for (const name of recognized) rmSync(path.join(opts.restoreDir, name), { force: true });

    const size = (assembled.data.length / 1024 / 1024).toFixed(2);
    return result(
      'restored',
      `Đã khôi phục từ bản ${group.key}: database ${size} MB` +
        `${group.env ? ' + .env' : ' (giữ nguyên .env)'}. ` +
        `Bản cũ: ${bakFiles.join(', ') || 'không có'}. Đã xoá file nguồn trong restore/.`,
      { ...base, bakFiles },
    );
  } catch (err) {
    // Trả các file đã đổi tên về chỗ cũ (ngược thứ tự).
    let rollback = '';
    for (const [from, to] of moves.reverse()) {
      try {
        rmSync(from, { force: true });
        renameSync(to, from);
      } catch (e) {
        rollback += ` Không trả lại được ${to} → ${from}: ${(e as Error).message}.`;
      }
    }
    return result('error', `Khôi phục lỗi, bỏ qua: ${(err as Error).message}.${rollback}`);
  }
}
