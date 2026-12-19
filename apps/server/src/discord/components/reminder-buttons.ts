import { badRequest } from '../../lib/errors';
import { formatDurationVi, formatTimeVi } from '../../lib/time';
import { appendStatus } from '../format';
import type { ButtonHandler } from '../types';

/** Nút trên tin nhắc: rem:snooze:<id>:<phút> | rem:done:<id> */
export const reminderButtons: ButtonHandler = {
  prefix: 'rem',
  async execute(interaction, [action, idText, minutesText], deps) {
    const id = Number(idText);
    if (!Number.isInteger(id)) throw badRequest('Nút không hợp lệ');
    const original = interaction.message.content;

    if (action === 'snooze') {
      const minutes = Number(minutesText);
      const { until } = deps.services.reminders.snooze(id, minutes);
      const at = formatTimeVi(until.getTime(), deps.env.timezone);
      await interaction.update({
        content: appendStatus(
          original,
          `⏸️ Đã hoãn ${formatDurationVi(minutes)}, sẽ nhắc lại lúc **${at}**`,
        ),
        components: [],
      });
      return;
    }
    if (action === 'done') {
      deps.services.reminders.acknowledge(id);
      await interaction.update({ content: appendStatus(original, '✅ Đã biết'), components: [] });
      return;
    }
    throw badRequest('Nút không hợp lệ');
  },
};
