import {
  formatDueLabel,
  TASK_DESCRIPTION_MAX,
  TASK_PRIORITIES,
  TASK_PRIORITY_LABELS,
  TASK_TITLE_MAX,
  type TaskDto,
  type TaskInput,
} from '@mc/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useAppTimezone } from '../hooks/useSystemStatus';
import { refreshTaskQueries, useDeleteTask, useUpdateTask } from '../hooks/useTasks';
import { api, describeError } from '../lib/api';
import { formatDateTime } from '../lib/format';
import {
  draftFromTask,
  draftToChanges,
  draftToCreateInput,
  duePresets,
  emptyTaskDraft,
  remindPresets,
  type TaskDraft,
} from '../lib/taskDraft';
import { nowWall } from '../lib/wallTime';
import { RecurrenceEditor } from './RecurrenceEditor';
import { Button, ErrorBanner, Field, inputClass, Modal } from './ui';

export interface TaskDialogProps {
  /** Có = sửa việc này; không = tạo việc mới */
  task?: TaskDto;
  /** Giá trị điền sẵn khi tạo mới */
  initial?: Partial<TaskDraft>;
  heading?: string;
  /** Dòng giải thích ở đầu form */
  notice?: string;
  /** Cách tạo việc khác mặc định (ví dụ chuyển từ ghi chú) */
  create?: (input: TaskInput) => Promise<TaskDto>;
  onSaved?: (task: TaskDto) => void;
  onClose: () => void;
}

const chipClass = (active: boolean) =>
  `rounded-full border px-2.5 py-1 text-xs transition-colors ${
    active
      ? 'border-accent bg-accent/15 text-accent'
      : 'border-line text-slate-300 hover:bg-white/5'
  }`;

export function TaskDialog(props: TaskDialogProps) {
  const { task, onClose } = props;
  const tz = useAppTimezone();
  const now = nowWall(tz).slice(0, 16);
  const today = now.slice(0, 10);
  const qc = useQueryClient();

  const [draft, setDraft] = useState<TaskDraft>(() =>
    task ? draftFromTask(task) : emptyTaskDraft(props.initial),
  );
  const [error, setError] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: props.create ?? api.tasks.create,
    onSuccess: (saved) => refreshTaskQueries(qc, saved),
  });
  const update = useUpdateTask();
  const remove = useDeleteTask();
  const busy = create.isPending || update.isPending || remove.isPending;

  const set = <K extends keyof TaskDraft>(key: K, value: TaskDraft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));
  const setDue = (date: string, time: string) =>
    setDraft((d) => ({ ...d, dueDate: date, dueTime: time }));
  const setRemind = (wall: string) =>
    setDraft((d) => ({ ...d, remindDate: wall.slice(0, 10), remindTime: wall.slice(11, 16) }));

  const onError = (err: Error) => setError(describeError(err));
  const onSaved = (saved: TaskDto) => {
    props.onSaved?.(saved);
    onClose();
  };

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const input = task ? draftToChanges(draft, task) : draftToCreateInput(draft);
    if (typeof input === 'string') {
      setError(input);
      return;
    }
    setError(null);
    if (!task) create.mutate(input, { onSuccess: onSaved, onError });
    else if (Object.keys(input).length === 0) onClose();
    else update.mutate({ id: task.id, input }, { onSuccess: onSaved, onError });
  }

  function onDelete() {
    if (!task || !window.confirm(`Xoá việc "${task.title}"? Không thể hoàn tác.`)) return;
    remove.mutate(task.id, { onSuccess: () => onClose(), onError });
  }

  function toggleDone() {
    if (!task) return;
    update.mutate({ id: task.id, input: { done: !task.done } }, { onSuccess: onSaved, onError });
  }

  const remindAt =
    draft.remindDate && draft.remindTime ? `${draft.remindDate}T${draft.remindTime}` : '';
  const remindUnchanged = task !== undefined && remindAt === (task.remindAt ?? '');
  let remindHint: string | null = null;
  if (remindAt && remindUnchanged && task?.reminded) remindHint = 'Đã nhắc (hoặc giờ nhắc đã qua).';
  else if (remindAt && !remindUnchanged && remindAt <= now) {
    remindHint = 'Giờ này đã qua nên sẽ không nhắc.';
  }
  const presets = remindPresets(draft);

  return (
    <Modal title={props.heading ?? (task ? 'Sửa việc' : 'Việc mới')} onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-4">
        {props.notice && <p className="text-sm text-slate-400">{props.notice}</p>}
        <Field label="Tên việc">
          <input
            className={inputClass}
            value={draft.title}
            onChange={(e) => set('title', e.target.value)}
            maxLength={TASK_TITLE_MAX}
            placeholder="Ví dụ: Nộp báo cáo"
            autoFocus
          />
        </Field>

        <div className="space-y-1.5">
          <span className="text-xs font-medium text-slate-400">Ưu tiên</span>
          <div className="flex gap-2" role="group" aria-label="Ưu tiên">
            {TASK_PRIORITIES.map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={draft.priority === p}
                onClick={() => set('priority', p)}
                className={chipClass(draft.priority === p)}
              >
                {p === 'high' ? '● ' : ''}
                {TASK_PRIORITY_LABELS[p]}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <span className="text-xs font-medium text-slate-400">Hạn</span>
          <div className="grid grid-cols-2 gap-3">
            <input
              type="date"
              aria-label="Ngày hạn"
              className={inputClass}
              value={draft.dueDate}
              onChange={(e) => setDue(e.target.value, e.target.value ? draft.dueTime : '')}
            />
            <input
              type="time"
              aria-label="Giờ hạn (bỏ trống = trong ngày)"
              className={inputClass}
              value={draft.dueTime}
              disabled={!draft.dueDate}
              onChange={(e) => set('dueTime', e.target.value)}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            {duePresets(today).map((p) => (
              <button
                key={p.label}
                type="button"
                className={chipClass(draft.dueDate === p.value)}
                onClick={() => setDue(p.value, draft.dueTime)}
              >
                {p.label}
              </button>
            ))}
            <button
              type="button"
              className={chipClass(!draft.dueDate)}
              onClick={() => setDue('', '')}
            >
              Không hạn
            </button>
          </div>
        </div>

        <RecurrenceEditor
          value={draft.recurrence}
          startDate={draft.dueDate}
          onChange={(recurrence) => set('recurrence', recurrence)}
          disabled={!draft.dueDate}
          disabledHint="Chọn hạn để đặt lặp lại. Xong việc thì tự tạo việc mới ở hạn kế tiếp."
        />

        <div className="space-y-2">
          <span className="text-xs font-medium text-slate-400">Nhắc qua Discord</span>
          <div className="grid grid-cols-2 gap-3">
            <input
              type="date"
              aria-label="Ngày nhắc"
              className={inputClass}
              value={draft.remindDate}
              onChange={(e) => set('remindDate', e.target.value)}
            />
            <input
              type="time"
              aria-label="Giờ nhắc"
              className={inputClass}
              value={draft.remindTime}
              onChange={(e) => set('remindTime', e.target.value)}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            {presets.map((p) => (
              <button
                key={p.label}
                type="button"
                className={chipClass(remindAt === p.value)}
                onClick={() => setRemind(p.value)}
              >
                {p.label}
              </button>
            ))}
            <button
              type="button"
              className={chipClass(!remindAt)}
              onClick={() => setDraft((d) => ({ ...d, remindDate: '', remindTime: '' }))}
            >
              Không nhắc
            </button>
          </div>
          {remindHint && <p className="text-xs text-amber-300">{remindHint}</p>}
          {remindAt && !remindHint && (
            <p className="text-xs text-slate-500">Sẽ nhắc lúc {formatDueLabel(remindAt, today)}.</p>
          )}
        </div>

        <Field label="Ghi chú">
          <textarea
            className={`${inputClass} min-h-24`}
            value={draft.description}
            onChange={(e) => set('description', e.target.value)}
            maxLength={TASK_DESCRIPTION_MAX}
            placeholder="Chi tiết, đường link…"
          />
        </Field>

        {task && (
          <p className="text-xs text-slate-500">
            Tạo {formatDateTime(task.createdAt, tz)}
            {task.source === 'discord' && ' từ Discord'}
            {task.completedAt && ` · Xong ${formatDateTime(task.completedAt, tz)}`}
          </p>
        )}

        {error && <ErrorBanner onClose={() => setError(null)}>{error}</ErrorBanner>}

        <footer className="flex flex-wrap items-center gap-2 pt-1">
          {task && (
            <>
              <Button type="button" variant="danger" disabled={busy} onClick={onDelete}>
                Xoá
              </Button>
              <Button type="button" variant="secondary" disabled={busy} onClick={toggleDone}>
                {task.done ? '↺ Mở lại' : '✓ Đánh dấu xong'}
              </Button>
            </>
          )}
          <div className="ml-auto flex gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Huỷ
            </Button>
            <Button type="submit" disabled={busy}>
              {task ? 'Lưu' : 'Thêm việc'}
            </Button>
          </div>
        </footer>
      </form>
    </Modal>
  );
}
