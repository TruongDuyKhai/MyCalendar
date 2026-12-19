import { describe, expect, it } from 'vitest';
import { createTestContext } from '../../test/helpers';
import {
  escapeText,
  foldLine,
  parseIcs,
  parseProperty,
  unescapeText,
  unfoldLines,
} from './ics-format';
import { convertIcs, parseIcsDuration } from './ics-import';
import { toRrule } from './ics-write';

const TZ = 'Asia/Ho_Chi_Minh';
const NOW = new Date(Date.parse('2026-12-18T09:00:00+07:00'));

const lines = (ics: string) => ics.split('\r\n');

function setup() {
  return createTestContext({ now: () => NOW });
}

describe('ics-format', () => {
  it('escape / unescape giữ nguyên nội dung', () => {
    const text = 'Họp; nhóm, A\\B\nDòng 2';
    expect(escapeText(text)).toBe('Họp\\; nhóm\\, A\\\\B\\nDòng 2');
    expect(unescapeText(escapeText(text))).toBe(text);
  });

  it('gập dòng ≤ 75 byte, không cắt giữa ký tự UTF-8, mở lại ra đúng dòng cũ', () => {
    const line = `SUMMARY:${'Lịch họp tiếng Việt có dấu '.repeat(8)}`;
    const folded = foldLine(line);
    for (const part of folded.split('\r\n'))
      expect(Buffer.byteLength(part)).toBeLessThanOrEqual(75);
    expect(unfoldLines(folded)).toEqual([line]);
  });

  it('đọc property có tham số trong ngoặc kép', () => {
    expect(parseProperty('DTSTART;TZID="Giờ: VN";VALUE=DATE-TIME:20261220T090000')).toEqual({
      name: 'DTSTART',
      params: { TZID: 'Giờ: VN', VALUE: 'DATE-TIME' },
      value: '20261220T090000',
    });
    expect(parseProperty('không có dấu hai chấm')).toBeNull();
  });

  it('đọc cây component', () => {
    const [cal] = parseIcs(
      'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nSUMMARY:A\r\nBEGIN:VALARM\r\nTRIGGER:-PT5M\r\nEND:VALARM\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n',
    );
    expect(cal?.name).toBe('VCALENDAR');
    expect(cal?.components[0]?.name).toBe('VEVENT');
    expect(cal?.components[0]?.components[0]?.props[0]?.value).toBe('-PT5M');
  });

  it('thời lượng', () => {
    expect(parseIcsDuration('-PT30M')).toBe(-30 * 60_000);
    expect(parseIcsDuration('P1D')).toBe(86_400_000);
    expect(parseIcsDuration('P1W')).toBe(7 * 86_400_000);
    expect(parseIcsDuration('PT1H30M')).toBe(90 * 60_000);
    expect(parseIcsDuration('PT0S')).toBe(0);
    expect(parseIcsDuration('P')).toBeNull();
    expect(parseIcsDuration('1H')).toBeNull();
  });
});

describe('ics-write', () => {
  it('RRULE cho các quy tắc của app', () => {
    expect(toRrule({ freq: 'daily', interval: 2, count: 5 }, '2026-12-20', null)).toBe(
      'FREQ=DAILY;INTERVAL=2;COUNT=5',
    );
    expect(toRrule({ freq: 'weekly', interval: 2, byWeekday: [1, 3] }, '2026-12-21', null)).toBe(
      'FREQ=WEEKLY;INTERVAL=2;WKST=MO;BYDAY=MO,WE',
    );
    expect(toRrule({ freq: 'monthly', interval: 1 }, '2027-01-31', '20271231')).toBe(
      'FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1;UNTIL=20271231',
    );
    expect(toRrule({ freq: 'monthly', interval: 1 }, '2027-01-15', null)).toBe('FREQ=MONTHLY');
    expect(
      toRrule({ freq: 'monthly', interval: 1, monthlyBy: 'weekday' }, '2027-01-29', null),
    ).toBe('FREQ=MONTHLY;BYDAY=-1FR');
    expect(
      toRrule({ freq: 'monthly', interval: 1, monthlyBy: 'weekday' }, '2027-01-12', null),
    ).toBe('FREQ=MONTHLY;BYDAY=2TU');
    expect(toRrule({ freq: 'yearly', interval: 1 }, '2028-02-29', null)).toBe(
      'FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=28,29;BYSETPOS=-1',
    );
    expect(
      toRrule({ freq: 'yearly', interval: 1, calendar: 'lunar' }, '2027-02-06', null),
    ).toBeNull();
  });

  it('xuất sự kiện có giờ, cả ngày, lặp, ngày bỏ, âm lịch', () => {
    const { ctx } = setup();
    const ev = ctx.services.events;
    const timed = ev.create(
      {
        title: 'Họp nhóm',
        allDay: false,
        start: '2026-12-20T09:00',
        end: '2026-12-20T10:30',
        location: 'Phòng A, tầng 2',
      },
      'web',
    );
    ev.create({ title: 'Nghỉ phép', allDay: true, start: '2026-12-24', end: '2026-12-26' }, 'web');
    // Bắt đầu Chủ nhật nhưng lặp T2, T4 → DTSTART dời sang Thứ Hai
    const weekly = ev.create(
      {
        title: 'Tập gym',
        allDay: false,
        start: '2026-12-20T18:00',
        end: '2026-12-20T19:00',
        recurrence: { freq: 'weekly', byWeekday: [1, 3], until: '2027-06-30' },
      },
      'web',
    );
    ev.removeOccurrence(weekly.id, '2026-12-23', 'this');
    const lunar = ev.create(
      {
        title: 'Giỗ ông',
        allDay: true,
        start: '2026-12-20',
        recurrence: { freq: 'yearly', calendar: 'lunar' },
      },
      'web',
    );

    const out = lines(ctx.services.ics.exportCalendar());
    expect(out[0]).toBe('BEGIN:VCALENDAR');
    expect(out).toContain('X-WR-TIMEZONE:Asia/Ho_Chi_Minh');
    expect(out).toContain('TZOFFSETTO:+0700');
    expect(out).toContain(`UID:event-${timed.id}@mycelendar`);
    expect(out).toContain('DTSTART;TZID=Asia/Ho_Chi_Minh:20261220T090000');
    expect(out).toContain('DTEND;TZID=Asia/Ho_Chi_Minh:20261220T103000');
    expect(out).toContain('LOCATION:Phòng A\\, tầng 2');
    // Cả ngày: DTEND là ngày SAU ngày cuối
    expect(out).toContain('DTSTART;VALUE=DATE:20261224');
    expect(out).toContain('DTEND;VALUE=DATE:20261227');
    // Lặp
    expect(out).toContain('DTSTART;TZID=Asia/Ho_Chi_Minh:20261221T180000');
    expect(out).toContain('RRULE:FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20270630T165959Z');
    expect(out).toContain('EXDATE;TZID=Asia/Ho_Chi_Minh:20261223T180000');
    // Âm lịch: từng lần một
    const lunarUids = out.filter((l) => l.startsWith(`UID:event-${lunar.id}-`));
    expect(lunarUids[0]).toBe(`UID:event-${lunar.id}-20261220@mycelendar`);
    expect(lunarUids.length).toBeGreaterThanOrEqual(3);
    expect(out.at(-2)).toBe('END:VCALENDAR');
    expect(out.at(-1)).toBe('');
  });
});

const GOOGLE_SAMPLE = [
  'BEGIN:VCALENDAR',
  'PRODID:-//Google Inc//Google Calendar 70.9054//EN',
  'VERSION:2.0',
  'X-WR-TIMEZONE:Asia/Ho_Chi_Minh',
  'BEGIN:VTIMEZONE',
  'TZID:Asia/Ho_Chi_Minh',
  'BEGIN:STANDARD',
  'TZOFFSETFROM:+0700',
  'TZOFFSETTO:+0700',
  'DTSTART:19700101T000000',
  'END:STANDARD',
  'END:VTIMEZONE',
  'BEGIN:VEVENT',
  'DTSTART;TZID=Asia/Ho_Chi_Minh:20261221T090000',
  'DTEND;TZID=Asia/Ho_Chi_Minh:20261221T100000',
  'RRULE:FREQ=WEEKLY;WKST=SU;BYDAY=MO,WE',
  'EXDATE;TZID=Asia/Ho_Chi_Minh:20261223T090000',
  'UID:weekly-1@google.com',
  'SUMMARY:Họp nhóm\\, tuần',
  'DESCRIPTION:Dòng 1\\nDòng 2',
  'LOCATION:Phòng 1',
  'BEGIN:VALARM',
  'ACTION:DISPLAY',
  'TRIGGER:-PT30M',
  'END:VALARM',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'DTSTART;TZID=Asia/Ho_Chi_Minh:20261228T140000',
  'DTEND;TZID=Asia/Ho_Chi_Minh:20261228T150000',
  'RECURRENCE-ID;TZID=Asia/Ho_Chi_Minh:20261228T090000',
  'UID:weekly-1@google.com',
  'SUMMARY:Họp nhóm (dời giờ)',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'DTSTART;VALUE=DATE:19950315',
  'DTEND;VALUE=DATE:19950316',
  'RRULE:FREQ=YEARLY',
  'UID:bday@google.com',
  'SUMMARY:Sinh nhật mẹ',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'DTSTART:20261230T020000Z',
  'DTEND:20261230T033000Z',
  'UID:utc@x',
  'SUMMARY:Gọi khách hàng',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'DTSTART:20260101T020000Z',
  'DTEND:20260101T030000Z',
  'UID:past@x',
  'SUMMARY:Việc cũ',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'DTSTART;VALUE=DATE:20270105',
  'UID:cancel@x',
  'STATUS:CANCELLED',
  'SUMMARY:Đã huỷ',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'DTSTART;TZID=Asia/Ho_Chi_Minh:20270104T070000',
  'DURATION:PT45M',
  'RRULE:FREQ=MONTHLY;BYDAY=MO;BYSETPOS=1',
  'UID:complex@x',
  'SUMMARY:Lặp phức tạp',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'DTSTART;TZID="SE Asia Standard Time":20270106T080000',
  'DTEND;TZID="SE Asia Standard Time":20270106T083000',
  'RRULE:FREQ=DAILY;BYDAY=MO,TU,WE,TH,FR;COUNT=10',
  'UID:weekdays@x',
  'SUMMARY:Tập thể dục',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:bad@x',
  'SUMMARY:Thiếu giờ',
  'END:VEVENT',
  'END:VCALENDAR',
  '',
].join('\r\n');

describe('ics-import', () => {
  const conv = () =>
    convertIcs(GOOGLE_SAMPLE, {
      timezone: TZ,
      nowMs: NOW.getTime(),
      skipPast: true,
      defaultReminders: false,
    });
  const byUid = (uid: string) => conv().candidates.find((c) => c.uid === uid);

  it('đọc đủ sự kiện và trạng thái', () => {
    const c = conv();
    expect(c.isCalendar).toBe(true);
    expect(c.total).toBe(9);
    expect(c.candidates.map((x) => [x.uid, x.status])).toEqual([
      ['weekly-1@google.com', 'new'],
      ['weekly-1@google.com#20261228', 'new'],
      ['bday@google.com', 'new'],
      ['utc@x', 'new'],
      ['past@x', 'past'],
      ['cancel@x', 'cancelled'],
      ['complex@x', 'new'],
      ['weekdays@x', 'new'],
      [expect.stringMatching(/^bad@x$/), 'invalid'],
    ]);
  });

  it('sự kiện lặp: RRULE, EXDATE, lần sửa riêng, nhắc, chữ có escape', () => {
    expect(byUid('weekly-1@google.com')).toMatchObject({
      title: 'Họp nhóm, tuần',
      recurring: true,
      exdates: ['2026-12-23', '2026-12-28'],
      payload: {
        allDay: false,
        start: '2026-12-21T09:00',
        end: '2026-12-21T10:00',
        description: 'Dòng 1\nDòng 2',
        location: 'Phòng 1',
        reminders: [30],
        recurrence: { freq: 'weekly', interval: 1, byWeekday: [1, 3] },
      },
    });
    expect(byUid('weekly-1@google.com#20261228')).toMatchObject({
      recurring: false,
      payload: { start: '2026-12-28T14:00', end: '2026-12-28T15:00' },
    });
  });

  it('cả ngày, giờ UTC, múi giờ Windows, quy tắc không hỗ trợ', () => {
    expect(byUid('bday@google.com')?.payload).toMatchObject({
      allDay: true,
      start: '1995-03-15',
      end: '1995-03-15',
      reminders: [],
      recurrence: { freq: 'yearly', interval: 1 },
    });
    expect(byUid('utc@x')?.payload).toMatchObject({
      start: '2026-12-30T09:00',
      end: '2026-12-30T10:30',
    });
    expect(byUid('weekdays@x')?.payload).toMatchObject({
      start: '2027-01-06T08:00',
      end: '2027-01-06T08:30',
      recurrence: { freq: 'weekly', byWeekday: [1, 2, 3, 4, 5], count: 10 },
    });
    const complex = byUid('complex@x');
    expect(complex?.recurring).toBe(false);
    expect(complex?.note).toMatch(/BYSETPOS/);
    expect(complex?.payload).toMatchObject({ start: '2027-01-04T07:00', end: '2027-01-04T07:45' });
  });

  it('nhắc mặc định khi được chọn, không bỏ sự kiện cũ khi tắt skipPast', () => {
    const c = convertIcs(GOOGLE_SAMPLE, {
      timezone: TZ,
      nowMs: NOW.getTime(),
      skipPast: false,
      defaultReminders: true,
    });
    expect(c.candidates.find((x) => x.uid === 'past@x')?.status).toBe('new');
    expect(c.candidates.find((x) => x.uid === 'utc@x')?.payload?.reminders).toBeUndefined();
  });
});

describe('ics.service', () => {
  it('xem trước, nhập, nhập lại không trùng', () => {
    const { ctx } = setup();
    const ics = ctx.services.ics;

    const preview = ics.import({ content: GOOGLE_SAMPLE, dryRun: true });
    expect(preview.counts).toEqual({ new: 6, exists: 0, past: 1, cancelled: 1, invalid: 1 });
    expect(preview.created).toBe(0);
    expect(ctx.services.events.allRows()).toHaveLength(0);
    expect(preview.items[0]?.status).toBe('new');

    const done = ics.import({ content: GOOGLE_SAMPLE });
    expect(done.created).toBe(6);
    const rows = ctx.services.events.allRows();
    expect(rows).toHaveLength(6);
    expect(rows.every((r) => r.source === 'ics')).toBe(true);
    expect(rows.find((r) => r.icsUid === 'weekly-1@google.com')?.exdates).toEqual([
      '2026-12-23',
      '2026-12-28',
    ]);

    const again = ics.import({ content: GOOGLE_SAMPLE });
    expect(again.counts.exists).toBe(6);
    expect(again.created).toBe(0);
  });

  it('từ chối file không phải lịch', () => {
    const { ctx } = setup();
    expect(() => ctx.services.ics.import({ content: 'xin chào' })).toThrow(/không phải lịch/);
    expect(() => ctx.services.ics.import({ content: '' })).toThrow();
  });

  it('xuất rồi nhập vào nơi khác ra cùng lịch', () => {
    const a = setup().ctx;
    a.services.ics.import({ content: GOOGLE_SAMPLE });
    const b = setup().ctx;
    const result = b.services.ics.import({ content: a.services.ics.exportCalendar() });
    expect(result.counts.new).toBe(6);
    const summary = (rows: ReturnType<typeof a.services.events.allRows>) =>
      rows
        .map((r) => [
          r.title,
          r.allDay,
          r.startAt.getTime(),
          r.endAt.getTime(),
          r.recurrence,
          r.exdates,
        ])
        .sort((x, y) => String(x[0]).localeCompare(String(y[0])));
    expect(summary(b.services.events.allRows())).toEqual(summary(a.services.events.allRows()));
  });

  it('link đăng ký: bật, đổi, tắt, token sai', () => {
    const { ctx } = setup();
    const ics = ctx.services.ics;
    expect(ics.feed()).toEqual({ enabled: false, path: null });
    const on = ics.enableFeed();
    const token = /^\/ics\/(.+)\.ics$/.exec(on.path ?? '')?.[1] ?? '';
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(ics.renderFeed(token)).toContain('BEGIN:VCALENDAR');
    expect(ics.renderFeed(`${token.slice(0, -1)}x`)).toBeNull();
    const rotated = ics.enableFeed();
    expect(rotated.path).not.toBe(on.path);
    expect(ics.renderFeed(token)).toBeNull();
    ics.disableFeed();
    expect(ics.feed().enabled).toBe(false);
    // Token không lộ qua cài đặt
    expect(JSON.stringify(ctx.services.settings.get())).not.toContain('icsFeed');
  });
});
