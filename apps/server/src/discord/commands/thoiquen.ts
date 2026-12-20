import { formatWeekdays, habitLabel } from '@mc/shared';
import { InteractionContextType, SlashCommandBuilder } from 'discord.js';
import { truncateMessage } from '../../lib/text';
import { formatHabitLine, habitDoneAction } from '../../modules/habits/habit-message';
import { buildButtonRows } from '../buttons';
import { privateFlags } from '../event-format';
import type { SlashCommand } from '../types';

/** Số nút check-in tối đa (5 hàng × 5 nút của Discord). */
const MAX_BUTTONS = 20;

export const thoiquenCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('thoiquen')
    .setDescription('Thói quen hôm nay: xem chuỗi ngày và đánh dấu đã làm')
    .setContexts(InteractionContextType.Guild, InteractionContextType.BotDM),

  async execute(interaction, deps) {
    const svc = deps.services.habits;
    const today = svc.today();
    const all = svc.list().items.filter((h) => !h.archived);
    const forToday = all.filter((h) => h.dueToday || h.doneToday);
    const others = all.filter((h) => !h.dueToday && !h.doneToday);

    const lines: string[] = [];
    if (all.length === 0) {
      lines.push('Chưa có thói quen nào. Tạo trên web ở trang **Thói quen**.');
    } else {
      const done = forToday.filter((h) => h.doneToday).length;
      lines.push(`🔁 **Thói quen hôm nay** (${done}/${forToday.length})`);
      lines.push(...(forToday.length ? forToday.map(formatHabitLine) : ['_Hôm nay nghỉ 🎉_']));
      if (others.length) {
        lines.push(
          '',
          `_Không có lịch hôm nay:_ ${others.map((h) => `${habitLabel(h)} (${formatWeekdays(h.weekdays)})`).join(', ')}`,
        );
      }
    }

    // Thói quen chưa làm (kể cả ngày không có lịch: làm thêm vẫn tính).
    const actions = all
      .filter((h) => !h.doneToday)
      .slice(0, MAX_BUTTONS)
      .map((h) => habitDoneAction(h, today));
    await interaction.reply({
      content: truncateMessage(lines.join('\n')),
      components: buildButtonRows(actions),
      flags: privateFlags(interaction),
    });
  },
};
