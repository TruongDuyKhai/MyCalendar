import { taskBucket } from '@mc/shared';
import { InteractionContextType, SlashCommandBuilder } from 'discord.js';
import { truncateMessage } from '../../lib/text';
import { formatTaskLines } from '../../modules/tasks/task-message';
import { formatDays, privateFlags } from '../event-format';
import type { SlashCommand } from '../types';

export const todayCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('today')
    .setDescription('Xem lịch và việc cần làm hôm nay')
    .setContexts(InteractionContextType.Guild, InteractionContextType.BotDM),

  async execute(interaction, deps) {
    const svc = deps.services.events;
    const today = svc.today();
    const blocks = [formatDays(svc.listDays(today, 1), today, 'Không có lịch nào hôm nay 🎉')];

    const tasks = deps.services.tasks;
    const nowWall = tasks.nowWall();
    const open = tasks.openTasks();
    const overdue = open.filter((t) => taskBucket(t, nowWall) === 'overdue');
    const dueToday = open.filter((t) => taskBucket(t, nowWall) === 'today');
    if (overdue.length || dueToday.length) {
      const lines = ['✅ **Việc cần làm**'];
      if (overdue.length) lines.push('⚠️ Quá hạn:', ...formatTaskLines(overdue, { today }));
      if (dueToday.length) {
        lines.push('📌 Hạn hôm nay:', ...formatTaskLines(dueToday, { today, due: 'time' }));
      }
      blocks.push(lines.join('\n'));
    }

    await interaction.reply({
      content: truncateMessage(blocks.join('\n\n')),
      flags: privateFlags(interaction),
    });
  },
};
