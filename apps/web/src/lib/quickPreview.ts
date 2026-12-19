import {
  DEFAULT_EVENT_DURATION_MINUTES,
  describeRecurrence,
  formatDueLabel,
  formatLunarShort,
  formatOffsetDuration,
  formatReminderLabel,
  quickEventPayload,
  quickTaskInput,
  type QuickKind,
  type QuickParse,
  type QuickSpanKind,
} from '@mc/shared';

/*
 * Xem trước kết quả nhập nhanh (hàm thuần): các "chip" thông tin, đoạn chữ đã hiểu được tô màu,
 * và lý do chưa tạo được. Dùng đúng bộ hiểu câu + bộ chuyển đổi của server (@mc/shared).
 */

export interface QuickChip {
  icon: string;
  label: string;
}

export interface QuickPreview {
  kind: QuickKind;
  title: string;
  chips: QuickChip[];
  warnings: string[];
  /** Lý do chưa tạo được (thiếu tiêu đề / thời gian…); null = tạo được. */
  error: string | null;
}

export function quickPreview(p: QuickParse, today: string): QuickPreview {
  const event = p.kind === 'event' ? quickEventPayload(p) : null;
  const task = p.kind === 'task' ? quickTaskInput(p) : null;
  const chips: QuickChip[] = [];

  if (p.date) {
    let label = formatDueLabel(p.date, today);
    if (p.endDate && p.endDate !== p.date) label += ` → ${formatDueLabel(p.endDate, today)}`;
    chips.push({ icon: '📅', label });
  }
  if (p.time) {
    let label = p.time;
    if (p.kind === 'event') {
      label += p.endTime
        ? `–${p.endTime}`
        : ` · ${formatOffsetDuration(p.durationMinutes ?? DEFAULT_EVENT_DURATION_MINUTES)}`;
    }
    chips.push({ icon: '🕘', label });
  } else if (p.kind === 'event' && p.date) {
    chips.push({ icon: '🕘', label: 'Cả ngày' });
  }
  if (p.recurrence && p.date) {
    chips.push({ icon: '🔁', label: describeRecurrence(p.recurrence, p.date) });
  }
  if (p.kind === 'event' && p.remindBefore !== null) {
    chips.push({ icon: '🔔', label: formatReminderLabel(p.remindBefore, !p.time) });
  }
  if (task?.ok && task.value.remindAt) {
    chips.push({ icon: '🔔', label: formatDueLabel(task.value.remindAt, today) });
  }
  if (p.location) chips.push({ icon: '📍', label: p.location });
  if (p.lunar) chips.push({ icon: '🌙', label: `${formatLunarShort(p.lunar)} âm` });

  const check = event ?? task;
  return {
    kind: p.kind,
    title: p.title,
    chips,
    warnings: p.warnings,
    error: check && !check.ok ? check.error : null,
  };
}

export interface QuickSegment {
  text: string;
  kind: QuickSpanKind | null;
}

/** Cắt câu thành các đoạn để tô màu phần đã hiểu (vị trí span tính trên chuỗi đã chuẩn hoá). */
export function quickSegments(input: string, p: QuickParse): QuickSegment[] {
  const text = input.normalize('NFC').replace(/[\r\n\t]+/g, ' ');
  const out: QuickSegment[] = [];
  let pos = 0;
  for (const s of p.spans) {
    if (s.start < pos) continue;
    if (s.start > pos) out.push({ text: text.slice(pos, s.start), kind: null });
    out.push({ text: text.slice(s.start, s.end), kind: s.kind });
    pos = s.end;
  }
  if (pos < text.length) out.push({ text: text.slice(pos), kind: null });
  return out;
}
