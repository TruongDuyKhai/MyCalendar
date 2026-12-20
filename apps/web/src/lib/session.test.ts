import type { MeResponse } from '@mc/shared';
import { describe, expect, it } from 'vitest';
import { ApiError } from './api';
import { confirmSession, SESSION_NOT_SAVED, sessionNotSavedMessage } from './session';

const ME: MeResponse = { authenticated: true, expiresAt: '2027-01-19T00:00:00.000Z' };
const VPS = { protocol: 'http:', hostname: '203.0.113.7' };

const unauthorized = () => Promise.reject(new ApiError(401, 'UNAUTHORIZED', 'Chưa đăng nhập'));

describe('confirmSession', () => {
  it('cookie đã lưu: trả về phiên từ /auth/me', async () => {
    await expect(confirmSession(() => Promise.resolve(ME), VPS)).resolves.toEqual(ME);
  });

  it('cookie bị bỏ (401): báo lỗi SESSION_NOT_SAVED kèm hướng dẫn', async () => {
    const err = await confirmSession(unauthorized, VPS).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).code).toBe(SESSION_NOT_SAVED);
    expect((err as ApiError).message).toContain('COOKIE_SECURE');
  });

  it('lỗi khác (mất kết nối, 500) giữ nguyên', async () => {
    const network = new ApiError(0, 'NETWORK_ERROR', 'Không kết nối được tới server');
    await expect(confirmSession(() => Promise.reject(network), VPS)).rejects.toBe(network);
  });
});

describe('sessionNotSavedMessage', () => {
  it('http:// tới IP / tên miền: nói rõ COOKIE_SECURE và https://', () => {
    const msg = sessionNotSavedMessage(VPS);
    expect(msg).toContain('http://');
    expect(msg).toContain('COOKIE_SECURE=false');
    expect(sessionNotSavedMessage({ protocol: 'http:', hostname: 'lich.example.com' })).toBe(msg);
  });

  it('https:// hoặc localhost: không đổ cho COOKIE_SECURE', () => {
    for (const location of [
      { protocol: 'https:', hostname: 'lich.example.com' },
      { protocol: 'http:', hostname: 'localhost' },
      { protocol: 'http:', hostname: '127.0.0.1' },
      { protocol: 'http:', hostname: 'app.localhost' },
    ]) {
      const msg = sessionNotSavedMessage(location);
      expect(msg).not.toContain('COOKIE_SECURE');
      expect(msg).toContain('chặn cookie');
    }
  });
});
