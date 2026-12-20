import { extractHashtags, QUICK_TEXT_MAX, type QuickParse } from '@mc/shared';
import type { Message } from 'discord.js';
import { AppError } from '../lib/errors';
import type { NotifyAction } from '../notifier/notifier';
import { buildButtonRows } from './buttons';
import { formatCaptureReply } from './note-format';
import {
  formatQuickResult,
  quickKeepAsNoteAction,
  quickSuggestionLabel,
  quickUndoAction,
} from './quick-format';
import type { BotDeps } from './types';

/** Tin bắt đầu bằng ký tự này luôn được lưu thành ghi chú (ký tự bị bỏ đi). */
export const FORCE_NOTE_PREFIX = '!';

/** Bỏ tiền tố "!" (nếu có). */
export function splitCaptureText(raw: string): { text: string; forceNote: boolean } {
  const trimmed = raw.trim();
  if (!trimmed.startsWith(FORCE_NOTE_PREFIX)) return { text: trimmed, forceNote: false };
  return { text: trimmed.slice(FORCE_NOTE_PREFIX.length).trim(), forceNote: true };
}

/**
 * Câu đủ rõ để tự tạo lịch / việc mà không hỏi:
 * - phải có tiêu đề và ngày, không có #tag (có #tag là đang ghi chú);
 * - ghi rõ loại ("việc: …"), hoặc có giờ / lặp lại / nhắc trước, hoặc ngày không phải hôm nay
 *   ("mai", "thứ 6", "25/12"). Chỉ có "hôm nay" mà không giờ ("hôm nay mệt quá") thì chưa đủ.
 */
export function shouldAutoCreate(text: string, p: QuickParse, today: string): boolean {
  if (!p.title || !p.date) return false;
  if (extractHashtags(text).length > 0) return false;
  if (p.kindSource === 'explicit') return true;
  return Boolean(p.time || p.recurrence || p.remindBefore !== null || p.date !== today);
}

/**
 * Tin nhắn DM của chủ sở hữu:
 * - Chế độ tự hiểu (mặc định) và câu có ngày giờ rõ ràng → tạo luôn lịch / việc như /nhac,
 *   kèm nút Hoàn tác và "📝 Giữ làm ghi chú".
 * - Còn lại → ghi chú trong Hộp thư (#tag thành tag), kèm nút ⏰ gợi ý nếu câu có thời gian.
 * Lỗi được ném ra để bot.ts trả lời chung một kiểu.
 */
export async function captureDirectMessage(message: Message, deps: BotDeps): Promise<void> {
  const { text, forceNote } = splitCaptureText(message.content);
  const hasAttachments = message.attachments.size > 0;
  if (!text) {
    if (hasAttachments) {
      await message.reply('⚠️ Chưa hỗ trợ lưu tệp đính kèm. Hãy gửi nội dung dạng chữ.');
    }
    return;
  }

  const { quick, events, settings } = deps.services;
  const today = events.today();
  const parse = text.length <= QUICK_TEXT_MAX ? quick.preview(text) : null;
  let fallbackReason: string | null = null;

  if (
    parse &&
    !forceNote &&
    settings.group('dmCapture').value.autoCreate &&
    shouldAutoCreate(text, parse, today)
  ) {
    try {
      const result = quick.create({ text }, 'discord', { remindDateOnly: true });
      const lines = [formatQuickResult(result, today)];
      if (hasAttachments) lines.push('⚠️ Tệp đính kèm chưa được hỗ trợ nên không được lưu.');
      await message.reply({
        content: lines.join('\n'),
        components: buildButtonRows([quickUndoAction(result), quickKeepAsNoteAction(result)]),
      });
      return;
    } catch (err) {
      // Câu có thời gian nhưng không tạo được (VD giờ kết thúc trước giờ bắt đầu): lưu ghi chú.
      if (!(err instanceof AppError) || err.status !== 400) throw err;
      fallbackReason = err.message;
    }
  }

  const note = deps.services.notes.quickCapture(text, 'discord');
  const actions: NotifyAction[] = [
    { id: `note:del:${note.id}`, label: 'Hoàn tác' },
    { id: `note:task:${note.id}`, label: '✅ Thành việc cần làm', style: 'success' },
  ];
  const label = parse && !fallbackReason ? quickSuggestionLabel(parse, today) : null;
  if (label) actions.push({ id: `quick:note:${note.id}`, label, style: 'primary' });
  const lines = [formatCaptureReply(note, hasAttachments)];
  if (fallbackReason) lines.push(`⚠️ Chưa tạo được lịch / việc: ${fallbackReason}`);
  await message.reply({ content: lines.join('\n'), components: buildButtonRows(actions) });
}
