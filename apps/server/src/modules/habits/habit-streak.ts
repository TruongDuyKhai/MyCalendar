import { jdFromWallDate, wallDateFromJd } from '@mc/shared';

export interface StreakInput {
  /** Thứ cần làm (ISO 1–7) */
  weekdays: readonly number[];
  /** Ngày bắt đầu theo dõi */
  startDate: string;
  /** Các ngày đã làm */
  done: ReadonlySet<string>;
  today: string;
}

/** Thứ ISO (1 = Thứ Hai … 7 = Chủ Nhật) từ số ngày Julian, như isoWeekday() của shared. */
const weekdayOfJd = (jd: number) => (jd % 7) + 1;

/**
 * Chuỗi ngày liên tiếp (hàm thuần), duyệt từ ngày bắt đầu tới hôm nay:
 * - ngày đã làm: chuỗi +1 (kể cả ngày không có trong lịch: làm thêm vẫn được tính);
 * - ngày có lịch mà không làm: chuỗi về 0, trừ hôm nay (chưa hết ngày, chưa coi là đứt);
 * - ngày không có lịch và không làm: bỏ qua, chuỗi giữ nguyên.
 */
export function habitStreaks(input: StreakInput): { current: number; best: number } {
  const scheduled = new Set(input.weekdays);
  const todayJd = jdFromWallDate(input.today);
  let run = 0;
  let best = 0;
  for (let jd = jdFromWallDate(input.startDate); jd <= todayJd; jd++) {
    if (input.done.has(wallDateFromJd(jd))) {
      run += 1;
      best = Math.max(best, run);
    } else if (scheduled.has(weekdayOfJd(jd)) && jd !== todayJd) {
      run = 0;
    }
  }
  return { current: run, best };
}

/** Số ngày có lịch trong [from, to] (cả hai đầu). */
export function scheduledDays(weekdays: readonly number[], from: string, to: string): number {
  const scheduled = new Set(weekdays);
  const toJd = jdFromWallDate(to);
  let count = 0;
  for (let jd = jdFromWallDate(from); jd <= toJd; jd++) {
    if (scheduled.has(weekdayOfJd(jd))) count += 1;
  }
  return count;
}
