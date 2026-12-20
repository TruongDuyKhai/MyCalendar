import {
  DEFAULT_EVENT_DURATION_MINUTES,
  DEFAULT_REMINDERS_ALL_DAY,
  DEFAULT_REMINDERS_TIMED,
  MAX_REMINDERS_PER_EVENT,
  recurrenceProblem,
  type EventColor,
  type EventDto,
  type EventPayload,
  type Recurrence,
} from '@mc/shared';
import {
  addDays,
  addMinutes,
  dateToWallDate,
  dateToWallDateTime,
  diffDays,
  diffMinutes,
  isValidWall,
} from './wallTime';

/** Trạng thái form sự kiện: ngày và giờ tách riêng để khớp <input type="date|time">. */
export interface EventDraft {
  title: string;
  allDay: boolean;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  location: string;
  description: string;
  color: EventColor | null;
  reminders: number[];
  /** Quy tắc lặp (null = không lặp) */
  recurrence: Recurrence | null;
  /** Đếm ngược trên Tổng quan + bản tin sáng */
  countdown: boolean;
}

const DEFAULT_START_TIME = '09:00';
const DEFAULT_END_TIME = '10:00';

const defaultReminders = (allDay: boolean) => [
  ...(allDay ? DEFAULT_REMINDERS_ALL_DAY : DEFAULT_REMINDERS_TIMED),
];

export function draftFromEvent(e: EventDto): EventDraft {
  return {
    title: e.title,
    allDay: e.allDay,
    startDate: e.start.slice(0, 10),
    startTime: e.allDay ? DEFAULT_START_TIME : e.start.slice(11, 16),
    endDate: e.end.slice(0, 10),
    endTime: e.allDay ? DEFAULT_END_TIME : e.end.slice(11, 16),
    location: e.location ?? '',
    description: e.description ?? '',
    color: e.color,
    reminders: [...e.reminders],
    recurrence: e.recurrence,
    countdown: e.countdown,
  };
}

/**
 * Bản nháp từ một khoảng thời gian wall.
 * Cả ngày: start/end là 'YYYY-MM-DD' (end = ngày cuối, có tính). Có giờ: 'YYYY-MM-DDTHH:mm'.
 */
export function draftFromRange(start: string, end: string, allDay: boolean): EventDraft {
  return {
    title: '',
    allDay,
    startDate: start.slice(0, 10),
    startTime: allDay ? DEFAULT_START_TIME : start.slice(11, 16),
    endDate: end.slice(0, 10),
    endTime: allDay ? DEFAULT_END_TIME : end.slice(11, 16),
    location: '',
    description: '',
    color: null,
    reminders: defaultReminders(allDay),
    recurrence: null,
    countdown: false,
  };
}

/** Sự kiện mới mặc định: bắt đầu ở giờ chẵn kế tiếp, kéo dài 60 phút. */
export function draftForNextHour(nowWallValue: string): EventDraft {
  const hourStart = `${nowWallValue.slice(0, 13)}:00`;
  const start = addMinutes(hourStart, 60);
  return draftFromRange(start, addMinutes(start, DEFAULT_EVENT_DURATION_MINUTES), false);
}

/** Đổi giờ bắt đầu, giữ nguyên thời lượng (hoặc số ngày với sự kiện cả ngày). */
export function changeStart(d: EventDraft, startDate: string, startTime: string): EventDraft {
  const next = { ...d, startDate, startTime };
  if (d.allDay) {
    const span = diffDays(d.startDate, d.endDate);
    return span !== null && span >= 0 && isValidWall(startDate)
      ? { ...next, endDate: addDays(startDate, span) }
      : next;
  }
  const duration = diffMinutes(`${d.startDate}T${d.startTime}`, `${d.endDate}T${d.endTime}`);
  const start = `${startDate}T${startTime}`;
  if (duration === null || duration <= 0 || !isValidWall(start)) return next;
  const end = addMinutes(start, duration);
  return { ...next, endDate: end.slice(0, 10), endTime: end.slice(11, 16) };
}

/** Bật/tắt "cả ngày": mốc nhắc trở về mặc định của loại mới (ý nghĩa mốc khác nhau). */
export function toggleAllDay(d: EventDraft, allDay: boolean): EventDraft {
  if (allDay === d.allDay) return d;
  const next = { ...d, allDay, reminders: defaultReminders(allDay) };
  if (allDay && next.endDate < next.startDate) next.endDate = next.startDate;
  if (!allDay && `${next.endDate}T${next.endTime}` <= `${next.startDate}T${next.startTime}`) {
    const end = addMinutes(`${next.startDate}T${next.startTime}`, DEFAULT_EVENT_DURATION_MINUTES);
    next.endDate = end.slice(0, 10);
    next.endTime = end.slice(11, 16);
  }
  return next;
}

/** Thêm/bỏ một mốc nhắc (giữ thứ tự tăng dần, tối đa MAX_REMINDERS_PER_EVENT). */
export function toggleReminder(list: readonly number[], minutes: number): number[] {
  if (list.includes(minutes)) return list.filter((m) => m !== minutes);
  if (list.length >= MAX_REMINDERS_PER_EVENT) return [...list];
  return [...list, minutes].sort((a, b) => a - b);
}

/** Bản nháp → payload gửi API, hoặc chuỗi lỗi để hiển thị. */
export function draftToPayload(d: EventDraft): EventPayload | string {
  const title = d.title.trim();
  if (!title) return 'Nhập tiêu đề sự kiện';
  const base = {
    title,
    location: d.location.trim() || null,
    description: d.description.trim() || null,
    color: d.color,
    reminders: [...d.reminders],
    recurrence: d.recurrence,
    countdown: d.countdown,
  };
  const problem = d.recurrence && recurrenceProblem(d.recurrence, d.startDate);
  if (problem) return problem;
  if (d.allDay) {
    if (!isValidWall(d.startDate) || !isValidWall(d.endDate)) return 'Chọn đầy đủ ngày';
    if (d.endDate < d.startDate) return 'Ngày kết thúc không được trước ngày bắt đầu';
    return { ...base, allDay: true, start: d.startDate, end: d.endDate };
  }
  const start = `${d.startDate}T${d.startTime}`;
  const end = `${d.endDate}T${d.endTime}`;
  if (!isValidWall(start) || !isValidWall(end)) return 'Chọn đầy đủ ngày và giờ';
  if (end <= start) return 'Giờ kết thúc phải sau giờ bắt đầu';
  return { ...base, allDay: false, start, end };
}

/**
 * Payload khi kéo thả / kéo giãn trên lịch. `start`/`end` là Date của FullCalendar
 * (giờ wall ở trường UTC; `end` không tính, có thể null).
 */
export function movedEventPayload(
  e: EventDto,
  allDay: boolean,
  start: Date,
  end: Date | null,
): EventPayload {
  const base = {
    title: e.title,
    description: e.description,
    location: e.location,
    color: e.color,
    recurrence: e.recurrence,
    countdown: e.countdown,
    // Đổi loại sự kiện → để server dùng mốc nhắc mặc định của loại mới.
    ...(allDay === e.allDay ? { reminders: e.reminders } : {}),
  };
  if (allDay) {
    const first = dateToWallDate(start);
    const last = end ? addDays(dateToWallDate(end), -1) : first;
    return { ...base, allDay: true, start: first, end: last < first ? first : last };
  }
  const s = dateToWallDateTime(start);
  return {
    ...base,
    allDay: false,
    start: s,
    end: end ? dateToWallDateTime(end) : addMinutes(s, DEFAULT_EVENT_DURATION_MINUTES),
  };
}

/** Hai quy tắc lặp có khác nhau không (so theo nội dung). */
export function recurrenceChanged(a: Recurrence | null, b: Recurrence | null): boolean {
  return JSON.stringify(a) !== JSON.stringify(b);
}

/**
 * Sửa "tất cả các lần" từ một lần diễn ra: dời payload (đang tính theo lần đó) về đầu chuỗi
 * bằng đúng số ngày giữa lần đó và ngày bắt đầu chuỗi; giờ và thời lượng giữ như người dùng sửa.
 */
export function toSeriesPayload(e: EventDto, p: EventPayload): EventPayload {
  if (!e.series || !e.occurrenceDate) return p;
  const shift = diffDays(e.occurrenceDate, e.series.start.slice(0, 10)) ?? 0;
  if (shift === 0) return p;
  const move = (wall: string) => `${addDays(wall.slice(0, 10), shift)}${wall.slice(10)}`;
  return { ...p, start: move(p.start), ...(p.end ? { end: move(p.end) } : {}) };
}
