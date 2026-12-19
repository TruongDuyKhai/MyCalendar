import {
  describeRecurrence,
  isoWeekday,
  MAX_RECURRENCE_COUNT,
  presetOf,
  REPEAT_PRESET_KEYS,
  REPEAT_PRESET_LABELS,
  repeatPreset,
  WEEKDAY_NAMES_VI,
  WEEKDAY_SHORT_VI,
  type Recurrence,
  type RecurrenceFreq,
  type RepeatPreset,
} from '@mc/shared';
import { useState } from 'react';
import { isValidWall } from '../lib/wallTime';
import { inputClass } from './ui';

type Mode = 'none' | RepeatPreset | 'custom';

const FREQ_UNITS: Record<RecurrenceFreq, string> = {
  daily: 'ngày',
  weekly: 'tuần',
  monthly: 'tháng',
  yearly: 'năm',
};

/** Giữ phần "kết thúc" (until / count) khi đổi kiểu lặp. */
const endOf = (r: Recurrence | null): Pick<Recurrence, 'until' | 'count'> =>
  r?.until ? { until: r.until } : r?.count ? { count: r.count } : {};

/**
 * Chọn quy tắc lặp: các mẫu hay dùng (nhãn tính theo ngày bắt đầu) + tuỳ chỉnh
 * (khoảng cách, thứ trong tuần, theo ngày/thứ trong tháng, âm lịch) + điều kiện kết thúc.
 */
export function RecurrenceEditor(props: {
  value: Recurrence | null;
  /** Ngày bắt đầu 'YYYY-MM-DD' (sự kiện) hoặc ngày hạn (việc) */
  startDate: string;
  onChange: (value: Recurrence | null) => void;
  disabled?: boolean;
  disabledHint?: string;
}) {
  const { value, startDate, onChange, disabled } = props;
  const [custom, setCustom] = useState(() => value !== null && presetOf(value) === null);
  const valid = isValidWall(startDate);
  const mode: Mode = value === null ? 'none' : custom ? 'custom' : (presetOf(value) ?? 'custom');
  const startWeekday = valid ? isoWeekday(startDate) : 1;

  const presetLabel = (k: RepeatPreset) =>
    valid ? describeRecurrence(repeatPreset(k), startDate) : REPEAT_PRESET_LABELS[k];

  function selectMode(next: Mode) {
    if (next === 'none') {
      setCustom(false);
      onChange(null);
    } else if (next === 'custom') {
      setCustom(true);
      onChange(value ?? { freq: 'weekly', interval: 1, byWeekday: [startWeekday] });
    } else {
      setCustom(false);
      onChange({ ...repeatPreset(next), ...endOf(value) });
    }
  }

  function changeFreq(freq: RecurrenceFreq) {
    if (!value) return;
    const next: Recurrence = { freq, interval: value.interval, ...endOf(value) };
    if (freq === 'weekly') next.byWeekday = [startWeekday];
    if ((freq === 'monthly' || freq === 'yearly') && value.calendar === 'lunar') {
      next.calendar = 'lunar';
    }
    onChange(next);
  }

  function toggleWeekday(day: number) {
    if (!value) return;
    const current = value.byWeekday ?? [startWeekday];
    const next = current.includes(day) ? current.filter((d) => d !== day) : [...current, day];
    if (next.length === 0) return; // luôn giữ ít nhất một thứ
    onChange({ ...value, byWeekday: next.sort((a, b) => a - b) });
  }

  function changeEnd(kind: 'never' | 'until' | 'count') {
    if (!value) return;
    const { until: _u, count: _c, ...rest } = value;
    if (kind === 'until') onChange({ ...rest, until: value.until ?? startDate });
    else if (kind === 'count') onChange({ ...rest, count: value.count ?? 10 });
    else onChange(rest);
  }

  const dayOfMonth = Number(startDate.slice(8, 10));
  const nth = Math.ceil(dayOfMonth / 7);
  const weekdayLabel = `${WEEKDAY_NAMES_VI[startWeekday]} ${nth >= 5 ? 'cuối cùng' : `thứ ${nth}`}`;
  const endKind = value?.until ? 'until' : value?.count ? 'count' : 'never';

  return (
    <div className="space-y-2">
      <span className="text-xs font-medium text-slate-400">Lặp lại</span>
      <select
        aria-label="Lặp lại"
        className={inputClass}
        value={mode}
        disabled={disabled}
        onChange={(e) => selectMode(e.target.value as Mode)}
      >
        <option value="none">Không lặp lại</option>
        {REPEAT_PRESET_KEYS.map((k) => (
          <option key={k} value={k}>
            {presetLabel(k)}
          </option>
        ))}
        <option value="custom">Tuỳ chỉnh…</option>
      </select>
      {disabled && props.disabledHint && (
        <p className="text-xs text-slate-500">{props.disabledHint}</p>
      )}

      {value && !disabled && mode === 'custom' && (
        <div className="space-y-2 rounded-xl border border-line p-3">
          <div className="flex items-center gap-2 text-sm text-slate-300">
            <span>Mỗi</span>
            <div className="w-20 shrink-0">
              <input
                type="number"
                aria-label="Khoảng cách lặp"
                min={1}
                max={99}
                className={inputClass}
                value={value.interval}
                onChange={(e) => {
                  const n = Math.min(99, Math.max(1, Math.round(Number(e.target.value) || 1)));
                  onChange({ ...value, interval: n });
                }}
              />
            </div>
            <div className="w-28 shrink-0">
              <select
                aria-label="Đơn vị lặp"
                className={inputClass}
                value={value.freq}
                onChange={(e) => changeFreq(e.target.value as RecurrenceFreq)}
              >
                {(Object.keys(FREQ_UNITS) as RecurrenceFreq[]).map((f) => (
                  <option key={f} value={f}>
                    {FREQ_UNITS[f]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {value.freq === 'weekly' && (
            <div className="flex flex-wrap gap-1.5">
              {[1, 2, 3, 4, 5, 6, 7].map((d) => {
                const on = (value.byWeekday ?? [startWeekday]).includes(d);
                return (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={on}
                    title={WEEKDAY_NAMES_VI[d]}
                    onClick={() => toggleWeekday(d)}
                    className={`min-w-10 rounded-full border px-2 py-1 text-xs transition-colors ${
                      on
                        ? 'border-accent bg-accent/15 text-accent'
                        : 'border-line text-slate-300 hover:bg-white/5'
                    }`}
                  >
                    {WEEKDAY_SHORT_VI[d]}
                  </button>
                );
              })}
            </div>
          )}

          {(value.freq === 'monthly' || value.freq === 'yearly') && (
            <label className="flex w-fit cursor-pointer items-center gap-2 text-sm text-slate-300">
              <input
                type="checkbox"
                className="size-4 accent-amber-500"
                checked={value.calendar === 'lunar'}
                onChange={(e) => {
                  const { calendar: _c, monthlyBy: _m, ...rest } = value;
                  onChange(e.target.checked ? { ...rest, calendar: 'lunar' } : rest);
                }}
              />
              Theo âm lịch
            </label>
          )}

          {value.freq === 'monthly' && value.calendar !== 'lunar' && valid && (
            <select
              aria-label="Lặp hằng tháng theo"
              className={inputClass}
              value={value.monthlyBy ?? 'day'}
              onChange={(e) => {
                const { monthlyBy: _m, ...rest } = value;
                onChange(e.target.value === 'weekday' ? { ...rest, monthlyBy: 'weekday' } : rest);
              }}
            >
              <option value="day">Vào ngày {dayOfMonth}</option>
              <option value="weekday">Vào {weekdayLabel}</option>
            </select>
          )}
        </div>
      )}

      {value && !disabled && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-300">
          <div className="w-40 shrink-0">
            <select
              aria-label="Kết thúc lặp"
              className={inputClass}
              value={endKind}
              onChange={(e) => changeEnd(e.target.value as 'never' | 'until' | 'count')}
            >
              <option value="never">Không kết thúc</option>
              <option value="until">Đến ngày</option>
              <option value="count">Sau số lần</option>
            </select>
          </div>
          {endKind === 'until' && (
            <div className="w-44 shrink-0">
              <input
                type="date"
                aria-label="Lặp đến ngày"
                className={inputClass}
                min={startDate}
                value={value.until ?? ''}
                onChange={(e) => e.target.value && onChange({ ...value, until: e.target.value })}
              />
            </div>
          )}
          {endKind === 'count' && (
            <>
              <div className="w-24 shrink-0">
                <input
                  type="number"
                  aria-label="Số lần lặp"
                  min={1}
                  max={MAX_RECURRENCE_COUNT}
                  className={inputClass}
                  value={value.count ?? 1}
                  onChange={(e) => {
                    const n = Math.round(Number(e.target.value) || 1);
                    onChange({ ...value, count: Math.min(MAX_RECURRENCE_COUNT, Math.max(1, n)) });
                  }}
                />
              </div>
              <span>lần</span>
            </>
          )}
        </div>
      )}

      {value && !disabled && valid && (
        <p className="text-xs text-slate-500">🔁 {describeRecurrence(value, startDate)}</p>
      )}
    </div>
  );
}
