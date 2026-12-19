import { truncateMessage } from '../../lib/text';
import { formatDayVi, formatDurationVi, formatTimeVi, inZone, MINUTE_MS } from '../../lib/time';

export type ReminderKind = 'due' | 'retry' | 'snoozed';

export interface ReminderMessageInput {
  title: string;
  location: string | null;
  description: string | null;
  allDay: boolean;
  startAt: number;
  endAt: number;
  kind: ReminderKind;
  /** Thời điểm lẽ ra phải gửi */
  fireAt: number;
  now: number;
  timezone: string;
}

/** Trễ hơn ngưỡng này thì ghi chú "gửi bù". */
export const LATE_NOTICE_MS = 2 * MINUTE_MS;

/** Dòng thời gian: "09:00 – 10:00 · Thứ Năm, 17/12" / "Cả ngày · Thứ Năm, 17/12" … */
export function formatEventWhen(
  e: { allDay: boolean; startAt: number; endAt: number },
  tz: string,
  now: number,
): string {
  if (e.allDay) {
    const lastDay = inZone(e.endAt, tz).minus({ days: 1 }).toMillis();
    const first = formatDayVi(e.startAt, tz, now);
    return inZone(e.startAt, tz).hasSame(inZone(lastDay, tz), 'day')
      ? `Cả ngày · ${first}`
      : `Cả ngày · ${first} → ${formatDayVi(lastDay, tz, now)}`;
  }
  const sameDay = inZone(e.startAt, tz).hasSame(inZone(e.endAt, tz), 'day');
  return sameDay
    ? `${formatTimeVi(e.startAt, tz)} – ${formatTimeVi(e.endAt, tz)} · ${formatDayVi(e.startAt, tz, now)}`
    : `${formatTimeVi(e.startAt, tz)} ${formatDayVi(e.startAt, tz, now)} → ${formatTimeVi(e.endAt, tz)} ${formatDayVi(e.endAt, tz, now)}`;
}

/** "Bắt đầu sau 15 phút" / "Đang diễn ra" / "Ngày mai" … */
export function formatRelative(
  e: { allDay: boolean; startAt: number; endAt: number },
  tz: string,
  now: number,
): string {
  if (now >= e.endAt) return 'Đã kết thúc';
  if (now >= e.startAt) return 'Đang diễn ra';
  if (e.allDay) {
    const days = Math.round(
      inZone(e.startAt, tz).startOf('day').diff(inZone(now, tz).startOf('day'), 'days').days,
    );
    if (days <= 0) return 'Hôm nay';
    if (days === 1) return 'Ngày mai';
    return `Còn ${days} ngày`;
  }
  const minutes = Math.round((e.startAt - now) / MINUTE_MS);
  return minutes <= 0 ? 'Bắt đầu ngay bây giờ' : `Bắt đầu sau ${formatDurationVi(minutes)}`;
}

export function buildReminderText(input: ReminderMessageInput): string {
  const { timezone: tz, now } = input;
  const header =
    input.kind === 'snoozed' ? `🔁 **Nhắc lại: ${input.title}**` : `⏰ **${input.title}**`;
  const lines = [
    header,
    `🕘 ${formatEventWhen(input, tz, now)}`,
    `⏳ ${formatRelative(input, tz, now)}`,
  ];
  if (input.location) lines.push(`📍 ${input.location}`);
  if (input.description) lines.push(`📝 ${truncateMessage(input.description, 300)}`);

  const lateMs = now - input.fireAt;
  if (input.kind !== 'snoozed' && lateMs > LATE_NOTICE_MS) {
    lines.push(`⚠️ _Gửi bù: trễ ${formatDurationVi(lateMs / MINUTE_MS)} so với giờ nhắc_`);
  }
  return truncateMessage(lines.join('\n'));
}
