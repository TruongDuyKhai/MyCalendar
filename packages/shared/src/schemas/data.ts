import { z } from 'zod';

/*
 * Dữ liệu: sao lưu / khôi phục database và lịch ICS (xuất, đăng ký, nhập).
 */

// ── Sao lưu ──────────────────────────────────────────────────────────────
//
// Cùng cơ chế với template-discord-bot (BACKUP.md): mỗi BACKUP_INTERVAL_HOURS giờ, một tin nhắn vào
// kênh Discord qua WEBHOOK_BACKUP gồm `env.txt` + các mảnh gzip của database:
//   20261218-0630__b7f3a1c9__env.txt
//   20261218-0630__b7f3a1c9__000-of-001.gz
// Khôi phục: đặt các file đó vào thư mục `restore/` rồi khởi động lại server.

/** Một lượt sao lưu (lượt gần nhất, hoặc kết quả "Sao lưu ngay"). */
export interface BackupRunDto {
  /** ISO 8601 UTC */
  at: string;
  trigger: 'auto' | 'manual';
  ok: boolean;
  /** Lý do khi ok = false */
  error: string | null;
  /** '<ts>__<hash8>' của bản đã gửi */
  key: string | null;
  /** Database chưa nén / sau khi nén (byte) */
  rawSize: number;
  gzSize: number;
  pieces: number;
  /** Có kèm env.txt */
  env: boolean;
  /** Link tin nhắn trên Discord (null khi không biết server của kênh) */
  messageUrl: string | null;
}

/** Một bản đã gửi lên Discord (lưu ở data/backup-index.json, ngoài database). */
export interface BackupEntryDto {
  key: string;
  hash8: string;
  /** ISO 8601 UTC */
  at: string;
  rawSize: number;
  gzSize: number;
  pieces: number;
  env: boolean;
  messageId: string;
  messageUrl: string | null;
}

/** Các file đang nằm trong restore/ (sẽ thay dữ liệu ở lần khởi động sau). */
export interface PendingRestoreDto {
  files: { name: string; size: number }[];
  /** Bản sẽ được dùng (mới nhất trong thư mục) */
  key: string | null;
  /** Có kèm env.txt (sẽ thay cả .env) */
  env: boolean;
  /** Lý do sẽ KHÔNG khôi phục được (thiếu mảnh…), null nếu đủ */
  problem: string | null;
}

/** Kết quả khôi phục lúc server khởi động (chỉ có khi restore/ có file). */
export interface RestoreResultDto {
  status: 'restored' | 'skipped' | 'error';
  /** ISO 8601 UTC */
  at: string;
  key: string | null;
  env: boolean;
  message: string;
  /** Tên các file cũ đã được cất lại (*.bak-<ts>) */
  bakFiles: string[];
}

/** GET /api/backups */
export interface BackupStatusDto {
  /** Đã đặt WEBHOOK_BACKUP */
  configured: boolean;
  intervalHours: number;
  running: boolean;
  /** ISO 8601 UTC */
  nextRunAt: string | null;
  lastRun: BackupRunDto | null;
  /** Mới nhất trước */
  recent: BackupEntryDto[];
  pending: PendingRestoreDto | null;
  lastRestore: RestoreResultDto | null;
  /** true khi server tự khởi động lại được (đang chạy dưới pm2) */
  canRestart: boolean;
  /** Kích thước database đang dùng (byte, gồm cả file WAL) */
  databaseSize: number;
}

/** POST /api/backups/stage: tải các file của một tin nhắn backup về restore/. */
export const backupStageSchema = z.object({
  /** Link tin nhắn (Copy Message Link) hoặc ID tin nhắn */
  source: z.string().trim().min(1, 'Dán link tin nhắn backup').max(300, 'Link quá dài'),
  /** Khôi phục cả .env từ env.txt (mặc định không: giữ cấu hình của máy này) */
  includeEnv: z.boolean().default(false),
});
export type BackupStageInput = z.input<typeof backupStageSchema>;

export interface BackupStageResult {
  key: string;
  /** Database chưa nén (byte) */
  dbSize: number;
  pieces: number;
  env: boolean;
  /** Các file đã đặt vào restore/ */
  files: string[];
}

// ── ICS ──────────────────────────────────────────────────────────────────

/** GET /api/ics/feed: link đăng ký lịch (chỉ đọc) cho Google Calendar / điện thoại. */
export interface IcsFeedDto {
  enabled: boolean;
  /** Đường dẫn bí mật, ví dụ '/ics/<token>.ics' (web ghép với origin đang mở) */
  path: string | null;
}

export const ICS_MAX_BYTES = 5 * 1024 * 1024;

/** POST /api/ics/import */
export const icsImportSchema = z.object({
  /** Nội dung file .ics */
  content: z
    .string()
    .min(1, 'File trống')
    .max(ICS_MAX_BYTES, `File quá lớn (tối đa ${ICS_MAX_BYTES / 1024 / 1024} MB)`),
  /** Bỏ qua sự kiện đã kết thúc (sự kiện lặp: đã hết lần diễn ra) */
  skipPast: z.boolean().default(true),
  /** Sự kiện không có nhắc trong file: dùng mốc nhắc mặc định (true) hay không nhắc (false) */
  defaultReminders: z.boolean().default(false),
  /** true: chỉ phân tích, không tạo gì (xem trước) */
  dryRun: z.boolean().default(false),
});
export type IcsImportInput = z.input<typeof icsImportSchema>;

/**
 * new: sẽ tạo / đã tạo · exists: đã nhập trước đó (trùng UID) · past: đã qua ·
 * cancelled: bị huỷ trong file · invalid: dữ liệu không dùng được
 */
export const ICS_IMPORT_STATUSES = ['new', 'exists', 'past', 'cancelled', 'invalid'] as const;
export type IcsImportStatus = (typeof ICS_IMPORT_STATUSES)[number];
export const ICS_IMPORT_STATUS_LABELS: Record<IcsImportStatus, string> = {
  new: 'Mới',
  exists: 'Đã có',
  past: 'Đã qua',
  cancelled: 'Đã huỷ',
  invalid: 'Lỗi',
};

export interface IcsImportItem {
  title: string;
  allDay: boolean;
  /** Giờ địa phương như EventDto.start ('' nếu không đọc được) */
  start: string;
  recurring: boolean;
  status: IcsImportStatus;
  /** Ghi chú: lý do lỗi, quy tắc lặp bị rút gọn… */
  note: string | null;
}

export interface IcsImportResult {
  dryRun: boolean;
  /** Số VEVENT đọc được (gồm cả lần sửa riêng của sự kiện lặp) */
  total: number;
  counts: Record<IcsImportStatus, number>;
  /** Số sự kiện đã tạo (0 khi dryRun) */
  created: number;
  /** Danh sách chi tiết (tối đa ICS_IMPORT_ITEMS_MAX dòng, ưu tiên dòng "Mới" và "Lỗi") */
  items: IcsImportItem[];
  warnings: string[];
}
export const ICS_IMPORT_ITEMS_MAX = 300;
/** Số sự kiện tạo tối đa trong một lần nhập. */
export const ICS_IMPORT_CREATE_MAX = 3000;
