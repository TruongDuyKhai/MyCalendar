import type { JobStatus } from '@mc/shared';
import { Cron } from 'croner';
import type { Logger } from '../lib/logger';

export interface JobDefinition<C> {
  /** Tên duy nhất, dạng kebab-case */
  name: string;
  description: string;
  /** Biểu thức cron (5 hoặc 6 trường), tính theo múi giờ của scheduler */
  cron: string;
  run(context: C): Promise<void> | void;
}

export interface Scheduler {
  start(): void;
  stop(): void;
  list(): JobStatus[];
  /** Chạy ngay một job (dùng cho test / thao tác thủ công). */
  runNow(name: string): Promise<void>;
}

interface JobState<C> {
  def: JobDefinition<C>;
  cron: Cron | null;
  lastRunAt: Date | null;
  lastError: string | null;
  running: boolean;
}

export function createScheduler<C>(options: {
  logger: Logger;
  timezone: string;
  context: C;
  jobs: JobDefinition<C>[];
}): Scheduler {
  const log = options.logger.child({ module: 'scheduler' });
  const states = new Map<string, JobState<C>>();

  for (const def of options.jobs) {
    if (states.has(def.name)) throw new Error(`Trùng tên job: ${def.name}`);
    // Tạo thử ở trạng thái tạm dừng để phát hiện cron sai ngay khi khởi tạo.
    new Cron(def.cron, { paused: true, timezone: options.timezone }).stop();
    states.set(def.name, { def, cron: null, lastRunAt: null, lastError: null, running: false });
  }

  async function execute(name: string): Promise<void> {
    const state = states.get(name);
    if (!state) throw new Error(`Không có job: ${name}`);
    if (state.running) {
      log.warn({ job: name }, 'Job đang chạy, bỏ qua lượt này');
      return;
    }
    state.running = true;
    const startedAt = new Date();
    try {
      await state.def.run(options.context);
      state.lastError = null;
      log.debug({ job: name, ms: Date.now() - startedAt.getTime() }, 'Job chạy xong');
    } catch (err) {
      state.lastError = err instanceof Error ? err.message : String(err);
      log.error({ err, job: name }, 'Job bị lỗi');
    } finally {
      state.running = false;
      state.lastRunAt = startedAt;
    }
  }

  return {
    start() {
      for (const [name, state] of states) {
        state.cron?.stop();
        state.cron = new Cron(state.def.cron, { timezone: options.timezone }, () => execute(name));
      }
      log.info({ jobs: [...states.keys()], timezone: options.timezone }, 'Scheduler đã chạy');
    },

    stop() {
      for (const state of states.values()) {
        state.cron?.stop();
        state.cron = null;
      }
    },

    list() {
      return [...states.values()].map((s) => ({
        name: s.def.name,
        description: s.def.description,
        cron: s.def.cron,
        nextRunAt: s.cron?.nextRun()?.toISOString() ?? null,
        lastRunAt: s.lastRunAt?.toISOString() ?? null,
        lastError: s.lastError,
        running: s.running,
      }));
    },

    runNow: execute,
  };
}
