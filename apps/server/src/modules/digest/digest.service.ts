import {
  DIGEST_KINDS,
  taskBucket,
  type DigestKind,
  type DigestPreviewResponse,
  type SettingsKey,
} from '@mc/shared';
import { and, eq } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { digestDeliveries } from '../../db/schema/index';
import { notConfigured } from '../../lib/errors';
import type { Logger } from '../../lib/logger';
import {
  addDaysToWallDate,
  HOUR_MS,
  MINUTE_MS,
  parseWallDateTime,
  startOfWallDate,
  todayWallDate,
  toWallDateTime,
} from '../../lib/time';
import type { Notifier, NotifyMessage } from '../../notifier/notifier';
import type { EventsService } from '../events/events.service';
import type { NotesService } from '../notes/notes.service';
import { MAX_SEND_ATTEMPTS } from '../reminders/reminders.service';
import type { SettingsService } from '../settings/settings.service';
import { taskDoneAction } from '../tasks/task-message';
import type { TasksService } from '../tasks/tasks.service';
import { buildEveningDigest, buildMorningDigest } from './digest-message';
import { formatWeatherLine, type WeatherClient } from './weather';

/** Server tắt qua giờ gửi bản tin: vẫn gửi bù nếu chưa trễ quá mức này. */
export const DIGEST_CATCHUP_MS = 3 * HOUR_MS;
/** Bản ghi kẹt ở "sending" lâu hơn mức này (tiến trình chết giữa chừng) sẽ được gửi lại. */
const STALE_SENDING_MS = 2 * MINUTE_MS;
/** Số nút "Xong" tối đa kèm bản tin. */
const MAX_TASK_BUTTONS = 10;

const SETTING_KEY: Record<DigestKind, SettingsKey & ('morningDigest' | 'eveningDigest')> = {
  morning: 'morningDigest',
  evening: 'eveningDigest',
};

export interface DigestDispatchResult {
  sent: number;
  failed: number;
  notReady: boolean;
}

export interface DigestServiceDeps {
  db: Db;
  logger: Logger;
  timezone: string;
  events: Pick<EventsService, 'listDays'>;
  tasks: Pick<TasksService, 'openTasks' | 'completedBetween'>;
  notes: Pick<NotesService, 'summary'>;
  settings: Pick<SettingsService, 'group'>;
  weather: WeatherClient;
  now?: () => Date;
  catchupMs?: number;
}

export function createDigestService(deps: DigestServiceDeps) {
  const { db, logger, timezone: tz } = deps;
  const now = deps.now ?? (() => new Date());
  const catchupMs = deps.catchupMs ?? DIGEST_CATCHUP_MS;

  async function weatherLine(date: string): Promise<string | null> {
    const w = deps.settings.group('weather').value;
    if (!w.enabled) return null;
    const day = await deps.weather.forecast(w, date);
    return day ? formatWeatherLine(w.locationName, day) : null;
  }

  /** Dựng nội dung bản tin tại thời điểm hiện tại. */
  async function build(kind: DigestKind): Promise<NotifyMessage> {
    const nowMs = now().getTime();
    const today = todayWallDate(tz, nowMs);
    const nowWall = toWallDateTime(nowMs, tz);
    const open = deps.tasks.openTasks();
    const overdue = open.filter((t) => taskBucket(t, nowWall) === 'overdue');
    const dueToday = open.filter((t) => taskBucket(t, nowWall) === 'today');
    const inbox = deps.notes.summary().inbox;

    if (kind === 'morning') {
      const text = buildMorningDigest({
        date: today,
        weatherLine: await weatherLine(today),
        events: deps.events.listDays(today, 1)[0]?.events ?? [],
        overdue,
        dueToday,
        inbox,
      });
      return {
        text,
        actions: [...overdue, ...dueToday].slice(0, MAX_TASK_BUTTONS).map(taskDoneAction),
      };
    }

    const tomorrow = addDaysToWallDate(today, 1);
    const remaining = [...overdue, ...dueToday];
    const text = buildEveningDigest({
      date: today,
      doneToday: deps.tasks.completedBetween(
        startOfWallDate(today, tz),
        startOfWallDate(tomorrow, tz),
      ),
      remaining,
      tomorrow: {
        date: tomorrow,
        weatherLine: await weatherLine(tomorrow),
        events: deps.events.listDays(tomorrow, 1)[0]?.events ?? [],
        tasks: open.filter((t) => t.due?.slice(0, 10) === tomorrow),
      },
      inbox,
    });
    return { text, actions: remaining.slice(0, MAX_TASK_BUTTONS).map(taskDoneAction) };
  }

  /** Giữ chỗ gửi bản tin (kind, date), trả id bản ghi. null = đã gửi / đang gửi / hết lượt thử. */
  function claim(kind: DigestKind, date: string, nowMs: number): number | null {
    const ts = new Date(nowMs);
    const row = db
      .select()
      .from(digestDeliveries)
      .where(and(eq(digestDeliveries.kind, kind), eq(digestDeliveries.date, date)))
      .get();
    if (!row) {
      // Khoá UNIQUE (kind, date): chỉ một lượt chèn được → không bao giờ gửi trùng.
      const inserted = db
        .insert(digestDeliveries)
        .values({ kind, date, status: 'sending', attempts: 0, createdAt: ts, updatedAt: ts })
        .onConflictDoNothing()
        .returning({ id: digestDeliveries.id })
        .all()[0];
      return inserted?.id ?? null;
    }
    const retry =
      (row.status === 'failed' && row.attempts < MAX_SEND_ATTEMPTS) ||
      (row.status === 'sending' && row.updatedAt.getTime() < nowMs - STALE_SENDING_MS);
    if (!retry) return null;
    const updated = db
      .update(digestDeliveries)
      .set({ status: 'sending', updatedAt: ts })
      .where(
        and(
          eq(digestDeliveries.id, row.id),
          eq(digestDeliveries.status, row.status),
          eq(digestDeliveries.updatedAt, row.updatedAt),
        ),
      )
      .returning({ id: digestDeliveries.id })
      .all()[0];
    return updated?.id ?? null;
  }

  return {
    build,

    async preview(kind: DigestKind): Promise<DigestPreviewResponse> {
      const message = await build(kind);
      return { kind, text: message.text, buttons: (message.actions ?? []).map((a) => a.label) };
    },

    /** Gửi ngay (nút "Gửi thử" trên web, lệnh /digest không dùng): không ghi nhật ký gửi. */
    async sendNow(kind: DigestKind, notifier: Notifier): Promise<void> {
      if (!notifier.isReady()) {
        throw notConfigured(
          'Kênh thông báo chưa sẵn sàng (bot Discord đang kết nối?). Thử lại sau.',
        );
      }
      await notifier.sendToOwner(await build(kind));
    },

    /** Gửi bản tin đến giờ. Được job `daily-digest` gọi mỗi phút. */
    async dispatchDue(notifier: Notifier): Promise<DigestDispatchResult> {
      const result: DigestDispatchResult = { sent: 0, failed: 0, notReady: false };
      if (!notifier.isReady()) {
        result.notReady = true;
        return result;
      }
      const nowMs = now().getTime();
      const date = todayWallDate(tz, nowMs);

      for (const kind of DIGEST_KINDS) {
        const { value: cfg, updatedAt } = deps.settings.group(SETTING_KEY[kind]);
        if (!cfg.enabled) continue;
        const scheduled = parseWallDateTime(`${date}T${cfg.time}`, tz)?.toMillis();
        if (scheduled === undefined || nowMs < scheduled || nowMs - scheduled > catchupMs) continue;
        // Vừa bật / đổi giờ sang một giờ đã qua: không gửi "hồi tố", đợi ngày mai.
        if (scheduled < updatedAt) continue;

        const id = claim(kind, date, nowMs);
        if (id === null) continue;
        try {
          await notifier.sendToOwner(await build(kind));
          db.update(digestDeliveries)
            .set({
              status: 'sent',
              sentAt: new Date(nowMs),
              lastError: null,
              updatedAt: new Date(nowMs),
            })
            .where(eq(digestDeliveries.id, id))
            .run();
          result.sent += 1;
          logger.info({ kind, date }, 'Đã gửi bản tin');
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          const row = db.select().from(digestDeliveries).where(eq(digestDeliveries.id, id)).get();
          db.update(digestDeliveries)
            .set({
              status: 'failed',
              attempts: (row?.attempts ?? 0) + 1,
              lastError: message.slice(0, 500),
              updatedAt: new Date(nowMs),
            })
            .where(eq(digestDeliveries.id, id))
            .run();
          logger.warn({ err, kind, date }, 'Gửi bản tin thất bại');
          result.failed += 1;
        }
      }
      return result;
    },
  };
}

export type DigestService = ReturnType<typeof createDigestService>;
