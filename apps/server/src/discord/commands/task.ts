import {
  ALL_DAY_REMINDER_ANCHOR_MINUTES,
  formatDueLabel,
  MAX_REMINDER_OFFSET_MINUTES,
  REPEAT_PRESET_KEYS,
  REPEAT_PRESET_LABELS,
  repeatPreset,
  TASK_PRIORITIES,
  TASK_PRIORITY_LABELS,
  TASK_TITLE_MAX,
  taskBucket,
  type TaskDto,
  type RepeatPreset,
  type TaskPriority,
} from '@mc/shared';
import {
  InteractionContextType,
  SlashCommandBuilder,
  type ChatInputCommandInteraction,
  type SlashCommandIntegerOption,
} from 'discord.js';
import { badRequest } from '../../lib/errors';
import { truncateMessage } from '../../lib/text';
import { addMinutesToWallDateTime } from '../../lib/time';
import { parseVnDateWithLunar, parseVnTime } from '../../lib/vn-datetime';
import {
  escapeDiscord,
  formatTaskLine,
  formatTaskLines,
  type TaskLineOptions,
  formatTaskDone,
} from '../../modules/tasks/task-message';
import { privateFlags } from '../event-format';
import type { BotDeps, SlashCommand } from '../types';

const pad2 = (n: number) => String(n).padStart(2, '0');
/** Mốc nhắc của việc có hạn trong ngày: 08:00 (giống sự kiện cả ngày). */
const ALL_DAY_ANCHOR = `${pad2(Math.floor(ALL_DAY_REMINDER_ANCHOR_MINUTES / 60))}:${pad2(ALL_DAY_REMINDER_ANCHOR_MINUTES % 60)}`;
const LIST_LIMIT = 10;

async function addTask(interaction: ChatInputCommandInteraction, deps: BotDeps) {
  const svc = deps.services.tasks;
  const o = interaction.options;
  const today = svc.nowWall().slice(0, 10);
  const dateInput = o.getString('han');
  const timeInput = o.getString('gio');
  const remind = o.getInteger('nhac');

  let due: string | null = null;
  if (dateInput || timeInput) {
    const date = dateInput ? (parseVnDateWithLunar(dateInput, today)?.date ?? null) : today;
    if (!date) {
      throw badRequest(`Không hiểu ngày "${dateInput}". Ví dụ: hôm nay, mai, mốt, thứ 6, 25/12.`);
    }
    if (timeInput) {
      const time = parseVnTime(timeInput);
      if (!time)
        throw badRequest(`Không hiểu giờ "${timeInput}". Ví dụ: 9h, 9h30, 14:00, 3h chiều.`);
      due = `${date}T${time}`;
    } else {
      due = date;
    }
  }

  let remindAt: string | null = null;
  if (remind !== null) {
    if (!due) throw badRequest('Cần có hạn (`han` hoặc `gio`) để đặt nhắc trước hạn.');
    const anchor = due.length > 10 ? due : `${due}T${ALL_DAY_ANCHOR}`;
    remindAt = addMinutesToWallDateTime(anchor, -remind, deps.env.timezone);
  }

  const task = svc.create(
    {
      title: o.getString('tieu-de', true),
      description: o.getString('ghi-chu'),
      priority: (o.getString('uu-tien') as TaskPriority | null) ?? undefined,
      due,
      remindAt,
      recurrence: o.getString('lap') ? repeatPreset(o.getString('lap') as RepeatPreset) : null,
    },
    'discord',
  );
  const lines = ['✅ Đã thêm việc', formatTaskLine(task, { today })];
  if (task.remindAt) {
    lines.push(
      task.reminded
        ? '⚠️ Giờ nhắc đã qua nên sẽ không gửi.'
        : `🔔 Sẽ nhắc lúc ${formatDueLabel(task.remindAt, today)}`,
    );
  }
  await interaction.reply({ content: lines.join('\n'), flags: privateFlags(interaction) });
}

type Group = [heading: string, tasks: TaskDto[], due: TaskLineOptions['due']];

function formatGroups(groups: Group[], today: string): string[] {
  return groups
    .filter(([, list]) => list.length > 0)
    .map(([heading, list, due]) =>
      [`${heading} (${list.length})`, ...formatTaskLines(list, { today, due }, LIST_LIMIT)].join(
        '\n',
      ),
    );
}

async function listTasks(interaction: ChatInputCommandInteraction, deps: BotDeps) {
  const svc = deps.services.tasks;
  const kind = interaction.options.getString('loai') ?? 'today';
  const nowWall = svc.nowWall();
  const today = nowWall.slice(0, 10);
  let content: string;

  if (kind === 'done') {
    const { items, total } = svc.list({ status: 'done', limit: LIST_LIMIT });
    content = items.length
      ? formatGroups([['✅ **Đã xong gần đây**', items, 'none']], today)[0] +
        (total > items.length ? `\n_Tổng cộng ${total} việc đã xong._` : '')
      : '_Chưa có việc nào xong._';
  } else {
    const open = svc.openTasks();
    const by = (bucket: string) => open.filter((t) => taskBucket(t, nowWall) === bucket);
    const groups: Group[] = [
      ['⚠️ **Quá hạn**', by('overdue'), 'full'],
      ['📌 **Hạn hôm nay**', by('today'), 'time'],
    ];
    if (kind === 'all') {
      groups.push(
        ['📅 **Sắp tới**', by('upcoming'), 'full'],
        ['🗂️ **Chưa có hạn**', by('someday'), 'full'],
      );
    }
    const blocks = formatGroups(groups, today);
    if (blocks.length) {
      content = blocks.join('\n\n');
    } else if (kind === 'all') {
      content = '🎉 Không còn việc nào chưa xong.';
    } else {
      content = '🎉 Không có việc nào quá hạn hay đến hạn hôm nay.';
      if (open.length)
        content += `\n_Còn ${open.length} việc khác chưa xong: \`/task list loai:Tất cả\`_`;
    }
  }
  await interaction.reply({ content: truncateMessage(content), flags: privateFlags(interaction) });
}

async function doneTask(interaction: ChatInputCommandInteraction, deps: BotDeps) {
  const id = interaction.options.getInteger('id', true);
  const { task, changed, next } = deps.services.tasks.complete(id);
  await interaction.reply({
    content: changed
      ? formatTaskDone(task, next, deps.services.tasks.nowWall().slice(0, 10))
      : `☑️ Việc \`#${id}\` **${escapeDiscord(task.title)}** đã xong từ trước.`,
    flags: privateFlags(interaction),
  });
}

async function deleteTask(interaction: ChatInputCommandInteraction, deps: BotDeps) {
  const id = interaction.options.getInteger('id', true);
  const task = deps.services.tasks.remove(id);
  await interaction.reply({
    content: `🗑️ Đã xoá việc \`#${id}\` **${escapeDiscord(task.title)}**`,
    flags: privateFlags(interaction),
  });
}

const idOption = (description: string) => (opt: SlashCommandIntegerOption) =>
  opt.setName('id').setDescription(description).setRequired(true).setMinValue(1);

export const taskCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('task')
    .setDescription('Việc cần làm')
    .setContexts(InteractionContextType.Guild, InteractionContextType.BotDM)
    .addSubcommand((sc) =>
      sc
        .setName('add')
        .setDescription('Thêm việc cần làm')
        .addStringOption((opt) =>
          opt
            .setName('tieu-de')
            .setDescription('Tên việc')
            .setRequired(true)
            .setMaxLength(TASK_TITLE_MAX),
        )
        .addStringOption((opt) =>
          opt
            .setName('han')
            .setDescription('Hạn: hôm nay, mai, thứ 6, 25/12, 15/8 âm… (bỏ trống = không hạn)')
            .setMaxLength(30),
        )
        .addStringOption((opt) =>
          opt
            .setName('gio')
            .setDescription('Giờ hạn: 9h, 14:00, 3h chiều… (chỉ có giờ thì hạn là hôm nay)')
            .setMaxLength(20),
        )
        .addStringOption((opt) =>
          opt
            .setName('uu-tien')
            .setDescription('Mức ưu tiên (mặc định: bình thường)')
            .addChoices(
              ...TASK_PRIORITIES.map((p) => ({ name: TASK_PRIORITY_LABELS[p], value: p })),
            ),
        )
        .addIntegerOption((opt) =>
          opt
            .setName('nhac')
            .setDescription(
              'Nhắc trước hạn bao nhiêu phút (0 = đúng hạn; hạn không giờ tính từ 8:00)',
            )
            .setMinValue(0)
            .setMaxValue(MAX_REMINDER_OFFSET_MINUTES),
        )
        .addStringOption((opt) =>
          opt
            .setName('lap')
            .setDescription('Lặp lại (cần có hạn; xong thì tự tạo việc ở hạn kế tiếp)')
            .addChoices(
              ...REPEAT_PRESET_KEYS.map((k) => ({ name: REPEAT_PRESET_LABELS[k], value: k })),
            ),
        )
        .addStringOption((opt) =>
          opt.setName('ghi-chu').setDescription('Ghi chú thêm').setMaxLength(1000),
        ),
    )
    .addSubcommand((sc) =>
      sc
        .setName('list')
        .setDescription('Xem việc cần làm')
        .addStringOption((opt) =>
          opt
            .setName('loai')
            .setDescription('Loại danh sách (mặc định: quá hạn + hôm nay)')
            .addChoices(
              { name: 'Quá hạn + hôm nay', value: 'today' },
              { name: 'Tất cả', value: 'all' },
              { name: 'Đã xong gần đây', value: 'done' },
            ),
        ),
    )
    .addSubcommand((sc) =>
      sc
        .setName('done')
        .setDescription('Đánh dấu xong')
        .addIntegerOption(idOption('ID việc (xem bằng /task list)')),
    )
    .addSubcommand((sc) =>
      sc
        .setName('delete')
        .setDescription('Xoá việc')
        .addIntegerOption(idOption('ID việc (xem bằng /task list)')),
    ),

  async execute(interaction, deps) {
    switch (interaction.options.getSubcommand()) {
      case 'add':
        return addTask(interaction, deps);
      case 'list':
        return listTasks(interaction, deps);
      case 'done':
        return doneTask(interaction, deps);
      case 'delete':
        return deleteTask(interaction, deps);
      default:
        throw badRequest('Lệnh con không hợp lệ');
    }
  },
};
