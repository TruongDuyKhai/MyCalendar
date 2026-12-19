import type { AppContext } from '../../context';
import type { JobDefinition } from '../scheduler';

export const cleanupSessionsJob: JobDefinition<AppContext> = {
  name: 'cleanup-sessions',
  description: 'Xoá phiên đăng nhập web đã hết hạn',
  cron: '0 4 * * *',
  run(ctx) {
    const deleted = ctx.services.auth.deleteExpiredSessions();
    if (deleted > 0) ctx.logger.info({ deleted }, 'Đã xoá phiên đăng nhập hết hạn');
  },
};
