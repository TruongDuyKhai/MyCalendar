import type { DiscordStatus } from '@mc/shared';
import {
  Client,
  Events,
  GatewayIntentBits,
  MessageFlags,
  Partials,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type Message,
} from 'discord.js';
import { AppError } from '../lib/errors';
import { truncateMessage } from '../lib/text';
import type { Notifier } from '../notifier/notifier';
import { buildButtonRows } from './buttons';
import { captureDirectMessage } from './capture';
import { commandMap } from './commands/index';
import { buttonHandlers } from './components/index';
import { describeAppError } from './format';
import type { BotDeps } from './types';

export interface DiscordBot {
  start(): Promise<void>;
  stop(): Promise<void>;
  getStatus(): DiscordStatus;
  /** Gửi DM cho chủ sở hữu */
  notifier: Notifier;
}

export const disabledDiscordStatus: { getStatus(): DiscordStatus } = {
  getStatus: () => ({ enabled: false, connected: false, username: null, pingMs: null }),
};

export function createDiscordBot(deps: BotDeps): DiscordBot {
  const { token, ownerId } = deps.env.discord;
  if (!token || !ownerId) throw new Error('Thiếu DISCORD_TOKEN hoặc DISCORD_OWNER_ID');

  const log = deps.logger.child({ module: 'discord' });
  const client = new Client({
    // DirectMessages + Partials.Channel: nhận tin DM (Phase 2: lưu nhanh ghi chú).
    // Không cần privileged intent: nội dung DM gửi cho bot vẫn đọc được.
    intents: [GatewayIntentBits.Guilds, GatewayIntentBits.DirectMessages],
    partials: [Partials.Channel],
  });

  client.once(Events.ClientReady, (c) => {
    log.info({ user: c.user.tag }, '🤖 Discord bot đã kết nối');
  });
  client.on(Events.Error, (err) => log.error({ err }, 'Lỗi Discord client'));

  async function replyError(
    interaction: ChatInputCommandInteraction | ButtonInteraction,
    message: string,
  ) {
    const payload = { content: `⚠️ ${message}`, flags: MessageFlags.Ephemeral } as const;
    try {
      if (interaction.replied || interaction.deferred) await interaction.followUp(payload);
      else await interaction.reply(payload);
    } catch (err) {
      log.warn({ err }, 'Không gửi được thông báo lỗi cho tương tác Discord');
    }
  }

  async function run(
    interaction: ChatInputCommandInteraction | ButtonInteraction,
    label: string,
    fn: () => Promise<void>,
  ) {
    if (interaction.user.id !== ownerId) {
      log.warn({ userId: interaction.user.id, label }, 'Người lạ dùng bot');
      await replyError(interaction, 'Đây là bot cá nhân, bạn không có quyền sử dụng.');
      return;
    }
    try {
      await fn();
    } catch (err) {
      if (err instanceof AppError) {
        await replyError(interaction, describeAppError(err));
      } else {
        log.error({ err, label }, 'Lỗi khi xử lý tương tác Discord');
        await replyError(interaction, 'Có lỗi xảy ra khi xử lý yêu cầu.');
      }
    }
  }

  client.on(Events.InteractionCreate, async (interaction) => {
    if (interaction.isChatInputCommand()) {
      await run(interaction, `/${interaction.commandName}`, async () => {
        const command = commandMap.get(interaction.commandName);
        if (!command) {
          throw new AppError(
            404,
            'NOT_FOUND',
            `Lệnh /${interaction.commandName} không tồn tại (thử chạy lại discord:register).`,
          );
        }
        await command.execute(interaction, deps);
      });
      return;
    }

    if (interaction.isButton()) {
      const [prefix = '', ...args] = interaction.customId.split(':');
      await run(interaction, `button:${prefix}`, async () => {
        const handler = buttonHandlers.get(prefix);
        if (!handler) throw new AppError(400, 'BAD_REQUEST', 'Nút này không còn được hỗ trợ.');
        await handler.execute(interaction, args, deps);
      });
    }
  });

  async function safeReply(message: Message, content: string) {
    try {
      await message.reply(content);
    } catch (err) {
      log.warn({ err }, 'Không trả lời được tin nhắn Discord');
    }
  }

  // Tin nhắn DM gửi cho bot → lưu nhanh vào Hộp thư (chỉ chủ sở hữu).
  client.on(Events.MessageCreate, async (message) => {
    if (message.author.bot || message.system || message.inGuild()) return;
    if (message.author.id !== ownerId) {
      log.warn({ userId: message.author.id }, 'Người lạ nhắn tin cho bot');
      await safeReply(message, 'Đây là bot cá nhân, bạn không có quyền sử dụng.');
      return;
    }
    try {
      await captureDirectMessage(message, deps);
    } catch (err) {
      if (err instanceof AppError) {
        await safeReply(message, `⚠️ ${describeAppError(err)}`);
      } else {
        log.error({ err }, 'Lỗi khi lưu nhanh tin nhắn DM');
        await safeReply(message, '⚠️ Có lỗi xảy ra, chưa lưu được ghi chú.');
      }
    }
  });

  const notifier: Notifier = {
    name: 'discord-dm',
    isReady: () => client.isReady(),
    async sendToOwner(message) {
      if (!client.isReady()) throw new Error('Discord bot chưa sẵn sàng, không gửi được thông báo');
      const owner = await client.users.fetch(ownerId);
      await owner.send({
        content: truncateMessage(message.text),
        components: buildButtonRows(message.actions),
      });
    },
  };

  return {
    notifier,
    async start() {
      await client.login(token);
    },
    async stop() {
      await client.destroy();
    },
    getStatus() {
      const ready = client.isReady();
      const ping = client.ws.ping;
      return {
        enabled: true,
        connected: ready,
        username: client.user?.tag ?? null,
        pingMs: ready && ping >= 0 ? ping : null,
      };
    },
  };
}
