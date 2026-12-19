import { InteractionContextType, MessageFlags, SlashCommandBuilder } from 'discord.js';
import { APP_VERSION } from '../../lib/version';
import { formatDuration } from '../format';
import type { SlashCommand } from '../types';

export const pingCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('ping')
    .setDescription('Kiểm tra bot còn hoạt động không')
    .setContexts(InteractionContextType.Guild, InteractionContextType.BotDM),

  async execute(interaction, deps) {
    const uptimeSec = (Date.now() - deps.startedAt.getTime()) / 1000;
    const ping = interaction.client.ws.ping;
    await interaction.reply({
      content: [
        '🏓 **Pong!**',
        `• Độ trễ: ${ping >= 0 ? `${ping} ms` : 'đang đo…'}`,
        `• Đã chạy: ${formatDuration(uptimeSec)}`,
        `• Phiên bản: ${APP_VERSION}`,
      ].join('\n'),
      flags: MessageFlags.Ephemeral,
    });
  },
};
