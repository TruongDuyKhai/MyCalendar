/** Discord giới hạn nội dung tin nhắn 2000 ký tự. */
export const MESSAGE_LIMIT = 2000;

export function truncateMessage(text: string, limit = MESSAGE_LIMIT): string {
  return text.length <= limit ? text : `${text.slice(0, limit - 1)}…`;
}
