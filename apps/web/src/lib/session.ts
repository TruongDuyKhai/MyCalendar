import type { MeResponse } from '@mc/shared';
import { ApiError, isUnauthorized } from './api';

/** Mã lỗi khi mật khẩu đúng nhưng trình duyệt không lưu cookie phiên. */
export const SESSION_NOT_SAVED = 'SESSION_NOT_SAVED';

/** localhost / 127.x / [::1] / *.localhost: trình duyệt nhận cookie Secure dù chạy http. */
const isLocalHost = (hostname: string) =>
  hostname === 'localhost' ||
  hostname.endsWith('.localhost') ||
  hostname === '[::1]' ||
  /^127\./.test(hostname);

/** Lý do thường gặp nhất để giải thích cho người dùng. */
export function sessionNotSavedMessage(location: { protocol: string; hostname: string }): string {
  if (location.protocol === 'http:' && !isLocalHost(location.hostname)) {
    return (
      'Mật khẩu đúng nhưng trình duyệt không lưu phiên đăng nhập: trang đang mở bằng http:// ' +
      'trong khi server đặt COOKIE_SECURE=true (cookie chỉ gửi qua HTTPS). ' +
      'Hãy mở trang bằng https://, hoặc đặt COOKIE_SECURE=false trong .env rồi khởi động lại server.'
    );
  }
  return (
    'Mật khẩu đúng nhưng trình duyệt không lưu phiên đăng nhập. ' +
    'Kiểm tra trình duyệt có đang chặn cookie của trang này không.'
  );
}

/**
 * Gọi ngay sau khi đăng nhập thành công: hỏi lại server bằng cookie vừa nhận.
 * Nếu trình duyệt đã bỏ cookie (vd. cookie Secure trên http://), báo lỗi rõ ràng
 * thay vì chuyển trang rồi bị đẩy về /login mà không có thông báo gì.
 */
export async function confirmSession(
  fetchMe: () => Promise<MeResponse>,
  location: { protocol: string; hostname: string },
): Promise<MeResponse> {
  try {
    return await fetchMe();
  } catch (err) {
    if (!isUnauthorized(err)) throw err;
    throw new ApiError(401, SESSION_NOT_SAVED, sessionNotSavedMessage(location));
  }
}
