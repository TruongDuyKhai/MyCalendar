import { APP_NAME } from '@mc/shared';
import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { Button } from '../components/ui';
import { useLogin, useMe } from '../hooks/useAuth';

export function LoginPage() {
  const me = useMe();
  const login = useLogin();
  const navigate = useNavigate();
  const location = useLocation();
  const [password, setPassword] = useState('');

  const from = (location.state as { from?: string } | null)?.from ?? '/';
  if (me.isSuccess) return <Navigate to={from} replace />;

  return (
    <div className="grid min-h-dvh place-items-center px-4">
      <form
        className="w-full max-w-sm space-y-5 rounded-2xl border border-line bg-panel p-8 shadow-2xl shadow-black/40"
        onSubmit={(e) => {
          e.preventDefault();
          login.mutate({ password }, { onSuccess: () => navigate(from, { replace: true }) });
        }}
      >
        <div className="flex flex-col items-center gap-3 text-center">
          <img src="/favicon.svg" alt="" className="size-12" />
          <h1 className="text-xl font-bold text-white">{APP_NAME}</h1>
          <p className="text-sm text-slate-400">Lịch & ghi chú cá nhân</p>
        </div>

        <label className="block space-y-2">
          <span className="text-sm text-slate-300">Mật khẩu</span>
          <input
            type="password"
            autoFocus
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded-lg border border-line bg-ink px-3 py-2.5 text-white outline-none focus:border-accent focus:ring-2 focus:ring-accent/30"
          />
        </label>

        {login.isError && (
          <p role="alert" className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-300">
            {login.error.message}
          </p>
        )}

        <Button
          type="submit"
          className="w-full"
          disabled={login.isPending || password.length === 0}
        >
          {login.isPending ? 'Đang đăng nhập…' : 'Đăng nhập'}
        </Button>
      </form>
    </div>
  );
}
