import {
  describeRecurrence,
  formatDueLabel,
  formatLunarLong,
  type QuickCreateResult,
  type QuickParse,
} from '@mc/shared';
import { truncateMessage } from '../lib/text';
import { formatEventSummary } from '../modules/events/event-message';
import { formatTaskLine } from '../modules/tasks/task-message';
import type { NotifyAction } from '../notifier/notifier';

/** Tin trả lời sau khi nhập nhanh (/nhac, nút ⏰ trong DM). Hàm thuần. */
export function formatQuickResult(r: QuickCreateResult, today: string): string {
  const lines: string[] = [];
  if (r.kind === 'event') {
    lines.push('✅ Đã thêm sự kiện', formatEventSummary(r.event));
  } else {
    lines.push('✅ Đã thêm việc cần làm', formatTaskLine(r.task, { today }));
    if (r.task.recurrence && r.task.due) {
      lines.push(`🔁 ${describeRecurrence(r.task.recurrence, r.task.due.slice(0, 10))}`);
    }
  }
  if (r.parse.lunar) lines.push(`🌙 ${formatLunarLong(r.parse.lunar)}`);
  for (const w of r.parse.warnings) lines.push(`⚠️ ${w}`);
  return truncateMessage(lines.join('\n'));
}

export function quickUndoAction(r: QuickCreateResult): NotifyAction {
  const id = r.kind === 'event' ? r.event.id : r.task.id;
  return { id: `quick:undo:${r.kind}:${id}`, label: '↩️ Hoàn tác' };
}

/** Tin DM được tự hiểu thành lịch / việc: đổi ý, xoá lịch / việc và lưu nguyên văn thành ghi chú. */
export function quickKeepAsNoteAction(r: QuickCreateResult): NotifyAction {
  const id = r.kind === 'event' ? r.event.id : r.task.id;
  return { id: `quick:keep:${r.kind}:${id}`, label: '📝 Giữ làm ghi chú' };
}

/**
 * Nhãn nút gợi ý dưới tin lưu nhanh trong DM khi câu có thời gian ("⏰ Lịch · Ngày mai 09:00");
 * null nếu câu không có ngày/giờ hoặc không còn tiêu đề.
 */
export function quickSuggestionLabel(p: QuickParse, today: string): string | null {
  if (!p.title || !p.date) return null;
  const when = formatDueLabel(p.time ? `${p.date}T${p.time}` : p.date, today);
  const label = `⏰ ${p.kind === 'event' ? 'Thành lịch' : 'Thành việc'} · ${when}${p.recurrence ? ' 🔁' : ''}`;
  return label.slice(0, 80);
}
