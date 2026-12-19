import type { EventDto, TaskDto } from '@mc/shared';
import { truncateMessage } from '../../lib/text';
import {
  formatEventLine,
  formatHolidays,
  formatLunarLine,
  formatWallDayVi,
} from '../events/event-message';
import { formatTaskLines } from '../tasks/task-message';

/*
 * Nội dung bản tin (markdown kiểu Discord). Hàm thuần: service gom dữ liệu rồi gọi các hàm này.
 * Mỗi danh sách bị giới hạn số dòng để tin luôn dưới 2000 ký tự.
 */

const MAX_EVENTS = 10;
const MAX_TASKS = 8;

export interface MorningDigestData {
  /** Hôm nay 'YYYY-MM-DD' */
  date: string;
  /** Dòng thời tiết đã định dạng (null = không hiển thị) */
  weatherLine: string | null;
  events: EventDto[];
  overdue: TaskDto[];
  dueToday: TaskDto[];
  /** Số ghi chú trong Hộp thư */
  inbox: number;
}

export interface EveningDigestData {
  date: string;
  doneToday: TaskDto[];
  /** Việc quá hạn + hạn hôm nay chưa xong */
  remaining: TaskDto[];
  tomorrow: {
    date: string;
    weatherLine: string | null;
    events: EventDto[];
    tasks: TaskDto[];
  };
  inbox: number;
}

function eventLines(events: readonly EventDto[], day: string): string[] {
  const lines = events.slice(0, MAX_EVENTS).map((e) => formatEventLine(e, day));
  if (events.length > MAX_EVENTS) lines.push(`_… và ${events.length - MAX_EVENTS} sự kiện khác_`);
  return lines;
}

function inboxLine(inbox: number): string[] {
  return inbox > 0 ? ['', `📥 Hộp thư còn **${inbox}** ghi chú chưa xử lý.`] : [];
}

export function buildMorningDigest(d: MorningDigestData): string {
  const today = d.date;
  const lines = [
    `☀️ **Chào buổi sáng! Hôm nay ${formatWallDayVi(today)}**`,
    formatLunarLine(today),
  ];
  if (d.weatherLine) lines.push(d.weatherLine);

  lines.push('', `📅 **Lịch hôm nay**`);
  lines.push(...(d.events.length ? eventLines(d.events, today) : ['_Không có lịch nào._']));

  lines.push('', `✅ **Việc cần làm**`);
  if (d.overdue.length === 0 && d.dueToday.length === 0) {
    lines.push('_Không có việc nào đến hạn._');
  }
  if (d.overdue.length) {
    lines.push(`⚠️ Quá hạn (${d.overdue.length}):`);
    lines.push(...formatTaskLines(d.overdue, { today }, MAX_TASKS));
  }
  if (d.dueToday.length) {
    lines.push(`📌 Hạn hôm nay (${d.dueToday.length}):`);
    lines.push(...formatTaskLines(d.dueToday, { today, due: 'time' }, MAX_TASKS));
  }

  lines.push(...inboxLine(d.inbox));
  return truncateMessage(lines.join('\n'));
}

export function buildEveningDigest(d: EveningDigestData): string {
  const today = d.date;
  const lines = [`🌙 **Tổng kết ${formatWallDayVi(today)}**`];

  lines.push('', `✅ **Đã xong hôm nay** (${d.doneToday.length})`);
  lines.push(
    ...(d.doneToday.length
      ? formatTaskLines(d.doneToday, { today, due: 'none' }, MAX_TASKS)
      : ['_Chưa đánh dấu xong việc nào._']),
  );

  if (d.remaining.length) {
    lines.push('', `⏳ **Còn lại** (${d.remaining.length})`);
    lines.push(...formatTaskLines(d.remaining, { today }, MAX_TASKS));
  }

  const t = d.tomorrow;
  lines.push('', `📅 **Ngày mai · ${formatWallDayVi(t.date, today)}**`);
  const tomorrowHolidays = formatHolidays(t.date);
  if (tomorrowHolidays) lines.push(tomorrowHolidays);
  if (t.weatherLine) lines.push(t.weatherLine);
  if (t.events.length === 0 && t.tasks.length === 0) lines.push('_Chưa có lịch hay việc nào._');
  lines.push(...eventLines(t.events, t.date));
  if (t.tasks.length) {
    lines.push(`📌 Việc đến hạn (${t.tasks.length}):`);
    lines.push(...formatTaskLines(t.tasks, { today, due: 'time' }, MAX_TASKS));
  }

  lines.push(...inboxLine(d.inbox));
  return truncateMessage(lines.join('\n'));
}
