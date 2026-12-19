import { QUICK_TEXT_MAX } from '@mc/shared';
import type { Message } from 'discord.js';
import type { NotifyAction } from '../notifier/notifier';
import { buildButtonRows } from './buttons';
import { formatCaptureReply } from './note-format';
import { quickSuggestionLabel } from './quick-format';
import type { BotDeps } from './types';

/**
 * Tin nhắn DM của chủ sở hữu → ghi chú trong Hộp thư (#tag trong tin thành tag). Nếu câu có thời gian
 * ("mai 9h họp nhóm") thì thêm nút ⏰ để biến ghi chú thành lịch / việc.
 * Lỗi được ném ra để bot.ts trả lời chung một kiểu.
 */
export async function captureDirectMessage(message: Message, deps: BotDeps): Promise<void> {
  const text = message.content.trim();
  const hasAttachments = message.attachments.size > 0;
  if (!text) {
    if (hasAttachments) {
      await message.reply('⚠️ Chưa hỗ trợ lưu tệp đính kèm. Hãy gửi nội dung dạng chữ.');
    }
    return;
  }
  const note = deps.services.notes.quickCapture(text, 'discord');
  const actions: NotifyAction[] = [
    { id: `note:del:${note.id}`, label: 'Hoàn tác' },
    { id: `note:task:${note.id}`, label: '✅ Thành việc cần làm', style: 'success' },
  ];
  if (text.length <= QUICK_TEXT_MAX) {
    const label = quickSuggestionLabel(
      deps.services.quick.preview(text),
      deps.services.events.today(),
    );
    if (label) actions.push({ id: `quick:note:${note.id}`, label, style: 'primary' });
  }
  await message.reply({
    content: formatCaptureReply(note, hasAttachments),
    components: buildButtonRows(actions),
  });
}
