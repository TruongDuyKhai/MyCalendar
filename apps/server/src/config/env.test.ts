import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_GEMINI_MODEL, EnvError, loadEnv } from './env';
import { ROOT_DIR } from './paths';

describe('loadEnv', () => {
  it('dùng giá trị mặc định khi không cấu hình gì', () => {
    const env = loadEnv({});
    expect(env.port).toBe(3000);
    expect(env.host).toBe('127.0.0.1');
    expect(env.timezone).toBe('Asia/Ho_Chi_Minh');
    expect(env.databasePath).toBe(path.resolve(ROOT_DIR, 'data/mycelendar.db'));
    expect(env.discord.enabled).toBe(false);
    expect(env.webPasswordHash).toBeNull();
    expect(env.cookieSecure).toBe(false);
    expect(env.sessionTtlMs).toBe(30 * 24 * 60 * 60 * 1000);
  });

  it('coi chuỗi rỗng như chưa đặt', () => {
    const env = loadEnv({ PORT: '', DISCORD_TOKEN: '  ', WEB_PASSWORD_HASH: '' });
    expect(env.port).toBe(3000);
    expect(env.discord.enabled).toBe(false);
  });

  it('parse số và boolean từ chuỗi', () => {
    const env = loadEnv({ PORT: '4000', COOKIE_SECURE: 'true', SESSION_TTL_DAYS: '7' });
    expect(env.port).toBe(4000);
    expect(env.cookieSecure).toBe(true);
    expect(env.sessionTtlMs).toBe(7 * 24 * 60 * 60 * 1000);
  });

  it('báo lỗi rõ ràng khi giá trị sai', () => {
    expect(() => loadEnv({ PORT: 'abc' })).toThrow(EnvError);
    expect(() => loadEnv({ APP_TIMEZONE: 'Mars/Olympus' })).toThrow(/APP_TIMEZONE/);
    expect(() => loadEnv({ WEB_PASSWORD_HASH: 'plaintext' })).toThrow(/WEB_PASSWORD_HASH/);
  });

  it('bắt buộc DISCORD_OWNER_ID khi bật bot', () => {
    expect(() => loadEnv({ DISCORD_TOKEN: 'token' })).toThrow(/DISCORD_OWNER_ID/);
    const env = loadEnv({ DISCORD_TOKEN: 'token', DISCORD_OWNER_ID: '123456789012345678' });
    expect(env.discord.enabled).toBe(true);
  });

  it('validate định dạng ID Discord', () => {
    expect(() => loadEnv({ DISCORD_OWNER_ID: 'abc' })).toThrow(/DISCORD_OWNER_ID/);
  });

  it('Gemini: tắt khi chưa có key, model mặc định, đổi được model', () => {
    expect(loadEnv({}).gemini).toEqual({ apiKey: null, model: DEFAULT_GEMINI_MODEL });
    expect(
      loadEnv({ GEMINI_API_KEY: ' k ', GEMINI_MODEL: 'gemini-3.1-flash-lite' }).gemini,
    ).toEqual({ apiKey: 'k', model: 'gemini-3.1-flash-lite' });
    expect(() => loadEnv({ GEMINI_MODEL: 'models/../x' })).toThrow(/GEMINI_MODEL/);
  });
});
