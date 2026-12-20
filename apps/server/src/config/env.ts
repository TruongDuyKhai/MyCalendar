import { existsSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { DEFAULT_TIMEZONE } from '@mc/shared';
import { ENV_FILE, ROOT_DIR } from './paths';

function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/**
 * Model mặc định: bản "flash-lite" ổn định, có trong gói miễn phí của Google AI Studio
 * (kiểm tra tài liệu Gemini ngày 20/12/2026). Google đổi/ngừng model theo thời gian:
 * khi đó đặt GEMINI_MODEL trong .env, không cần sửa code.
 */
export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

const snowflake = z.string().regex(/^\d{17,20}$/, 'phải là ID Discord (17–20 chữ số)');

/** URL webhook Discord: https://discord.com/api/webhooks/<id>/<token> */
export const DISCORD_WEBHOOK_REGEX =
  /^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/api(?:\/v\d+)?\/webhooks\/(\d{15,25})\/([\w-]+)\/?$/;

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  HOST: z.string().default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  LOG_LEVEL: z.enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal', 'silent']).default('info'),
  APP_TIMEZONE: z
    .string()
    .default(DEFAULT_TIMEZONE)
    .refine(isValidTimeZone, 'múi giờ IANA không hợp lệ (ví dụ: Asia/Ho_Chi_Minh)'),
  DATABASE_PATH: z.string().default('data/mycelendar.db'),
  /** Webhook của kênh Discord nhận bản sao lưu; bỏ trống = không sao lưu */
  WEBHOOK_BACKUP: z
    .string()
    .regex(
      DISCORD_WEBHOOK_REGEX,
      'phải là URL webhook Discord (https://discord.com/api/webhooks/…)',
    )
    .optional(),
  BACKUP_INTERVAL_HOURS: z.coerce
    .number()
    .min(0.1, 'tối thiểu 0.1 giờ')
    .max(168, 'tối đa 168 giờ (1 tuần)')
    .default(1),
  WEB_PASSWORD_HASH: z
    .string()
    .startsWith('scrypt:', 'phải tạo bằng lệnh `npm run hash-password`')
    .optional(),
  SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  COOKIE_SECURE: z.stringbool().default(false),
  DISCORD_TOKEN: z.string().optional(),
  DISCORD_CLIENT_ID: snowflake.optional(),
  DISCORD_OWNER_ID: snowflake.optional(),
  DISCORD_GUILD_ID: snowflake.optional(),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z
    .string()
    .regex(
      /^[a-z0-9][a-z0-9.-]{1,80}$/,
      'tên model Gemini không hợp lệ (ví dụ gemini-3.5-flash-lite)',
    )
    .default(DEFAULT_GEMINI_MODEL),
});

export interface Env {
  nodeEnv: 'development' | 'production' | 'test';
  isProduction: boolean;
  host: string;
  port: number;
  logLevel: string;
  timezone: string;
  /** Đường dẫn tuyệt đối tới file SQLite */
  databasePath: string;
  backup: {
    /** URL webhook kênh sao lưu (null = không sao lưu) */
    webhookUrl: string | null;
    intervalHours: number;
  };
  webPasswordHash: string | null;
  sessionTtlMs: number;
  cookieSecure: boolean;
  discord: {
    enabled: boolean;
    token: string | null;
    clientId: string | null;
    ownerId: string | null;
    guildId: string | null;
  };
  /** Tóm tắt bằng AI qua Google Gemini (apiKey null = tắt) */
  gemini: {
    apiKey: string | null;
    model: string;
  };
}

export class EnvError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EnvError';
  }
}

/** Nạp file .env ở thư mục gốc (nếu có) vào process.env. Không ghi đè biến đã tồn tại. */
export function loadEnvFile(file: string = ENV_FILE): void {
  if (existsSync(file)) process.loadEnvFile(file);
}

/**
 * Đọc + validate cấu hình. Giá trị rỗng ("KEY=") được coi như không đặt.
 * Ném EnvError với thông báo dễ đọc nếu cấu hình sai.
 */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const cleaned: Record<string, string> = {};
  for (const key of Object.keys(envSchema.shape)) {
    const value = source[key]?.trim();
    if (value) cleaned[key] = value;
  }

  const result = envSchema.safeParse(cleaned);
  if (!result.success) {
    const lines = result.error.issues.map(
      (i) => `  - ${i.path.map(String).join('.')}: ${i.message}`,
    );
    throw new EnvError(`Cấu hình .env không hợp lệ:\n${lines.join('\n')}`);
  }
  const e = result.data;

  const discordEnabled = Boolean(e.DISCORD_TOKEN);
  if (discordEnabled && !e.DISCORD_OWNER_ID) {
    throw new EnvError(
      'Cấu hình .env không hợp lệ:\n  - DISCORD_OWNER_ID: bắt buộc khi đã đặt DISCORD_TOKEN (bot chỉ phục vụ chủ sở hữu)',
    );
  }

  return {
    nodeEnv: e.NODE_ENV,
    isProduction: e.NODE_ENV === 'production',
    host: e.HOST,
    port: e.PORT,
    logLevel: e.LOG_LEVEL,
    timezone: e.APP_TIMEZONE,
    databasePath:
      e.DATABASE_PATH === ':memory:' ? ':memory:' : path.resolve(ROOT_DIR, e.DATABASE_PATH),
    backup: { webhookUrl: e.WEBHOOK_BACKUP ?? null, intervalHours: e.BACKUP_INTERVAL_HOURS },
    webPasswordHash: e.WEB_PASSWORD_HASH ?? null,
    sessionTtlMs: e.SESSION_TTL_DAYS * 24 * 60 * 60 * 1000,
    cookieSecure: e.COOKIE_SECURE,
    discord: {
      enabled: discordEnabled,
      token: e.DISCORD_TOKEN ?? null,
      clientId: e.DISCORD_CLIENT_ID ?? null,
      ownerId: e.DISCORD_OWNER_ID ?? null,
      guildId: e.DISCORD_GUILD_ID ?? null,
    },
    gemini: { apiKey: e.GEMINI_API_KEY ?? null, model: e.GEMINI_MODEL },
  };
}
