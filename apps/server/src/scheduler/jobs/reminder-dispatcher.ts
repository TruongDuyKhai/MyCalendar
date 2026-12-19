import type { AppContext } from '../../context';
import type { JobDefinition } from '../scheduler';

export const reminderDispatcherJob: JobDefinition<AppContext> = {
  name: 'reminder-dispatcher',
  description: 'Gửi nhắc lịch đến hạn (kể cả gửi bù, gửi lại khi lỗi, nhắc lại khi hoãn)',
  cron: '* * * * *',
  async run(ctx) {
    const result = await ctx.services.reminders.dispatchDue(ctx.notifier);
    if (result.notReady) ctx.logger.debug('Kênh thông báo chưa sẵn sàng, đợi lượt sau');
  },
};
