import { describe, expect, it } from 'vitest';
import { AppError } from '../../lib/errors';
import { hashPassword } from '../../lib/password';
import { createTestContext } from '../../test/helpers';

const PASSWORD = 'test-password-123';
const hashPromise = hashPassword(PASSWORD);

describe('auth.service', () => {
  it('đăng nhập đúng → tạo phiên hợp lệ → đăng xuất thì phiên mất hiệu lực', async () => {
    const { ctx } = createTestContext({ passwordHash: await hashPromise });
    const auth = ctx.services.auth;

    const { token, session } = await auth.login(PASSWORD, 'vitest');
    expect(token.length).toBeGreaterThan(30);
    expect(auth.validateSession(token)?.id).toBe(session.id);

    auth.logout(token);
    expect(auth.validateSession(token)).toBeNull();
  });

  it('sai mật khẩu → 401; token lạ → null', async () => {
    const { ctx } = createTestContext({ passwordHash: await hashPromise });
    await expect(ctx.services.auth.login('sai', null)).rejects.toMatchObject({ status: 401 });
    expect(ctx.services.auth.validateSession('token-khong-ton-tai')).toBeNull();
  });

  it('chưa cấu hình mật khẩu → 503 NOT_CONFIGURED', async () => {
    const { ctx } = createTestContext();
    const err = await ctx.services.auth.login('bat-ky', null).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AppError);
    expect(err).toMatchObject({ status: 503, code: 'NOT_CONFIGURED' });
  });

  it('khoá tạm sau 10 lần sai liên tiếp', async () => {
    const { ctx } = createTestContext({ passwordHash: await hashPromise });
    for (let i = 0; i < 10; i++) {
      await expect(ctx.services.auth.login('sai', null)).rejects.toMatchObject({ status: 401 });
    }
    await expect(ctx.services.auth.login(PASSWORD, null)).rejects.toMatchObject({ status: 429 });
    // 10 lần scrypt: chạy chung cả bộ test (nhiều worker) có thể quá 5 giây mặc định.
  }, 30_000);

  it('phiên hết hạn không còn hợp lệ và bị dọn bởi deleteExpiredSessions', async () => {
    let fakeNow = new Date('2026-01-01T00:00:00Z');
    const { ctx, database } = createTestContext({ passwordHash: await hashPromise });
    // Tạo service riêng với đồng hồ giả lập
    const { createAuthService } = await import('./auth.service');
    const auth = createAuthService({
      db: database.db,
      logger: ctx.logger,
      passwordHash: await hashPromise,
      sessionTtlMs: 60_000,
      now: () => fakeNow,
    });

    const { token } = await auth.login(PASSWORD, null);
    expect(auth.validateSession(token)).not.toBeNull();

    fakeNow = new Date(fakeNow.getTime() + 61_000);
    expect(auth.validateSession(token)).toBeNull();
    expect(auth.deleteExpiredSessions()).toBe(1);
  });
});
