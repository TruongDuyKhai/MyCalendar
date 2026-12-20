import { AppError, badRequest } from '../../lib/errors';
import { formatHabitDone, isHabitButton } from '../../modules/habits/habit-message';
import { keepButtons } from '../buttons';
import { appendStatus } from '../format';
import type { ButtonHandler } from '../types';

/**
 * Nút thói quen (tổng kết tối, lệnh /thoiquen):
 * - habit:done:<id>:<YYYY-MM-DD>   đánh dấu đã làm ngày đó
 * Bấm xong thì gỡ nút của thói quen đó, giữ các nút khác.
 */
export const habitButtons: ButtonHandler = {
  prefix: 'habit',
  async execute(interaction, [action, idText, date], deps) {
    const id = Number(idText);
    if (action !== 'done' || !Number.isInteger(id) || !date) throw badRequest('Nút không hợp lệ');
    const svc = deps.services.habits;
    let status: string;
    try {
      const { habit, changed } = svc.setDone(id, date, true);
      status = changed
        ? formatHabitDone(habit, date, svc.today())
        : `☑️ **${habit.name}** đã được đánh dấu từ trước`;
    } catch (err) {
      if (!(err instanceof AppError) || (err.status !== 404 && err.status !== 400)) throw err;
      status = err.status === 404 ? `Thói quen \`#${id}\` không còn tồn tại.` : `⚠️ ${err.message}`;
    }
    await interaction.update({
      content: appendStatus(interaction.message.content, status),
      components: keepButtons(
        interaction.message.components,
        (customId) => !isHabitButton(customId, id),
      ),
    });
  },
};
