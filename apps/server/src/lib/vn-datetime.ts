import {
  lunarToSolar,
  nextSolarOfLunar,
  parseDatePhrase,
  solarToLunar,
  type LunarDate,
} from '@mc/shared';
import { DateTime } from 'luxon';
import { addDaysToWallDate, WALL_DATE_FORMAT } from './time';

/*
 * Phân tích ngày/giờ nhập tay kiểu Việt Nam cho các ô ngày/giờ của lệnh Discord. Cụm tự nhiên hơn
 * ("thứ 6 tuần sau", "cuối tháng", "rằm tháng 8") rơi về parseDatePhrase của bộ hiểu câu (@mc/shared).
 * Hàm thuần: nhận "hôm nay" từ ngoài vào để dễ test.
 */

/** Bỏ dấu tiếng Việt + chữ thường + gộp khoảng trắng. */
export function normalizeVi(input: string): string {
  return input
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const RELATIVE_DAYS: Record<string, number> = {
  'hom nay': 0,
  nay: 0,
  'hom qua': -1,
  mai: 1,
  'ngay mai': 1,
  mot: 2,
  'ngay mot': 2,
  'ngay kia': 2,
};

/** ISO weekday: 1 = Thứ Hai … 7 = Chủ nhật */
const WEEKDAYS: Record<string, number> = {
  t2: 1,
  'thu 2': 1,
  'thu hai': 1,
  t3: 2,
  'thu 3': 2,
  'thu ba': 2,
  t4: 3,
  'thu 4': 3,
  'thu tu': 3,
  t5: 4,
  'thu 5': 4,
  'thu nam': 4,
  t6: 5,
  'thu 6': 5,
  'thu sau': 5,
  t7: 6,
  'thu 7': 6,
  'thu bay': 6,
  cn: 7,
  'chu nhat': 7,
};

function buildDate(year: number, month: number, day: number): string | null {
  const dt = DateTime.fromObject({ year, month, day }, { zone: 'UTC' });
  return dt.isValid ? dt.toFormat(WALL_DATE_FORMAT) : null;
}

/**
 * Hỗ trợ: "hôm nay", "mai", "mốt", "ngày kia", "hôm qua", "thứ 6", "t7", "chủ nhật",
 * "25/12", "25-12", "25/12/2026", "25/12/26", "2026-12-25".
 * Ngày không có năm → lấy lần gần nhất từ hôm nay trở đi.
 * Thứ trong tuần → lần gần nhất từ hôm nay trở đi (hôm nay cũng tính).
 * Trả về 'YYYY-MM-DD' hoặc null.
 */
export function parseVnDate(input: string, today: string): string | null {
  const text = normalizeVi(input).replace(/^ngay\s+(?=\d)/, '');
  if (!text) return null;

  const relative = RELATIVE_DAYS[text];
  if (relative !== undefined) return addDaysToWallDate(today, relative);

  const weekday = WEEKDAYS[text.replace(/^(?:toi|tuan nay)\s+/, '')];
  if (weekday !== undefined) {
    const todayDt = DateTime.fromFormat(today, WALL_DATE_FORMAT, { zone: 'UTC' });
    const diff = (weekday - todayDt.weekday + 7) % 7;
    return addDaysToWallDate(today, diff);
  }

  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  if (m) return buildDate(Number(m[1]), Number(m[2]), Number(m[3]));

  m = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2}|\d{4}))?$/.exec(text);
  if (m) {
    const day = Number(m[1]);
    const month = Number(m[2]);
    if (m[3]) {
      const year = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
      return buildDate(year, month, day);
    }
    const currentYear = Number(today.slice(0, 4));
    const candidate = buildDate(currentYear, month, day);
    if (candidate && candidate >= today) return candidate;
    return buildDate(currentYear + 1, month, day);
  }

  return null;
}

/**
 * Hỗ trợ: "9h", "9h30", "9g15", "09:30", "9", "9 giờ 30", "3h chiều", "8h tối", "11h đêm",
 * "12h trưa", "1h trưa", "9:30 sáng", "2pm".
 * Trả về 'HH:mm' hoặc null.
 */
export function parseVnTime(input: string): string | null {
  const text = normalizeVi(input);
  const m =
    /^(\d{1,2})(?:\s*(?:h|g|:|gio)\s*(\d{1,2})?)?\s*(?:p|phut)?\s*(sang|trua|chieu|toi|dem|am|pm)?$/.exec(
      text,
    );
  if (!m) return null;

  let hour = Number(m[1]);
  const minute = m[2] ? Number(m[2]) : 0;
  const period = m[3];
  if (hour > 23 || minute > 59) return null;

  if (period) {
    if (hour > 12) return null; // "15h chiều" là mâu thuẫn
    switch (period) {
      case 'sang':
      case 'am':
        if (hour === 12) hour = 0;
        break;
      case 'trua':
        if (hour < 11) hour += 12; // 1h trưa → 13:00; 11h/12h trưa giữ nguyên
        break;
      case 'chieu':
      case 'toi':
      case 'pm':
        if (hour < 12) hour += 12;
        break;
      case 'dem':
        if (hour >= 6 && hour < 12)
          hour += 12; // 11h đêm → 23:00; 2h đêm → 02:00
        else if (hour === 12) hour = 0;
        break;
    }
  }

  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

const LUNAR_SUFFIX = /\s*\(?\s*(?:âm lịch|âm|âl|al|am)\s*\)?\s*$/i;

/**
 * Như parseVnDate, nhưng hiểu thêm ngày âm lịch: "10/3 âm", "15/8 âl", "1/1/2027 âm lịch".
 * Âm lịch không có năm → lần gần nhất từ hôm nay trở đi. Trả về ngày dương lịch và ngày âm (nếu có).
 */
export function parseVnDateWithLunar(
  input: string,
  today: string,
): { date: string; lunar: LunarDate | null } | null {
  if (LUNAR_SUFFIX.test(input)) {
    const m = /^(\d{1,2})\s*[/.-]\s*(\d{1,2})(?:\s*[/.-]\s*(\d{4}))?$/.exec(
      input.replace(LUNAR_SUFFIX, '').trim(),
    );
    if (!m) return parseDatePhrase(input, today);
    const day = Number(m[1]);
    const month = Number(m[2]);
    if (day < 1 || day > 30 || month < 1 || month > 12) return null;
    const date = m[3]
      ? lunarToSolar({ day, month, year: Number(m[3]), leap: false })
      : nextSolarOfLunar(day, month, today);
    return date ? { date, lunar: solarToLunar(date) } : null;
  }
  const date = parseVnDate(input, today);
  return date ? { date, lunar: null } : parseDatePhrase(input, today);
}
