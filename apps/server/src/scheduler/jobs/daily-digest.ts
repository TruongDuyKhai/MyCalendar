import type { AppContext } from '../../context';
import type { JobDefinition } from '../scheduler';

/** Giờ gửi nằm trong Cài đặt (đổi được trên web) nên job chạy mỗi phút và tự kiểm tra đến giờ chưa. */
export const dailyDigestJob: JobDefinition<AppContext> = {
  name: 'daily-digest',
  description:
    'Gửi bản tin sáng / tổng kết tối theo giờ trong Cài đặt (gửi bù nếu lỡ, tối đa 3 giờ)',
  cron: '* * * * *',
  async run(ctx) {
    const result = await ctx.services.digest.dispatchDue(ctx.notifier);
    if (result.notReady) ctx.logger.debug('Kênh thông báo chưa sẵn sàng, đợi lượt sau');
  },
};
