import { habitLabel, type HabitDto } from '@mc/shared';
import { truncateMessage } from '../../lib/text';
import type { NotifyAction } from '../../notifier/notifier';

/** "✅ 🧘 Thiền · 🔥 5" / "⬜ 🏃 Chạy bộ" */
export function formatHabitLine(h: HabitDto): string {
  const streak = h.streak > 0 ? ` · 🔥 ${h.streak}` : '';
  return `${h.doneToday ? '✅' : '⬜'} ${habitLabel(h)}${streak}`;
}

/** Nút check-in cho ngày `date` (bấm muộn, ví dụ sáng hôm sau, vẫn ghi đúng ngày). */
export function habitDoneAction(
  h: Pick<HabitDto, 'id' | 'name' | 'emoji'>,
  date: string,
): NotifyAction {
  return {
    id: `habit:done:${h.id}:${date}`,
    label: truncateMessage(`✓ ${habitLabel(h)}`, 80),
    style: 'success',
  };
}

/** Nút thuộc về thói quen `habitId`. */
export function isHabitButton(customId: string, habitId: number): boolean {
  const [prefix, , id] = customId.split(':');
  return prefix === 'habit' && Number(id) === habitId;
}

/** Dòng trạng thái sau khi check-in. */
export function formatHabitDone(h: HabitDto, date: string, today: string): string {
  const day = date === today ? '' : ` (ngày ${date.slice(8, 10)}/${date.slice(5, 7)})`;
  const streak = h.streak > 0 ? ` · 🔥 chuỗi **${h.streak}** ngày` : '';
  return `✅ Đã làm **${habitLabel(h)}**${day}${streak}`;
}
