import { DEFAULT_TIMEZONE } from '@mc/shared';

export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d} ngày ${h} giờ`;
  if (h > 0) return `${h} giờ ${m} phút`;
  if (m > 0) return `${m} phút`;
  return `${s} giây`;
}

export function formatDateTime(iso: string | null, timeZone = DEFAULT_TIMEZONE): string {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone,
  }).format(new Date(iso));
}

export function formatFullDate(date: Date, timeZone = DEFAULT_TIMEZONE): string {
  return new Intl.DateTimeFormat('vi-VN', { dateStyle: 'full', timeZone }).format(date);
}

/** 'YYYY-MM-DD' của một thời điểm theo múi giờ. */
function dayKey(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/** Thời gian ngắn cho danh sách: hôm nay "14:05", trong năm "17/12", năm khác "17/12/25". */
export function formatShortTime(
  iso: string,
  timeZone = DEFAULT_TIMEZONE,
  now = new Date(),
): string {
  const date = new Date(iso);
  const key = dayKey(date, timeZone);
  const today = dayKey(now, timeZone);
  if (key === today) {
    return new Intl.DateTimeFormat('vi-VN', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);
  }
  const [y, m, d] = key.split('-');
  return key.slice(0, 4) === today.slice(0, 4) ? `${d}/${m}` : `${d}/${m}/${y?.slice(2)}`;
}

/** Giờ của sự kiện được gắn (chuỗi giờ địa phương từ API): "09:00 18/12/2026" hoặc "18/12/2026". */
export function formatWallWhen(start: string, allDay: boolean): string {
  const [y, m, d] = start.slice(0, 10).split('-');
  const date = `${d}/${m}/${y}`;
  return allDay ? date : `${start.slice(11, 16)} ${date}`;
}

/** Lời chào theo giờ wall ('YYYY-MM-DDTHH:mm…'): sáng 4–10h, trưa 11–12h, chiều 13–17h, tối 18–22h, khuya 23–3h. */
export function greetingFor(nowWall: string): string {
  const hour = Number(nowWall.slice(11, 13));
  if (hour >= 4 && hour < 11) return 'Chào buổi sáng 👋';
  if (hour >= 11 && hour < 13) return 'Chào buổi trưa 👋';
  if (hour >= 13 && hour < 18) return 'Chào buổi chiều 👋';
  if (hour >= 18 && hour < 23) return 'Chào buổi tối 👋';
  return 'Khuya rồi, nghỉ sớm nhé 🌙';
}
