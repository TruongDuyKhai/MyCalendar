import { ErrorCode, type ValidationIssue } from '@mc/shared';

export type AppErrorStatus = 400 | 401 | 403 | 404 | 409 | 422 | 429 | 500 | 503;

/**
 * Lỗi nghiệp vụ có chủ đích. Ném từ service; lớp HTTP chuyển thành JSON,
 * lớp Discord chuyển thành tin nhắn ẩn.
 */
export class AppError extends Error {
  readonly status: AppErrorStatus;
  readonly code: ErrorCode;
  readonly details: unknown;

  constructor(status: AppErrorStatus, code: ErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (message: string, details?: unknown) =>
  new AppError(400, ErrorCode.BadRequest, message, details);

export const validationError = (issues: ValidationIssue[]) =>
  new AppError(400, ErrorCode.ValidationError, 'Dữ liệu không hợp lệ', issues);

export const unauthorized = (message = 'Chưa đăng nhập hoặc phiên đã hết hạn') =>
  new AppError(401, ErrorCode.Unauthorized, message);

export const forbidden = (message = 'Không có quyền') =>
  new AppError(403, ErrorCode.Forbidden, message);

export const notFound = (message = 'Không tìm thấy') =>
  new AppError(404, ErrorCode.NotFound, message);

export const conflict = (message: string) => new AppError(409, ErrorCode.Conflict, message);

export const tooManyRequests = (message: string) =>
  new AppError(429, ErrorCode.TooManyRequests, message);

export const notConfigured = (message: string) =>
  new AppError(503, ErrorCode.NotConfigured, message);

export const unavailable = (message: string) => new AppError(503, ErrorCode.Unavailable, message);

/** Chuyển lỗi zod thành AppError VALIDATION_ERROR (dùng chung cho HTTP, Discord, service). */
export function fromZodError(error: { issues: { path: PropertyKey[]; message: string }[] }) {
  return validationError(
    error.issues.map((i) => ({ path: i.path.map(String).join('.'), message: i.message })),
  );
}
