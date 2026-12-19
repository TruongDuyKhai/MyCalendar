import {
  canChiOfDay,
  canChiOfYear,
  formatLunarLong,
  leapMonthOf,
  lunarToSolar,
  solarToLunar,
  upcomingHolidays,
  wallDaysBetween,
} from '@mc/shared';
import { InteractionContextType, SlashCommandBuilder } from 'discord.js';
import { badRequest } from '../../lib/errors';
import { parseVnDateWithLunar } from '../../lib/vn-datetime';
import { formatHolidays, formatWallDayVi } from '../../modules/events/event-message';
import { privateFlags } from '../event-format';
import type { SlashCommand } from '../types';

const UPCOMING_DAYS = 45;
const MAX_UPCOMING = 6;

/** Nội dung trả lời của /amlich cho ngày dương lịch `date` (hàm thuần, có test). */
export function buildLunarInfo(date: string, today: string): string {
  const l = solarToLunar(date);
  const lines = [
    `🌙 **${formatWallDayVi(date)}/${date.slice(0, 4)}**`,
    `Âm lịch: **${formatLunarLong(l)}**`,
    `Ngày ${canChiOfDay(date)}${leapMonthOf(l.year) ? ` · năm ${l.year} nhuận tháng ${leapMonthOf(l.year)}` : ''}`,
  ];
  const holidays = formatHolidays(date);
  if (holidays) lines.push(holidays);

  const tetNext = lunarToSolar({ day: 1, month: 1, year: l.year + 1, leap: false });
  if (tetNext && date >= today) {
    const days = wallDaysBetween(today, tetNext);
    lines.push(
      `⏳ Còn **${days}** ngày nữa là Tết ${canChiOfYear(l.year + 1)} (${tetNext.split('-').reverse().join('/')})`,
    );
  }

  const upcoming = upcomingHolidays(date, UPCOMING_DAYS)
    .filter((h) => h.date !== date)
    .slice(0, MAX_UPCOMING);
  if (upcoming.length) {
    lines.push('', `📆 **Ngày lễ ${UPCOMING_DAYS} ngày tới**`);
    for (const { date: d, holiday } of upcoming) {
      lines.push(`• ${formatWallDayVi(d, today)} · ${holiday.name}${holiday.dayOff ? ' 🎌' : ''}`);
    }
  }
  return lines.join('\n');
}

export const amlichCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('amlich')
    .setDescription('Xem âm lịch, Can Chi và ngày lễ sắp tới')
    .setContexts(InteractionContextType.Guild, InteractionContextType.BotDM)
    .addStringOption((opt) =>
      opt
        .setName('ngay')
        .setDescription('Ngày dương (25/12, mai…) hoặc âm (15/8 âm). Bỏ trống = hôm nay')
        .setMaxLength(30),
    ),

  async execute(interaction, deps) {
    const today = deps.services.events.today();
    const input = interaction.options.getString('ngay');
    const parsed = input ? parseVnDateWithLunar(input, today) : { date: today, lunar: null };
    if (!parsed) throw badRequest(`Không hiểu ngày "${input}". Ví dụ: 25/12, mai, 15/8 âm.`);
    await interaction.reply({
      content: buildLunarInfo(parsed.date, today),
      flags: privateFlags(interaction),
    });
  },
};
