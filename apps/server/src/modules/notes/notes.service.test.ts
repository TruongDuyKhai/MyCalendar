import { describe, expect, it } from 'vitest';
import { AppError } from '../../lib/errors';
import { createSilentLogger } from '../../lib/logger';
import { createTestContext } from '../../test/helpers';
import { createNotesService, ftsQuery } from './notes.service';

const START = Date.parse('2026-12-17T08:00:00+07:00');

function setup() {
  let t = START;
  const { ctx, database } = createTestContext({ now: () => new Date(t) });
  const tick = (minutes = 1) => {
    t += minutes * 60_000;
  };
  return { notes: ctx.services.notes, events: ctx.services.events, ctx, database, tick };
}

function expectAppError(fn: () => unknown, status: number) {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(AppError);
    expect((e as AppError).status).toBe(status);
    return;
  }
  throw new Error('Không ném lỗi');
}

const ids = (r: { items: { id: number }[] }) => r.items.map((i) => i.id);

describe('notes.service: tạo / sửa / xoá', () => {
  it('tạo ghi chú với tag chuẩn hoá và sự kiện gắn kèm', () => {
    const { notes, events } = setup();
    const ev = events.create(
      { title: 'Họp nhóm', allDay: false, start: '2026-12-18T09:00' },
      'web',
    );
    const note = notes.create(
      {
        title: '  Biên bản  ',
        body: 'Nội dung',
        tags: ['#Công-Việc', 'họp', 'họp'],
        eventId: ev.id,
      },
      'web',
    );
    expect(note).toMatchObject({
      title: 'Biên bản',
      body: 'Nội dung',
      tags: ['công-việc', 'họp'],
      pinned: false,
      inbox: false,
      source: 'web',
      event: { id: ev.id, title: 'Họp nhóm', allDay: false, start: '2026-12-18T09:00' },
    });
    expect(notes.get(note.id)).toEqual(note);
  });

  it('cần tiêu đề hoặc nội dung; sự kiện phải tồn tại', () => {
    const { notes } = setup();
    expectAppError(() => notes.create({ body: '   ' }, 'web'), 400);
    expectAppError(() => notes.create({ body: 'x', eventId: 999 }, 'web'), 400);
    expectAppError(() => notes.create({ body: 'x', tags: ['có dấu cách'] }, 'web'), 400);
    expect(notes.create({ title: 'Chỉ tiêu đề' }, 'web').body).toBe('');
  });

  it('sửa một phần; updatedAt chỉ đổi khi nội dung đổi', () => {
    const { notes, tick } = setup();
    const n = notes.create({ title: 'A', body: 'nội dung', tags: ['x'] }, 'web');

    tick();
    const pinned = notes.update(n.id, { pinned: true, inbox: false });
    expect(pinned).toMatchObject({ pinned: true, title: 'A', body: 'nội dung', tags: ['x'] });
    expect(pinned.updatedAt).toBe(n.updatedAt);

    tick();
    const edited = notes.update(n.id, { title: null, body: 'mới' });
    expect(edited).toMatchObject({ title: null, body: 'mới', pinned: true, tags: ['x'] });
    expect(edited.updatedAt).not.toBe(n.updatedAt);

    expectAppError(() => notes.update(n.id, { body: '' }), 400);
    expectAppError(() => notes.update(12345, { body: 'x' }), 404);
  });

  it('thay tag và dọn tag không còn dùng', () => {
    const { notes } = setup();
    const a = notes.create({ body: 'a', tags: ['chung', 'riêng-a'] }, 'web');
    notes.create({ body: 'b', tags: ['chung'] }, 'web');

    notes.update(a.id, { tags: ['mới'] });
    expect(notes.summary().tags).toEqual([
      { name: 'chung', count: 1 },
      { name: 'mới', count: 1 },
    ]);

    notes.remove(a.id);
    expect(notes.summary().tags).toEqual([{ name: 'chung', count: 1 }]);
    expectAppError(() => notes.get(a.id), 404);
  });

  it('xoá sự kiện thì ghi chú còn, chỉ mất liên kết', () => {
    const { notes, events } = setup();
    const ev = events.create({ title: 'Đi khám', allDay: true, start: '2026-12-20' }, 'web');
    const n = notes.create({ body: 'mang sổ khám', eventId: ev.id }, 'web');
    expect(notes.get(n.id).event).toEqual({
      id: ev.id,
      title: 'Đi khám',
      allDay: true,
      start: '2026-12-20',
    });
    events.remove(ev.id);
    expect(notes.get(n.id).event).toBeNull();
  });

  it('lưu nhanh: vào Hộp thư, lấy #tag', () => {
    const { notes } = setup();
    const n = notes.quickCapture('  Mua sữa cho bé #Việc-nhà #mua-sắm  ', 'discord');
    expect(n).toMatchObject({
      title: null,
      body: 'Mua sữa cho bé #Việc-nhà #mua-sắm',
      inbox: true,
      source: 'discord',
      tags: ['mua-sắm', 'việc-nhà'],
    });
  });
});

describe('ftsQuery', () => {
  it('chỉ từ cuối khớp tiền tố', () => {
    expect(ftsQuery(['di', 'cho'])).toBe('"di" "cho"*');
    expect(ftsQuery(['typescr'])).toBe('"typescr"*');
  });
});

describe('notes.service: danh sách và tìm kiếm', () => {
  function seed() {
    const ctx = setup();
    const { notes, tick } = ctx;
    const a = notes.create(
      { title: 'Đi chợ', body: 'Mua rau muống, thịt bò', tags: ['việc-nhà'] },
      'web',
    );
    tick();
    const b = notes.create(
      { title: 'Học TypeScript', body: 'Đọc tài liệu về generic', tags: ['học'] },
      'web',
    );
    tick();
    const c = notes.quickCapture('Ý tưởng: đi Đà Lạt cuối tuần #du-lịch', 'discord');
    tick();
    const d = notes.create({ title: 'Ghim', body: 'quan trọng', pinned: true }, 'web');
    return { ...ctx, a, b, c, d };
  }

  it('mặc định: ghim lên đầu, còn lại mới sửa trước', () => {
    const { notes, a, b, c, d } = seed();
    const r = notes.list();
    expect(ids(r)).toEqual([d.id, c.id, b.id, a.id]);
    expect(r.total).toBe(4);
  });

  it('lọc Hộp thư, đã ghim, theo tag', () => {
    const { notes, a, c, d } = seed();
    expect(ids(notes.list({ filter: 'inbox' }))).toEqual([c.id]);
    expect(ids(notes.list({ filter: 'pinned' }))).toEqual([d.id]);
    expect(ids(notes.list({ tag: '#Việc-Nhà' }))).toEqual([a.id]);
  });

  it('tìm không dấu, khớp tiền tố, cả đ và tag', () => {
    const { notes, a, b, c } = seed();
    expect(ids(notes.list({ q: 'di cho' }))).toEqual([a.id]);
    expect(ids(notes.list({ q: 'rau muong' }))).toEqual([a.id]);
    expect(ids(notes.list({ q: 'typescr' }))).toEqual([b.id]);
    expect(ids(notes.list({ q: 'da lat' }))).toEqual([c.id]);
    expect(ids(notes.list({ q: 'viec nha' }))).toEqual([a.id]);
    expect(ids(notes.list({ q: 'không có đâu' }))).toEqual([]);
    expect(notes.list({ q: 'đi' }).total).toBe(2);
  });

  it('từ trước phải khớp nguyên từ; khớp tiêu đề xếp trên khớp nội dung', () => {
    const { notes } = setup();
    const body = notes.create(
      { title: 'Biên bản', body: 'Quyết định chốt giao diện, ghi chú' },
      'web',
    );
    const title = notes.create({ title: 'Ghi chú đi chợ', body: 'x' }, 'web');
    // "dinh chot" không khớp "di cho"
    expect(ids(notes.list({ q: 'di cho' }))).toEqual([title.id]);
    expect(ids(notes.list({ q: 'ghi chu' }))).toEqual([title.id, body.id]);
  });

  it('tìm kết hợp bộ lọc; câu tìm không có chữ thì bỏ qua', () => {
    const { notes, c } = seed();
    expect(ids(notes.list({ q: 'đi', filter: 'inbox' }))).toEqual([c.id]);
    expect(notes.list({ q: '***' }).total).toBe(4);
  });

  it('phân trang', () => {
    const { notes, d, c, b, a } = seed();
    const p1 = notes.list({ limit: 3 });
    const p2 = notes.list({ limit: 3, offset: 3 });
    expect([...ids(p1), ...ids(p2)]).toEqual([d.id, c.id, b.id, a.id]);
    expect(p2.total).toBe(4);
  });

  it('đoạn trích: bỏ dòng dùng làm tiêu đề, lấy quanh từ khớp', () => {
    const { notes } = setup();
    const untitled = notes.create({ body: '# Dòng đầu\nphần còn lại' }, 'web');
    const item = notes.list().items.find((i) => i.id === untitled.id);
    expect(item).toMatchObject({ displayTitle: 'Dòng đầu', excerpt: 'phần còn lại' });
    expect(item).not.toHaveProperty('body');

    const long = `${'chữ đệm '.repeat(60)}đây là từ khoá hiếm ${'đuôi '.repeat(60)}`;
    notes.create({ title: 'Dài', body: long }, 'web');
    const hit = notes.list({ q: 'hiem' }).items[0];
    expect(hit?.excerpt).toContain('từ khoá hiếm');
    expect(hit?.excerpt.startsWith('…')).toBe(true);
  });

  it('summary đếm đúng', () => {
    const { notes } = seed();
    expect(notes.summary()).toMatchObject({ total: 4, inbox: 1, pinned: 1 });
  });

  it('tự dựng lại chỉ mục khi bị lệch', () => {
    const { notes, ctx, database, a } = seed();
    database.sqlite.prepare('delete from notes_fts').run();
    expect(notes.list({ q: 'rau' }).total).toBe(0);

    const fresh = createNotesService({
      db: ctx.db,
      logger: createSilentLogger(),
      events: ctx.services.events,
    });
    expect(ids(fresh.list({ q: 'rau' }))).toEqual([a.id]);
  });
});
