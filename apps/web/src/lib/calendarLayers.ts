import type { EventInput } from '@fullcalendar/core';
import { holidaysOn, solarToLunar, type EventDto, type TaskDto } from '@mc/shared';
import { eventColorStyle } from './eventColors';
import { addDays, addMinutes } from './wallTime';

/** Việc có giờ hiện thành khối ngắn; cắt ở cuối ngày để không tràn sang hôm sau. */
const TASK_BLOCK_MINUTES = 30;

/*
 * Các lớp hiển thị trên trang Lịch ngoài sự kiện: âm lịch, ngày lễ, việc cần làm.
 * Hàm thuần (có test); bật/tắt từng lớp lưu ở localStorage.
 */

export interface CalendarLayers {
  lunar: boolean;
  holidays: boolean;
  tasks: boolean;
}

export const LAYER_LABELS: [keyof CalendarLayers, string][] = [
  ['lunar', 'Âm lịch'],
  ['holidays', 'Ngày lễ'],
  ['tasks', 'Việc cần làm'],
];

const LAYERS_KEY = 'mc.calendar.layers';
const DEFAULT_LAYERS: CalendarLayers = { lunar: true, holidays: true, tasks: true };

export function loadLayers(): CalendarLayers {
  try {
    const saved = JSON.parse(localStorage.getItem(LAYERS_KEY) ?? '{}') as Partial<CalendarLayers>;
    return { ...DEFAULT_LAYERS, ...saved };
  } catch {
    return DEFAULT_LAYERS;
  }
}

export function saveLayers(layers: CalendarLayers): void {
  try {
    localStorage.setItem(LAYERS_KEY, JSON.stringify(layers));
  } catch {
    // localStorage bị chặn: chỉ mất ghi nhớ lựa chọn
  }
}

/** Khoá duy nhất trên lịch: sự kiện lặp có nhiều lần cùng id. */
export const eventKey = (e: EventDto) =>
  e.occurrenceDate ? `${e.id}:${e.occurrenceDate}` : String(e.id);

export type CalendarItemKind = 'event' | 'holiday' | 'task';

export function eventInput(e: EventDto): EventInput {
  const color = eventColorStyle(e.color);
  return {
    id: eventKey(e),
    title: e.recurrence ? `↻ ${e.title}` : e.title,
    start: e.start,
    // FullCalendar dùng ngày kết thúc KHÔNG tính; API dùng ngày cuối CÓ tính.
    end: e.allDay ? addDays(e.end, 1) : e.end,
    allDay: e.allDay,
    // Sự kiện lặp: sửa qua hộp thoại (để chọn phạm vi), không kéo thả.
    editable: !e.recurrence,
    backgroundColor: color.bg,
    borderColor: color.bg,
    textColor: color.text,
    extendedProps: { kind: 'event' satisfies CalendarItemKind },
  };
}

/** Nhãn âm lịch trong ô ngày: mùng 1 kèm tháng ("1/11", "1/6n"), còn lại chỉ số ngày. */
export function lunarDayLabel(date: string): { text: string; highlight: boolean } {
  const l = solarToLunar(date);
  if (l.day === 1) return { text: `${l.day}/${l.month}${l.leap ? 'n' : ''}`, highlight: true };
  return { text: String(l.day), highlight: l.day === 15 };
}

/** Ngày lễ trong khoảng [from, to] dưới dạng sự kiện cả ngày (chỉ xem). */
export function holidayInputs(from: string, to: string): EventInput[] {
  const result: EventInput[] = [];
  for (let date = from; date <= to; date = addDays(date, 1)) {
    holidaysOn(date).forEach((h, i) => {
      result.push({
        id: `h:${date}:${i}`,
        title: `${h.dayOff ? '🎌' : '🎉'} ${h.name}`,
        start: date,
        allDay: true,
        editable: false,
        backgroundColor: 'transparent',
        borderColor: 'transparent',
        textColor: h.dayOff ? '#fca5a5' : '#fcd34d',
        extendedProps: { kind: 'holiday' satisfies CalendarItemKind },
      });
    });
  }
  return result;
}

/** Việc chưa xong có hạn trong khoảng [from, to]: hạn cả ngày → ô cả ngày, hạn có giờ → mốc giờ. */
export function taskInputs(tasks: readonly TaskDto[], from: string, to: string): EventInput[] {
  const result: EventInput[] = [];
  for (const t of tasks) {
    if (!t.due || t.done) continue;
    const date = t.due.slice(0, 10);
    if (date < from || date > to) continue;
    const allDay = t.due.length === 10;
    const blockEnd = allDay ? null : addMinutes(t.due, TASK_BLOCK_MINUTES);
    result.push({
      id: `t:${t.id}`,
      title: `☐ ${t.title}${t.recurrence ? ' ↻' : ''}`,
      start: t.due,
      ...(blockEnd ? { end: blockEnd.slice(0, 10) === date ? blockEnd : `${date}T23:59` } : {}),
      allDay,
      editable: false,
      backgroundColor: '#1e293b',
      borderColor: t.priority === 'high' ? '#f87171' : '#64748b',
      textColor: '#e2e8f0',
      extendedProps: { kind: 'task' satisfies CalendarItemKind, taskId: t.id },
    });
  }
  return result;
}
