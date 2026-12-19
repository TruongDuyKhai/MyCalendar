import { taskBucket, type TaskBucket, type TaskDto } from '@mc/shared';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { TaskDialog } from '../components/TaskDialog';
import { TaskRow } from '../components/TaskRow';
import { Button, Card, ErrorBanner } from '../components/ui';
import { useNowWall } from '../hooks/useNowWall';
import { useAppTimezone } from '../hooks/useSystemStatus';
import { useDoneTasks, useOpenTasks, useTask } from '../hooks/useTasks';
import { describeError } from '../lib/api';

const SECTIONS: { key: Exclude<TaskBucket, 'done'>; title: string; tone: string }[] = [
  { key: 'overdue', title: '⚠️ Quá hạn', tone: 'text-red-300' },
  { key: 'today', title: '📌 Hôm nay', tone: 'text-accent' },
  { key: 'upcoming', title: '📅 Sắp tới', tone: 'text-slate-300' },
  { key: 'someday', title: '🗂️ Chưa có hạn', tone: 'text-slate-300' },
];

export function TasksPage() {
  const tz = useAppTimezone();
  const nowWall = useNowWall(tz);
  const [params, setParams] = useSearchParams();
  const open = useOpenTasks();
  const [showDone, setShowDone] = useState(false);
  const done = useDoneTasks(showDone);
  const selected = params.get('id');

  const groups = useMemo(() => {
    const map: Record<TaskBucket, TaskDto[]> = {
      overdue: [],
      today: [],
      upcoming: [],
      someday: [],
      done: [],
    };
    for (const t of open.data?.items ?? []) map[taskBucket(t, nowWall)].push(t);
    return map;
  }, [open.data, nowWall]);

  function select(id: number | 'new' | null) {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (id === null) next.delete('id');
        else next.set('id', String(id));
        return next;
      },
      { replace: true },
    );
  }

  const doneItems = done.data?.pages.flatMap((p) => p.items) ?? [];
  const doneTotal = done.data?.pages[0]?.total ?? 0;
  const counts = open.data
    ? `${open.data.total} việc chưa xong${groups.overdue.length ? ` · ${groups.overdue.length} quá hạn` : ''}`
    : '';

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Việc cần làm</h1>
          <p className="text-sm text-slate-400">{counts}</p>
        </div>
        <Button onClick={() => select('new')}>+ Việc mới</Button>
      </header>

      {open.isError ? (
        <ErrorBanner>Không tải được: {describeError(open.error)}</ErrorBanner>
      ) : !open.data ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-5 animate-pulse rounded bg-white/5" />
          ))}
        </div>
      ) : open.data.total === 0 ? (
        <Card>
          <p className="text-sm text-slate-400">
            🎉 Không còn việc nào chưa xong. Thêm việc ở ô phía trên, hoặc gõ{' '}
            <code className="text-slate-300">/task add</code> trên Discord.
          </p>
        </Card>
      ) : (
        <div className="space-y-5">
          {SECTIONS.map(
            (s) =>
              groups[s.key].length > 0 && (
                <section key={s.key}>
                  <h2 className={`mb-1 px-2 text-sm font-semibold ${s.tone}`}>
                    {s.title} <span className="text-slate-500">({groups[s.key].length})</span>
                  </h2>
                  <ul>
                    {groups[s.key].map((t) => (
                      <TaskRow key={t.id} task={t} nowWall={nowWall} onOpen={() => select(t.id)} />
                    ))}
                  </ul>
                </section>
              ),
          )}
        </div>
      )}

      <section>
        <button
          type="button"
          onClick={() => setShowDone((v) => !v)}
          aria-expanded={showDone}
          className="px-2 text-sm font-semibold text-slate-400 hover:text-white"
        >
          {showDone ? '▾' : '▸'} ✅ Đã xong{showDone && done.data ? ` (${doneTotal})` : ''}
        </button>
        {showDone && (
          <div className="mt-1">
            {done.isError ? (
              <p className="px-2 text-sm text-red-300">
                Không tải được: {describeError(done.error)}
              </p>
            ) : !done.data ? (
              <p className="px-2 text-sm text-slate-500">Đang tải…</p>
            ) : doneItems.length === 0 ? (
              <p className="px-2 text-sm text-slate-500">Chưa có việc nào xong.</p>
            ) : (
              <ul>
                {doneItems.map((t) => (
                  <TaskRow key={t.id} task={t} nowWall={nowWall} onOpen={() => select(t.id)} />
                ))}
              </ul>
            )}
            {done.hasNextPage && (
              <Button
                variant="ghost"
                className="mt-1"
                disabled={done.isFetchingNextPage}
                onClick={() => void done.fetchNextPage()}
              >
                Tải thêm
              </Button>
            )}
          </div>
        )}
      </section>

      {selected && (
        <SelectedTask
          key={selected}
          selected={selected}
          known={[...(open.data?.items ?? []), ...doneItems]}
          onClose={() => select(null)}
        />
      )}
    </div>
  );
}

/** Hộp thoại cho ?id=new | ?id=<id> (việc chưa có trong danh sách thì tải riêng). */
function SelectedTask(props: { selected: string; known: TaskDto[]; onClose: () => void }) {
  const id = props.selected === 'new' ? null : Number(props.selected);
  const fromList = id !== null ? props.known.find((t) => t.id === id) : undefined;
  const query = useTask(id ?? 0, id !== null && Number.isInteger(id) && !fromList);
  if (id === null) return <TaskDialog onClose={props.onClose} />;
  const task = fromList ?? query.data;
  if (!task) {
    if (query.isError || !Number.isInteger(id)) {
      return (
        <ErrorBanner onClose={props.onClose}>
          Không mở được việc #{props.selected}:{' '}
          {query.error ? describeError(query.error) : 'ID sai'}
        </ErrorBanner>
      );
    }
    return null;
  }
  return <TaskDialog task={task} onClose={props.onClose} />;
}

/** Thêm nhanh: gõ tên + Enter (hạn tuỳ chọn). Chi tiết hơn thì mở "Việc mới". */
