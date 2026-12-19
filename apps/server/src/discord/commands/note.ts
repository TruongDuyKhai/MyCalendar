import { extractHashtags, NOTE_TITLE_MAX, type NoteFilter } from '@mc/shared';
import {
  escapeMarkdown,
  InteractionContextType,
  SlashCommandBuilder,
  type ChatInputCommandInteraction,
  type SlashCommandIntegerOption,
} from 'discord.js';
import { badRequest } from '../../lib/errors';
import { privateFlags } from '../event-format';
import {
  FILTER_HEADINGS,
  formatNoteFull,
  formatNoteHeader,
  formatNoteList,
  splitTagInput,
} from '../note-format';
import type { BotDeps, SlashCommand } from '../types';

const LIST_LIMIT = 15;

async function reply(interaction: ChatInputCommandInteraction, content: string) {
  await interaction.reply({ content, flags: privateFlags(interaction) });
}

async function addNote(interaction: ChatInputCommandInteraction, deps: BotDeps) {
  const o = interaction.options;
  const body = o.getString('noi-dung', true);
  const tags = [...new Set([...splitTagInput(o.getString('the')), ...extractHashtags(body)])];
  const note = deps.services.notes.create(
    { title: o.getString('tieu-de'), body, tags, pinned: o.getBoolean('ghim') ?? false },
    'discord',
  );
  await reply(interaction, `✅ Đã lưu ghi chú\n${formatNoteHeader(note)}`);
}

async function listNotes(interaction: ChatInputCommandInteraction, deps: BotDeps) {
  const filter = (interaction.options.getString('loai') ?? 'all') as NoteFilter;
  const [tag] = splitTagInput(interaction.options.getString('the'));
  const res = deps.services.notes.list({ filter, ...(tag ? { tag } : {}), limit: LIST_LIMIT });
  const heading = FILTER_HEADINGS[filter] + (tag ? ` · #${tag}` : '');
  await reply(interaction, formatNoteList(res, heading, '_Chưa có ghi chú nào._'));
}

async function searchNotes(interaction: ChatInputCommandInteraction, deps: BotDeps) {
  const q = interaction.options.getString('tu-khoa', true);
  const res = deps.services.notes.list({ q, limit: LIST_LIMIT });
  await reply(
    interaction,
    formatNoteList(res, `🔎 **Tìm "${escapeMarkdown(q)}"**`, '_Không tìm thấy ghi chú nào._'),
  );
}

async function showNote(interaction: ChatInputCommandInteraction, deps: BotDeps) {
  const note = deps.services.notes.get(interaction.options.getInteger('id', true));
  await reply(interaction, formatNoteFull(note));
}

async function deleteNote(interaction: ChatInputCommandInteraction, deps: BotDeps) {
  const note = deps.services.notes.remove(interaction.options.getInteger('id', true));
  await reply(interaction, `🗑️ Đã xoá ${formatNoteHeader(note)}`);
}

const idOption = (description: string) => (opt: SlashCommandIntegerOption) =>
  opt.setName('id').setDescription(description).setRequired(true).setMinValue(1);

export const noteCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('note')
    .setDescription('Ghi chú cá nhân')
    .setContexts(InteractionContextType.Guild, InteractionContextType.BotDM)
    .addSubcommand((sc) =>
      sc
        .setName('add')
        .setDescription('Thêm ghi chú (có thể viết #tag trong nội dung)')
        .addStringOption((opt) =>
          opt
            .setName('noi-dung')
            .setDescription('Nội dung (hỗ trợ markdown, #tag)')
            .setRequired(true)
            .setMaxLength(4000),
        )
        .addStringOption((opt) =>
          opt.setName('tieu-de').setDescription('Tiêu đề').setMaxLength(NOTE_TITLE_MAX),
        )
        .addStringOption((opt) =>
          opt
            .setName('the')
            .setDescription('Tag, cách nhau bởi dấu cách: học việc-nhà')
            .setMaxLength(200),
        )
        .addBooleanOption((opt) => opt.setName('ghim').setDescription('Ghim lên đầu danh sách')),
    )
    .addSubcommand((sc) =>
      sc
        .setName('list')
        .setDescription('Xem ghi chú gần đây')
        .addStringOption((opt) =>
          opt
            .setName('loai')
            .setDescription('Lọc theo loại')
            .addChoices(
              { name: 'Tất cả', value: 'all' },
              { name: 'Hộp thư (lưu nhanh)', value: 'inbox' },
              { name: 'Đã ghim', value: 'pinned' },
            ),
        )
        .addStringOption((opt) =>
          opt.setName('the').setDescription('Chỉ ghi chú có tag này').setMaxLength(40),
        ),
    )
    .addSubcommand((sc) =>
      sc
        .setName('search')
        .setDescription('Tìm ghi chú (gõ không dấu cũng được)')
        .addStringOption((opt) =>
          opt.setName('tu-khoa').setDescription('Từ khoá').setRequired(true).setMaxLength(200),
        ),
    )
    .addSubcommand((sc) =>
      sc
        .setName('show')
        .setDescription('Xem toàn bộ một ghi chú')
        .addIntegerOption(idOption('ID ghi chú')),
    )
    .addSubcommand((sc) =>
      sc
        .setName('delete')
        .setDescription('Xoá ghi chú')
        .addIntegerOption(idOption('ID ghi chú cần xoá')),
    ),

  async execute(interaction, deps) {
    switch (interaction.options.getSubcommand()) {
      case 'add':
        return addNote(interaction, deps);
      case 'list':
        return listNotes(interaction, deps);
      case 'search':
        return searchNotes(interaction, deps);
      case 'show':
        return showNote(interaction, deps);
      case 'delete':
        return deleteNote(interaction, deps);
      default:
        throw badRequest('Lệnh con không hợp lệ');
    }
  },
};
