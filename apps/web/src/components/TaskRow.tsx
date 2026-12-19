import { describeRecurrence, formatDueLabel, taskBucket, type TaskDto } from '@mc/shared';
import { useUpdateTask } from '../hooks/useTasks';

/** Một dòng việc: ô tròn đánh dấu xong + tên + hạn / nhắc / ưu tiên. Bấm vào tên để mở. */
export function TaskRow(props: { task: TaskDto; nowWall: string; onOpen: () => void }) {
  const { task, nowWall } = props;
  const today = nowWall.slice(0, 10);
  const update = useUpdateTask();
  const bucket = taskBucket(task, nowWall);
  const pending = update.isPending;
  const done = pending ? !task.done : task.done;

  return (
    <li className="flex items-start gap-3 rounded-lg px-2 py-1.5 transition-colors hover:bg-white/5">
      <button
        type="button"
        role="checkbox"
        aria-checked={done}
        aria-label={done ? `Mở lại: ${task.title}` : `Đánh dấu xong: ${task.title}`}
        title={done ? 'Mở lại' : 'Đánh dấu xong'}
        disabled={pending}
        onClick={() => update.mutate({ id: task.id, input: { done: !task.done } })}
        className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border text-xs transition-colors ${
          done
            ? 'border-emerald-400 bg-emerald-400/20 text-emerald-300'
            : task.priority === 'high'
              ? 'border-red-400 hover:bg-red-400/10'
              : 'border-slate-500 hover:border-accent'
        }`}
      >
        {done && '✓'}
      </button>
      <button type="button" onClick={props.onOpen} className="min-w-0 flex-1 text-left">
        <span
          className={`block truncate text-sm ${done ? 'text-slate-500 line-through' : 'text-slate-100'}`}
        >
          {task.title}
        </span>
        <span className="flex flex-wrap gap-x-3 text-xs text-slate-400">
          {task.priority === 'high' && !task.done && (
            <span className="text-red-300">● Ưu tiên cao</span>
          )}
          {task.priority === 'low' && !task.done && <span>Ưu tiên thấp</span>}
          {task.due && (
            <span
              className={
                bucket === 'overdue' ? 'text-red-300' : bucket === 'today' ? 'text-accent' : ''
              }
            >
              🗓️ {bucket === 'overdue' && 'Quá hạn · '}
              {formatDueLabel(task.due, today)}
            </span>
          )}
          {task.recurrence && task.due && (
            <span title={describeRecurrence(task.recurrence, task.due.slice(0, 10))}>🔁</span>
          )}
          {task.remindAt && !task.reminded && !task.done && (
            <span title="Nhắc qua Discord">🔔 {formatDueLabel(task.remindAt, today)}</span>
          )}
          {task.description && <span title="Có ghi chú">📝</span>}
        </span>
      </button>
    </li>
  );
}
