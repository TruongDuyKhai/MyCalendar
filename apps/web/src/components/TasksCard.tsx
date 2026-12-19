import { taskBucket } from '@mc/shared';
import { Link, useNavigate } from 'react-router';
import { useNowWall } from '../hooks/useNowWall';
import { useAppTimezone } from '../hooks/useSystemStatus';
import { useOpenTasks } from '../hooks/useTasks';
import { describeError } from '../lib/api';
import { TaskRow } from './TaskRow';
import { Card } from './ui';

const MAX_ROWS = 6;

/** Khối Việc cần làm trên trang Tổng quan: số lượng + việc quá hạn / hôm nay (đánh dấu xong được). */
export function TasksCard(props: { className?: string }) {
  const tz = useAppTimezone();
  const nowWall = useNowWall(tz);
  const navigate = useNavigate();
  const open = useOpenTasks();
  const items = open.data?.items ?? [];
  const overdue = items.filter((t) => taskBucket(t, nowWall) === 'overdue');
  const today = items.filter((t) => taskBucket(t, nowWall) === 'today');
  const focus = [...overdue, ...today];

  const stats = [
    {
      label: 'Quá hạn',
      value: overdue.length,
      tone: overdue.length ? 'text-red-300' : 'text-white',
    },
    { label: 'Hôm nay', value: today.length, tone: today.length ? 'text-accent' : 'text-white' },
    { label: 'Chưa xong', value: items.length, tone: 'text-white' },
  ];

  return (
    <Card
      title="Việc cần làm"
      className={props.className}
      action={
        <Link to="/tasks?id=new" className="text-sm font-semibold text-accent hover:underline">
          + Mới
        </Link>
      }
    >
      <div className="grid grid-cols-3 gap-2">
        {stats.map((s) => (
          <Link
            key={s.label}
            to="/tasks"
            className="rounded-xl border border-line px-3 py-2 transition-colors hover:bg-white/5"
          >
            <div className={`text-xl font-bold ${s.tone}`}>{open.data ? s.value : '–'}</div>
            <div className="text-xs text-slate-400">{s.label}</div>
          </Link>
        ))}
      </div>

      {open.isError ? (
        <p className="mt-4 text-sm text-red-300">Không tải được: {describeError(open.error)}</p>
      ) : (
        open.data &&
        (focus.length === 0 ? (
          <p className="mt-4 text-sm text-slate-400">Không có việc nào đến hạn hôm nay 🎉</p>
        ) : (
          <ul className="mt-3 -mx-2">
            {focus.slice(0, MAX_ROWS).map((t) => (
              <TaskRow
                key={t.id}
                task={t}
                nowWall={nowWall}
                onOpen={() => navigate(`/tasks?id=${t.id}`)}
              />
            ))}
            {focus.length > MAX_ROWS && (
              <li className="px-2 pt-1 text-xs">
                <Link to="/tasks" className="text-accent hover:underline">
                  Xem thêm {focus.length - MAX_ROWS} việc →
                </Link>
              </li>
            )}
          </ul>
        ))
      )}
    </Card>
  );
}
