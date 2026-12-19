import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt, lt } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { sessions } from '../../db/schema/index';
import { notConfigured, tooManyRequests, unauthorized } from '../../lib/errors';
import type { Logger } from '../../lib/logger';
import { verifyPassword } from '../../lib/password';

export interface AuthServiceDeps {
  db: Db;
  logger: Logger;
  /** null = chưa cấu hình mật khẩu → không cho đăng nhập */
  passwordHash: string | null;
  sessionTtlMs: number;
  /** Cho phép giả lập thời gian trong test */
  now?: () => Date;
}

export interface SessionInfo {
  id: number;
  expiresAt: Date;
}

export interface LoginResult {
  /** Token gốc: chỉ trả về một lần để đặt vào cookie */
  token: string;
  session: SessionInfo;
}

/** Giới hạn sai mật khẩu (toàn cục, vì hệ thống chỉ có 1 người dùng). */
const MAX_FAILED_ATTEMPTS = 10;
const FAILED_WINDOW_MS = 15 * 60 * 1000;
/** Chỉ cập nhật last_seen_at tối đa 1 lần/phút để giảm ghi DB. */
const LAST_SEEN_THROTTLE_MS = 60 * 1000;

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export function createAuthService(deps: AuthServiceDeps) {
  const now = deps.now ?? (() => new Date());
  let failed = { count: 0, windowStart: 0 };

  return {
    isPasswordConfigured(): boolean {
      return deps.passwordHash !== null;
    },

    async login(password: string, userAgent: string | null): Promise<LoginResult> {
      if (!deps.passwordHash) {
        throw notConfigured(
          'Chưa cấu hình mật khẩu web (WEB_PASSWORD_HASH). Chạy: npm run hash-password',
        );
      }

      const t = now().getTime();
      if (t - failed.windowStart > FAILED_WINDOW_MS) failed = { count: 0, windowStart: t };
      if (failed.count >= MAX_FAILED_ATTEMPTS) {
        throw tooManyRequests('Sai mật khẩu quá nhiều lần. Vui lòng thử lại sau ít phút.');
      }

      if (!(await verifyPassword(password, deps.passwordHash))) {
        failed.count += 1;
        deps.logger.warn({ failedCount: failed.count }, 'Đăng nhập web thất bại');
        throw unauthorized('Mật khẩu không đúng');
      }
      failed = { count: 0, windowStart: t };

      const token = randomBytes(32).toString('base64url');
      const createdAt = now();
      const expiresAt = new Date(createdAt.getTime() + deps.sessionTtlMs);
      const row = deps.db
        .insert(sessions)
        .values({
          tokenHash: hashToken(token),
          createdAt,
          expiresAt,
          lastSeenAt: createdAt,
          userAgent: userAgent ? userAgent.slice(0, 300) : null,
        })
        .returning({ id: sessions.id })
        .get();

      deps.logger.info({ sessionId: row.id }, 'Đăng nhập web thành công');
      return { token, session: { id: row.id, expiresAt } };
    },

    /** Trả về phiên nếu token hợp lệ và chưa hết hạn, ngược lại null. */
    validateSession(token: string): SessionInfo | null {
      const current = now();
      const row = deps.db
        .select()
        .from(sessions)
        .where(and(eq(sessions.tokenHash, hashToken(token)), gt(sessions.expiresAt, current)))
        .get();
      if (!row) return null;

      if (current.getTime() - row.lastSeenAt.getTime() > LAST_SEEN_THROTTLE_MS) {
        deps.db.update(sessions).set({ lastSeenAt: current }).where(eq(sessions.id, row.id)).run();
      }
      return { id: row.id, expiresAt: row.expiresAt };
    },

    logout(token: string): void {
      deps.db
        .delete(sessions)
        .where(eq(sessions.tokenHash, hashToken(token)))
        .run();
    },

    /** Xoá phiên hết hạn; trả về số phiên đã xoá. */
    deleteExpiredSessions(): number {
      return deps.db.delete(sessions).where(lt(sessions.expiresAt, now())).run().changes;
    },
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
