import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Thư mục gốc của monorepo (apps/server/src/config → lên 4 cấp). */
export const ROOT_DIR = fileURLToPath(new URL('../../../../', import.meta.url));
export const SERVER_DIR = path.join(ROOT_DIR, 'apps', 'server');
export const MIGRATIONS_DIR = path.join(SERVER_DIR, 'drizzle');
export const WEB_DIST_DIR = path.join(ROOT_DIR, 'apps', 'web', 'dist');
export const ENV_FILE = path.join(ROOT_DIR, '.env');
/** Đặt file của một tin nhắn backup vào đây rồi khởi động lại để khôi phục (xem modules/backup). */
export const RESTORE_DIR = path.join(ROOT_DIR, 'restore');
/** Thư mục tạm khi tạo bản sao lưu (xoá sạch sau mỗi lượt). */
export const BACKUP_TMP_DIR = path.join(ROOT_DIR, 'backup-tmp');
