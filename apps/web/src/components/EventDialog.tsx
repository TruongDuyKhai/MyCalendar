import {
  describeRecurrence,
  EVENT_COLORS,
  EVENT_EDIT_SCOPE_LABELS,
  EVENT_EDIT_SCOPES,
  formatLunarLong,
  holidaysOn,
  solarToLunar,
  MAX_REMINDER_OFFSET_MINUTES,
  MAX_REMINDERS_PER_EVENT,
  REMINDER_PRESETS_ALL_DAY,
  REMINDER_PRESETS_TIMED,
  formatReminderLabel,
  type EventDto,
  type EventEditScope,
} from '@mc/shared';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useCreateEvent, useDeleteEvent, useUpdateEvent } from '../hooks/useEvents';
import { describeError } from '../lib/api';
import { DEFAULT_EVENT_COLOR, EVENT_COLOR_STYLES } from '../lib/eventColors';
import {
  changeStart,
  draftToPayload,
  recurrenceChanged,
  toggleAllDay,
  toggleReminder,
  toSeriesPayload,
  type EventDraft,
} from '../lib/eventDraft';
import { isValidWall } from '../lib/wallTime';
import { EventNotes } from './EventNotes';
import { RecurrenceEditor } from './RecurrenceEditor';
import { Button, ErrorBanner, Field, inputClass, Modal } from './ui';

const UNIT_MINUTES = { m: 1, h: 60, d: 1440 } as const;
type Unit = keyof typeof UNIT_MINUTES;

export function EventDialog(props: {
  initial: EventDraft;
  event?: EventDto;
  heading?: string;
  /** Gọi sau khi tạo / lưu thành công (trước onClose) */
  onSaved?: (event: EventDto) => void;
  onClose: () => void;
}) {
  const { event, onClose } = props;
  const [draft, setDraft] = useState(props.initial);
  const [error, setError] = useState<string | null>(null);
  const [customValue, setCustomValue] = useState('');
  const [customUnit, setCustomUnit] = useState<Unit>('m');
  /** Sự kiện lặp: đang chờ chọn phạm vi cho thao tác lưu / xoá */
  const [pendingScope, setPendingScope] = useState<'save' | 'delete' | null>(null);
  const occurrence = event?.recurrence && event.occurrenceDate ? event.occurrenceDate : null;
  const scopeRef = useRef<HTMLDivElement>(null);
  // Bảng chọn phạm vi nằm cuối hộp thoại: cuộn tới để người dùng thấy ngay.
  useEffect(() => {
    if (pendingScope) scopeRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [pendingScope]);

  const create = useCreateEvent();
  const update = useUpdateEvent();
  const remove = useDeleteEvent();
  const busy = create.isPending || update.isPending || remove.isPending;

  const set = <K extends keyof EventDraft>(key: K, value: EventDraft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));

  const onError = (err: Error) => setError(describeError(err));
  const saveOptions = {
    onSuccess: (saved: EventDto) => {
      props.onSaved?.(saved);
      onClose();
    },
    onError,
  };

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const payload = draftToPayload(draft);
    if (typeof payload === 'string') {
      setError(payload);
      return;
    }
    setError(null);
    if (event && occurrence) setPendingScope('save');
    else if (event) update.mutate({ id: event.id, input: payload }, saveOptions);
    else create.mutate(payload, saveOptions);
  }

  function onDelete() {
    if (!event) return;
    if (occurrence) {
      setPendingScope('delete');
      return;
    }
    if (!window.confirm(`Xoá sự kiện "${event.title}"? Không thể hoàn tác.`)) return;
    remove.mutate({ id: event.id }, { onSuccess: () => onClose(), onError });
  }

  /** Sự kiện lặp: áp dụng lưu / xoá cho lần này, từ lần này trở đi, hoặc cả chuỗi. */
  function applyScope(scope: EventEditScope) {
    if (!event || !occurrence) return;
    const target = scope === 'all' ? undefined : { occurrence, scope };
    if (pendingScope === 'delete') {
      remove.mutate({ id: event.id, scope: target }, { onSuccess: () => onClose(), onError });
      return;
    }
    const payload = draftToPayload(draft);
    if (typeof payload === 'string') {
      setError(payload);
      setPendingScope(null);
      return;
    }
    const input = scope === 'all' ? toSeriesPayload(event, payload) : payload;
    update.mutate({ id: event.id, input, scope: target }, saveOptions);
  }

  function addCustomReminder() {
    const value = Number(customValue);
    const minutes = Math.round(value * UNIT_MINUTES[customUnit]);
    if (
      !customValue ||
      !Number.isFinite(value) ||
      minutes < 0 ||
      minutes > MAX_REMINDER_OFFSET_MINUTES
    ) {
      setError(`Mốc nhắc phải từ 0 đến ${MAX_REMINDER_OFFSET_MINUTES / 1440} ngày`);
      return;
    }
    if (!draft.reminders.includes(minutes))
      set('reminders', toggleReminder(draft.reminders, minutes));
    setCustomValue('');
    setError(null);
  }

  const presets = draft.allDay ? REMINDER_PRESETS_ALL_DAY : REMINDER_PRESETS_TIMED;
  const chips = [...new Set([...presets, ...draft.reminders])].sort((a, b) => a - b);
  const full = draft.reminders.length >= MAX_REMINDERS_PER_EVENT;
  const ruleChanged = event ? recurrenceChanged(draft.recurrence, event.recurrence) : false;
  const startValid = isValidWall(draft.startDate);
  const holidays = startValid ? holidaysOn(draft.startDate) : [];

  return (
    <Modal title={props.heading ?? (event ? 'Sửa sự kiện' : 'Sự kiện mới')} onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-4">
        {occurrence && event?.recurrence && event.series && (
          <p className="rounded-xl border border-line bg-white/5 px-3 py-2 text-xs text-slate-300">
            🔁 Một lần của sự kiện lặp ·{' '}
            {describeRecurrence(event.recurrence, event.series.start.slice(0, 10))}
          </p>
        )}
        <Field label="Tiêu đề">
          <input
            className={inputClass}
            value={draft.title}
            onChange={(e) => set('title', e.target.value)}
            maxLength={200}
            placeholder="Ví dụ: Họp nhóm"
            autoFocus
          />
        </Field>

        <label className="flex w-fit cursor-pointer items-center gap-2 text-sm text-slate-300">
          <input
            type="checkbox"
            className="size-4 accent-amber-500"
            checked={draft.allDay}
            onChange={(e) => setDraft((d) => toggleAllDay(d, e.target.checked))}
          />
          Cả ngày
        </label>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Bắt đầu">
            <div className="space-y-2">
              <input
                type="date"
                className={inputClass}
                value={draft.startDate}
                onChange={(e) => setDraft((d) => changeStart(d, e.target.value, d.startTime))}
                required
              />

              {!draft.allDay && (
                <input
                  type="time"
                  className={inputClass}
                  value={draft.startTime}
                  onChange={(e) => setDraft((d) => changeStart(d, d.startDate, e.target.value))}
                  required
                />
              )}
            </div>
          </Field>
          <Field label={draft.allDay ? 'Đến hết ngày' : 'Kết thúc'}>
            <div className="space-y-2">
              <input
                type="date"
                className={inputClass}
                value={draft.endDate}
                min={draft.startDate}
                onChange={(e) => set('endDate', e.target.value)}
                required
              />
              {!draft.allDay && (
                <input
                  type="time"
                  className={inputClass}
                  value={draft.endTime}
                  onChange={(e) => set('endTime', e.target.value)}
                  required
                />
              )}
            </div>
          </Field>
        </div>

        {startValid && (
          <p className="-mt-2 text-xs text-slate-500" title="Ngày âm lịch của ngày bắt đầu">
            🌙 {formatLunarLong(solarToLunar(draft.startDate))}
            {holidays.length > 0 && ` · 🎉 ${holidays.map((h) => h.name).join(', ')}`}
          </p>
        )}

        <RecurrenceEditor
          key={event ? `${event.id}:${occurrence ?? ''}` : 'new'}
          value={draft.recurrence}
          startDate={draft.startDate}
          onChange={(recurrence) => set('recurrence', recurrence)}
        />

        <div className="space-y-2">
          <span className="text-xs font-medium text-slate-400">
            Nhắc qua Discord {draft.reminders.length === 0 && '(đang tắt)'}
          </span>
          <div className="flex flex-wrap gap-2">
            {chips.map((m) => {
              const on = draft.reminders.includes(m);
              return (
                <button
                  key={m}
                  type="button"
                  disabled={!on && full}
                  onClick={() => set('reminders', toggleReminder(draft.reminders, m))}
                  className={`rounded-full border px-3 py-1 text-xs transition-colors disabled:opacity-40 ${
                    on
                      ? 'border-accent bg-accent/15 text-accent'
                      : 'border-line text-slate-300 hover:bg-white/5'
                  }`}
                >
                  {formatReminderLabel(m, draft.allDay)}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-2">
            <div className="w-24 shrink-0">
              <input
                type="number"
                min={0}
                inputMode="numeric"
                aria-label="Mốc nhắc khác"
                className={inputClass}
                placeholder="Khác"
                value={customValue}
                onChange={(e) => setCustomValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addCustomReminder();
                  }
                }}
              />
            </div>
            <div className="w-28 shrink-0">
              <select
                aria-label="Đơn vị mốc nhắc"
                className={inputClass}
                value={customUnit}
                onChange={(e) => setCustomUnit(e.target.value as Unit)}
              >
                <option value="m">phút</option>
                <option value="h">giờ</option>
                <option value="d">ngày</option>
              </select>
            </div>
            <Button type="button" variant="secondary" disabled={full} onClick={addCustomReminder}>
              Thêm
            </Button>
          </div>
        </div>

        <div className="space-y-2">
          <span className="text-xs font-medium text-slate-400">Màu</span>
          <div className="flex flex-wrap gap-2">
            {EVENT_COLORS.map((c) => {
              const style = EVENT_COLOR_STYLES[c];
              const selected = (draft.color ?? DEFAULT_EVENT_COLOR) === c;
              return (
                <button
                  key={c}
                  type="button"
                  title={style.label}
                  aria-label={style.label}
                  aria-pressed={selected}
                  onClick={() => set('color', c === DEFAULT_EVENT_COLOR ? null : c)}
                  className={`size-7 rounded-full ring-offset-2 ring-offset-panel transition ${selected ? 'ring-2 ring-white' : 'opacity-70 hover:opacity-100'}`}
                  style={{ backgroundColor: style.bg }}
                />
              );
            })}
          </div>
        </div>

        <label className="flex w-fit cursor-pointer items-center gap-2 text-sm text-slate-300">
          <input
            type="checkbox"
            className="size-4 accent-amber-500"
            checked={draft.countdown}
            onChange={(e) => set('countdown', e.target.checked)}
          />
          ⏳ Đếm ngược (Tổng quan và bản tin sáng)
        </label>

        <Field label="Địa điểm">
          <input
            className={inputClass}
            value={draft.location}
            onChange={(e) => set('location', e.target.value)}
            maxLength={200}
          />
        </Field>

        <Field label="Ghi chú">
          <textarea
            className={`${inputClass} min-h-20 resize-y`}
            value={draft.description}
            onChange={(e) => set('description', e.target.value)}
            maxLength={5000}
          />
        </Field>

        {event && <EventNotes event={event} onNavigate={onClose} />}

        {error && <ErrorBanner>{error}</ErrorBanner>}

        {pendingScope && (
          <div
            ref={scopeRef}
            className="space-y-2 rounded-xl border border-accent/40 bg-accent/5 p-3"
          >
            <p className="text-sm text-slate-200">
              {pendingScope === 'save' ? 'Lưu thay đổi cho' : 'Xoá'} sự kiện lặp này:
            </p>
            <div className="flex flex-wrap gap-2">
              {EVENT_EDIT_SCOPES.map((s) => (
                <Button
                  key={s}
                  type="button"
                  variant={pendingScope === 'delete' ? 'danger' : 'secondary'}
                  disabled={busy || (s === 'this' && pendingScope === 'save' && ruleChanged)}
                  title={
                    s === 'this' && pendingScope === 'save' && ruleChanged
                      ? 'Đã đổi quy tắc lặp: chọn "Lần này và các lần sau" hoặc "Tất cả các lần"'
                      : undefined
                  }
                  onClick={() => applyScope(s)}
                >
                  {EVENT_EDIT_SCOPE_LABELS[s]}
                </Button>
              ))}
              <Button type="button" variant="ghost" onClick={() => setPendingScope(null)}>
                Quay lại
              </Button>
            </div>
          </div>
        )}

        <footer className="flex items-center justify-between gap-2 pt-2">
          <div>
            {event && (
              <Button
                type="button"
                variant="danger"
                disabled={busy || pendingScope !== null}
                onClick={onDelete}
              >
                Xoá
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2">
            {event && event.source !== 'web' && (
              <span className="hidden text-xs text-slate-500 sm:inline">
                {event.source === 'discord' ? 'Tạo từ Discord' : 'Nhập từ file .ics'}
              </span>
            )}
            <Button type="button" variant="ghost" onClick={onClose}>
              Huỷ
            </Button>
            <Button type="submit" disabled={busy || pendingScope !== null}>
              {busy ? 'Đang lưu…' : 'Lưu'}
            </Button>
          </div>
        </footer>
      </form>
    </Modal>
  );
}
