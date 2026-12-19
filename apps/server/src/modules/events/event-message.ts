import {
  describeRecurrence,
  formatLunarLong,
  formatLunarShort,
  formatReminderLabel,
  holidaysOn,
  solarToLunar,
  type EventDto,
} from '@mc/shared';
import { DateTime } from 'luxon';
import { addDaysToWallDate } from '../../lib/time';
import { truncateMessage } from '../../lib/text';
import type { DayEvents } from './events.service';

/*
 * Định dạng sự kiện cho tin nhắn (markdown kiểu Discord). Hàm thuần, dùng chung cho
 * lệnh Discord (/today, /week, /event) và bản tin gửi qua notifier.
 */

const datePart = (wall: string) => wall.slice(0, 10);
const timePart = (wall: string) => wall.slice(11, 16);

/** "Thứ Năm, 17/12" (thêm năm nếu khác năm của `today`) */
export function formatWallDayVi(date: string, today?: string): string {
  const dt = DateTime.fromFormat(date, 'yyyy-MM-dd', { zone: 'UTC' }).setLocale('vi');
  return dt.toFormat(
    today && today.slice(0, 4) !== date.slice(0, 4) ? 'cccc, dd/MM/yyyy' : 'cccc, dd/MM',
  );
}

/** "🎉 Quốc khánh, Tết Trung thu" hoặc '' nếu không có ngày lễ. */
export function formatHolidays(date: string): string {
  const list = holidaysOn(date);
  return list.length ? `🎉 ${list.map((h) => h.name).join(', ')}` : '';
}

/** "🌙 Ngày 9 tháng Mười Một năm Bính Ngọ · 🎉 …" (dòng âm lịch + ngày lễ cho bản tin, /amlich). */
export function formatLunarLine(date: string): string {
  const holidays = formatHolidays(date);
  return `🌙 ${formatLunarLong(solarToLunar(date))}${holidays ? ` · ${holidays}` : ''}`;
}

/** "📅 **Hôm nay · Thứ Năm, 17/12** · 9/11 âm · 🎉 Giáng sinh" */
export function formatDayHeading(date: string, today: string): string {
  const prefix =
    date === today ? 'Hôm nay · ' : date === addDaysToWallDate(today, 1) ? 'Ngày mai · ' : '';
  const holidays = formatHolidays(date);
  return `📅 **${prefix}${formatWallDayVi(date)}** · ${formatLunarShort(solarToLunar(date))} âm${holidays ? ` · ${holidays}` : ''}`;
}

/** Giờ của sự kiện khi hiển thị trong ngày `day`. */
function timeLabel(e: EventDto, day: string): string {
  if (e.allDay) return 'Cả ngày';
  const startsToday = datePart(e.start) === day;
  const endsToday = datePart(e.end) === day;
  if (startsToday && endsToday) return `${timePart(e.start)}–${timePart(e.end)}`;
  if (startsToday) return `${timePart(e.start)} →`;
  if (endsToday) return `→ ${timePart(e.end)}`;
  return 'Cả ngày';
}

/** "`#12` 09:00–10:00 **Họp nhóm** · 📍 Phòng 301" */
export function formatEventLine(e: EventDto, day: string): string {
  const location = e.location ? ` · 📍 ${e.location}` : '';
  const repeat = e.recurrence ? ' 🔁' : '';
  return `\`#${e.id}\` ${timeLabel(e, day)} **${e.title}**${repeat}${location}`;
}

/** Tóm tắt một sự kiện vừa tạo. */
export function formatEventSummary(e: EventDto): string {
  const when = e.allDay
    ? e.start === e.end
      ? `${e.start} (cả ngày)`
      : `${e.start} → ${e.end} (cả ngày)`
    : `${e.start.replace('T', ' ')} → ${datePart(e.end) === datePart(e.start) ? timePart(e.end) : e.end.replace('T', ' ')}`;
  const reminders = e.reminders.length
    ? e.reminders.map((m) => formatReminderLabel(m, e.allDay)).join(', ')
    : 'không nhắc';
  const lines = [`\`#${e.id}\` **${e.title}**`, `🕘 ${when}`, `⏰ ${reminders}`];
  if (e.recurrence) lines.push(`🔁 ${describeRecurrence(e.recurrence, e.start.slice(0, 10))}`);
  if (e.location) lines.push(`📍 ${e.location}`);
  return lines.join('\n');
}

export function formatDays(days: DayEvents[], today: string, emptyText: string): string {
  const blocks = days.map((d) => {
    const lines = d.events.map((e) => formatEventLine(e, d.date));
    return [formatDayHeading(d.date, today), ...(lines.length ? lines : [`_${emptyText}_`])].join(
      '\n',
    );
  });
  return truncateMessage(blocks.join('\n\n'));
}
