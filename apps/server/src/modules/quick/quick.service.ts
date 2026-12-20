import {
  parseQuick,
  QUICK_TEXT_MAX,
  quickEventPayload,
  quickInputSchema,
  quickTaskInput,
  type TaskSource,
  type QuickCreateResult,
  type QuickKind,
  type QuickParse,
  type QuickTaskOptions,
  type NoteDto,
} from '@mc/shared';
import type { Db } from '../../db/client';
import { badRequest, fromZodError } from '../../lib/errors';
import type { Logger } from '../../lib/logger';
import { toWallDateTime } from '../../lib/time';
import type { EventsService } from '../events/events.service';
import type { NotesService } from '../notes/notes.service';
import type { TasksService } from '../tasks/tasks.service';

/*
 * Nhập nhanh bằng câu tiếng Việt ("mai 9h họp nhóm"): hiểu câu bằng parseQuick (@mc/shared, dùng
 * chung với ô xem trước trên web) rồi tạo sự kiện hoặc việc qua service tương ứng.
 */

export interface QuickServiceDeps {
  db: Db;
  logger: Logger;
  timezone: string;
  events: Pick<EventsService, 'create' | 'remove'>;
  tasks: Pick<TasksService, 'create' | 'remove'>;
  notes: Pick<NotesService, 'get' | 'remove' | 'quickCapture'>;
  now?: () => Date;
}

export const QUICK_WARNING_REMIND_PASSED = 'Giờ nhắc đã qua nên sẽ không nhắc.';

export function createQuickService(deps: QuickServiceDeps) {
  const { db, logger, timezone: tz } = deps;
  const now = deps.now ?? (() => new Date());

  function nowWall(): string {
    return toWallDateTime(now().getTime(), tz);
  }

  /** Tạo từ kết quả phân tích; lỗi (thiếu tiêu đề / thời gian…) → 400 kèm câu hướng dẫn. */
  function createFrom(
    p: QuickParse,
    source: TaskSource,
    options: QuickTaskOptions,
  ): QuickCreateResult {
    if (p.kind === 'event') {
      const r = quickEventPayload(p);
      if (!r.ok) throw badRequest(r.error);
      const event = deps.events.create(r.value, source);
      logger.info({ eventId: event.id, source }, 'Nhập nhanh: đã tạo sự kiện');
      return { kind: 'event', event, parse: p };
    }
    const r = quickTaskInput(p, options);
    if (!r.ok) throw badRequest(r.error);
    const task = deps.tasks.create(r.value, source);
    logger.info({ taskId: task.id, source }, 'Nhập nhanh: đã tạo việc');
    const warnings =
      task.remindAt && task.remindAt <= nowWall().slice(0, 16)
        ? [...p.warnings, QUICK_WARNING_REMIND_PASSED]
        : p.warnings;
    return { kind: 'task', task, parse: { ...p, warnings } };
  }

  function forcedKind(kind: 'auto' | QuickKind | undefined): { kind?: QuickKind } {
    return kind && kind !== 'auto' ? { kind } : {};
  }

  return {
    nowWall,

    /** Chỉ phân tích, không tạo (dùng cho nút gợi ý trong DM). */
    preview(text: string, kind?: QuickKind): QuickParse {
      return parseQuick(text, { now: nowWall(), ...forcedKind(kind) });
    },

    /** Body: { text, kind?: 'auto' | 'event' | 'task' } */
    create(input: unknown, source: TaskSource, options: QuickTaskOptions = {}): QuickCreateResult {
      const parsed = quickInputSchema.safeParse(input);
      if (!parsed.success) throw fromZodError(parsed.error);
      const { text, kind } = parsed.data;
      return createFrom(parseQuick(text, { now: nowWall(), ...forcedKind(kind) }), source, options);
    },

    /**
     * Hiểu một ghi chú (tin nhắn DM) thành lịch / việc rồi xoá ghi chú (một transaction).
     * "Bây giờ" là lúc ghi chú được tạo: "mai 9h" viết hôm qua nghĩa là hôm nay.
     */
    createFromNote(noteId: number, options: QuickTaskOptions = {}): QuickCreateResult {
      return db.transaction(() => {
        const note = deps.notes.get(noteId);
        const text = [note.title, note.body].filter(Boolean).join(' ').trim();
        if (text.length > QUICK_TEXT_MAX) {
          throw badRequest(`Ghi chú dài quá ${QUICK_TEXT_MAX} ký tự, không tạo lịch tự động được.`);
        }
        const createdWall = toWallDateTime(Date.parse(note.createdAt), tz);
        const result = createFrom(parseQuick(text, { now: createdWall }), 'discord', options);
        deps.notes.remove(noteId);
        logger.info({ noteId }, 'Đã chuyển ghi chú thành lịch / việc');
        return result;
      });
    },

    /**
     * Đổi ý sau khi tin DM được tự hiểu thành lịch / việc: xoá lịch / việc đó và lưu
     * `text` (nguyên văn tin nhắn) thành ghi chú Hộp thư (một transaction).
     */
    toNote(kind: QuickKind, id: number, text: string): NoteDto {
      return db.transaction(() => {
        if (kind === 'event') deps.events.remove(id);
        else deps.tasks.remove(id);
        const note = deps.notes.quickCapture(text, 'discord');
        logger.info({ kind, id, noteId: note.id }, 'Đã đổi lịch / việc nhập nhanh thành ghi chú');
        return note;
      });
    },

    /** Hoàn tác một lần nhập nhanh. */
    undo(kind: QuickKind, id: number): void {
      if (kind === 'event') deps.events.remove(id);
      else deps.tasks.remove(id);
    },
  };
}

export type QuickService = ReturnType<typeof createQuickService>;
