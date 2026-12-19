import {
  DEFAULT_EVENT_DURATION_MINUTES,
  formatLunarLong,
  formatReminderLabel,
  MAX_REMINDER_OFFSET_MINUTES,
  REPEAT_PRESET_KEYS,
  REPEAT_PRESET_LABELS,
  repeatPreset,
  type EventPayload,
  type RepeatPreset,
} from '@mc/shared';
import {
  InteractionContextType,
  SlashCommandBuilder,
  type ChatInputCommandInteraction,
  type SlashCommandStringOption,
} from 'discord.js';
import { badRequest } from '../../lib/errors';
import { addMinutesToWallDateTime } from '../../lib/time';
import { parseVnDateWithLunar, parseVnTime } from '../../lib/vn-datetime';
import { missedReminderOffsets } from '../../modules/reminders/reminders.service';
import { formatEventSummary, privateFlags } from '../event-format';
import type { BotDeps, SlashCommand } from '../types';

async function addEvent(interaction: ChatInputCommandInteraction, deps: BotDeps) {
  const svc = deps.services.events;
  const tz = deps.env.timezone;
  const o = interaction.options;

  const title = o.getString('tieu-de', true);
  const dateInput = o.getString('ngay', true);
  const timeInput = o.getString('gio');
  const duration = o.getInteger('thoi-luong') ?? DEFAULT_EVENT_DURATION_MINUTES;
  const remind = o.getInteger('nhac');
  const repeat = o.getString('lap') as RepeatPreset | null;
  const common = {
    title,
    location: o.getString('dia-diem'),
    description: o.getString('ghi-chu'),
    ...(remind !== null ? { reminders: [remind] } : {}),
    recurrence: repeat ? repeatPreset(repeat) : null,
  };

  const parsed = parseVnDateWithLunar(dateInput, svc.today());
  if (!parsed) {
    throw badRequest(
      `Không hiểu ngày "${dateInput}". Ví dụ: hôm nay, mai, mốt, thứ 6, 25/12, 25/12/2026, 10/3 âm.`,
    );
  }
  const date = parsed.date;

  let payload: EventPayload;
  if (timeInput) {
    const time = parseVnTime(timeInput);
    if (!time) {
      throw badRequest(`Không hiểu giờ "${timeInput}". Ví dụ: 9h, 9h30, 14:00, 3h chiều.`);
    }
    const start = `${date}T${time}`;
    payload = {
      ...common,
      allDay: false,
      start,
      end: addMinutesToWallDateTime(start, duration, tz),
    };
  } else {
    payload = { ...common, allDay: true, start: date };
  }

  const event = svc.create(payload, 'discord');
  const lines = [`✅ Đã thêm sự kiện`, formatEventSummary(event)];
  if (parsed.lunar) lines.push(`🌙 ${formatLunarLong(parsed.lunar)}`);
  const missed = missedReminderOffsets(event, tz, Date.now());
  if (missed.length) {
    lines.push(
      `⚠️ Mốc nhắc đã qua nên sẽ không gửi: ${missed.map((m) => formatReminderLabel(m, event.allDay)).join(', ')}`,
    );
  }
  await interaction.reply({ content: lines.join('\n'), flags: privateFlags(interaction) });
}

async function deleteEvent(interaction: ChatInputCommandInteraction, deps: BotDeps) {
  const svc = deps.services.events;
  const id = interaction.options.getInteger('id', true);
  const dateInput = interaction.options.getString('ngay');
  if (!dateInput) {
    const event = svc.remove(id);
    const series = event.recurrence ? ' (cả chuỗi lặp)' : '';
    await interaction.reply({
      content: `🗑️ Đã xoá \`#${event.id}\` **${event.title}**${series}`,
      flags: privateFlags(interaction),
    });
    return;
  }
  const parsed = parseVnDateWithLunar(dateInput, svc.today());
  if (!parsed) throw badRequest(`Không hiểu ngày "${dateInput}"`);
  const following = interaction.options.getString('pham-vi') === 'following';
  const event = svc.get(id);
  svc.removeOccurrence(id, parsed.date, following ? 'following' : 'this');
  const day = parsed.date.split('-').reverse().join('/');
  await interaction.reply({
    content: `🗑️ Đã xoá ${following ? 'từ' : 'lần'} ngày ${day} ${following ? 'trở đi ' : ''}của \`#${id}\` **${event.title}**`,
    flags: privateFlags(interaction),
  });
}

const repeatOption = (opt: SlashCommandStringOption) =>
  opt
    .setName('lap')
    .setDescription('Lặp lại (mặc định: không lặp)')
    .addChoices(...REPEAT_PRESET_KEYS.map((k) => ({ name: REPEAT_PRESET_LABELS[k], value: k })));

export const eventCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('event')
    .setDescription('Quản lý sự kiện')
    .setContexts(InteractionContextType.Guild, InteractionContextType.BotDM)
    .addSubcommand((sc) =>
      sc
        .setName('add')
        .setDescription('Thêm sự kiện')
        .addStringOption((opt) =>
          opt.setName('tieu-de').setDescription('Tên sự kiện').setRequired(true).setMaxLength(200),
        )
        .addStringOption((opt) =>
          opt
            .setName('ngay')
            .setDescription('Ngày: hôm nay, mai, thứ 6, 25/12, 25/12/2026… hoặc âm lịch: 10/3 âm')
            .setRequired(true)
            .setMaxLength(30),
        )
        .addStringOption((opt) =>
          opt
            .setName('gio')
            .setDescription('Giờ bắt đầu: 9h, 9h30, 14:00, 3h chiều… (bỏ trống = cả ngày)')
            .setMaxLength(20),
        )
        .addIntegerOption((opt) =>
          opt
            .setName('thoi-luong')
            .setDescription(`Thời lượng (phút), mặc định ${DEFAULT_EVENT_DURATION_MINUTES}`)
            .setMinValue(5)
            .setMaxValue(24 * 60),
        )
        .addIntegerOption((opt) =>
          opt
            .setName('nhac')
            .setDescription('Nhắc trước bao nhiêu phút (mặc định 15; sự kiện cả ngày: 8h sáng)')
            .setMinValue(0)
            .setMaxValue(MAX_REMINDER_OFFSET_MINUTES),
        )
        .addStringOption(repeatOption)
        .addStringOption((opt) =>
          opt.setName('dia-diem').setDescription('Địa điểm').setMaxLength(200),
        )
        .addStringOption((opt) =>
          opt.setName('ghi-chu').setDescription('Ghi chú').setMaxLength(1000),
        ),
    )
    .addSubcommand((sc) =>
      sc
        .setName('delete')
        .setDescription('Xoá sự kiện theo ID')
        .addIntegerOption((opt) =>
          opt
            .setName('id')
            .setDescription('ID sự kiện (xem bằng /today hoặc /week)')
            .setRequired(true)
            .setMinValue(1),
        )
        .addStringOption((opt) =>
          opt
            .setName('ngay')
            .setDescription('Sự kiện lặp: chỉ xoá lần diễn ra ngày này (bỏ trống = xoá cả chuỗi)')
            .setMaxLength(30),
        )
        .addStringOption((opt) =>
          opt
            .setName('pham-vi')
            .setDescription('Khi có "ngay": chỉ lần đó (mặc định) hay từ lần đó trở đi')
            .addChoices(
              { name: 'Chỉ lần này', value: 'this' },
              { name: 'Lần này và các lần sau', value: 'following' },
            ),
        ),
    ),

  async execute(interaction, deps) {
    switch (interaction.options.getSubcommand()) {
      case 'add':
        return addEvent(interaction, deps);
      case 'delete':
        return deleteEvent(interaction, deps);
      default:
        throw badRequest('Lệnh con không hợp lệ');
    }
  },
};
