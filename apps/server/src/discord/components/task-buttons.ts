import { formatDueLabel } from '@mc/shared';
import { AppError, badRequest } from '../../lib/errors';
import { todayWallDate, toWallDateTime } from '../../lib/time';
import { escapeDiscord, isTaskButton, formatTaskDone } from '../../modules/tasks/task-message';
import { keepButtons } from '../buttons';
import { appendStatus } from '../format';
import type { ButtonHandler } from '../types';

/**
 * Nút việc cần làm (tin nhắc việc, bản tin):
 * - task:done:<id>            đánh dấu xong
 * - task:snooze:<id>:<phút>   nhắc lại sau N phút
 * Bấm xong thì gỡ mọi nút của việc đó khỏi tin, giữ nút của việc khác (bản tin có nhiều việc).
 */
export const taskButtons: ButtonHandler = {
  prefix: 'task',
  async execute(interaction, [action, idText, minutesText], deps) {
    const id = Number(idText);
    if (!Number.isInteger(id) || (action !== 'done' && action !== 'snooze')) {
      throw badRequest('Nút không hợp lệ');
    }
    const tz = deps.env.timezone;
    let status: string;
    try {
      if (action === 'done') {
        const { task, changed, next } = deps.services.tasks.complete(id);
        status = changed
          ? formatTaskDone(task, next, todayWallDate(tz))
          : `☑️ Việc \`#${id}\` đã xong từ trước`;
      } else {
        const { task, until } = deps.services.tasks.snoozeReminder(id, Number(minutesText));
        const when = formatDueLabel(toWallDateTime(until.getTime(), tz), todayWallDate(tz));
        status = `⏸️ Sẽ nhắc lại \`#${id}\` ${escapeDiscord(task.title)} lúc **${when}**`;
      }
    } catch (err) {
      if (!(err instanceof AppError) || err.status !== 404) throw err;
      status = `Việc \`#${id}\` không còn tồn tại.`;
    }
    await interaction.update({
      content: appendStatus(interaction.message.content, status),
      components: keepButtons(
        interaction.message.components,
        (customId) => !isTaskButton(customId, id),
      ),
    });
  },
};
