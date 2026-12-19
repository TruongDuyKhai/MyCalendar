import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MIGRATIONS_DIR } from '../../config/paths';
import { openDatabase, runMigrations } from '../../db/client';
import { createSilentLogger } from '../../lib/logger';
import { createEventsService } from '../events/events.service';
import { buildArchive, type Archive } from './archive';
import { clearRestoreDir, inspectRestoreDir, restoreFromDir } from './restore';

const NOW = new Date('2026-12-18T08:15:00Z');
let root: string;
let savedDbPath: string | undefined;

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'mc-restore-'));
  // Biến môi trường có sẵn được ưu tiên: bỏ đi để test đọc DATABASE_PATH từ file.
  savedDbPath = process.env.DATABASE_PATH;
  delete process.env.DATABASE_PATH;
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
  if (savedDbPath !== undefined) process.env.DATABASE_PATH = savedDbPath;
});

const p = (...parts: string[]) => path.join(root, ...parts);
const DB = () => p('data', 'mycelendar.db');
const restoreDir = () => p('restore');
const logs: string[] = [];
const run = () =>
  restoreFromDir({
    rootDir: root,
    restoreDir: restoreDir(),
    envFile: p('.env'),
    migrationsDir: MIGRATIONS_DIR,
    log: (_level, message) => logs.push(message),
    now: () => NOW,
  });

/** Tạo database MyCelendar thật (đã migrate) với các sự kiện cho trước. */
function makeDb(file: string, titles: string[]) {
  const handle = openDatabase(file);
  runMigrations(handle.db);
  const events = createEventsService({
    db: handle.db,
    logger: createSilentLogger(),
    timezone: 'Asia/Ho_Chi_Minh',
  });
  for (const title of titles) events.create({ title, allDay: true, start: '2026-12-20' }, 'web');
  handle.close();
}

const titlesOf = (file: string) => {
  const db = new Database(file, { fileMustExist: true });
  try {
    return db.prepare('SELECT title FROM events ORDER BY id').pluck().all() as string[];
  } finally {
    db.close();
  }
};

/** Bản sao lưu của một database có các sự kiện cho trước (chụp bằng VACUUM INTO như server). */
function backupOf(titles: string[], env: string | null, now = NOW, chunkSize?: number): Archive {
  const src = p('src', `${titles.join('-') || 'empty'}.db`);
  makeDb(src, titles);
  const snap = `${src}.snap`;
  const db = new Database(src);
  db.exec(`VACUUM INTO '${snap.replace(/\\/g, '/')}'`);
  db.close();
  return buildArchive({
    db: readFileSync(snap),
    env: env === null ? null : Buffer.from(env),
    now,
    ...(chunkSize ? { chunkSize } : {}),
  });
}

function put(archive: Archive, skip: (name: string) => boolean = () => false) {
  mkdirSync(restoreDir(), { recursive: true });
  for (const f of archive.files)
    if (!skip(f.name)) writeFileSync(path.join(restoreDir(), f.name), f.data);
}

describe('restoreFromDir (giống phần RESTORE của template-discord-bot)', () => {
  it('restore/ chưa có → tạo thư mục rỗng; rỗng → không làm gì', () => {
    expect(run()).toBeNull();
    expect(existsSync(restoreDir())).toBe(true);
    expect(run()).toBeNull();
  });

  it('khôi phục đủ: database + .env, cất bản cũ *.bak-<ts> (kèm -wal), xoá nguồn; lần sau không làm gì', () => {
    writeFileSync(p('.env'), 'NODE_ENV=development\nDATABASE_PATH=data/mycelendar.db\n');
    makeDb(DB(), ['Hiện tại']);
    writeFileSync(`${DB()}-wal`, 'wal cũ');
    const archive = backupOf(
      ['Đã sao lưu'],
      'NODE_ENV=production\nDATABASE_PATH=data/mycelendar.db\n',
    );
    put(archive);

    const result = run();
    expect(result).toMatchObject({
      status: 'restored',
      key: archive.key,
      env: true,
      bakFiles: ['mycelendar.db.bak-20261218-0815', '.env.bak-20261218-0815'],
    });
    expect(titlesOf(DB())).toEqual(['Đã sao lưu']);
    expect(readFileSync(p('.env'), 'utf8')).toContain('NODE_ENV=production');
    expect(readFileSync(p('.env.bak-20261218-0815'), 'utf8')).toContain('NODE_ENV=development');
    const bak = p('data', 'mycelendar.db.bak-20261218-0815');
    expect(readFileSync(`${bak}-wal`, 'utf8')).toBe('wal cũ');
    rmSync(`${bak}-wal`);
    expect(titlesOf(bak)).toEqual(['Hiện tại']);
    expect(existsSync(`${DB()}-wal`)).toBe(false);
    expect(existsSync(`${DB()}.restore-tmp`)).toBe(false);
    expect(readdirSync(restoreDir())).toEqual([]);

    // Tự tháo ngòi: khởi động lại không làm gì.
    expect(run()).toBeNull();
    expect(titlesOf(DB())).toEqual(['Đã sao lưu']);
  });

  it('không có env.txt → chỉ khôi phục database, giữ nguyên .env', () => {
    writeFileSync(p('.env'), 'GIU=1\n');
    makeDb(DB(), ['Hiện tại']);
    put(backupOf(['Cũ'], null));
    expect(run()).toMatchObject({ status: 'restored', env: false });
    expect(readFileSync(p('.env'), 'utf8')).toBe('GIU=1\n');
    expect(existsSync(p('.env.bak-20261218-0815'))).toBe(false);
    expect(titlesOf(DB())).toEqual(['Cũ']);
  });

  it('chưa có database (máy mới) → đặt bản khôi phục vào chỗ; DATABASE_PATH lấy từ env.txt', () => {
    put(backupOf(['Cũ'], 'DATABASE_PATH=khac/lich.db\n'));
    expect(run()).toMatchObject({ status: 'restored', bakFiles: [] });
    expect(titlesOf(p('khac', 'lich.db'))).toEqual(['Cũ']);
  });

  it('thiếu mảnh → không đụng gì, giữ file để bổ sung', () => {
    makeDb(DB(), ['Hiện tại']);
    const archive = backupOf(['Cũ'], null, NOW, 2048);
    expect(archive.pieces).toBeGreaterThan(1);
    put(archive, (name) => name.includes('__001-of-'));
    const result = run();
    expect(result).toMatchObject({ status: 'skipped', key: archive.key });
    expect(result?.message).toMatch(/thiếu mảnh 001/);
    expect(titlesOf(DB())).toEqual(['Hiện tại']);
    expect(readdirSync(restoreDir())).toHaveLength(archive.pieces - 1);
    expect(inspectRestoreDir(restoreDir())).toMatchObject({
      key: archive.key,
      problem: expect.stringMatching(/thiếu mảnh 001/),
    });
  });

  it('checksum sai / không phải database MyCelendar → không đụng gì', () => {
    makeDb(DB(), ['Hiện tại']);
    const archive = backupOf(['Cũ'], null);
    mkdirSync(restoreDir(), { recursive: true });
    const piece = archive.files[0]!;
    writeFileSync(
      path.join(restoreDir(), piece.name.replace(archive.hash8, 'deadbeef')),
      piece.data,
    );
    expect(run()?.message).toMatch(/Checksum không khớp/);
    expect(titlesOf(DB())).toEqual(['Hiện tại']);

    clearRestoreDir(restoreDir());
    const other = p('src', 'other.db');
    mkdirSync(path.dirname(other), { recursive: true });
    const db = new Database(other);
    db.exec('CREATE TABLE json (id TEXT, value TEXT)');
    db.close();
    put(buildArchive({ db: readFileSync(other), env: null, now: NOW }));
    expect(run()?.message).toMatch(/không phải database của MyCelendar/);
    expect(titlesOf(DB())).toEqual(['Hiện tại']);
    expect(existsSync(`${DB()}.restore-tmp`)).toBe(false);
  });

  it('nhiều bản trong restore/ → dùng bản mới nhất, xoá hết nguồn', () => {
    makeDb(DB(), ['Hiện tại']);
    put(backupOf(['Bản 1'], null, new Date('2026-12-17T01:00:00Z')));
    const newest = backupOf(['Bản 2'], null, new Date('2026-12-18T01:00:00Z'));
    put(newest);
    writeFileSync(path.join(restoreDir(), 'ghi-chu.txt'), 'không đụng');
    expect(run()).toMatchObject({ status: 'restored', key: newest.key });
    expect(titlesOf(DB())).toEqual(['Bản 2']);
    expect(readdirSync(restoreDir())).toEqual(['ghi-chu.txt']);
  });

  it('clearRestoreDir chỉ xoá file backup', () => {
    put(backupOf(['Cũ'], 'A=1\n'));
    writeFileSync(path.join(restoreDir(), 'khac.txt'), '');
    expect(inspectRestoreDir(restoreDir())).toMatchObject({ env: true, problem: null });
    expect(clearRestoreDir(restoreDir())).toHaveLength(2);
    expect(readdirSync(restoreDir())).toEqual(['khac.txt']);
    expect(inspectRestoreDir(restoreDir())).toBeNull();
  });
});
