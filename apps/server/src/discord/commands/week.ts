import { InteractionContextType, SlashCommandBuilder } from 'discord.js';
import { formatDays, privateFlags } from '../event-format';
import type { SlashCommand } from '../types';

export const weekCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('week')
    .setDescription('Xem lịch 7 ngày tới (tính cả hôm nay)')
    .setContexts(InteractionContextType.Guild, InteractionContextType.BotDM),

  async execute(interaction, deps) {
    const svc = deps.services.events;
    const today = svc.today();
    await interaction.reply({
      content: formatDays(svc.listDays(today, 7), today, 'Trống'),
      flags: privateFlags(interaction),
    });
  },
};
