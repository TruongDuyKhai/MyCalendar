import {
  ALL_DAY_REMINDER_ANCHOR_MINUTES,
  DEFAULT_EVENT_DURATION_MINUTES,
  MAX_REMINDER_OFFSET_MINUTES,
  type EventPayload,
} from '../schemas/events';
import { recurrenceProblem } from '../schemas/recurrence';
import type { TaskInput } from '../schemas/tasks';
import { addWallDays, addWallMinutes } from '../wall-date';
import type { QuickParse } from './quick-parse';

/*
 * Chuyển kết quả parseQuick thành dữ liệu tạo sự kiện / việc. Dùng chung cho server (tạo thật)
 * và web (kiểm tra trước khi gửi), nên hai bên luôn ra cùng một kết quả.
 */

export type QuickResult<T> = { ok: true; value: T } | { ok: false; error: string };

const ok = <T>(value: T): QuickResult<T> => ({ ok: true, value });
const fail = <T>(error: string): QuickResult<T> => ({ ok: false, error });

export const QUICK_ERROR_NO_TITLE = 'Thiếu nội dung. Ví dụ: "mai 9h họp nhóm".';
export const QUICK_ERROR_NO_TIME =
  'Sự kiện cần có thời gian. Ví dụ: "mai 9h", "thứ 6 tuần sau 14h30", "25/12".';

const pad2 = (n: number) => String(n).padStart(2, '0');
/** Mốc nhắc của việc chỉ có ngày (giống sự kiện cả ngày): 08:00. */
const ALL_DAY_ANCHOR = `${pad2(Math.floor(ALL_DAY_REMINDER_ANCHOR_MINUTES / 60))}:${pad2(ALL_DAY_REMINDER_ANCHOR_MINUTES % 60)}`;

export function quickEventPayload(p: QuickParse): QuickResult<EventPayload> {
  if (!p.title) return fail(QUICK_ERROR_NO_TITLE);
  if (!p.date) return fail(QUICK_ERROR_NO_TIME);
  if (p.remindBefore !== null && p.remindBefore > MAX_REMINDER_OFFSET_MINUTES) {
    return fail('Chỉ nhắc trước tối đa 28 ngày.');
  }
  if (p.recurrence) {
    const problem = recurrenceProblem(p.recurrence, p.date);
    if (problem) return fail(problem);
  }
  const common = {
    title: p.title,
    location: p.location,
    recurrence: p.recurrence,
    ...(p.remindBefore !== null ? { reminders: [p.remindBefore] } : {}),
  };
  if (p.time) {
    const start = `${p.date}T${p.time}`;
    let end: string;
    if (p.endTime) {
      end = `${p.date}T${p.endTime}`;
      if (end <= start) end = `${addWallDays(p.date, 1)}T${p.endTime}`;
    } else {
      end = addWallMinutes(start, p.durationMinutes ?? DEFAULT_EVENT_DURATION_MINUTES);
    }
    return ok({ ...common, allDay: false, start, end });
  }
  const end = p.endDate ?? p.date;
  if (end < p.date) return fail('Ngày kết thúc trước ngày bắt đầu.');
  return ok({ ...common, allDay: true, start: p.date, end });
}

export interface QuickTaskOptions {
  /**
   * Việc chỉ có ngày (không giờ) cũng đặt nhắc lúc 08:00 (lệnh /nhac). Mặc định chỉ nhắc khi có giờ
   * hoặc khi câu có "nhắc trước …".
   */
  remindDateOnly?: boolean;
}

export function quickTaskInput(
  p: QuickParse,
  options: QuickTaskOptions = {},
): QuickResult<TaskInput> {
  if (!p.title) return fail(QUICK_ERROR_NO_TITLE);
  const due = p.date ? (p.time ? `${p.date}T${p.time}` : p.date) : null;
  if (p.recurrence && !due) return fail('Việc lặp lại cần có hạn.');
  if (p.recurrence && p.date) {
    const problem = recurrenceProblem(p.recurrence, p.date);
    if (problem) return fail(problem);
  }
  let remindAt: string | null = null;
  if (p.date && (p.time || p.remindBefore !== null || options.remindDateOnly)) {
    const anchor = `${p.date}T${p.time ?? ALL_DAY_ANCHOR}`;
    remindAt = addWallMinutes(anchor, -(p.remindBefore ?? 0));
  }
  return ok({ title: p.title, due, remindAt, recurrence: p.recurrence });
}
