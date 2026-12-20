/*
 * Dọn tin nhắn của bot trong DM (lệnh /dontin). Discord không cho bot xoá tin của người dùng
 * trong DM và không có xoá hàng loạt ở DM, nên duyệt lùi từng trang 100 tin và xoá từng tin.
 * Phần này không phụ thuộc discord.js để test được bằng dữ liệu giả.
 */

export interface CleanupMessage {
  id: string;
  authorId: string;
  createdTimestamp: number;
  pinned: boolean;
  delete(): Promise<unknown>;
}

/** Trả một trang tin (tối đa 100) cũ hơn tin `before`, mới nhất trước. */
export type FetchPage = (before: string | undefined) => Promise<CleanupMessage[]>;

export interface CleanupOptions {
  botId: string;
  /** Chỉ xoá tin tạo trước mốc này (ms) */
  beforeMs: number;
  /** Duyệt tối đa bấy nhiêu tin mỗi lần chạy */
  maxScan: number;
  /** Xoá tối đa bấy nhiêu tin mỗi lần chạy */
  maxDelete: number;
  /** Gọi sau mỗi `progressEvery` tin đã xoá */
  onProgress?: (deleted: number) => Promise<void> | void;
  progressEvery?: number;
}

export interface CleanupResult {
  scanned: number;
  deleted: number;
  failed: number;
  keptPinned: number;
  /** Còn tin có thể dọn (chạm giới hạn duyệt / xoá) */
  more: boolean;
}

export const PAGE_SIZE = 100;

export async function cleanBotMessages(
  fetchPage: FetchPage,
  opts: CleanupOptions,
): Promise<CleanupResult> {
  const result: CleanupResult = { scanned: 0, deleted: 0, failed: 0, keptPinned: 0, more: false };
  const every = opts.progressEvery ?? 20;
  let before: string | undefined;

  for (;;) {
    if (result.scanned >= opts.maxScan) {
      result.more = true;
      break;
    }
    const page = await fetchPage(before);
    if (page.length === 0) break;
    for (const m of page) {
      result.scanned += 1;
      if (m.authorId !== opts.botId || m.createdTimestamp >= opts.beforeMs) continue;
      if (m.pinned) {
        result.keptPinned += 1;
        continue;
      }
      if (result.deleted >= opts.maxDelete) {
        result.more = true;
        return result;
      }
      try {
        await m.delete();
        result.deleted += 1;
        if (opts.onProgress && result.deleted % every === 0) await opts.onProgress(result.deleted);
      } catch {
        result.failed += 1;
      }
    }
    if (page.length < PAGE_SIZE) break;
    before = page[page.length - 1]?.id;
  }
  return result;
}

export const CLEANUP_SCOPES = ['today', '7d', 'all'] as const;
export type CleanupScope = (typeof CLEANUP_SCOPES)[number];
export const CLEANUP_SCOPE_LABELS: Record<CleanupScope, string> = {
  today: 'Cũ hơn hôm nay (giữ tin hôm nay)',
  '7d': 'Cũ hơn 7 ngày',
  all: 'Tất cả',
};

/** Phạm vi trong câu báo kết quả. */
const SCOPE_PHRASE: Record<CleanupScope, string> = {
  today: 'trước hôm nay',
  '7d': 'cũ hơn 7 ngày',
  all: 'tất cả',
};

export function formatCleanupResult(r: CleanupResult, scope: CleanupScope): string {
  const lines =
    r.deleted > 0
      ? [`🧹 Đã xoá **${r.deleted}** tin của bot (${SCOPE_PHRASE[scope]}).`]
      : [`Không có tin nào của bot cần dọn (${SCOPE_PHRASE[scope]}).`];
  if (r.keptPinned) lines.push(`📌 Giữ lại ${r.keptPinned} tin đã ghim.`);
  if (r.failed) lines.push(`⚠️ ${r.failed} tin không xoá được.`);
  if (r.more) lines.push('Còn tin cũ hơn: chạy lại `/dontin` để dọn tiếp.');
  lines.push('_Discord không cho bot xoá tin nhắn của bạn trong DM._');
  return lines.join('\n');
}
