import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  assembleGroup,
  buildArchive,
  groupNames,
  missingProblem,
  sha8,
  stamp,
  stampToDate,
  type Archive,
} from './archive';

const NOW = new Date('2026-12-18T06:30:45Z');
/** Dữ liệu giả có đầu file SQLite (khó nén, để cắt được nhiều mảnh). */
const fakeDb = (bytes: number) =>
  Buffer.concat([Buffer.from('SQLite format 3\0', 'latin1'), randomBytes(bytes)]);

function readerOf(archive: Archive) {
  const files = new Map(archive.files.map((f) => [f.name, f.data]));
  return (name: string) => files.get(name) ?? Buffer.alloc(0);
}

describe('archive (định dạng giống template-discord-bot)', () => {
  it('stamp: UTC YYYYMMDD-HHmm, đọc ngược được', () => {
    expect(stamp(NOW)).toBe('20261218-0630');
    expect(stampToDate('20261218-0630').toISOString()).toBe('2026-12-18T06:30:00.000Z');
  });

  it('tên file, env.txt đứng đầu, nội dung tin nhắn, hash trên bản chưa nén', () => {
    const db = fakeDb(2000);
    const a = buildArchive({ db, env: Buffer.from('A=1\n'), now: NOW });
    expect(a.hash8).toBe(sha8(db));
    expect(a.key).toBe(`20261218-0630__${a.hash8}`);
    expect(a.files.map((f) => f.name)).toEqual([`${a.key}__env.txt`, `${a.key}__000-of-001.gz`]);
    expect(a.content).toMatch(
      /^Backup • 2026-12-18 06:30 UTC\nDB 0\.00 MB → 0\.00 MB \(1 mảnh\)\nSHA-256 [0-9a-f]{8}…$/,
    );
    expect(a).toMatchObject({ rawSize: db.length, pieces: 1, env: true });

    const noEnv = buildArchive({ db, env: null, now: NOW });
    expect(noEnv.files.map((f) => f.name)).toEqual([`${a.key}__000-of-001.gz`]);
  });

  it('cắt nhiều mảnh → gom lại khớp từng byte', () => {
    const db = fakeDb(50_000);
    const a = buildArchive({ db, env: null, now: NOW, chunkSize: 16_384 });
    expect(a.pieces).toBe(4);
    expect(a.files.map((f) => f.name.split('__')[2])).toEqual([
      '000-of-004.gz',
      '001-of-004.gz',
      '002-of-004.gz',
      '003-of-004.gz',
    ]);
    const { groups } = groupNames(a.files.map((f) => f.name));
    expect(groups).toHaveLength(1);
    const result = assembleGroup(groups[0]!, readerOf(a));
    expect(result.ok && result.data.equals(db)).toBe(true);
  });

  it('quá số mảnh cho phép → không tạo, báo rõ', () => {
    expect(() =>
      buildArchive({ db: fakeDb(50_000), env: null, now: NOW, chunkSize: 10_000, maxChunks: 3 }),
    ).toThrow(/vượt giới hạn 3 mảnh/);
  });

  it('gom tên file: bỏ tên lạ, tách theo bản, sắp theo thời gian', () => {
    const { groups, recognized, unknown } = groupNames([
      '20261218-0730__bbbbbbbb__000-of-001.gz',
      'ghi-chu.txt',
      '20261218-0630__aaaaaaaa__env.txt',
      '20261218-0630__aaaaaaaa__001-of-002.gz',
      '20261218-0630__aaaaaaaa__000-of-002.gz',
      '20261218-0630__AAAAAAAA__000-of-002.gz',
    ]);
    expect(unknown).toEqual(['ghi-chu.txt', '20261218-0630__AAAAAAAA__000-of-002.gz']);
    expect(recognized).toHaveLength(4);
    expect(groups.map((g) => g.key)).toEqual([
      '20261218-0630__aaaaaaaa',
      '20261218-0730__bbbbbbbb',
    ]);
    expect(groups[0]).toMatchObject({ env: '20261218-0630__aaaaaaaa__env.txt', total: 2 });
    expect(groups[1]?.env).toBeNull();
  });

  it('thiếu mảnh / không có mảnh nào', () => {
    const a = buildArchive({ db: fakeDb(50_000), env: null, now: NOW, chunkSize: 16_384 });
    const names = a.files.map((f) => f.name).filter((n) => !n.includes('__001-of-'));
    const group = groupNames(names).groups[0]!;
    expect(missingProblem(group)).toMatch(/thiếu mảnh 001 \(cần đủ 4 mảnh\)/);
    expect(assembleGroup(group, readerOf(a)).ok).toBe(false);
    const envOnly = groupNames(['20261218-0630__aaaaaaaa__env.txt']).groups[0]!;
    expect(missingProblem(envOnly)).toMatch(/không có mảnh database nào/);
  });

  it('checksum sai, mảnh hỏng, không phải SQLite → từ chối', () => {
    const db = fakeDb(5000);
    const a = buildArchive({ db, env: null, now: NOW });
    const piece = a.files[0]!;

    const renamed = piece.name.replace(a.hash8, '00000000');
    const wrongHash = assembleGroup(groupNames([renamed]).groups[0]!, () => piece.data);
    expect(wrongHash).toEqual({ ok: false, reason: expect.stringMatching(/Checksum không khớp/) });

    const broken = Buffer.from(piece.data);
    const mid = Math.floor(broken.length / 2);
    broken.writeUInt8(broken.readUInt8(mid) ^ 0xff, mid);
    const damaged = assembleGroup(groupNames([piece.name]).groups[0]!, () => broken);
    expect(damaged.ok).toBe(false);

    const text = buildArchive({ db: Buffer.alloc(1000, 'x'), env: null, now: NOW });
    const notSqlite = assembleGroup(groupNames([text.files[0]!.name]).groups[0]!, readerOf(text));
    expect(notSqlite).toEqual({ ok: false, reason: 'Dữ liệu không phải database SQLite' });
  });
});
