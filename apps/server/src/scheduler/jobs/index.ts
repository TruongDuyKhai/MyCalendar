import type { AppContext } from '../../context';
import type { JobDefinition } from '../scheduler';
import { cleanupSessionsJob } from './cleanup-sessions';
import { dailyDigestJob } from './daily-digest';
import { reminderDispatcherJob } from './reminder-dispatcher';
import { taskRemindersJob } from './task-reminders';

/** Danh sách job chạy định kỳ. Thêm job mới: tạo file trong thư mục này rồi đăng ký ở đây. */
export const jobs: JobDefinition<AppContext>[] = [
  reminderDispatcherJob,
  taskRemindersJob,
  dailyDigestJob,
  cleanupSessionsJob,
];
