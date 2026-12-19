import {
  parseQuick,
  QUICK_EXAMPLES,
  QUICK_KIND_CHOICES,
  QUICK_TEXT_MAX,
  formatDueLabel,
  type QuickCreateResult,
  type QuickKindChoice,
  type QuickSpanKind,
} from '@mc/shared';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { useNowWall } from '../hooks/useNowWall';
import { useQuickCreate, useQuickUndo } from '../hooks/useQuick';
import { useAppTimezone } from '../hooks/useSystemStatus';
import { describeError } from '../lib/api';
import { quickPreview, quickSegments } from '../lib/quickPreview';
import { Button, ErrorBanner, inputClass } from './ui';

const KIND_BUTTONS: Record<QuickKindChoice, string> = {
  auto: 'Tự đoán',
  event: '📅 Sự kiện',
  task: '✅ Việc',
};

const SPAN_CLASS: Record<QuickSpanKind, string> = {
  date: 'bg-sky-500/20 text-sky-200',
  time: 'bg-sky-500/20 text-sky-200',
  duration: 'bg-sky-500/20 text-sky-200',
  repeat: 'bg-violet-500/20 text-violet-200',
  remind: 'bg-amber-500/20 text-amber-200',
  location: 'bg-emerald-500/20 text-emerald-200',
  kind: 'bg-white/10 text-slate-300',
};

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

function resultSummary(r: QuickCreateResult, today: string) {
  if (r.kind === 'event') {
    return {
      label: 'sự kiện',
      title: r.event.title,
      when: formatDueLabel(r.event.start, today),
      to: `/calendar?date=${r.event.start.slice(0, 10)}`,
    };
  }
  return {
    label: 'việc',
    title: r.task.title,
    when: r.task.due ? formatDueLabel(r.task.due, today) : 'không có hạn',
    to: `/tasks?id=${r.task.id}`,
  };
}

/**
 * Ô nhập nhanh trên đầu mọi trang: gõ "mai 9h họp nhóm" → xem trước ngay (cùng bộ hiểu câu với
 * server) → Enter để tạo. Ctrl+K (⌘K) để nhảy vào ô.
 */
export function QuickInput(props: { defaultKind?: QuickKindChoice }) {
  const defaultKind = props.defaultKind ?? 'auto';
  const now = useNowWall(useAppTimezone());
  const today = now.slice(0, 10);
  const [text, setText] = useState('');
  const [kind, setKind] = useState<QuickKindChoice>(defaultKind);
  const [last, setLast] = useState<QuickCreateResult | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const create = useQuickCreate();
  const undo = useQuickUndo();

  useEffect(() => setKind(defaultKind), [defaultKind]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const parsed = useMemo(() => {
    if (!text.trim()) return null;
    const p = parseQuick(text, { now, ...(kind !== 'auto' ? { kind } : {}) });
    return { p, preview: quickPreview(p, today), segments: quickSegments(text, p) };
  }, [text, kind, now, today]);

  const canSubmit = Boolean(parsed && !parsed.preview.error) && !create.isPending;

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    undo.reset();
    create.mutate(
      { text, kind },
      {
        onSuccess: (r) => {
          setLast(r);
          setText('');
        },
      },
    );
  }

  const done = last ? resultSummary(last, today) : null;
  const placeholder = `Nhập nhanh: "${QUICK_EXAMPLES[0]}", "${QUICK_EXAMPLES[2]}"… (${isMac ? '⌘' : 'Ctrl+'}K)`;

  return (
    <section className="mb-8 rounded-2xl border border-line bg-panel/80 p-3 shadow-lg shadow-black/10">
      <form onSubmit={onSubmit} className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <input
          ref={inputRef}
          className={`${inputClass} flex-1`}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (create.isError) create.reset();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setText('');
          }}
          maxLength={QUICK_TEXT_MAX}
          placeholder={placeholder}
          aria-label="Nhập nhanh sự kiện hoặc việc"
          autoComplete="off"
          spellCheck={false}
        />
        <div className="flex gap-2">
          <div
            role="radiogroup"
            aria-label="Loại"
            className="flex shrink-0 overflow-hidden rounded-lg border border-line text-xs"
          >
            {QUICK_KIND_CHOICES.map((k) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={kind === k}
                onClick={() => setKind(k)}
                className={`px-2.5 py-2 whitespace-nowrap transition-colors ${
                  kind === k
                    ? 'bg-accent/20 font-semibold text-accent'
                    : 'text-slate-400 hover:bg-white/5'
                }`}
              >
                {KIND_BUTTONS[k]}
              </button>
            ))}
          </div>
          <Button type="submit" disabled={!canSubmit} className="shrink-0">
            {create.isPending ? 'Đang thêm…' : 'Thêm'}
          </Button>
        </div>
      </form>

      {parsed && (
        <div className="mt-3 space-y-2 px-1 text-sm" aria-live="polite">
          <p className="break-words text-slate-400">
            {parsed.segments.map((s, i) =>
              s.kind ? (
                <mark key={i} className={`rounded px-0.5 ${SPAN_CLASS[s.kind]}`}>
                  {s.text}
                </mark>
              ) : (
                <span key={i}>{s.text}</span>
              ),
            )}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                parsed.preview.kind === 'event'
                  ? 'bg-sky-500/20 text-sky-200'
                  : 'bg-emerald-500/20 text-emerald-200'
              }`}
            >
              {parsed.preview.kind === 'event' ? '📅 Sự kiện' : '✅ Việc'}
            </span>
            <span className="font-semibold text-white">
              {parsed.preview.title || (
                <em className="font-normal text-slate-500">(chưa có tên)</em>
              )}
            </span>
            {parsed.preview.chips.map((c) => (
              <span
                key={c.icon + c.label}
                className="rounded-full border border-line px-2.5 py-0.5 text-xs text-slate-300"
              >
                {c.icon} {c.label}
              </span>
            ))}
          </div>
          {parsed.preview.error && (
            <p className="text-xs text-red-300">⛔ {parsed.preview.error}</p>
          )}
          {parsed.preview.warnings.map((w) => (
            <p key={w} className="text-xs text-amber-300">
              ⚠️ {w}
            </p>
          ))}
        </div>
      )}

      {create.isError && (
        <div className="mt-3">
          <ErrorBanner onClose={() => create.reset()}>{describeError(create.error)}</ErrorBanner>
        </div>
      )}

      {!parsed && last && done && (
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-sm">
          {undo.isSuccess ? (
            <span className="text-slate-400">↩️ Đã hoàn tác.</span>
          ) : (
            <>
              <span className="text-emerald-300">
                ✅ Đã thêm {done.label} <strong className="text-white">{done.title}</strong> ·{' '}
                {done.when}
              </span>
              <Link to={done.to} className="text-accent hover:underline">
                Xem
              </Link>
              <button
                type="button"
                className="text-slate-400 hover:text-white disabled:opacity-50"
                disabled={undo.isPending}
                onClick={() => undo.mutate(last)}
              >
                ↩️ Hoàn tác
              </button>
            </>
          )}
          {last.parse.warnings.map((w) => (
            <span key={w} className="w-full text-xs text-amber-300">
              ⚠️ {w}
            </span>
          ))}
          {undo.isError && <span className="text-red-300">{describeError(undo.error)}</span>}
          <button
            type="button"
            aria-label="Đóng"
            className="ml-auto text-slate-500 hover:text-white"
            onClick={() => {
              setLast(null);
              undo.reset();
            }}
          >
            ✕
          </button>
        </div>
      )}
    </section>
  );
}
