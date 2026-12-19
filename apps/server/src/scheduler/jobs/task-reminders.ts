import type { AppContext } from '../../context';
import type { JobDefinition } from '../scheduler';

export const taskRemindersJob: JobDefinition<AppContext> = {
  name: 'task-reminders',
  description: 'Gửi nhắc việc cần làm đến giờ (kể cả gửi bù, gửi lại khi lỗi, nhắc lại khi hoãn)',
  cron: '* * * * *',
  async run(ctx) {
    const result = await ctx.services.tasks.dispatchReminders(ctx.notifier);
    if (result.notReady) ctx.logger.debug('Kênh thông báo chưa sẵn sàng, đợi lượt sau');
  },
};
