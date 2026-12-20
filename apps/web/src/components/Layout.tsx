import { APP_NAME, taskBucket } from '@mc/shared';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { useLogout } from '../hooks/useAuth';
import { useNotesSummary } from '../hooks/useNotes';
import { useNowWall } from '../hooks/useNowWall';
import { useAppTimezone } from '../hooks/useSystemStatus';
import { useOpenTasks } from '../hooks/useTasks';
import { QuickInput } from './QuickInput';
import { Button } from './ui';

const NAV_ITEMS = [
  { to: '/', label: 'Tổng quan', icon: '🏠', end: true },
  { to: '/calendar', label: 'Lịch', icon: '📅', end: false },
  { to: '/tasks', label: 'Việc cần làm', icon: '✅', end: false },
  { to: '/habits', label: 'Thói quen', icon: '🔁', end: false },
  { to: '/notes', label: 'Ghi chú', icon: '📝', end: false },
  { to: '/data', label: 'Dữ liệu', icon: '💾', end: false },
  { to: '/settings', label: 'Cài đặt', icon: '⚙️', end: false },
] as const;

export function Layout() {
  const logout = useLogout();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const inboxCount = useNotesSummary().data?.inbox ?? 0;
  const nowWall = useNowWall(useAppTimezone());
  const openTasks = useOpenTasks().data?.items ?? [];
  const overdue = openTasks.filter((t) => taskBucket(t, nowWall) === 'overdue').length;
  const dueToday = openTasks.filter((t) => taskBucket(t, nowWall) === 'today').length;

  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      <aside className="flex shrink-0 flex-col border-b border-line bg-panel/60 md:w-60 md:border-r md:border-b-0">
        <div className="flex items-center gap-3 px-5 py-4 md:py-6">
          <img src="/favicon.svg" alt="" className="size-8" />
          <span className="text-lg font-bold tracking-tight text-white">{APP_NAME}</span>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-1 md:flex-col md:pb-0">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2 text-sm whitespace-nowrap transition-colors ${
                  isActive
                    ? 'bg-accent/15 font-semibold text-accent'
                    : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`
              }
            >
              <span aria-hidden>{item.icon}</span>
              {item.label}
              {item.to === '/tasks' && overdue + dueToday > 0 && (
                <span
                  title={`${overdue} việc quá hạn, ${dueToday} việc hạn hôm nay`}
                  className={`ml-auto rounded-full px-2 text-xs font-semibold ${
                    overdue ? 'bg-red-500/20 text-red-300' : 'bg-accent/20 text-accent'
                  }`}
                >
                  {overdue + dueToday}
                </span>
              )}
              {item.to === '/notes' && inboxCount > 0 && (
                <span
                  title={`${inboxCount} ghi chú trong Hộp thư`}
                  className="ml-auto rounded-full bg-sky-500/20 px-2 text-xs font-semibold text-sky-300"
                >
                  {inboxCount}
                </span>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="px-3 pb-3 md:p-3">
          <Button
            variant="ghost"
            className="w-full justify-start"
            disabled={logout.isPending}
            onClick={() =>
              logout.mutate(undefined, { onSettled: () => navigate('/login', { replace: true }) })
            }
          >
            ↩ Đăng xuất
          </Button>
        </div>
      </aside>
      <main className="flex-1 px-4 py-6 md:px-10 md:py-10">
        <div className="mx-auto max-w-6xl">
          <QuickInput defaultKind={pathname.startsWith('/tasks') ? 'task' : 'auto'} />
          <Outlet />
        </div>
      </main>
    </div>
  );
}
