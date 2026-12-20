import {
  SETTINGS_DEFAULTS,
  SETTINGS_KEYS,
  settingsPatchSchema,
  settingsSchemas,
  type AppSettings,
  type SettingsKey,
} from '@mc/shared';
import { eq } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { settings } from '../../db/schema/index';
import { fromZodError } from '../../lib/errors';
import type { Logger } from '../../lib/logger';

export interface SettingsServiceDeps {
  db: Db;
  logger: Logger;
  now?: () => Date;
}

export interface SettingsGroup<K extends SettingsKey> {
  value: AppSettings[K];
  /** Lần đổi gần nhất (ms); 0 = chưa từng đổi (đang dùng mặc định) */
  updatedAt: number;
}

export function createSettingsService(deps: SettingsServiceDeps) {
  const { db, logger } = deps;
  const now = deps.now ?? (() => new Date());

  function group<K extends SettingsKey>(key: K): SettingsGroup<K> {
    const row = db.select().from(settings).where(eq(settings.key, key)).get();
    if (!row) return { value: SETTINGS_DEFAULTS[key], updatedAt: 0 };
    // Gộp với mặc định để nhóm cũ vẫn đọc được khi sau này thêm trường mới.
    const parsed = settingsSchemas[key].safeParse({ ...SETTINGS_DEFAULTS[key], ...row.value });
    if (!parsed.success) {
      logger.warn(
        { key, issues: parsed.error.issues },
        'Cài đặt trong DB không hợp lệ, dùng mặc định',
      );
      return { value: SETTINGS_DEFAULTS[key], updatedAt: row.updatedAt.getTime() };
    }
    return { value: parsed.data as AppSettings[K], updatedAt: row.updatedAt.getTime() };
  }

  function getAll(): AppSettings {
    return {
      morningDigest: group('morningDigest').value,
      eveningDigest: group('eveningDigest').value,
      weeklyDigest: group('weeklyDigest').value,
      dmCapture: group('dmCapture').value,
      weather: group('weather').value,
    };
  }

  /** Khoá của giá trị nội bộ: tiền tố riêng để không trùng nhóm cài đặt, không trả qua API. */
  const internalKey = (name: string) => `internal:${name}`;

  return {
    get: getAll,
    group,

    /** Đọc giá trị nội bộ (do service khác quản lý, ví dụ token link lịch ICS). */
    readInternal<T>(name: string): T | null {
      const row = db
        .select()
        .from(settings)
        .where(eq(settings.key, internalKey(name)))
        .get();
      return row ? (row.value as T) : null;
    },

    /** Ghi (value khác null) hoặc xoá (null) giá trị nội bộ. */
    writeInternal(name: string, value: Record<string, unknown> | null): void {
      const key = internalKey(name);
      if (value === null) {
        db.delete(settings).where(eq(settings.key, key)).run();
        return;
      }
      const ts = now();
      db.insert(settings)
        .values({ key, value, updatedAt: ts })
        .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: ts } })
        .run();
    },

    /** Đổi một phần cài đặt. Nhóm không thực sự đổi thì giữ nguyên (kể cả updatedAt). */
    update(input: unknown): AppSettings {
      const parsed = settingsPatchSchema.safeParse(input);
      if (!parsed.success) throw fromZodError(parsed.error);
      const patch = parsed.data;
      const ts = now();
      db.transaction(() => {
        for (const key of SETTINGS_KEYS) {
          const changes = patch[key];
          if (!changes) continue;
          const current = group(key).value as Record<string, unknown>;
          const merged: Record<string, unknown> = { ...current, ...changes };
          if (Object.keys(merged).every((k) => merged[k] === current[k])) continue;
          const checked = settingsSchemas[key].safeParse(merged);
          if (!checked.success) throw fromZodError(checked.error);
          const value = checked.data as Record<string, unknown>;
          db.insert(settings)
            .values({ key, value, updatedAt: ts })
            .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: ts } })
            .run();
          logger.info({ key, value }, 'Đã đổi cài đặt');
        }
      });
      return getAll();
    },
  };
}

export type SettingsService = ReturnType<typeof createSettingsService>;
