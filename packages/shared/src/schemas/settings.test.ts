import { describe, expect, it } from 'vitest';
import { SETTINGS_DEFAULTS, settingsPatchSchema, settingsSchemas } from './settings';

describe('settings schemas', () => {
  it('giá trị mặc định hợp lệ', () => {
    for (const [key, schema] of Object.entries(settingsSchemas)) {
      expect(
        schema.safeParse(SETTINGS_DEFAULTS[key as keyof typeof SETTINGS_DEFAULTS]).success,
      ).toBe(true);
    }
  });

  it('PATCH từng phần, không tự điền mặc định', () => {
    expect(settingsPatchSchema.parse({ morningDigest: { time: '06:30' } })).toEqual({
      morningDigest: { time: '06:30' },
    });
    expect(settingsPatchSchema.parse({})).toEqual({});
  });

  it('từ chối giờ sai, toạ độ sai, nhóm lạ', () => {
    expect(settingsPatchSchema.safeParse({ morningDigest: { time: '24:00' } }).success).toBe(false);
    expect(settingsPatchSchema.safeParse({ morningDigest: { time: '7:00' } }).success).toBe(false);
    expect(settingsPatchSchema.safeParse({ weather: { latitude: 91 } }).success).toBe(false);
    expect(settingsPatchSchema.safeParse({ theme: 'dark' }).success).toBe(false);
    // Sao lưu cấu hình bằng .env (WEBHOOK_BACKUP, BACKUP_INTERVAL_HOURS), không còn là nhóm cài đặt.
    expect(settingsPatchSchema.safeParse({ backup: { keep: 30 } }).success).toBe(false);
  });
});
