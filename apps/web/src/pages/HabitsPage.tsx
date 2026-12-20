import {
  formatWeekdays,
  habitLabel,
  MAX_ACTIVE_HABITS,
  WEEKDAY_SHORT_VI,
  type HabitDto,
} from '@mc/shared';
import { useState } from 'react';
import { HabitDialog } from '../components/HabitDialog';
import { Button, Card, ErrorBanner } from '../components/ui';
import { useHabits, useSetHabitDone } from '../hooks/useHabits';
import { describeError } from '../lib/api';
import { completionRate, habitWeeks, type HabitCell } from '../lib/habitGrid';
import { formatWallDay } from '../lib/wallTime';

type DialogState = { habit?: HabitDto } | null;

export function HabitsPage() {
  const query = useHabits();
  const setDone = useSetHabitDone();
  const [dialog, setDialog] = useState<DialogState>(null);
  const [showArchived, setShowArchived] = useState(false);

  const today = query.data?.today ?? '';
  const items = query.data?.items ?? [];
  const active = items.filter((h) => !h.archived);
  const archived = items.filter((h) => h.archived);
  const due = active.filter((h) => h.dueToday);
  const doneCount = due.filter((h) => h.doneToday).length;

  const toggle = (h: HabitDto, date: string, done: boolean) =>
    setDone.mutate({ id: h.id, date, done });

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Thói quen</h1>
          {query.data && (
            <p className="mt-1 text-sm text-slate-400">
              {due.length > 0
                ? `Hôm nay: ${doneCount}/${due.length} thói quen đã làm`
                : 'Hôm nay không có thói quen nào theo lịch'}
            </p>
          )}
        </div>
        <Button
          onClick={() => setDialog({})}
          disabled={active.length >= MAX_ACTIVE_HABITS}
          title={active.length >= MAX_ACTIVE_HABITS ? `Tối đa ${MAX_ACTIVE_HABITS} thói quen` : ''}
        >
          + Thói quen mới
        </Button>
      </header>

      {query.isError && <ErrorBanner>Không tải được: {describeError(query.error)}</ErrorBanner>}
      {setDone.isError && (
        <ErrorBanner onClose={() => setDone.reset()}>{describeError(setDone.error)}</ErrorBanner>
      )}

      {!query.data ? (
        <div className="space-y-3">
          {[0, 1].map((i) => (
            <div key={i} className="h-40 animate-pulse rounded-2xl bg-white/5" />
          ))}
        </div>
      ) : active.length === 0 ? (
        <Card>
          <p className="text-sm text-slate-400">
            Chưa có thói quen nào. Tạo một thói quen (ví dụ "Thiền 10 phút", "Chạy bộ"), rồi đánh
            dấu mỗi ngày trên web, bằng nút trong tổng kết tối hoặc lệnh <code>/thoiquen</code> trên
            Discord.
          </p>
        </Card>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {active.map((h) => (
            <HabitCard
              key={h.id}
              habit={h}
              today={today}
              busy={setDone.isPending}
              onEdit={() => setDialog({ habit: h })}
              onToggle={(date, done) => toggle(h, date, done)}
            />
          ))}
        </div>
      )}

      {archived.length > 0 && (
        <section className="space-y-2">
          <button
            type="button"
            onClick={() => setShowArchived((v) => !v)}
            className="text-sm text-slate-400 hover:text-white"
          >
            {showArchived ? '▾' : '▸'} Đã lưu trữ ({archived.length})
          </button>
          {showArchived && (
            <ul className="divide-y divide-line rounded-2xl border border-line bg-panel">
              {archived.map((h) => (
                <li key={h.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <span className="text-sm text-slate-300">
                    {habitLabel(h)}
                    <span className="ml-2 text-xs text-slate-500">
                      kỷ lục {h.bestStreak} ngày · {h.totalDone} lần
                    </span>
                  </span>
                  <Button variant="ghost" onClick={() => setDialog({ habit: h })}>
                    Mở
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {dialog && <HabitDialog habit={dialog.habit} onClose={() => setDialog(null)} />}
    </div>
  );
}

function HabitCard(props: {
  habit: HabitDto;
  today: string;
  busy: boolean;
  onEdit: () => void;
  onToggle: (date: string, done: boolean) => void;
}) {
  const { habit: h, today } = props;
  const weeks = habitWeeks(h, today);
  const rate = completionRate(h, today);

  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <button type="button" onClick={props.onEdit} className="min-w-0 text-left">
          <h2 className="truncate text-base font-semibold text-white hover:text-accent">
            {habitLabel(h)}
          </h2>
          <p className="text-xs text-slate-400">{formatWeekdays(h.weekdays)}</p>
        </button>
        <button
          type="button"
          disabled={props.busy}
          onClick={() => props.onToggle(today, !h.doneToday)}
          className={`shrink-0 rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors disabled:opacity-60 ${h.doneToday ? 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30' : 'border border-line text-slate-200 hover:bg-white/5'}`}
        >
          {h.doneToday ? '✓ Đã làm hôm nay' : h.dueToday ? 'Đánh dấu hôm nay' : 'Làm thêm hôm nay'}
        </button>
      </div>

      <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
        <Stat label="Chuỗi hiện tại" value={`🔥 ${h.streak}`} />
        <Stat label="Kỷ lục" value={String(h.bestStreak)} />
        <Stat
          label="30 ngày qua"
          value={rate.scheduled > 0 ? `${Math.round((rate.done / rate.scheduled) * 100)}%` : '–'}
        />
      </dl>

      <div className="mt-4 flex gap-1.5 overflow-x-auto pb-1" aria-label="Lịch sử 12 tuần">
        <div className="grid shrink-0 grid-rows-7 gap-1 pr-0.5 text-[10px] leading-3 text-slate-500">
          {[1, 2, 3, 4, 5, 6, 7].map((d) => (
            <span key={d} className="h-3">
              {d % 2 === 1 ? WEEKDAY_SHORT_VI[d] : ''}
            </span>
          ))}
        </div>
        {weeks.map((week) => (
          <div key={week[0]?.date} className="grid shrink-0 grid-rows-7 gap-1">
            {week.map((cell) => (
              <GridCell
                key={cell.date}
                cell={cell}
                today={today}
                disabled={props.busy}
                onToggle={() => props.onToggle(cell.date, !cell.done)}
              />
            ))}
          </div>
        ))}
      </div>
    </Card>
  );
}

function Stat(props: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-line px-2 py-1.5">
      <dd className="text-lg font-bold text-white tabular-nums">{props.value}</dd>
      <dt className="text-[11px] text-slate-400">{props.label}</dt>
    </div>
  );
}

function GridCell(props: {
  cell: HabitCell;
  today: string;
  disabled: boolean;
  onToggle: () => void;
}) {
  const { cell } = props;
  const color = cell.done
    ? 'bg-emerald-400'
    : cell.outside
      ? // Trước ngày bắt đầu nhưng còn bù được: viền mờ để thấy là bấm được.
        cell.editable
        ? 'border border-white/10'
        : 'bg-white/[0.02]'
      : cell.scheduled
        ? 'bg-white/10'
        : 'bg-white/[0.03]';
  const ring = cell.date === props.today ? 'ring-1 ring-accent' : '';
  const label = `${formatWallDay(cell.date, props.today)}: ${cell.done ? 'đã làm' : cell.scheduled ? 'chưa làm' : 'không có lịch'}`;
  if (!cell.editable) {
    return <span title={label} className={`size-3 rounded-[3px] ${color} ${ring}`} />;
  }
  return (
    <button
      type="button"
      title={`${label} (bấm để ${cell.done ? 'bỏ đánh dấu' : 'đánh dấu'})`}
      aria-label={label}
      aria-pressed={cell.done}
      disabled={props.disabled}
      onClick={props.onToggle}
      className={`size-3 rounded-[3px] ${color} ${ring} hover:outline hover:outline-1 hover:outline-white/60`}
    />
  );
}
