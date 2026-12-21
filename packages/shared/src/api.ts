/**
 * Hợp đồng chung của API.
 * - Thành công: trả JSON dữ liệu trực tiếp.
 * - Lỗi: trả `ApiErrorBody` kèm HTTP status phù hợp.
 */

export const ErrorCode = {
  BadRequest: 'BAD_REQUEST',
  ValidationError: 'VALIDATION_ERROR',
  Unauthorized: 'UNAUTHORIZED',
  Forbidden: 'FORBIDDEN',
  NotFound: 'NOT_FOUND',
  Conflict: 'CONFLICT',
  TooManyRequests: 'TOO_MANY_REQUESTS',
  NotConfigured: 'NOT_CONFIGURED',
  /** Dịch vụ bên ngoài (ví dụ Open-Meteo) không trả lời được */
  Unavailable: 'SERVICE_UNAVAILABLE',
  Internal: 'INTERNAL_ERROR',
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

export interface ApiErrorBody {
  error: {
    code: ErrorCode | (string & {});
    message: string;
    details?: unknown;
  };
}

/** Chi tiết lỗi validate trả về trong `details` khi code = VALIDATION_ERROR. */
export interface ValidationIssue {
  path: string;
  message: string;
}
