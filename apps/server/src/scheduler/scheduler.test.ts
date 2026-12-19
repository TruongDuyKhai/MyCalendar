import { describe, expect, it } from 'vitest';
import { createSilentLogger } from '../lib/logger';
import { createScheduler } from './scheduler';

const base = { logger: createSilentLogger(), timezone: 'Asia/Ho_Chi_Minh' };

describe('scheduler', () => {
  it('runNow chạy job với context và ghi lại lần chạy', async () => {
    const calls: string[] = [];
    const scheduler = createScheduler({
      ...base,
      context: { tag: 'ctx' },
      jobs: [
        { name: 'a', description: 'A', cron: '0 7 * * *', run: (c) => void calls.push(c.tag) },
      ],
    });
    await scheduler.runNow('a');
    expect(calls).toEqual(['ctx']);
    const [status] = scheduler.list();
    expect(status?.lastRunAt).not.toBeNull();
    expect(status?.lastError).toBeNull();
  });

  it('bắt lỗi của job, lưu lastError, không làm sập scheduler', async () => {
    const scheduler = createScheduler({
      ...base,
      context: null,
      jobs: [
        {
          name: 'loi',
          description: 'Lỗi',
          cron: '0 7 * * *',
          run: () => {
            throw new Error('boom');
          },
        },
      ],
    });
    await scheduler.runNow('loi');
    expect(scheduler.list()[0]?.lastError).toBe('boom');
  });

  it('start() tính được lần chạy kế tiếp theo múi giờ; stop() huỷ lịch', () => {
    const scheduler = createScheduler({
      ...base,
      context: null,
      jobs: [{ name: 'sang', description: '7h sáng', cron: '0 7 * * *', run: () => {} }],
    });
    scheduler.start();
    const next = scheduler.list()[0]?.nextRunAt;
    expect(next).not.toBeNull();
    // 07:00 giờ Việt Nam = 00:00 UTC
    expect(new Date(next!).getUTCHours()).toBe(0);
    scheduler.stop();
    expect(scheduler.list()[0]?.nextRunAt).toBeNull();
  });

  it('từ chối cron sai và tên job trùng ngay khi khởi tạo', () => {
    expect(() =>
      createScheduler({
        ...base,
        context: null,
        jobs: [{ name: 'x', description: '', cron: 'sai', run: () => {} }],
      }),
    ).toThrow();
    const job = { name: 'x', description: '', cron: '* * * * *', run: () => {} };
    expect(() => createScheduler({ ...base, context: null, jobs: [job, job] })).toThrow(/Trùng/);
  });
});
