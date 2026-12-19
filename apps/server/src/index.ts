import { serve } from '@hono/node-server';
import { EnvError, loadEnv, loadEnvFile } from './config/env';
import { ENV_FILE, MIGRATIONS_DIR, RESTORE_DIR, ROOT_DIR } from './config/paths';
import { createServices, type AppContext, type Runtime } from './context';
import { openDatabase, runMigrations } from './db/client';
import { restoreFromDir } from './modules/backup/restore';
import { createDiscordBot, disabledDiscordStatus } from './discord/bot';
import { createHttpApp } from './http/app';
import { createLogger } from './lib/logger';
import { APP_VERSION } from './lib/version';
import { createConsoleNotifier } from './notifier/notifier';
import { jobs } from './scheduler/jobs/index';
import { createScheduler } from './scheduler/scheduler';

async function main() {
  // 0. Khôi phục từ restore/ (nếu có file): PHẢI trước khi đọc .env, vì env.txt có thể thay .env.
  const lastRestore = restoreFromDir({
    rootDir: ROOT_DIR,
    restoreDir: RESTORE_DIR,
    envFile: ENV_FILE,
    migrationsDir: MIGRATIONS_DIR,
  });

  loadEnvFile();
  const env = loadEnv();
  const logger = createLogger({ level: env.logLevel, pretty: !env.isProduction });
  const startedAt = new Date();
  logger.info(
    { version: APP_VERSION, env: env.nodeEnv, timezone: env.timezone },
    '🚀 MyCelendar đang khởi động',
  );

  // 1. Database + migration
  const database = openDatabase(env.databasePath);
  runMigrations(database.db);
  logger.info({ path: env.databasePath }, 'Database sẵn sàng');

  // 2. Services (logic nghiệp vụ)
  // pm2 đặt biến pm_id cho tiến trình nó quản lý, và tự bật lại khi tiến trình thoát.
  const canRestart = process.env.pm_id !== undefined;
  const services = createServices({
    env,
    logger,
    db: database.db,
    sqlite: database.sqlite,
    canRestart,
    lastRestore,
  });

  // 3. Discord bot (tuỳ chọn) + notifier
  const bot = env.discord.enabled ? createDiscordBot({ env, logger, services, startedAt }) : null;
  const notifier = bot?.notifier ?? createConsoleNotifier(logger);

  const ctx: AppContext = { env, logger, db: database.db, services, notifier, startedAt };

  // 4. Scheduler
  const scheduler = createScheduler({ logger, timezone: env.timezone, context: ctx, jobs });

  // 5. HTTP
  const runtime: Runtime = {
    discord: bot ?? disabledDiscordStatus,
    scheduler,
    restart: {
      supported: canRestart,
      // Đợi một chút để kịp trả lời request rồi mới tắt; pm2 sẽ bật lại.
      request: () => setTimeout(() => void shutdown('restart'), 500).unref(),
    },
  };
  const app = createHttpApp(ctx, runtime, { serveWeb: env.isProduction });
  const server = serve({ fetch: app.fetch, hostname: env.host, port: env.port }, (info) => {
    logger.info(`🌐 API đang chạy: http://${env.host}:${info.port}`);
  });

  scheduler.start();
  services.backup.start();

  if (bot) {
    bot.start().catch((err: unknown) => {
      logger.error({ err }, 'Không đăng nhập được Discord bot (kiểm tra DISCORD_TOKEN)');
    });
  } else {
    logger.warn('Discord bot đang TẮT (chưa đặt DISCORD_TOKEN trong .env)');
  }
  if (!env.webPasswordHash) {
    logger.warn('Chưa đặt WEB_PASSWORD_HASH: web chưa đăng nhập được. Chạy: npm run hash-password');
  }

  // Tắt êm: dừng nhận việc mới → đóng kết nối → đóng DB.
  let shuttingDown = false;
  async function shutdown(signal: string) {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'Đang tắt server…');
    const forceExit = setTimeout(() => process.exit(1), 10_000);
    forceExit.unref();

    scheduler.stop();
    services.backup.stop();
    await bot?.stop().catch((err: unknown) => logger.warn({ err }, 'Lỗi khi tắt Discord bot'));
    await new Promise<void>((resolve) => server.close(() => resolve()));
    database.close();
    logger.info('Đã tắt.');
    process.exit(0);
  }
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err: unknown) => {
  console.error(err instanceof EnvError ? `❌ ${err.message}` : err);
  process.exit(1);
});
