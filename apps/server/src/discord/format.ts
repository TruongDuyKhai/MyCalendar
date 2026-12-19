import { ErrorCode, type ValidationIssue } from '@mc/shared';
import type { AppError } from '../lib/errors';
import { truncateMessage } from '../lib/text';
export { truncateMessage, MESSAGE_LIMIT as DISCORD_MESSAGE_LIMIT } from '../lib/text';

/** Thêm dòng trạng thái vào cuối tin nhắn gốc (khi bấm nút), giữ trong giới hạn 2000 ký tự. */
export function appendStatus(original: string, status: string): string {
  const suffix = `\n\n${status}`;
  return truncateMessage(original, 2000 - suffix.length) + suffix;
}

export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d} ngày ${h} giờ`;
  if (h > 0) return `${h} giờ ${m} phút`;
  if (m > 0) return `${m} phút`;
  return `${s} giây`;
}

/** Thông báo lỗi cho người dùng; lỗi validate thì kèm chi tiết từng trường. */
export function describeAppError(err: AppError): string {
  if (err.code !== ErrorCode.ValidationError || !Array.isArray(err.details)) return err.message;
  const issues = (err.details as ValidationIssue[]).map((i) => i.message);
  return issues.length ? `${err.message}: ${[...new Set(issues)].join('; ')}` : err.message;
}
