import { z } from 'zod';
import { WEEKDAY_SHORT_VI } from '../wall-date';
import { WALL_DATE_REGEX } from './events';

/** Số thói quen đang theo dõi tối đa (giữ bản tin và nút Discord gọn). */
export const MAX_ACTIVE_HABITS = 20;
/** Số ngày lịch sử trả về để vẽ bảng (12 tuần). */
export const HABIT_HISTORY_DAYS = 84;
/** Được check-in / bỏ check-in bù tối đa bao nhiêu ngày trước. */
export const HABIT_BACKFILL_DAYS = 30;
/** Thứ trong tuần theo ISO: 1 = Thứ Hai … 7 = Chủ Nhật. */
export const ALL_WEEKDAYS: readonly number[] = [1, 2, 3, 4, 5, 6, 7];

const weekdays = z
  .array(z.number().int().min(1).max(7))
  .min(1, 'Chọn ít nhất một ngày trong tuần')
  .max(7)
  .transform((days) => [...new Set(days)].sort((a, b) => a - b));

const habitFields = {
  name: z
    .string()
    .trim()
    .min(1, 'Tên thói quen không được để trống')
    .max(80, 'Tên thói quen tối đa 80 ký tự'),
  /** Emoji hiển thị trước tên (tuỳ chọn) */
  emoji: z
    .string()
    .trim()
    .max(16, 'Emoji tối đa 16 ký tự')
    .nullish()
    .transform((v) => (v ? v : null)),
  /** Các thứ cần làm; bỏ trống = hằng ngày */
  weekdays: weekdays.optional(),
};

/** POST /api/habits */
export const habitInputSchema = z.object(habitFields);
export type HabitInput = z.input<typeof habitInputSchema>;

/** PATCH /api/habits/:id: chỉ gửi trường cần đổi. archived = lưu trữ / khôi phục. */
export const habitPatchSchema = z.object({
  name: habitFields.name.optional(),
  /** null / '' = bỏ emoji; không gửi = giữ nguyên */
  emoji: z
    .string()
    .trim()
    .max(16, 'Emoji tối đa 16 ký tự')
    .nullable()
    .optional()
    .transform((v) => (v === undefined ? undefined : v || null)),
  weekdays: weekdays.optional(),
  archived: z.boolean().optional(),
});
export type HabitPatch = z.input<typeof habitPatchSchema>;

/** PUT /api/habits/:id/checkins/:date */
export const habitCheckinSchema = z.object({ done: z.boolean() });
export type HabitCheckinInput = z.input<typeof habitCheckinSchema>;

export const habitDateSchema = z.string().regex(WALL_DATE_REGEX, 'Ngày phải có dạng YYYY-MM-DD');

export interface HabitDto {
  id: number;
  name: string;
  emoji: string | null;
  /** Thứ cần làm (ISO 1–7), tăng dần */
  weekdays: number[];
  /** Ngày bắt đầu theo dõi 'YYYY-MM-DD' (chuỗi ngày không tính trước ngày này) */
  startDate: string;
  archived: boolean;
  /** Hôm nay có trong lịch làm không */
  dueToday: boolean;
  doneToday: boolean;
  /** Chuỗi ngày hiện tại (hôm nay chưa làm thì chưa tính là đứt) */
  streak: number;
  bestStreak: number;
  /** Tổng số lần đã làm */
  totalDone: number;
  /** Các ngày đã làm trong HABIT_HISTORY_DAYS ngày gần nhất (tăng dần) */
  recent: string[];
  createdAt: string;
  updatedAt: string;
}

/** GET /api/habits: đang theo dõi trước, đã lưu trữ sau. */
export interface HabitListResponse {
  /** Hôm nay theo APP_TIMEZONE */
  today: string;
  items: HabitDto[];
}

/** Tên kèm emoji: "🧘 Thiền" */
export function habitLabel(h: Pick<HabitDto, 'name' | 'emoji'>): string {
  return h.emoji ? `${h.emoji} ${h.name}` : h.name;
}

/** "Hằng ngày", "Ngày thường", "Cuối tuần", "T2, T4, T6" */
export function formatWeekdays(days: readonly number[]): string {
  const key = [...days].sort((a, b) => a - b).join(',');
  if (key === '1,2,3,4,5,6,7') return 'Hằng ngày';
  if (key === '1,2,3,4,5') return 'Ngày thường (T2–T6)';
  if (key === '6,7') return 'Cuối tuần';
  return [...days]
    .sort((a, b) => a - b)
    .map((d) => WEEKDAY_SHORT_VI[d] ?? String(d))
    .join(', ');
}
