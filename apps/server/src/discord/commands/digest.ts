import { DIGEST_KINDS, DIGEST_LABELS, type DigestKind } from '@mc/shared';
import { InteractionContextType, SlashCommandBuilder } from 'discord.js';
import { buildButtonRows } from '../buttons';
import { privateFlags } from '../event-format';
import type { SlashCommand } from '../types';

export const digestCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('digest')
    .setDescription('Xem ngay bản tin sáng, tổng kết tối hoặc tổng kết tuần')
    .setContexts(InteractionContextType.Guild, InteractionContextType.BotDM)
    .addStringOption((opt) =>
      opt
        .setName('loai')
        .setDescription('Loại bản tin (mặc định: bản tin sáng)')
        .addChoices(...DIGEST_KINDS.map((k) => ({ name: DIGEST_LABELS[k], value: k }))),
    ),

  async execute(interaction, deps) {
    const kind = (interaction.options.getString('loai') ?? 'morning') as DigestKind;
    // Lấy thời tiết có thể mất vài giây, quá hạn 3 giây trả lời của Discord → trả lời trễ.
    await interaction.deferReply({ flags: privateFlags(interaction) });
    const message = await deps.services.digest.build(kind);
    await interaction.editReply({
      content: message.text,
      components: buildButtonRows(message.actions),
    });
  },
};
