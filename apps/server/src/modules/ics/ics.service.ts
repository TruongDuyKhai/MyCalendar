import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import {
  ICS_IMPORT_CREATE_MAX,
  ICS_IMPORT_ITEMS_MAX,
  ICS_IMPORT_STATUSES,
  icsImportSchema,
  type IcsFeedDto,
  type IcsImportItem,
  type IcsImportResult,
  type IcsImportStatus,
} from '@mc/shared';
import type { Db } from '../../db/client';
import { badRequest, fromZodError } from '../../lib/errors';
import type { Logger } from '../../lib/logger';
import { todayWallDate } from '../../lib/time';
import { APP_VERSION } from '../../lib/version';
import type { EventsService } from '../events/events.service';
import type { SettingsService } from '../settings/settings.service';
import { convertIcs } from './ics-import';
import { buildIcsCalendar, type IcsSourceEvent } from './ics-write';

export interface IcsServiceDeps {
  db: Db;
  logger: Logger;
  timezone: string;
  events: EventsService;
  settings: SettingsService;
  now?: () => Date;
}

/** Khoá lưu token của link đăng ký lịch (giá trị nội bộ trong bảng settings). */
const FEED_KEY = 'icsFeed';
export const ICS_FEED_TOKEN_REGEX = /^[A-Za-z0-9_-]{32,128}$/;
const CALENDAR_NAME = 'MyCelendar';

const sha256 = (value: string) => createHash('sha256').update(value).digest();

export function createIcsService(deps: IcsServiceDeps) {
  const { db, logger, timezone: tz, events, settings } = deps;
  const now = deps.now ?? (() => new Date());

  const storedToken = () => settings.readInternal<{ token?: string }>(FEED_KEY)?.token ?? null;

  function feedDto(): IcsFeedDto {
    const token = storedToken();
    return { enabled: token !== null, path: token ? `/ics/${token}.ics` : null };
  }

  function sourceEvents(): IcsSourceEvent[] {
    return events.allRows().map((row) => ({
      id: row.id,
      title: row.title,
      description: row.description,
      location: row.location,
      allDay: row.allDay,
      startMs: row.startAt.getTime(),
      endMs: row.endAt.getTime(),
      recurrence: row.recurrence,
      exdates: row.exdates,
      createdMs: row.createdAt.getTime(),
      updatedMs: row.updatedAt.getTime(),
    }));
  }

  /** Toàn bộ lịch dạng .ics. */
  function exportCalendar(): string {
    return buildIcsCalendar(sourceEvents(), {
      timezone: tz,
      nowMs: now().getTime(),
      name: CALENDAR_NAME,
      version: APP_VERSION,
    });
  }

  return {
    feed: feedDto,
    exportCalendar,

    /** Tên file khi tải về: mycelendar-YYYYMMDD.ics theo ngày hôm nay (APP_TIMEZONE). */
    exportFileName(): string {
      return `mycelendar-${todayWallDate(tz, now().getTime()).replaceAll('-', '')}.ics`;
    },

    /** Bật link đăng ký, hoặc đổi link (link cũ hết hiệu lực ngay). */
    enableFeed(): IcsFeedDto {
      const hadToken = storedToken() !== null;
      settings.writeInternal(FEED_KEY, { token: randomBytes(32).toString('base64url') });
      logger.info(hadToken ? 'Đã đổi link đăng ký lịch ICS' : 'Đã bật link đăng ký lịch ICS');
      return feedDto();
    },

    disableFeed(): IcsFeedDto {
      settings.writeInternal(FEED_KEY, null);
      logger.info('Đã tắt link đăng ký lịch ICS');
      return feedDto();
    },

    /** Nội dung cho link đăng ký; null nếu link tắt hoặc token sai (so khớp hằng thời gian). */
    renderFeed(token: string): string | null {
      const expected = storedToken();
      if (!expected || !ICS_FEED_TOKEN_REGEX.test(token)) return null;
      if (!timingSafeEqual(sha256(token), sha256(expected))) return null;
      return exportCalendar();
    },

    /** Nhập sự kiện từ file .ics (dryRun: chỉ xem trước). */
    import(input: unknown): IcsImportResult {
      const parsed = icsImportSchema.safeParse(input);
      if (!parsed.success) throw fromZodError(parsed.error);
      const { content, skipPast, defaultReminders, dryRun } = parsed.data;

      const conv = convertIcs(content, {
        timezone: tz,
        nowMs: now().getTime(),
        skipPast,
        defaultReminders,
      });
      if (!conv.isCalendar && conv.total === 0) {
        throw badRequest('File không phải lịch iCalendar (.ics)');
      }

      const existing = events.existingIcsUids(
        conv.candidates.filter((c) => c.status === 'new').map((c) => c.uid),
      );
      const accepted = new Set<string>();
      const items: (IcsImportItem & { uid: string })[] = conv.candidates.map((c) => {
        let status: IcsImportStatus = c.status;
        let note = c.note;
        if (status === 'new' && c.payload) {
          if (existing.has(c.uid) || accepted.has(c.uid)) {
            status = 'exists';
          } else {
            const problem = events.checkPayload(c.payload);
            if (problem) {
              status = 'invalid';
              note = problem;
            } else {
              accepted.add(c.uid);
            }
          }
        }
        return {
          uid: c.uid,
          title: c.title,
          allDay: c.allDay,
          start: c.start,
          recurring: c.recurring,
          status,
          note,
        };
      });

      const counts = Object.fromEntries(ICS_IMPORT_STATUSES.map((s) => [s, 0])) as Record<
        IcsImportStatus,
        number
      >;
      for (const item of items) counts[item.status] += 1;
      if (counts.new > ICS_IMPORT_CREATE_MAX) {
        throw badRequest(
          `File có ${counts.new} sự kiện mới, vượt giới hạn ${ICS_IMPORT_CREATE_MAX} mỗi lần nhập. ` +
            'Hãy bật "Bỏ qua sự kiện đã qua" hoặc chia nhỏ file.',
        );
      }

      let created = 0;
      if (!dryRun && counts.new > 0) {
        const byUid = new Map(conv.candidates.map((c) => [c.uid, c]));
        db.transaction(() => {
          for (const item of items) {
            const c = byUid.get(item.uid);
            if (item.status !== 'new' || !c?.payload) continue;
            events.createImported(c.payload, { icsUid: c.uid, exdates: c.exdates });
            created += 1;
          }
        });
        logger.info({ created, counts }, 'Đã nhập sự kiện từ file .ics');
      }

      // Ưu tiên hiện dòng Mới / Lỗi trước khi cắt bớt.
      const rank = (s: IcsImportStatus) => (s === 'new' ? 0 : s === 'invalid' ? 1 : 2);
      const shown = items
        .map((item, index) => ({ item, index }))
        .sort((a, b) => rank(a.item.status) - rank(b.item.status) || a.index - b.index)
        .slice(0, ICS_IMPORT_ITEMS_MAX)
        .map(({ item: { uid: _uid, ...rest } }) => rest);

      return {
        dryRun,
        total: conv.total,
        counts,
        created,
        items: shown,
        warnings: conv.warnings,
      };
    },
  };
}

export type IcsService = ReturnType<typeof createIcsService>;
