import type { Logger } from '../lib/logger';

/** Nút bấm kèm thông báo (Discord hiển thị thành button; kênh khác có thể bỏ qua). */
export interface NotifyAction {
  /** Định danh gửi lại khi bấm, dạng "prefix:tham-so:…" (tối đa 100 ký tự) */
  id: string;
  label: string;
  style?: 'primary' | 'secondary' | 'success' | 'danger';
}

export interface NotifyMessage {
  /** Nội dung (markdown kiểu Discord) */
  text: string;
  actions?: NotifyAction[];
}

/**
 * Cổng duy nhất để gửi thông báo cho chủ sở hữu.
 * Service/job chỉ gọi `ctx.notifier`, không gọi Discord trực tiếp.
 */
export interface Notifier {
  readonly name: string;
  /** false khi kênh chưa sẵn sàng (ví dụ bot đang kết nối): bên gọi nên đợi lượt sau */
  isReady(): boolean;
  sendToOwner(message: NotifyMessage): Promise<void>;
}

/** Dùng khi bot Discord tắt: ghi thông báo ra log. */
export function createConsoleNotifier(logger: Logger): Notifier {
  return {
    name: 'console',
    isReady: () => true,
    async sendToOwner(message) {
      logger.info(
        { actions: message.actions?.map((a) => a.label) },
        `[notifier:console] Thông báo cho chủ sở hữu:\n${message.text}`,
      );
    },
  };
}
