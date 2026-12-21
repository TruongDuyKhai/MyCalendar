import {
  DIGEST_KINDS,
  isoWeekday,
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
import type { AiService } from '../ai/ai.service';
import { formatWallDayVi } from '../events/event-message';
import type { EventsService } from '../events/events.service';
import { habitDoneAction } from '../habits/habit-message';
import type { HabitsService } from '../habits/habits.service';
import type { NotesService } from '../notes/notes.service';
import { MAX_SEND_ATTEMPTS } from '../reminders/reminders.service';
import type { SettingsService } from '../settings/settings.service';
import { taskDoneAction } from '../tasks/task-message';
import type { TasksService } from '../tasks/tasks.service';
import {
  buildEveningDigest,
  buildMorningDigest,
  buildWeeklyDigest,
  MAX_DIGEST_COUNTDOWNS,
} from './digest-message';
import { formatWeatherLine, type WeatherClient } from '../weather/weather-client';

/** Server tắt qua giờ gửi bản tin: vẫn gửi bù nếu chưa trễ quá mức này. */
export const DIGEST_CATCHUP_MS = 3 * HOUR_MS;
/** Bản ghi kẹt ở "sending" lâu hơn mức này (tiến trình chết giữa chừng) sẽ được gửi lại. */
const STALE_SENDING_MS = 2 * MINUTE_MS;
/** Số nút "Xong" tối đa kèm bản tin. */
const MAX_TASK_BUTTONS = 10;
/** Số nút check-in thói quen tối đa kèm tổng kết tối (cùng nút việc ≤ 25 nút của Discord). */
const MAX_HABIT_BUTTONS = 10;

/** Tổng kết tuần: đếm ngược trong bấy nhiêu ngày tới. */
const WEEKLY_COUNTDOWN_DAYS = 30;

const SETTING_KEY: Record<
  DigestKind,
  SettingsKey & ('morningDigest' | 'eveningDigest' | 'weeklyDigest')
> = {
  morning: 'morningDigest',
  evening: 'eveningDigest',
  weekly: 'weeklyDigest',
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
  events: Pick<EventsService, 'listDays' | 'countdowns'>;
  tasks: Pick<TasksService, 'openTasks' | 'completedBetween'>;
  notes: Pick<NotesService, 'summary' | 'changedBetween'>;
  habits: Pick<HabitsService, 'forToday' | 'stats'>;
  ai: Pick<AiService, 'weeklySummary'>;
  settings: Pick<SettingsService, 'group'>;
  weather: Pick<WeatherClient, 'forecast'>;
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
    if (kind === 'weekly') return buildWeekly(today, open, overdue, inbox);
    const habits = deps.habits.forToday();

    if (kind === 'morning') {
      const text = buildMorningDigest({
        date: today,
        weatherLine: await weatherLine(today),
        events: deps.events.listDays(today, 1)[0]?.events ?? [],
        overdue,
        dueToday,
        inbox,
        countdowns: deps.events
          .countdowns()
          .filter((c) => c.daysLeft >= 1)
          .slice(0, MAX_DIGEST_COUNTDOWNS),
        habits: habits.filter((h) => h.dueToday),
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
      habits,
    });
    const habitActions = habits
      .filter((h) => !h.doneToday)
      .slice(0, MAX_HABIT_BUTTONS)
      .map((h) => habitDoneAction(h, today));
    return {
      text,
      actions: [...remaining.slice(0, MAX_TASK_BUTTONS).map(taskDoneAction), ...habitActions],
    };
  }

  /** Tổng kết 7 ngày qua (today−6 … today) và 7 ngày tới. */
  async function buildWeekly(
    today: string,
    open: ReturnType<TasksService['openTasks']>,
    overdue: ReturnType<TasksService['openTasks']>,
    inbox: number,
  ): Promise<NotifyMessage> {
    const from = addDaysToWallDate(today, -6);
    const tomorrow = addDaysToWallDate(today, 1);
    const weekEnd = addDaysToWallDate(today, 7);
    const fromMs = startOfWallDate(from, tz);
    const toMs = startOfWallDate(tomorrow, tz);

    const doneTasks = deps.tasks.completedBetween(fromMs, toMs);
    const notes = deps.notes.changedBetween(fromMs, toMs);
    const habits = deps.habits.stats(from, today);
    const nextDays = deps.events.listDays(tomorrow, 7).filter((d) => d.events.length > 0);
    const nextTasks = open.filter((t) => {
      const due = t.due?.slice(0, 10);
      return due !== undefined && due >= tomorrow && due <= weekEnd;
    });
    const countdowns = deps.events
      .countdowns()
      .filter((c) => c.daysLeft >= 1 && c.daysLeft <= WEEKLY_COUNTDOWN_DAYS);

    const useAi = deps.settings.group('weeklyDigest').value.aiSummary;
    const aiSummary = useAi
      ? await deps.ai.weeklySummary({
          from,
          to: today,
          notes,
          doneTasks,
          overdue,
          habits,
          upcoming: nextDays.flatMap((d) =>
            d.events.map((e) => {
              const time =
                e.allDay || e.start.slice(0, 10) !== d.date ? '' : ` ${e.start.slice(11, 16)}`;
              return `${formatWallDayVi(d.date, today)}${time}: ${e.title}`;
            }),
          ),
        })
      : null;

    const text = buildWeeklyDigest({
      from,
      to: today,
      doneTasks,
      overdue,
      notesCreated: notes.filter((n) => Date.parse(n.createdAt) >= fromMs).length,
      notesUpdated: notes.length,
      inbox,
      habits,
      nextDays,
      nextTasks,
      countdowns,
      aiSummary,
    });
    return { text, actions: overdue.slice(0, MAX_TASK_BUTTONS).map(taskDoneAction) };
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
        // Tổng kết tuần chỉ gửi vào đúng thứ đã chọn.
        if ('day' in cfg && isoWeekday(date) !== cfg.day) continue;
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
