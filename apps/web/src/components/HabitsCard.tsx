import { habitLabel } from '@mc/shared';
import { Link } from 'react-router';
import { useHabits, useSetHabitDone } from '../hooks/useHabits';
import { describeError } from '../lib/api';
import { Card } from './ui';

/** Thẻ "Thói quen hôm nay" trên Tổng quan. Ẩn khi chưa có thói quen nào. */
export function HabitsCard(props: { className?: string }) {
  const query = useHabits();
  const setDone = useSetHabitDone();
  const data = query.data;
  const active = data?.items.filter((h) => !h.archived) ?? [];
  if (data && active.length === 0) return null;

  const today = active.filter((h) => h.dueToday || h.doneToday);
  const done = today.filter((h) => h.doneToday).length;

  return (
    <Card
      title={data ? `Thói quen · ${done}/${today.length}` : 'Thói quen'}
      className={props.className}
      action={
        <Link to="/habits" className="text-xs font-medium text-accent hover:underline">
          Xem tất cả →
        </Link>
      }
    >
      {query.isError ? (
        <p className="text-sm text-red-300">Không tải được: {describeError(query.error)}</p>
      ) : !data ? (
        <div className="space-y-3">
          {[0, 1].map((i) => (
            <div key={i} className="h-4 animate-pulse rounded bg-white/5" />
          ))}
        </div>
      ) : today.length === 0 ? (
        <p className="text-sm text-slate-400">Hôm nay nghỉ, không có thói quen nào theo lịch 🎉</p>
      ) : (
        <ul className="space-y-1.5">
          {today.map((h) => (
            <li key={h.id}>
              <button
                type="button"
                disabled={setDone.isPending}
                onClick={() => setDone.mutate({ id: h.id, date: data.today, done: !h.doneToday })}
                className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left text-sm transition-colors hover:bg-white/5 disabled:opacity-60"
              >
                <span
                  aria-hidden
                  className={`grid size-5 shrink-0 place-items-center rounded-md border text-xs ${h.doneToday ? 'border-emerald-400 bg-emerald-400 text-ink' : 'border-line'}`}
                >
                  {h.doneToday ? '✓' : ''}
                </span>
                <span
                  className={`min-w-0 flex-1 truncate ${h.doneToday ? 'text-slate-400 line-through' : 'text-slate-100'}`}
                >
                  {habitLabel(h)}
                </span>
                {h.streak > 0 && (
                  <span className="shrink-0 text-xs text-slate-400">🔥 {h.streak}</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
      {setDone.isError && (
        <p className="mt-2 text-xs text-red-300">{describeError(setDone.error)}</p>
      )}
    </Card>
  );
}
