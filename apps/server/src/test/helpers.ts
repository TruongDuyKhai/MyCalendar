import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { loadEnv } from '../config/env';
import { createServices, type AppContext, type Runtime } from '../context';
import { openDatabase, runMigrations } from '../db/client';
import { disabledDiscordStatus } from '../discord/bot';
import type { TextModel } from '../modules/ai/gemini';
import { createSilentLogger } from '../lib/logger';
import type { WeatherClient } from '../modules/weather/weather-client';
import { createConsoleNotifier } from '../notifier/notifier';

/** Tạo AppContext đầy đủ với DB SQLite trong RAM (đã chạy migration thật). */
export function createTestContext(
  options: {
    passwordHash?: string;
    now?: () => Date;
    weather?: WeatherClient;
    /** Model AI giả lập (mặc định: tắt, test không gọi mạng) */
    aiModel?: TextModel | null;
    /** Sao lưu: WEBHOOK_BACKUP + fetch giả lập + thư mục tạm (mặc định: không sao lưu) */
    backup?: {
      webhookUrl?: string;
      fetch?: typeof fetch;
      dir?: string;
    };
  } = {},
) {
  // Thư mục tạm riêng (chỉ được tạo khi test sao lưu ghi file).
  const backupDir = options.backup?.dir ?? path.join(tmpdir(), 'mycelendar-test', randomUUID());
  const env = loadEnv({
    NODE_ENV: 'test',
    DATABASE_PATH: ':memory:',
    LOG_LEVEL: 'silent',
    ...(options.backup?.webhookUrl ? { WEBHOOK_BACKUP: options.backup.webhookUrl } : {}),
    ...(options.passwordHash ? { WEB_PASSWORD_HASH: options.passwordHash } : {}),
  });
  const logger = createSilentLogger();
  const database = openDatabase(env.databasePath);
  runMigrations(database.db);
  const services = createServices({
    env,
    logger,
    db: database.db,
    sqlite: database.sqlite,
    backupPaths: {
      envFile: path.join(backupDir, '.env'),
      restoreDir: path.join(backupDir, 'restore'),
      tmpDir: path.join(backupDir, 'backup-tmp'),
      indexFile: null,
    },
    ...(options.backup?.fetch ? { fetch: options.backup.fetch } : {}),
    ...(options.now ? { now: options.now } : {}),
    // Test không gọi mạng: mặc định thời tiết luôn "không lấy được".
    weather: options.weather ?? { forecast: async () => null, report: async () => null },
    aiModel: options.aiModel ?? null,
  });
  const ctx: AppContext = {
    env,
    logger,
    db: database.db,
    services,
    notifier: createConsoleNotifier(logger),
    startedAt: new Date(),
  };
  const runtime: Runtime = {
    discord: disabledDiscordStatus,
    scheduler: { list: () => [] },
    restart: { supported: false, request: () => undefined },
  };
  return { ctx, runtime, database };
}
