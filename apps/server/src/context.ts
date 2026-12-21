import type { DiscordStatus, JobStatus, RestoreResultDto } from '@mc/shared';
import type Database from 'better-sqlite3';
import type { Env } from './config/env';
import { BACKUP_TMP_DIR, ENV_FILE, RESTORE_DIR } from './config/paths';
import type { Db } from './db/client';
import type { Logger } from './lib/logger';
import { createAuthService, type AuthService } from './modules/auth/auth.service';
import { createBackupService, type BackupService } from './modules/backup/backup.service';
import { createDigestService, type DigestService } from './modules/digest/digest.service';
import { createEventsService, type EventsService } from './modules/events/events.service';
import { createAiService, type AiService } from './modules/ai/ai.service';
import { createGeminiModel, type TextModel } from './modules/ai/gemini';
import { createHabitsService, type HabitsService } from './modules/habits/habits.service';
import { createIcsService, type IcsService } from './modules/ics/ics.service';
import { createNotesService, type NotesService } from './modules/notes/notes.service';
import { createQuickService, type QuickService } from './modules/quick/quick.service';
import {
  createRemindersService,
  type RemindersService,
} from './modules/reminders/reminders.service';
import { createSettingsService, type SettingsService } from './modules/settings/settings.service';
import { createTasksService, type TasksService } from './modules/tasks/tasks.service';
import { createWeatherClient, type WeatherClient } from './modules/weather/weather-client';
import { createWeatherService, type WeatherService } from './modules/weather/weather.service';
import type { Notifier } from './notifier/notifier';

/** Tất cả service nghiệp vụ. Thêm service mới: khai báo ở đây + tạo trong createServices(). */
export interface Services {
  auth: AuthService;
  events: EventsService;
  reminders: RemindersService;
  notes: NotesService;
  tasks: TasksService;
  habits: HabitsService;
  ai: AiService;
  settings: SettingsService;
  digest: DigestService;
  weather: WeatherService;
  quick: QuickService;
  backup: BackupService;
  ics: IcsService;
}

/** Ngữ cảnh dùng chung cho HTTP, Discord và scheduler. */
export interface AppContext {
  env: Env;
  logger: Logger;
  db: Db;
  services: Services;
  notifier: Notifier;
  startedAt: Date;
}

/** Trạng thái các thành phần đang chạy, dùng cho trang Tổng quan. */
export interface Runtime {
  discord: { getStatus(): DiscordStatus };
  scheduler: { list(): JobStatus[] };
  /** Khởi động lại server (chỉ khi chạy dưới pm2, pm2 tự bật lại tiến trình) */
  restart: { supported: boolean; request(): void };
}

export function createServices(deps: {
  env: Env;
  logger: Logger;
  db: Db;
  /** Kết nối SQLite gốc (sao lưu chụp bằng VACUUM INTO) */
  sqlite: Database.Database;
  /** Server tự khởi động lại được không (chạy dưới pm2) */
  canRestart?: boolean;
  /** Kết quả khôi phục từ restore/ lúc khởi động */
  lastRestore?: RestoreResultDto | null;
  /** Thư mục / file cho sao lưu (test dùng thư mục tạm) */
  backupPaths?: { envFile: string; restoreDir: string; tmpDir: string; indexFile?: string | null };
  /** fetch giả lập cho test (webhook sao lưu) */
  fetch?: typeof fetch;
  /** Đồng hồ giả lập cho test */
  now?: () => Date;
  /** Nguồn thời tiết giả lập cho test (mặc định: Open-Meteo) */
  weather?: WeatherClient;
  /** Model AI giả lập cho test (mặc định: Gemini nếu có GEMINI_API_KEY, không thì tắt) */
  aiModel?: TextModel | null;
}): Services {
  const { env, logger, db } = deps;
  const clock = deps.now ? { now: deps.now } : {};
  const events = createEventsService({
    db,
    logger: logger.child({ module: 'events' }),
    timezone: env.timezone,
    ...clock,
  });
  const notes = createNotesService({
    db,
    logger: logger.child({ module: 'notes' }),
    events,
    ...clock,
  });
  const tasks = createTasksService({
    db,
    logger: logger.child({ module: 'tasks' }),
    timezone: env.timezone,
    notes,
    ...clock,
  });
  const habits = createHabitsService({
    db,
    logger: logger.child({ module: 'habits' }),
    timezone: env.timezone,
    ...clock,
  });
  const settings = createSettingsService({
    db,
    logger: logger.child({ module: 'settings' }),
    ...clock,
  });
  const ai = createAiService({
    model:
      deps.aiModel !== undefined
        ? deps.aiModel
        : env.gemini.apiKey
          ? createGeminiModel({ apiKey: env.gemini.apiKey, model: env.gemini.model })
          : null,
    logger: logger.child({ module: 'ai' }),
    ...(deps.now ? { now: () => deps.now!().getTime() } : {}),
  });
  const weatherClient =
    deps.weather ??
    createWeatherClient({ logger: logger.child({ module: 'weather' }), timezone: env.timezone });
  return {
    auth: createAuthService({
      db,
      logger: logger.child({ module: 'auth' }),
      passwordHash: env.webPasswordHash,
      sessionTtlMs: env.sessionTtlMs,
      ...clock,
    }),
    events,
    reminders: createRemindersService({
      db,
      logger: logger.child({ module: 'reminders' }),
      timezone: env.timezone,
      ...clock,
    }),
    notes,
    tasks,
    habits,
    ai,
    settings,
    digest: createDigestService({
      db,
      logger: logger.child({ module: 'digest' }),
      timezone: env.timezone,
      events,
      tasks,
      notes,
      habits,
      ai,
      settings,
      weather: weatherClient,
      ...clock,
    }),
    weather: createWeatherService({ client: weatherClient, settings, ...clock }),
    quick: createQuickService({
      db,
      logger: logger.child({ module: 'quick' }),
      timezone: env.timezone,
      events,
      tasks,
      notes,
      ...clock,
    }),
    backup: createBackupService({
      sqlite: deps.sqlite,
      databasePath: env.databasePath,
      envFile: deps.backupPaths?.envFile ?? ENV_FILE,
      restoreDir: deps.backupPaths?.restoreDir ?? RESTORE_DIR,
      tmpDir: deps.backupPaths?.tmpDir ?? BACKUP_TMP_DIR,
      ...(deps.backupPaths?.indexFile !== undefined
        ? { indexFile: deps.backupPaths.indexFile }
        : {}),
      webhookUrl: env.backup.webhookUrl,
      intervalHours: env.backup.intervalHours,
      logger: logger.child({ module: 'backup' }),
      canRestart: deps.canRestart ?? false,
      lastRestore: deps.lastRestore ?? null,
      ...(deps.fetch ? { fetch: deps.fetch } : {}),
      ...clock,
    }),
    ics: createIcsService({
      db,
      logger: logger.child({ module: 'ics' }),
      timezone: env.timezone,
      events,
      settings,
      ...clock,
    }),
  };
}
