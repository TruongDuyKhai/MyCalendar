import { MessageFlags, type BaseInteraction } from 'discord.js';

// Các hàm định dạng thuần nằm ở modules/events/event-message.ts (bản tin cũng dùng).
export {
  formatDayHeading,
  formatDays,
  formatEventLine,
  formatEventSummary,
} from '../modules/events/event-message';

/** Trong server thì trả lời ẩn (riêng tư); trong DM thì trả lời thường để còn lưu lại. */
export function privateFlags(interaction: BaseInteraction) {
  return interaction.inGuild() ? MessageFlags.Ephemeral : undefined;
}
