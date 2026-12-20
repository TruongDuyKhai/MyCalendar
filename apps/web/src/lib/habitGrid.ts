import { addWallDays, HABIT_BACKFILL_DAYS, isoWeekday, type HabitDto } from '@mc/shared';

export interface HabitCell {
  date: string;
  done: boolean;
  /** Ngày có trong lịch làm */
  scheduled: boolean;
  /** Sau hôm nay hoặc trước ngày bắt đầu theo dõi: chỉ để giữ chỗ */
  outside: boolean;
  /** Bấm để đánh dấu / bỏ đánh dấu được (hôm nay lùi lại HABIT_BACKFILL_DAYS ngày) */
  editable: boolean;
}

/**
 * Bảng lịch sử: mỗi cột là một tuần (Thứ Hai → Chủ Nhật), cột cuối là tuần hiện tại.
 * Hàm thuần, dùng dữ liệu `recent` của server.
 */
export function habitWeeks(
  h: Pick<HabitDto, 'weekdays' | 'recent' | 'startDate'>,
  today: string,
  weeks = 12,
): HabitCell[][] {
  const done = new Set(h.recent);
  const scheduled = new Set(h.weekdays);
  const editableFrom = addWallDays(today, -HABIT_BACKFILL_DAYS);
  const firstMonday = addWallDays(today, -(isoWeekday(today) - 1) - (weeks - 1) * 7);
  return Array.from({ length: weeks }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => {
      const date = addWallDays(firstMonday, w * 7 + d);
      const outside = date > today || date < h.startDate;
      return {
        date,
        done: done.has(date),
        scheduled: scheduled.has(d + 1),
        outside: outside && !done.has(date),
        editable: date <= today && date >= editableFrom,
      };
    }),
  );
}

/** Tỉ lệ hoàn thành trong `days` ngày gần nhất (chỉ tính ngày có lịch, từ ngày bắt đầu). */
export function completionRate(
  h: Pick<HabitDto, 'weekdays' | 'recent' | 'startDate'>,
  today: string,
  days = 30,
): { done: number; scheduled: number } {
  const done = new Set(h.recent);
  const scheduled = new Set(h.weekdays);
  let s = 0;
  let d = 0;
  for (let i = 0; i < days; i++) {
    const date = addWallDays(today, -i);
    if (date < h.startDate) break;
    // Hôm nay chưa làm thì chưa tính là trượt.
    if (date === today && !done.has(date)) continue;
    if (scheduled.has(isoWeekday(date))) {
      s += 1;
      if (done.has(date)) d += 1;
    }
  }
  return { done: d, scheduled: s };
}
