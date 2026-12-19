import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { useMe } from '../hooks/useAuth';
import { isUnauthorized } from '../lib/api';
import { Button, FullScreenMessage } from './ui';

/** Chặn truy cập khi chưa đăng nhập; chuyển về /login và nhớ trang đang mở. */
export function ProtectedRoute(props: { children: ReactNode }) {
  const me = useMe();
  const location = useLocation();

  if (me.isPending) return <FullScreenMessage>Đang tải…</FullScreenMessage>;

  if (me.isError) {
    if (isUnauthorized(me.error)) {
      return <Navigate to="/login" replace state={{ from: location.pathname }} />;
    }
    return (
      <FullScreenMessage>
        <div className="space-y-4">
          <p>Không kết nối được server: {me.error.message}</p>
          <Button onClick={() => void me.refetch()}>Thử lại</Button>
        </div>
      </FullScreenMessage>
    );
  }

  return props.children;
}
