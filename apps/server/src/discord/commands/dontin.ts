import { InteractionContextType, MessageFlags, SlashCommandBuilder } from 'discord.js';
import { addDaysToWallDate, startOfWallDate, todayWallDate } from '../../lib/time';
import {
  CLEANUP_SCOPE_LABELS,
  CLEANUP_SCOPES,
  cleanBotMessages,
  formatCleanupResult,
  PAGE_SIZE,
  type CleanupScope,
} from '../dm-cleanup';
import type { SlashCommand } from '../types';

/** Giới hạn mỗi lần chạy (xoá từng tin, Discord giới hạn tốc độ). */
const MAX_SCAN = 1000;
const MAX_DELETE = 300;

/** /dontin: xoá tin nhắn của bot trong DM với chủ sở hữu (bỏ qua tin đã ghim). */
export const dontinCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('dontin')
    .setDescription('Dọn tin nhắn của bot trong DM (không xoá tin của bạn, giữ tin đã ghim)')
    .setContexts(InteractionContextType.BotDM)
    .addStringOption((opt) =>
      opt
        .setName('pham-vi')
        .setDescription('Mặc định: giữ lại tin hôm nay')
        .addChoices(...CLEANUP_SCOPES.map((s) => ({ name: CLEANUP_SCOPE_LABELS[s], value: s }))),
    ),

  async execute(interaction, deps) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const scope = (interaction.options.getString('pham-vi') ?? 'today') as CleanupScope;
    const tz = deps.env.timezone;
    const nowMs = Date.now();
    const today = todayWallDate(tz, nowMs);
    const beforeMs =
      scope === 'all'
        ? nowMs + 1
        : startOfWallDate(scope === '7d' ? addDaysToWallDate(today, -7) : today, tz);

    const channel = await interaction.user.createDM();
    const result = await cleanBotMessages(
      async (before) => {
        const page = await channel.messages.fetch({
          limit: PAGE_SIZE,
          ...(before ? { before } : {}),
        });
        return [...page.values()]
          .sort((a, b) => b.createdTimestamp - a.createdTimestamp)
          .map((m) => ({
            id: m.id,
            authorId: m.author.id,
            createdTimestamp: m.createdTimestamp,
            pinned: m.pinned,
            delete: () => m.delete(),
          }));
      },
      {
        botId: interaction.client.user.id,
        beforeMs,
        maxScan: MAX_SCAN,
        maxDelete: MAX_DELETE,
        onProgress: async (n) => {
          await interaction.editReply(`🧹 Đang dọn… đã xoá ${n} tin`);
        },
      },
    );
    deps.logger.info({ scope, ...result }, 'Đã dọn tin nhắn của bot trong DM');
    await interaction.editReply(formatCleanupResult(result, scope));
  },
};
