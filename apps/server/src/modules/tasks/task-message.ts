import { formatDueLabel, type TaskDto } from '@mc/shared';
import { truncateMessage } from '../../lib/text';
import { formatDurationVi, MINUTE_MS } from '../../lib/time';
import type { NotifyAction } from '../../notifier/notifier';

/*
 * Định dạng việc cần làm cho tin nhắn (markdown kiểu Discord). Hàm thuần, dùng chung cho
 * lệnh /task, /today và bản tin / tin nhắc gửi qua notifier.
 */

/** Thoát ký tự định dạng để tên việc không làm vỡ chữ đậm / gạch ngang. */
export function escapeDiscord(text: string): string {
  return text.replace(/([\\*_~`|>])/g, '\\$1');
}

/** Trễ hơn ngưỡng này thì ghi chú "gửi bù". */
const LATE_NOTICE_MS = 2 * MINUTE_MS;

export interface TaskLineOptions {
  /** Hôm nay 'YYYY-MM-DD' (để ghi "Hôm nay", "Ngày mai"…) */
  today: string;
  /** full: "Thứ Sáu, 18/12 14:00" · time: chỉ giờ (danh sách trong ngày) · none: không ghi hạn */
  due?: 'full' | 'time' | 'none';
}

/** "`#5` 🔴 **Nộp báo cáo** · 🗓️ Ngày mai 14:00 · 🔔 13:00" */
export function formatTaskLine(t: TaskDto, opts: TaskLineOptions): string {
  const title = escapeDiscord(t.title);
  let line = `\`#${t.id}\` ${t.priority === 'high' ? '🔴 ' : ''}${t.done ? `~~${title}~~` : `**${title}**`}${t.recurrence ? ' 🔁' : ''}`;
  const mode = opts.due ?? 'full';
  if (t.due && mode !== 'none') {
    const label =
      mode === 'full'
        ? formatDueLabel(t.due, opts.today)
        : t.due.length > 10
          ? t.due.slice(11)
          : null;
    if (label) line += ` · 🗓️ ${label}`;
  }
  if (t.remindAt && !t.reminded && !t.done) {
    const remind =
      t.remindAt.slice(0, 10) === opts.today
        ? t.remindAt.slice(11)
        : formatDueLabel(t.remindAt, opts.today);
    line += ` · 🔔 ${remind}`;
  }
  return line;
}

/** Các dòng việc, tối đa `max` dòng (thừa thì thêm "… và N việc khác"). */
export function formatTaskLines(
  tasks: readonly TaskDto[],
  opts: TaskLineOptions,
  max = 10,
): string[] {
  const lines = tasks.slice(0, max).map((t) => formatTaskLine(t, opts));
  if (tasks.length > max) lines.push(`_… và ${tasks.length - max} việc khác_`);
  return lines;
}

/** Dòng "Đã xong" kèm lần kế tiếp nếu là việc lặp. */
export function formatTaskDone(task: TaskDto, next: TaskDto | null, today: string): string {
  let text = `✅ Đã xong \`#${task.id}\` **${escapeDiscord(task.title)}**`;
  if (next?.due) text += `\n🔁 Lần tới: \`#${next.id}\` · ${formatDueLabel(next.due, today)}`;
  return text;
}

/** Tin nhắc việc gửi qua notifier. */
export function buildTaskReminderText(
  t: TaskDto,
  ctx: { today: string; nowWall: string; lateMs: number },
): string {
  const lines = [`🔔 **${escapeDiscord(t.title)}**`];
  if (t.due) {
    const overdue = t.due.length > 10 ? t.due < ctx.nowWall : t.due < ctx.today;
    lines.push(`${overdue ? '⚠️ Quá hạn' : '🗓️ Hạn'}: ${formatDueLabel(t.due, ctx.today)}`);
  }
  if (t.priority === 'high') lines.push('🔴 Ưu tiên cao');
  if (t.description) lines.push(`📝 ${truncateMessage(t.description, 300)}`);
  if (ctx.lateMs > LATE_NOTICE_MS) {
    lines.push(`⚠️ _Gửi bù: trễ ${formatDurationVi(ctx.lateMs / MINUTE_MS)} so với giờ nhắc_`);
  }
  return truncateMessage(lines.join('\n'));
}

/** Nút trên tin nhắc việc. Định dạng id: "task:<hành động>:<taskId>[:<phút>]". */
export function taskReminderActions(taskId: number): NotifyAction[] {
  return [
    { id: `task:done:${taskId}`, label: '✓ Xong', style: 'success' },
    { id: `task:snooze:${taskId}:60`, label: 'Hoãn 1 giờ', style: 'secondary' },
    { id: `task:snooze:${taskId}:1440`, label: 'Nhắc lại ngày mai', style: 'secondary' },
  ];
}

/** Nút "Xong" cho một việc trong bản tin (nhãn tối đa 80 ký tự theo giới hạn Discord). */
export function taskDoneAction(t: Pick<TaskDto, 'id' | 'title'>): NotifyAction {
  return { id: `task:done:${t.id}`, label: truncateMessage(`✓ #${t.id} ${t.title}`, 80) };
}

/** Nút thuộc về việc `taskId` (để gỡ khỏi tin nhắn khi việc đã xong / đã hoãn / đã xoá). */
export function isTaskButton(customId: string, taskId: number): boolean {
  const [prefix, , id] = customId.split(':');
  return prefix === 'task' && Number(id) === taskId;
}
