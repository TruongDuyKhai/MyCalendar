import { ALL_WEEKDAYS, WEEKDAY_SHORT_VI, type HabitDto } from '@mc/shared';
import { useState, type FormEvent } from 'react';
import { useCreateHabit, useDeleteHabit, useUpdateHabit } from '../hooks/useHabits';
import { describeError } from '../lib/api';
import { Button, ErrorBanner, Field, inputClass, Modal } from './ui';

const PRESETS: { label: string; days: readonly number[] }[] = [
  { label: 'Hằng ngày', days: ALL_WEEKDAYS },
  { label: 'Ngày thường', days: [1, 2, 3, 4, 5] },
  { label: 'Cuối tuần', days: [6, 7] },
];

const sameDays = (a: readonly number[], b: readonly number[]) =>
  a.length === b.length && a.every((d, i) => d === b[i]);

/** Tạo / sửa thói quen. Sửa thì có thêm lưu trữ và xoá. */
export function HabitDialog(props: { habit?: HabitDto; onClose: () => void }) {
  const { habit, onClose } = props;
  const [name, setName] = useState(habit?.name ?? '');
  const [emoji, setEmoji] = useState(habit?.emoji ?? '');
  const [days, setDays] = useState<number[]>(habit ? [...habit.weekdays] : [...ALL_WEEKDAYS]);
  const [error, setError] = useState<string | null>(null);

  const create = useCreateHabit();
  const update = useUpdateHabit();
  const remove = useDeleteHabit();
  const busy = create.isPending || update.isPending || remove.isPending;
  const onError = (err: Error) => setError(describeError(err));

  const toggleDay = (d: number) =>
    setDays((list) =>
      list.includes(d) ? list.filter((x) => x !== d) : [...list, d].sort((a, b) => a - b),
    );

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError('Nhập tên thói quen');
    if (days.length === 0) return setError('Chọn ít nhất một ngày trong tuần');
    setError(null);
    const input = { name: name.trim(), emoji: emoji.trim() || null, weekdays: days };
    if (habit) update.mutate({ id: habit.id, input }, { onSuccess: onClose, onError });
    else create.mutate(input, { onSuccess: onClose, onError });
  }

  function onArchive() {
    if (!habit) return;
    update.mutate(
      { id: habit.id, input: { archived: !habit.archived } },
      { onSuccess: onClose, onError },
    );
  }

  function onDelete() {
    if (!habit) return;
    if (!window.confirm(`Xoá thói quen "${habit.name}" và toàn bộ lịch sử? Không thể hoàn tác.`)) {
      return;
    }
    remove.mutate(habit.id, { onSuccess: onClose, onError });
  }

  return (
    <Modal title={habit ? 'Sửa thói quen' : 'Thói quen mới'} onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-4">
        <div className="flex gap-3">
          <Field label="Emoji" className="w-20 shrink-0">
            <input
              className={`${inputClass} text-center`}
              value={emoji}
              onChange={(e) => setEmoji(e.target.value)}
              placeholder="🧘"
              maxLength={16}
            />
          </Field>
          <Field label="Tên thói quen" className="min-w-0 flex-1">
            <input
              className={inputClass}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ví dụ: Thiền 10 phút"
              maxLength={80}
              autoFocus
            />
          </Field>
        </div>

        <div className="space-y-2">
          <span className="text-xs font-medium text-slate-400">Làm vào các ngày</span>
          <div className="flex flex-wrap gap-1.5">
            {ALL_WEEKDAYS.map((d) => {
              const on = days.includes(d);
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleDay(d)}
                  className={`w-11 rounded-lg border py-1.5 text-sm font-medium transition-colors ${on ? 'border-accent bg-accent/15 text-accent' : 'border-line text-slate-400 hover:bg-white/5'}`}
                >
                  {WEEKDAY_SHORT_VI[d]}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => setDays([...p.days])}
                className={`rounded-full px-2.5 py-0.5 text-xs transition-colors ${sameDays(days, p.days) ? 'bg-white/10 text-white' : 'text-slate-400 hover:bg-white/5'}`}
              >
                {p.label}
              </button>
            ))}
          </div>
          <p className="text-xs text-slate-500">
            Ngày không có lịch thì không làm cũng không đứt chuỗi; làm thêm vẫn được tính.
          </p>
        </div>

        {error && <ErrorBanner>{error}</ErrorBanner>}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex gap-1">
            {habit && (
              <>
                <Button type="button" variant="ghost" disabled={busy} onClick={onArchive}>
                  {habit.archived ? 'Khôi phục' : 'Lưu trữ'}
                </Button>
                <Button type="button" variant="danger" disabled={busy} onClick={onDelete}>
                  Xoá
                </Button>
              </>
            )}
          </div>
          <div className="flex gap-2">
            <Button type="button" variant="secondary" onClick={onClose}>
              Huỷ
            </Button>
            <Button type="submit" disabled={busy}>
              {habit ? 'Lưu' : 'Tạo'}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
