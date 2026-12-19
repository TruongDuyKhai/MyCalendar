import { Link } from 'react-router';
import { FullScreenMessage } from '../components/ui';

export function NotFoundPage() {
  return (
    <FullScreenMessage>
      <div className="space-y-3">
        <p className="text-5xl font-bold text-white">404</p>
        <p>Không tìm thấy trang.</p>
        <Link to="/" className="text-accent hover:underline">
          ← Về trang chủ
        </Link>
      </div>
    </FullScreenMessage>
  );
}
