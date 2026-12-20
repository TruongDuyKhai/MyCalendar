import { z } from 'zod';
import { recurrenceSchema, type Recurrence } from './recurrence';

/*
 * Quy ước thời gian của API lịch: "giờ địa phương" (wall time) theo APP_TIMEZONE của server.
 *   - Sự kiện có giờ:  'YYYY-MM-DDTHH:mm'  (end là thời điểm kết thúc, không tính)
 *   - Sự kiện cả ngày: 'YYYY-MM-DD'        (end là NGÀY CUỐI, có tính)
 * Server chịu trách nhiệm quy đổi sang UTC → client không phải xử lý múi giờ.
 */

export const EVENT_COLORS = ['amber', 'sky', 'emerald', 'rose', 'violet', 'slate'] as const;
export type EventColor = (typeof EVENT_COLORS)[number];

/** ics: nhập từ file .ics */
export const EVENT_SOURCES = ['web', 'discord', 'ics'] as const;
export type EventSource = (typeof EVENT_SOURCES)[number];

/** Nhắc trước tối đa 28 ngày. */
export const MAX_REMINDER_OFFSET_MINUTES = 28 * 24 * 60;
export const MAX_REMINDERS_PER_EVENT = 5;
/** Sự kiện có giờ: mặc định nhắc trước 15 phút. */
export const DEFAULT_REMINDERS_TIMED: readonly number[] = [15];
/** Sự kiện cả ngày: mặc định nhắc lúc mốc giờ bên dưới của ngày diễn ra. */
export const DEFAULT_REMINDERS_ALL_DAY: readonly number[] = [0];
/** Nhắc của sự kiện cả ngày được tính từ mốc này (phút sau 00:00), tức 8:00 sáng. */
export const ALL_DAY_REMINDER_ANCHOR_MINUTES = 8 * 60;
/** Thời lượng mặc định khi không nhập giờ kết thúc. */
export const DEFAULT_EVENT_DURATION_MINUTES = 60;

/** Các mốc nhắc gợi ý trên giao diện. */
export const REMINDER_PRESETS_TIMED: readonly number[] = [0, 5, 10, 15, 30, 60, 120, 1440];
export const REMINDER_PRESETS_ALL_DAY: readonly number[] = [0, 1440, 2880, 10080];

export const WALL_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
export const WALL_DATETIME_REGEX = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

const wallDate = z.string().regex(WALL_DATE_REGEX, 'Ngày phải có dạng YYYY-MM-DD');
const wallDateTime = z
  .string()
  .regex(WALL_DATETIME_REGEX, 'Thời gian phải có dạng YYYY-MM-DDTHH:mm');

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v ? v : null));

const eventFields = {
  title: z.string().trim().min(1, 'Tiêu đề không được để trống').max(200),
  description: optionalText(5000),
  location: optionalText(200),
  color: z
    .enum(EVENT_COLORS)
    .nullish()
    .transform((v) => v ?? null),
  /** Số phút nhắc trước giờ bắt đầu. Bỏ trống thì dùng mặc định theo loại sự kiện. */
  reminders: z
    .array(z.number().int().min(0).max(MAX_REMINDER_OFFSET_MINUTES))
    .max(MAX_REMINDERS_PER_EVENT, `Tối đa ${MAX_REMINDERS_PER_EVENT} mốc nhắc`)
    .optional(),
  /** Quy tắc lặp; null / bỏ trống = không lặp. */
  recurrence: recurrenceSchema.nullish().transform((v) => v ?? null),
  /**
   * Đếm ngược tới lần diễn ra kế tiếp (Tổng quan, bản tin sáng).
   * Bỏ trống: tạo mới = tắt, sửa = giữ nguyên giá trị cũ (lệnh Discord không gửi trường này).
   */
  countdown: z.boolean().optional(),
};

/** Dữ liệu tạo/sửa sự kiện (sửa = gửi lại toàn bộ). */
export const eventPayloadSchema = z.discriminatedUnion('allDay', [
  z.object({
    ...eventFields,
    allDay: z.literal(false),
    start: wallDateTime,
    end: wallDateTime.optional(),
  }),
  z.object({
    ...eventFields,
    allDay: z.literal(true),
    start: wallDate,
    end: wallDate.optional(),
  }),
]);
/** Kiểu client gửi lên */
export type EventPayload = z.input<typeof eventPayloadSchema>;
/** Kiểu sau khi server đã validate */
export type EventPayloadParsed = z.output<typeof eventPayloadSchema>;

export interface EventDto {
  id: number;
  title: string;
  description: string | null;
  location: string | null;
  color: EventColor | null;
  allDay: boolean;
  /** Giờ địa phương: 'YYYY-MM-DDTHH:mm' hoặc 'YYYY-MM-DD' (cả ngày) */
  start: string;
  /** Giờ địa phương: kết thúc (có giờ) hoặc ngày cuối, có tính (cả ngày) */
  end: string;
  /** ISO 8601 UTC */
  startAt: string;
  /** ISO 8601 UTC (không tính) */
  endAt: string;
  /** Số phút nhắc trước, tăng dần */
  reminders: number[];
  /** Quy tắc lặp (null = không lặp) */
  recurrence: Recurrence | null;
  /** Ngày ('YYYY-MM-DD') các lần bị bỏ của chuỗi lặp */
  exdates: string[];
  /** Hiện đếm ngược tới lần diễn ra kế tiếp */
  countdown: boolean;
  /**
   * Sự kiện lặp trong kết quả theo khoảng thời gian: ngày của lần diễn ra này (start/end ở trên là
   * của lần này). null với sự kiện không lặp và khi lấy chính chuỗi (GET /api/events/:id).
   */
  occurrenceDate: string | null;
  /** Lần đầu tiên của chuỗi lặp (null nếu không lặp) */
  series: { start: string; end: string } | null;
  source: EventSource;
  createdAt: string;
  updatedAt: string;
}

/** GET /api/events/countdowns: sự kiện bật đếm ngược, theo lần diễn ra kế tiếp. */
export interface CountdownDto {
  /** Lần diễn ra kế tiếp (sự kiện lặp: occurrenceDate là ngày của lần đó) */
  event: EventDto;
  /** Số ngày còn lại theo lịch: 0 = hôm nay (hoặc đang diễn ra), 1 = ngày mai… */
  daysLeft: number;
}

/** Số sự kiện đếm ngược tối đa trả về. */
export const MAX_COUNTDOWNS = 20;
/** Chỉ tìm lần diễn ra kế tiếp trong khoảng này (đủ cho sự kiện lặp hằng năm, kể cả âm lịch). */
export const COUNTDOWN_HORIZON_DAYS = 400;

/** "hôm nay", "ngày mai", "còn 12 ngày" */
export function formatDaysLeft(daysLeft: number): string {
  if (daysLeft <= 0) return 'hôm nay';
  if (daysLeft === 1) return 'ngày mai';
  return `còn ${daysLeft} ngày`;
}

/** Thông tin ngắn của sự kiện, dùng khi hiển thị liên kết (ví dụ ghi chú gắn với sự kiện). */
export interface EventRef {
  id: number;
  title: string;
  allDay: boolean;
  /** Giờ địa phương, như EventDto.start */
  start: string;
}

/** Phạm vi khi sửa / xoá một lần của sự kiện lặp. */
export const EVENT_EDIT_SCOPES = ['this', 'following', 'all'] as const;
export type EventEditScope = (typeof EVENT_EDIT_SCOPES)[number];
export const EVENT_EDIT_SCOPE_LABELS: Record<EventEditScope, string> = {
  this: 'Chỉ lần này',
  following: 'Lần này và các lần sau',
  all: 'Tất cả các lần',
};

/** ?occurrence=YYYY-MM-DD&scope=this|following|all (PUT / DELETE /api/events/:id) */
export const eventScopeQuerySchema = z.object({
  occurrence: wallDate.optional(),
  scope: z.enum(EVENT_EDIT_SCOPES).optional(),
});

/** GET /api/events?from=YYYY-MM-DD&to=YYYY-MM-DD (cả hai ngày đều tính) */
export const listEventsQuerySchema = z.object({ from: wallDate, to: wallDate });

/** GET /api/events/upcoming?days=7: sự kiện chưa kết thúc trong N ngày tới */
export const upcomingEventsQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(60).default(7),
});

export function formatOffsetDuration(minutes: number): string {
  if (minutes > 0 && minutes % 10080 === 0) return `${minutes / 10080} tuần`;
  if (minutes > 0 && minutes % 1440 === 0) return `${minutes / 1440} ngày`;
  if (minutes >= 60) {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return m ? `${h} giờ ${m} phút` : `${h} giờ`;
  }
  return `${minutes} phút`;
}

/** Nhãn hiển thị một mốc nhắc, ví dụ "Trước 15 phút", "8:00 cùng ngày". */
export function formatReminderLabel(minutes: number, allDay: boolean): string {
  if (allDay) {
    const h = Math.floor(ALL_DAY_REMINDER_ANCHOR_MINUTES / 60);
    const m = String(ALL_DAY_REMINDER_ANCHOR_MINUTES % 60).padStart(2, '0');
    const anchor = `${h}:${m}`;
    return minutes === 0
      ? `${anchor} cùng ngày`
      : `Trước ${formatOffsetDuration(minutes)} (mốc ${anchor})`;
  }
  return minutes === 0 ? 'Đúng giờ' : `Trước ${formatOffsetDuration(minutes)}`;
}
