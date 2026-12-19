import { AppError, badRequest } from '../../lib/errors';
import { buildButtonRows } from '../buttons';
import { formatQuickResult, quickUndoAction } from '../quick-format';
import type { ButtonHandler } from '../types';

const isNotFound = (err: unknown) => err instanceof AppError && err.status === 404;

/**
 * Nút của nhập nhanh:
 * - quick:undo:<event|task>:<id>  Hoàn tác = xoá sự kiện / việc vừa tạo
 * - quick:note:<noteId>           Hiểu ghi chú vừa lưu (tin DM) thành lịch / việc, xoá ghi chú
 */
export const quickButtons: ButtonHandler = {
  prefix: 'quick',
  async execute(interaction, [action, a, b], deps) {
    if (action === 'undo') {
      const id = Number(b);
      if ((a !== 'event' && a !== 'task') || !Number.isInteger(id)) {
        throw badRequest('Nút không hợp lệ');
      }
      const label = a === 'event' ? 'Sự kiện' : 'Việc';
      let content: string;
      try {
        deps.services.quick.undo(a, id);
        content = `↩️ Đã hoàn tác, ${label.toLowerCase()} \`#${id}\` đã bị xoá.`;
      } catch (err) {
        if (!isNotFound(err)) throw err;
        content = `${label} \`#${id}\` không còn tồn tại.`;
      }
      await interaction.update({ content, components: [] });
      return;
    }

    if (action === 'note') {
      const noteId = Number(a);
      if (!Number.isInteger(noteId)) throw badRequest('Nút không hợp lệ');
      try {
        const result = deps.services.quick.createFromNote(noteId, { remindDateOnly: true });
        await interaction.update({
          content: formatQuickResult(result, deps.services.events.today()),
          components: buildButtonRows([quickUndoAction(result)]),
        });
      } catch (err) {
        if (!isNotFound(err)) throw err;
        await interaction.update({
          content: `Ghi chú \`#${noteId}\` không còn tồn tại.`,
          components: [],
        });
      }
      return;
    }

    throw badRequest('Nút không hợp lệ');
  },
};
