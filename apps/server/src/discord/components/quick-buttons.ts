import type { ButtonInteraction } from 'discord.js';
import { AppError, badRequest } from '../../lib/errors';
import { buildButtonRows } from '../buttons';
import { formatCaptureReply } from '../note-format';
import { splitCaptureText } from '../capture';
import { formatQuickResult, quickUndoAction } from '../quick-format';
import type { ButtonHandler } from '../types';

const isNotFound = (err: unknown) => err instanceof AppError && err.status === 404;

/** Nguyên văn tin DM mà tin của bot đang trả lời (null nếu tin gốc đã bị xoá / không đọc được). */
async function repliedText(interaction: ButtonInteraction): Promise<string | null> {
  if (!interaction.message.reference?.messageId) return null;
  try {
    const original = await interaction.message.fetchReference();
    return splitCaptureText(original.content).text || null;
  } catch {
    return null;
  }
}

/**
 * Nút của nhập nhanh:
 * - quick:undo:<event|task>:<id>  Hoàn tác = xoá sự kiện / việc vừa tạo
 * - quick:keep:<event|task>:<id>  Tin DM được tự hiểu sai ý: xoá lịch / việc, lưu tin thành ghi chú
 * - quick:note:<noteId>           Hiểu ghi chú vừa lưu (tin DM) thành lịch / việc, xoá ghi chú
 */
export const quickButtons: ButtonHandler = {
  prefix: 'quick',
  async execute(interaction, [action, a, b], deps) {
    if (action === 'keep') {
      const id = Number(b);
      if ((a !== 'event' && a !== 'task') || !Number.isInteger(id)) {
        throw badRequest('Nút không hợp lệ');
      }
      const svc = deps.services;
      // Nguyên văn lấy từ tin nhắn gốc; không đọc được thì dùng tiêu đề của lịch / việc.
      let text = await repliedText(interaction);
      try {
        text ??= a === 'event' ? svc.events.get(id).title : svc.tasks.get(id).title;
        const note = svc.quick.toNote(a, id, text);
        await interaction.update({
          content: formatCaptureReply(note, false),
          components: buildButtonRows([{ id: `note:del:${note.id}`, label: 'Hoàn tác' }]),
        });
      } catch (err) {
        if (!isNotFound(err)) throw err;
        await interaction.update({
          content: `${a === 'event' ? 'Sự kiện' : 'Việc'} \`#${id}\` không còn tồn tại.`,
          components: [],
        });
      }
      return;
    }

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
