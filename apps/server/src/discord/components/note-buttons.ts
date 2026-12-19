import { AppError, badRequest } from '../../lib/errors';
import { escapeDiscord } from '../../modules/tasks/task-message';
import type { ButtonHandler } from '../types';

/**
 * Nút trên tin trả lời lưu nhanh:
 * - note:del:<id>  Hoàn tác = xoá ghi chú vừa lưu
 * - note:task:<id> Chuyển ghi chú thành việc cần làm (ghi chú bị xoá)
 */
export const noteButtons: ButtonHandler = {
  prefix: 'note',
  async execute(interaction, [action, idText], deps) {
    const id = Number(idText);
    if (!Number.isInteger(id) || (action !== 'del' && action !== 'task')) {
      throw badRequest('Nút không hợp lệ');
    }
    let content: string;
    try {
      if (action === 'del') {
        deps.services.notes.remove(id);
        content = `↩️ Đã hoàn tác, ghi chú \`#${id}\` đã bị xoá.`;
      } else {
        const task = deps.services.tasks.createFromNote(id, {}, 'discord');
        content = `✅ Đã chuyển thành việc cần làm \`#${task.id}\` **${escapeDiscord(task.title)}**`;
      }
    } catch (err) {
      if (!(err instanceof AppError) || err.status !== 404) throw err;
      content = `Ghi chú \`#${id}\` không còn tồn tại.`;
    }
    await interaction.update({ content, components: [] });
  },
};
