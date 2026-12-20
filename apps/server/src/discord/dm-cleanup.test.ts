import { describe, expect, it } from 'vitest';
import {
  cleanBotMessages,
  formatCleanupResult,
  PAGE_SIZE,
  type CleanupMessage,
} from './dm-cleanup';

const BOT = 'bot';

/** Lịch sử DM giả: id tăng dần theo thời gian; trang trả mới nhất trước. */
function history(spec: { author: string; t: number; pinned?: boolean; fails?: boolean }[]) {
  const deleted = new Set<string>();
  const messages: CleanupMessage[] = spec.map((m, i) => ({
    id: String(i + 1).padStart(6, '0'),
    authorId: m.author,
    createdTimestamp: m.t,
    pinned: m.pinned ?? false,
    async delete() {
      if (m.fails) throw new Error('Missing Permissions');
      deleted.add(this.id);
    },
  }));
  const fetchPage = async (before?: string) =>
    messages
      .filter((m) => !deleted.has(m.id) && (before === undefined || m.id < before))
      .reverse()
      .slice(0, PAGE_SIZE);
  return { fetchPage, deleted };
}

describe('cleanBotMessages', () => {
  it('chỉ xoá tin của bot trước mốc, giữ tin đã ghim, đếm tin lỗi', async () => {
    const h = history([
      { author: BOT, t: 1 },
      { author: 'me', t: 2 },
      { author: BOT, t: 3, pinned: true },
      { author: BOT, t: 4, fails: true },
      { author: BOT, t: 5 },
      { author: BOT, t: 100 },
    ]);
    const r = await cleanBotMessages(h.fetchPage, {
      botId: BOT,
      beforeMs: 50,
      maxScan: 1000,
      maxDelete: 300,
    });
    expect(r).toEqual({ scanned: 6, deleted: 2, failed: 1, keptPinned: 1, more: false });
    expect([...h.deleted].sort()).toEqual(['000001', '000005']);
  });

  it('duyệt nhiều trang; dừng ở giới hạn xoá và báo còn nữa', async () => {
    const h = history(Array.from({ length: 250 }, (_, i) => ({ author: BOT, t: i })));
    const progress: number[] = [];
    const r = await cleanBotMessages(h.fetchPage, {
      botId: BOT,
      beforeMs: Infinity,
      maxScan: 1000,
      maxDelete: 120,
      progressEvery: 50,
      onProgress: (n) => void progress.push(n),
    });
    expect(r.deleted).toBe(120);
    expect(r.more).toBe(true);
    expect(progress).toEqual([50, 100]);

    const all = await cleanBotMessages(h.fetchPage, {
      botId: BOT,
      beforeMs: Infinity,
      maxScan: 1000,
      maxDelete: 300,
    });
    expect(all).toMatchObject({ deleted: 130, more: false });
  });

  it('dừng ở giới hạn duyệt', async () => {
    const h = history(Array.from({ length: 300 }, (_, i) => ({ author: 'me', t: i })));
    const r = await cleanBotMessages(h.fetchPage, {
      botId: BOT,
      beforeMs: Infinity,
      maxScan: 200,
      maxDelete: 300,
    });
    expect(r).toMatchObject({ scanned: 200, deleted: 0, more: true });
  });

  it('thông báo kết quả', () => {
    expect(
      formatCleanupResult(
        { scanned: 9, deleted: 5, failed: 1, keptPinned: 2, more: true },
        'today',
      ),
    ).toBe(
      [
        '🧹 Đã xoá **5** tin của bot (trước hôm nay).',
        '📌 Giữ lại 2 tin đã ghim.',
        '⚠️ 1 tin không xoá được.',
        'Còn tin cũ hơn: chạy lại `/dontin` để dọn tiếp.',
        '_Discord không cho bot xoá tin nhắn của bạn trong DM._',
      ].join('\n'),
    );
  });
});
