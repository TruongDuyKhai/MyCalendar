import {
  formatDaysLeft,
  habitLabel,
  type CountdownDto,
  type EventDto,
  type HabitDto,
  type TaskDto,
} from '@mc/shared';
import { truncateMessage } from '../../lib/text';
import {
  formatEventLine,
  formatHolidays,
  formatLunarLine,
  formatWallDayVi,
} from '../events/event-message';
import { formatHabitLine } from '../habits/habit-message';
import type { HabitPeriodStat } from '../habits/habits.service';
import { formatTaskLines } from '../tasks/task-message';

/*
 * Nội dung bản tin (markdown kiểu Discord). Hàm thuần: service gom dữ liệu rồi gọi các hàm này.
 * Mỗi danh sách bị giới hạn số dòng để tin luôn dưới 2000 ký tự.
 */

const MAX_EVENTS = 10;
const MAX_TASKS = 8;
/** Số dòng đếm ngược tối đa trong bản tin sáng. */
export const MAX_DIGEST_COUNTDOWNS = 5;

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
  /** Sự kiện đếm ngược từ ngày mai trở đi (hôm nay đã nằm trong "Lịch hôm nay") */
  countdowns: CountdownDto[];
  /** Thói quen có lịch hôm nay */
  habits: HabitDto[];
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
  /** Thói quen có lịch hôm nay hoặc hôm nay đã làm */
  habits: HabitDto[];
}

export interface WeeklyDigestData {
  /** Ngày đầu / cuối tuần vừa qua 'YYYY-MM-DD' (to = hôm nay) */
  from: string;
  to: string;
  doneTasks: TaskDto[];
  overdue: TaskDto[];
  /** Số ghi chú tạo mới / được sửa trong tuần */
  notesCreated: number;
  notesUpdated: number;
  inbox: number;
  habits: HabitPeriodStat[];
  /** 7 ngày tới: chỉ những ngày có sự kiện */
  nextDays: { date: string; events: EventDto[] }[];
  /** Việc có hạn trong 7 ngày tới */
  nextTasks: TaskDto[];
  /** Đếm ngược trong 30 ngày tới */
  countdowns: CountdownDto[];
  /** Đoạn tóm tắt bằng AI (null = không có) */
  aiSummary: string | null;
}

function eventLines(events: readonly EventDto[], day: string): string[] {
  const lines = events.slice(0, MAX_EVENTS).map((e) => formatEventLine(e, day));
  if (events.length > MAX_EVENTS) lines.push(`_… và ${events.length - MAX_EVENTS} sự kiện khác_`);
  return lines;
}

/** "• **Tết Nguyên Đán** 🔁 · còn 12 ngày (Thứ Ba, 17/02)" */
export function formatCountdownLine(c: CountdownDto, today: string): string {
  const repeat = c.event.recurrence ? ' 🔁' : '';
  const date = formatWallDayVi(c.event.start.slice(0, 10), today);
  return `• **${c.event.title}**${repeat} · ${formatDaysLeft(c.daysLeft)} (${date})`;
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

  if (d.habits.length) {
    lines.push('', `🔁 **Thói quen hôm nay:** ${d.habits.map(habitLabel).join(', ')}`);
  }

  if (d.countdowns.length) {
    lines.push('', `⏳ **Đếm ngược**`);
    lines.push(
      ...d.countdowns.slice(0, MAX_DIGEST_COUNTDOWNS).map((c) => formatCountdownLine(c, today)),
    );
  }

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

const shortDate = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

/** "• 🧘 Thiền: 5/7 ngày · 🔥 3" */
export function formatHabitStatLine(s: HabitPeriodStat): string {
  const streak = s.habit.streak > 0 ? ` · 🔥 ${s.habit.streak}` : '';
  const mark = s.scheduled > 0 && s.done >= s.scheduled ? ' 🏆' : '';
  return `• ${habitLabel(s.habit)}: ${s.done}/${s.scheduled} ngày${mark}${streak}`;
}

export function buildWeeklyDigest(d: WeeklyDigestData): string {
  const today = d.to;
  const lines = [`📊 **Tổng kết tuần · ${shortDate(d.from)} – ${shortDate(d.to)}**`];

  if (d.aiSummary) lines.push('', `🤖 **Tóm tắt bằng AI**`, d.aiSummary);

  lines.push('', `✅ **Việc đã xong** (${d.doneTasks.length})`);
  lines.push(
    ...(d.doneTasks.length
      ? formatTaskLines(d.doneTasks, { today, due: 'none' }, MAX_TASKS)
      : ['_Tuần này chưa đánh dấu xong việc nào._']),
  );
  if (d.overdue.length) {
    lines.push(`⚠️ Còn **${d.overdue.length}** việc quá hạn:`);
    lines.push(...formatTaskLines(d.overdue, { today }, 5));
  }

  const tracked = d.habits.filter((h) => h.scheduled > 0 || h.done > 0);
  if (tracked.length) {
    const done = tracked.reduce((n, h) => n + Math.min(h.done, h.scheduled), 0);
    const scheduled = tracked.reduce((n, h) => n + h.scheduled, 0);
    const rate = scheduled > 0 ? ` · ${Math.round((done / scheduled) * 100)}%` : '';
    lines.push('', `🔁 **Thói quen**${rate}`);
    lines.push(...tracked.map(formatHabitStatLine));
  }

  const notes =
    d.notesCreated || d.notesUpdated
      ? `📝 Ghi chú: **${d.notesCreated}** mới` +
        (d.notesUpdated > d.notesCreated ? `, ${d.notesUpdated - d.notesCreated} được sửa` : '')
      : null;
  if (notes) lines.push('', notes);
  lines.push(...inboxLine(d.inbox));

  lines.push('', `📅 **7 ngày tới**`);
  if (d.nextDays.length === 0 && d.nextTasks.length === 0) {
    lines.push('_Chưa có lịch hay việc nào._');
  }
  let shown = 0;
  for (const day of d.nextDays) {
    if (shown >= MAX_EVENTS) break;
    lines.push(`__${formatWallDayVi(day.date, today)}__`);
    const take = day.events.slice(0, MAX_EVENTS - shown);
    lines.push(...take.map((e) => formatEventLine(e, day.date)));
    shown += take.length;
  }
  const totalEvents = d.nextDays.reduce((n, day) => n + day.events.length, 0);
  if (totalEvents > shown) lines.push(`_… và ${totalEvents - shown} sự kiện khác_`);
  if (d.nextTasks.length) {
    lines.push(`📌 Việc đến hạn (${d.nextTasks.length}):`);
    lines.push(...formatTaskLines(d.nextTasks, { today }, MAX_TASKS));
  }

  if (d.countdowns.length) {
    lines.push('', `⏳ **Sắp tới**`);
    lines.push(
      ...d.countdowns.slice(0, MAX_DIGEST_COUNTDOWNS).map((c) => formatCountdownLine(c, today)),
    );
  }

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

  if (d.habits.length) {
    const done = d.habits.filter((h) => h.doneToday).length;
    lines.push('', `🔁 **Thói quen hôm nay** (${done}/${d.habits.length})`);
    lines.push(...d.habits.map(formatHabitLine));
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
