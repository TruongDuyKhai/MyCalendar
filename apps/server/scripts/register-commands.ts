/**
 * Đăng ký slash command lên Discord.
 * Chạy lại mỗi khi thêm/sửa lệnh:  npm run discord:register
 * - Không có DISCORD_GUILD_ID (khuyên dùng): đăng ký global, gõ được cả trong DM với bot lẫn trong server.
 *   Đồng thời gỡ bộ lệnh riêng còn sót ở các server bot đang ở, để không hiện trùng lệnh.
 * - Có DISCORD_GUILD_ID: chỉ đăng ký vào server đó (không gõ được trong DM),
 *   đồng thời gỡ bộ lệnh global, cũng để không hiện trùng.
 */
import { REST, Routes } from 'discord.js';
import type {
  RESTGetAPIApplicationCommandsResult,
  RESTGetAPIApplicationGuildCommandsResult,
  RESTGetAPICurrentUserGuildsResult,
} from 'discord.js';
import { EnvError, loadEnv, loadEnvFile } from '../src/config/env';
import { commands } from '../src/discord/commands/index';

async function main() {
  loadEnvFile();
  const env = loadEnv();
  const { token, clientId, guildId } = env.discord;
  if (!token || !clientId) {
    console.error('❌ Cần đặt DISCORD_TOKEN và DISCORD_CLIENT_ID trong file .env');
    process.exit(1);
  }

  const rest = new REST().setToken(token);
  const body = commands.map((c) => c.data.toJSON());
  const names = commands.map((c) => `/${c.data.name}`).join(', ');

  if (guildId) {
    await rest.put(Routes.applicationGuildCommands(clientId, guildId), { body });
    console.log(`✅ Đã đăng ký ${body.length} lệnh cho server ${guildId}: ${names}`);

    const global = (await rest.get(
      Routes.applicationCommands(clientId),
    )) as RESTGetAPIApplicationCommandsResult;
    if (global.length > 0) {
      await rest.put(Routes.applicationCommands(clientId), { body: [] });
      console.log(`🧹 Đã gỡ ${global.length} lệnh global để không hiện trùng`);
    }
    return;
  }

  await rest.put(Routes.applicationCommands(clientId), { body });
  console.log(`✅ Đã đăng ký ${body.length} lệnh global (dùng được trong DM và server): ${names}`);

  const guilds = (await rest.get(Routes.userGuilds())) as RESTGetAPICurrentUserGuildsResult;
  for (const guild of guilds) {
    const route = Routes.applicationGuildCommands(clientId, guild.id);
    try {
      const old = (await rest.get(route)) as RESTGetAPIApplicationGuildCommandsResult;
      if (old.length === 0) continue;
      await rest.put(route, { body: [] });
      console.log(
        `🧹 Đã gỡ ${old.length} lệnh riêng của server "${guild.name}" để không hiện trùng`,
      );
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      console.warn(`⚠️ Không kiểm tra được lệnh riêng của server "${guild.name}": ${reason}`);
    }
  }
  console.log('ℹ️ Nếu Discord chưa hiện lệnh trong DM, tải lại Discord (Ctrl+R).');
}

main().catch((err: unknown) => {
  console.error(err instanceof EnvError ? err.message : err);
  process.exit(1);
});
