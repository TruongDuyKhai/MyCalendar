import type {
  ButtonInteraction,
  ChatInputCommandInteraction,
  RESTPostAPIChatInputApplicationCommandsJSONBody,
} from 'discord.js';
import type { Env } from '../config/env';
import type { Services } from '../context';
import type { Logger } from '../lib/logger';

/** Những gì lệnh Discord được phép dùng: gọi service, không truy cập DB trực tiếp. */
export interface BotDeps {
  env: Env;
  logger: Logger;
  services: Services;
  startedAt: Date;
}

export interface SlashCommand {
  /** SlashCommandBuilder (chỉ cần name + toJSON để đăng ký) */
  data: { readonly name: string; toJSON(): RESTPostAPIChatInputApplicationCommandsJSONBody };
  execute(interaction: ChatInputCommandInteraction, deps: BotDeps): Promise<void>;
}

/** Xử lý nút bấm có customId dạng "<prefix>:<tham số>:…". */
export interface ButtonHandler {
  prefix: string;
  execute(interaction: ButtonInteraction, args: string[], deps: BotDeps): Promise<void>;
}
