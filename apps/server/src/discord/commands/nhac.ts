import {
  QUICK_KIND_CHOICES,
  QUICK_KIND_LABELS,
  QUICK_TEXT_MAX,
  type QuickKindChoice,
} from '@mc/shared';
import { InteractionContextType, SlashCommandBuilder } from 'discord.js';
import { buildButtonRows } from '../buttons';
import { privateFlags } from '../event-format';
import { formatQuickResult, quickUndoAction } from '../quick-format';
import type { SlashCommand } from '../types';

/**
 * /nhac <câu tiếng Việt>: thêm sự kiện hoặc việc bằng một câu ("mai 9h họp nhóm").
 * Việc chỉ có ngày cũng được nhắc lúc 08:00 (đã gõ /nhac là muốn được nhắc).
 */
export const nhacCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('nhac')
    .setDescription('Thêm nhanh lịch / việc bằng một câu, ví dụ: mai 9h họp nhóm')
    .setContexts(InteractionContextType.Guild, InteractionContextType.BotDM)
    .addStringOption((opt) =>
      opt
        .setName('noi-dung')
        .setDescription(
          'VD: thứ 6 tuần sau 14h30 đi khám · 30 phút nữa gọi mẹ · mỗi sáng 7h uống thuốc',
        )
        .setRequired(true)
        .setMaxLength(QUICK_TEXT_MAX),
    )
    .addStringOption((opt) =>
      opt
        .setName('loai')
        .setDescription('Sự kiện hay việc cần làm (mặc định: tự đoán)')
        .addChoices(...QUICK_KIND_CHOICES.map((k) => ({ name: QUICK_KIND_LABELS[k], value: k }))),
    ),

  async execute(interaction, deps) {
    const result = deps.services.quick.create(
      {
        text: interaction.options.getString('noi-dung', true),
        kind: (interaction.options.getString('loai') as QuickKindChoice | null) ?? 'auto',
      },
      'discord',
      { remindDateOnly: true },
    );
    await interaction.reply({
      content: formatQuickResult(result, deps.services.events.today()),
      components: buildButtonRows([quickUndoAction(result)]),
      flags: privateFlags(interaction),
    });
  },
};
