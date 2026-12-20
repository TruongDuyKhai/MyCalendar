import { describe, expect, it } from 'vitest';
import { solarToLunar } from '../lunar';
import type { Recurrence } from '../schemas/recurrence';
import { addWallMinutes, addWallMonths } from '../wall-date';
import { parseDatePhrase, parseQuick, type QuickKind, type QuickParse } from './quick-parse';
import {
  QUICK_ERROR_NO_TIME,
  QUICK_ERROR_NO_TITLE,
  quickEventPayload,
  quickTaskInput,
} from './quick-payload';

// Thứ Năm 17/12/2026, 10:00 (9/11 âm). Tuần này: T2 14/12 … CN 20/12; tuần sau: T2 21/12 … CN 27/12.
const NOW = '2026-12-17T10:00';
const q = (text: string, kind?: QuickKind) =>
  parseQuick(text, { now: NOW, ...(kind ? { kind } : {}) });

type Expect = Partial<Omit<QuickParse, 'spans' | 'warnings' | 'lunar' | 'recurrence'>> & {
  recurrence?: Partial<Recurrence> | null;
};

function check(cases: [string, Expect][]) {
  for (const [input, expected] of cases) {
    it(input, () => {
      expect(q(input)).toMatchObject(expected);
    });
  }
}

describe('addWallMinutes / addWallMonths', () => {
  it('qua ngày, qua năm, trừ phút', () => {
    expect(addWallMinutes('2026-12-31T23:30', 45)).toBe('2027-01-01T00:15');
    expect(addWallMinutes('2026-03-01T00:10', -20)).toBe('2026-02-28T23:50');
    expect(addWallMinutes('2026-12-17T10:00', 60 * 24 * 2)).toBe('2026-12-19T10:00');
  });
  it('giữ ngày trong tháng, tháng thiếu thì lấy ngày cuối', () => {
    expect(addWallMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addWallMonths('2026-12-15', 1)).toBe('2027-01-15');
    expect(addWallMonths('2026-01-15', -1)).toBe('2025-12-15');
    expect(addWallMonths('2028-02-29', 12)).toBe('2029-02-28');
  });
});

describe('parseQuick: ví dụ trong PLAN', () => {
  check([
    ['mai 9h họp nhóm', { title: 'Họp nhóm', kind: 'event', date: '2026-12-18', time: '09:00' }],
    [
      'thứ 6 tuần sau 14h30 đi khám',
      { title: 'Đi khám', kind: 'event', date: '2026-12-25', time: '14:30' },
    ],
  ]);
});

describe('parseQuick: ngày', () => {
  check([
    ['hôm nay 20h xem bóng đá', { title: 'Xem bóng đá', date: '2026-12-17', time: '20:00' }],
    ['ngày kia đi Đà Lạt', { title: 'Đi Đà Lạt', date: '2026-12-19', time: null, kind: 'task' }],
    ['mốt đi Đà Lạt', { date: '2026-12-19' }],
    ['thứ 7 này đi Đà Lạt', { date: '2026-12-19' }],
    ['chủ nhật tuần sau đi chơi', { title: 'Đi chơi', date: '2026-12-27' }],
    ['cn đi chơi', { date: '2026-12-20' }],
    ['thứ 5 họp 9h', { date: '2026-12-24', time: '09:00' }], // hôm nay thứ 5 nhưng đã qua 9h
    ['thứ 5 họp 15h', { date: '2026-12-17', time: '15:00' }],
    ['thứ 5 tới họp', { date: '2026-12-24' }],
    ['t2 nộp báo cáo', { title: 'Nộp báo cáo', date: '2026-12-21' }],
    ['thứ hai tuần này', { date: '2026-12-14' }],
    ['nộp báo cáo 25/12', { title: 'Nộp báo cáo', kind: 'task', date: '2026-12-25', time: null }],
    ['sinh nhật mẹ 5/3', { title: 'Sinh nhật mẹ', date: '2027-03-05' }], // đã qua năm nay
    ['5/1/2027 9h họp', { date: '2027-01-05', time: '09:00' }],
    ['2027-01-05 họp', { date: '2027-01-05' }],
    ['ngày 5 tháng 1 năm 2027 họp', { date: '2027-01-05' }],
    ['ngày 20 tháng 12 họp', { date: '2026-12-20' }],
    ['ngày 5 đóng tiền', { title: 'Đóng tiền', date: '2027-01-05' }],
    ['ngày 20 tháng này', { date: '2026-12-20' }],
    ['ngày 3 tháng sau', { date: '2027-01-03' }],
    ['đầu tuần sau gửi hồ sơ', { title: 'Gửi hồ sơ', date: '2026-12-21' }],
    ['cuối tuần dọn nhà', { title: 'Dọn nhà', date: '2026-12-19' }],
    ['giữa tháng sau', { date: '2027-01-15' }],
    ['tuần sau', { date: '2026-12-21' }],
    ['tháng sau', { date: '2027-01-01' }],
    ['sau 3 ngày nộp hồ sơ', { title: 'Nộp hồ sơ', date: '2026-12-20', time: null }],
    ['3 ngày nữa nộp hồ sơ', { title: 'Nộp hồ sơ', date: '2026-12-20' }],
    ['2 tuần nữa', { date: '2026-12-31' }],
  ]);
});

describe('parseQuick: giờ', () => {
  check([
    ['họp lúc 15:30', { title: 'Họp', kind: 'event', date: '2026-12-17', time: '15:30' }],
    ['8h họp', { date: '2026-12-18', time: '08:00' }], // đã qua 8h hôm nay
    ['3h chiều họp', { date: '2026-12-17', time: '15:00' }],
    ['15h chiều họp', { time: '15:00' }],
    ['9 rưỡi họp', { title: 'Họp', time: '09:30', date: '2026-12-18' }],
    ['9h kém 15 họp', { title: 'Họp', time: '08:45' }],
    ['9g15 họp', { time: '09:15' }],
    ['lúc 7 tối gặp bạn', { title: 'Gặp bạn', time: '19:00' }],
    ['8 giờ 30 phút sáng mai họp', { title: 'Họp', date: '2026-12-18', time: '08:30' }],
    ['3pm gọi khách', { title: 'Gọi khách', time: '15:00', date: '2026-12-17' }],
    ['12h trưa ăn cơm', { title: 'Ăn cơm', time: '12:00' }],
    ['11h đêm ngủ', { title: 'Ngủ', time: '23:00' }],
    ['mai tối 8h xem phim', { title: 'Xem phim', date: '2026-12-18', time: '20:00' }],
    ['9h30 sáng thứ 2 họp giao ban', { title: 'Họp giao ban', date: '2026-12-21', time: '09:30' }],
    ['7h họp lớp tối', { title: 'Họp lớp', time: '19:00' }],
    ['22h trực đêm', { title: 'Trực đêm', time: '22:00' }],
  ]);

  it('chỉ ghi buổi → giờ mặc định kèm cảnh báo', () => {
    const p = q('tối mai đi ăn');
    expect(p).toMatchObject({ title: 'Đi ăn', kind: 'event', date: '2026-12-18', time: '19:00' });
    expect(p.warnings.join(' ')).toContain('19:00');
    expect(q('chiều thứ 6 họp lớp')).toMatchObject({
      title: 'Họp lớp',
      date: '2026-12-18',
      time: '14:00',
    });
    expect(q('họp buổi sáng thứ 2')).toMatchObject({
      title: 'Họp',
      date: '2026-12-21',
      time: '08:00',
    });
  });

  it('1-5h không ghi buổi: giữ nguyên, cảnh báo', () => {
    const p = q('gọi điện 3h');
    expect(p).toMatchObject({ time: '03:00', date: '2026-12-18' });
    expect(p.warnings.join(' ')).toContain('3h chiều');
    expect(q('gọi điện 03h').warnings).toEqual([]);
  });

  it('giờ đã qua → cảnh báo', () => {
    expect(q('hôm qua 9h họp').warnings).toContain('Thời gian này đã qua.');
    expect(q('hôm nay 9h họp').warnings).toContain('Thời gian này đã qua.');
    expect(q('mai 9h họp').warnings).toEqual([]);
  });

  it('không nhận giờ sai', () => {
    expect(q('phòng 25h')).toMatchObject({ time: null });
    expect(q('9h70 họp')).toMatchObject({ time: null });
  });
});

describe('parseQuick: tương đối, khoảng, thời lượng', () => {
  check([
    ['30 phút nữa gọi mẹ', { title: 'Gọi mẹ', kind: 'task', date: '2026-12-17', time: '10:30' }],
    ['2 tiếng nữa uống thuốc', { title: 'Uống thuốc', kind: 'task', time: '12:00' }],
    ['nửa tiếng nữa ra ngoài', { title: 'Ra ngoài', time: '10:30' }],
    ['sau 15 phút tắt bếp', { title: 'Tắt bếp', time: '10:15' }],
    ['30p sau nhắc đi tắm', { title: 'Đi tắm', kind: 'task', date: '2026-12-17', time: '10:30' }],
    ['nhắc đi tắm 30p sau', { title: 'Đi tắm', kind: 'task', time: '10:30' }],
    ['2 tiếng sau gọi mẹ', { title: 'Gọi mẹ', kind: 'task', time: '12:00' }],
    ['nửa tiếng sau ra ngoài', { title: 'Ra ngoài', time: '10:30' }],
    ['3 ngày sau nộp bài', { title: 'Nộp bài', date: '2026-12-20', time: null }],
    ['30 phút nữa nhắc gọi mẹ', { title: 'Gọi mẹ', kind: 'task', time: '10:30' }],
    ['mai 9h nhắc gọi mẹ', { title: 'Gọi mẹ', kind: 'task', date: '2026-12-18', time: '09:00' }],
    // "N … sau" là ngày giờ, không phải khoảng thời gian
    ['thứ sáu tuần sau đi khám', { title: 'Đi khám', date: '2026-12-25' }],
    ['ngày 3 tháng sau trả nợ', { title: 'Trả nợ', date: '2027-01-03' }],
    ['học 2 tiếng sau giờ làm', { date: null, durationMinutes: 120 }],
    ['14 tiếng nữa', { date: '2026-12-18', time: '00:00' }],
    ['họp 9h-11h mai', { title: 'Họp', date: '2026-12-18', time: '09:00', endTime: '11:00' }],
    [
      'hội thảo từ 9h đến 11h30 thứ 7',
      { title: 'Hội thảo', date: '2026-12-19', time: '09:00', endTime: '11:30' },
    ],
    ['2-4h chiều học vẽ', { title: 'Học vẽ', time: '14:00', endTime: '16:00', date: '2026-12-17' }],
    ['10h-2h chiều mai hội nghị', { time: '10:00', endTime: '14:00' }],
    ['10-12h mai họp', { time: '10:00', endTime: '12:00' }],
    ['22h-1h trực ca', { title: 'Trực ca', time: '22:00', endTime: '01:00' }],
    ['họp 9h mai trong 2 tiếng', { title: 'Họp', time: '09:00', durationMinutes: 120 }],
    ['học bơi 17h kéo dài 1 tiếng rưỡi', { title: 'Học bơi', durationMinutes: 90 }],
    ['phỏng vấn 14h mất 45 phút', { title: 'Phỏng vấn', time: '14:00', durationMinutes: 45 }],
    ['họp mai 9h 1-2 tiếng', { title: 'Họp', durationMinutes: 120 }],
    [
      'nghỉ phép 24/12 - 26/12',
      { title: 'Nghỉ phép', kind: 'event', date: '2026-12-24', endDate: '2026-12-26' },
    ],
    ['28-30/12 đi Sa Pa', { title: 'Đi Sa Pa', date: '2026-12-28', endDate: '2026-12-30' }],
    ['du lịch từ 30/12 đến 2/1', { title: 'Du lịch', date: '2026-12-30', endDate: '2027-01-02' }],
  ]);
});

describe('parseQuick: "N … sau" chặn khi đứng sau chữ chỉ ngày', () => {
  it('không hiểu thành N năm / N tháng nữa', () => {
    expect(q('tháng 3 năm sau đi Nhật').date).not.toBe('2029-12-17');
    expect(q('25/12 năm sau').date).not.toBe('2038-12-17');
    expect(q('họp lúc 9h sau đó ăn trưa').time).not.toBe('19:00');
  });
});

describe('parseQuick: nhắc trước', () => {
  check([
    ['họp 9h mai nhắc trước 30 phút', { title: 'Họp', remindBefore: 30 }],
    ['khám răng 25/12 9h, nhắc trước 1 ngày', { title: 'Khám răng', remindBefore: 1440 }],
    ['họp 9h mai báo trước 2 tiếng', { remindBefore: 120 }],
    ['họp 9h mai nhắc 15 phút trước', { title: 'Họp', remindBefore: 15 }],
    ['họp 9h mai nhắc đúng giờ', { title: 'Họp', remindBefore: 0 }],
  ]);
});

describe('parseQuick: lặp lại', () => {
  check([
    [
      'mỗi sáng 7h uống thuốc',
      {
        title: 'Uống thuốc',
        date: '2026-12-18',
        time: '07:00',
        recurrence: { freq: 'daily', interval: 1 },
      },
    ],
    [
      'tập gym thứ 2, 4, 6 hằng tuần lúc 18h',
      {
        title: 'Tập gym',
        date: '2026-12-18',
        time: '18:00',
        recurrence: { freq: 'weekly', interval: 1, byWeekday: [1, 3, 5] },
      },
    ],
    [
      'mỗi t3 t5 học tiếng Anh 19h',
      {
        title: 'Học tiếng Anh',
        date: '2026-12-17',
        recurrence: { freq: 'weekly', byWeekday: [2, 4] },
      },
    ],
    [
      'đi làm các ngày thường 8h',
      {
        title: 'Đi làm',
        date: '2026-12-18',
        recurrence: { freq: 'weekly', byWeekday: [1, 2, 3, 4, 5] },
      },
    ],
    [
      'mỗi cuối tuần dọn nhà',
      { title: 'Dọn nhà', date: '2026-12-19', recurrence: { freq: 'weekly', byWeekday: [6, 7] } },
    ],
    [
      'mỗi 2 tuần họp dự án thứ 2 9h',
      { title: 'Họp dự án', date: '2026-12-21', recurrence: { freq: 'weekly', interval: 2 } },
    ],
    [
      'họp team hằng tuần thứ 2 9h',
      { title: 'Họp team', date: '2026-12-21', recurrence: { freq: 'weekly', interval: 1 } },
    ],
    [
      'mỗi tháng ngày 5 đóng tiền nhà',
      { title: 'Đóng tiền nhà', kind: 'task', date: '2027-01-05', recurrence: { freq: 'monthly' } },
    ],
    [
      'sinh nhật mẹ 5/3 hằng năm',
      { title: 'Sinh nhật mẹ', kind: 'event', date: '2027-03-05', recurrence: { freq: 'yearly' } },
    ],
    [
      'uống thuốc mỗi tối 21h, 10 lần',
      { title: 'Uống thuốc', time: '21:00', recurrence: { freq: 'daily', count: 10 } },
    ],
    [
      'chạy bộ hằng ngày 6h đến 31/12',
      {
        title: 'Chạy bộ',
        date: '2026-12-18',
        time: '06:00',
        recurrence: { freq: 'daily', until: '2026-12-31' },
      },
    ],
    ['2 ngày 1 lần tưới cây', { title: 'Tưới cây', recurrence: { freq: 'daily', interval: 2 } }],
  ]);

  it('lặp không ghi ngày bắt đầu từ hôm nay (hoặc mai nếu đã qua giờ)', () => {
    expect(q('hằng ngày 20h đọc sách')).toMatchObject({ date: '2026-12-17', time: '20:00' });
    expect(q('hằng ngày 9h đọc sách')).toMatchObject({ date: '2026-12-18' });
  });

  it('lặp không cảnh báo "đã qua"', () => {
    expect(q('hằng ngày 9h đọc sách').warnings).toEqual([]);
  });
});

describe('parseQuick: âm lịch', () => {
  it('ngày âm + lặp hằng năm theo âm lịch', () => {
    const p = q('giỗ ông 10/3 âm hằng năm');
    expect(p).toMatchObject({
      title: 'Giỗ ông',
      kind: 'event',
      date: '2027-04-16',
      recurrence: { freq: 'yearly', interval: 1, calendar: 'lunar' },
      lunar: { day: 10, month: 3, year: 2027, leap: false },
    });
  });

  it('rằm, mùng', () => {
    const ram = q('đi chơi rằm tháng 8 âm');
    expect(ram.title).toBe('Đi chơi');
    expect(ram.lunar).toMatchObject({ day: 15, month: 8 });
    expect(solarToLunar(ram.date ?? '')).toMatchObject({ day: 15, month: 8 });

    const mung = q('mùng 1 âm đi chùa');
    expect(mung).toMatchObject({ title: 'Đi chùa', kind: 'event' });
    expect(solarToLunar(mung.date ?? '').day).toBe(1);
    expect((mung.date ?? '') >= '2026-12-17').toBe(true);

    expect(q('mùng 5 tháng giêng âm lịch')).toMatchObject({ date: '2027-02-10' });
    expect(q('15/11 âm')).toMatchObject({ date: '2026-12-23' });
  });

  it('mỗi rằm / hằng tháng âm lịch', () => {
    const p = q('mỗi rằm thắp hương');
    expect(p).toMatchObject({
      title: 'Thắp hương',
      date: '2026-12-23',
      recurrence: { freq: 'monthly', calendar: 'lunar' },
    });
    const m = q('thắp hương mùng 1 hằng tháng âm lịch');
    expect(m).toMatchObject({
      title: 'Thắp hương',
      recurrence: { freq: 'monthly', calendar: 'lunar' },
    });
    expect(solarToLunar(m.date ?? '').day).toBe(1);
  });
});

describe('parseQuick: loại, hạn, địa điểm', () => {
  check([
    [
      'việc: mua sữa mai',
      { title: 'Mua sữa', kind: 'task', kindSource: 'explicit', date: '2026-12-18' },
    ],
    ['lịch: gặp khách', { title: 'Gặp khách', kind: 'event', date: null }],
    ['todo gọi lại cho anh Nam', { title: 'Gọi lại cho anh Nam', kind: 'task', date: null }],
    ['event họp cổ đông 9h mai', { title: 'Họp cổ đông', kind: 'event' }],
    [
      'nhắc tôi mai 8h đi chợ',
      { title: 'Đi chợ', kind: 'task', date: '2026-12-18', time: '08:00' },
    ],
    ['nộp báo cáo hạn cuối tháng', { title: 'Nộp báo cáo', kind: 'task', date: '2026-12-31' }],
    ['deadline 20/12 nộp đồ án', { title: 'Nộp đồ án', kind: 'task', date: '2026-12-20' }],
    ['gửi mail trước 17h', { title: 'Gửi mail', kind: 'task', time: '17:00' }],
    ['mua sữa', { title: 'Mua sữa', kind: 'task', date: null, time: null }],
    ['mai 9h họp ở phòng 301', { title: 'Họp', location: 'phòng 301' }],
    [
      'thứ 6 tuần sau 14h30 đi khám ở BV Bạch Mai',
      { title: 'Đi khám', date: '2026-12-25', location: 'BV Bạch Mai' },
    ],
    [
      'ăn tối với Lan tại nhà hàng Sen 19h',
      { title: 'Ăn tối với Lan', time: '19:00', location: 'nhà hàng Sen' },
    ],
    ['gặp khách @ quán cà phê, 15h', { title: 'Gặp khách', location: 'quán cà phê' }],
    ['việc: mua sữa ở Vinmart mai', { title: 'Mua sữa ở Vinmart', location: null }],
    ['nghỉ ở nhà vì ốm', { title: 'Nghỉ ở nhà vì ốm', location: null }], // việc → không tách địa điểm
    ['họp 9h mai tại vì sếp gọi', { title: 'Họp tại vì sếp gọi', location: null }],
    ['gặp chị Mai 9h', { title: 'Gặp chị Mai', date: '2026-12-18' }], // "Mai" viết hoa là tên
    ['Mai 9h họp', { title: 'Họp', date: '2026-12-18' }],
  ]);

  it('ép loại', () => {
    expect(q('mai 9h họp', 'task')).toMatchObject({ kind: 'task', kindSource: 'forced' });
    expect(q('việc: mai 9h họp', 'event')).toMatchObject({ kind: 'event', kindSource: 'forced' });
  });

  it('việc có khoảng giờ → bỏ giờ kết thúc, cảnh báo', () => {
    const p = q('việc: dọn nhà 9h-11h mai');
    expect(p).toMatchObject({ kind: 'task', time: '09:00', endTime: null });
    expect(p.warnings.join(' ')).toContain('Việc cần làm chỉ có hạn');
  });
});

describe('parseQuick: gõ không dấu', () => {
  check([
    ['mai 9h hop nhom', { title: 'Hop nhom', date: '2026-12-18', time: '09:00' }],
    ['thu 6 tuan sau 14h30 di kham', { title: 'Di kham', date: '2026-12-25', time: '14:30' }],
    ['toi mai di an', { title: 'Di an', date: '2026-12-18', time: '19:00' }],
    ['3h chieu hop', { title: 'Hop', time: '15:00' }],
    ['moi sang 7h uong thuoc', { title: 'Uong thuoc', recurrence: { freq: 'daily' } }],
    ['30 phut nua goi me', { title: 'Goi me', time: '10:30' }],
    ['hop tai phong 3 mai 9h', { title: 'Hop', location: 'phong 3' }],
    // từ dễ nhầm khi bỏ dấu không bị hiểu thành thời gian
    ['toi muon di choi', { title: 'Toi muon di choi', date: null, time: null }],
    ['mot cai banh', { title: 'Mot cai banh', date: null }],
    ['sang nha ban', { title: 'Sang nha ban', time: null }],
  ]);
});

describe('parseQuick: span', () => {
  it('đánh dấu đúng vị trí các cụm đã hiểu', () => {
    const text = 'mai 9h họp nhóm';
    const p = q(text);
    expect(p.spans.map((s) => [text.slice(s.start, s.end), s.kind])).toEqual([
      ['mai', 'date'],
      ['9h', 'time'],
    ]);
  });
});

describe('parseDatePhrase', () => {
  it('chỉ nhận cụm toàn là ngày', () => {
    expect(parseDatePhrase('thứ 6 tuần sau', '2026-12-17')).toEqual({
      date: '2026-12-25',
      lunar: null,
    });
    expect(parseDatePhrase('cuối tháng', '2026-12-17')).toEqual({
      date: '2026-12-31',
      lunar: null,
    });
    expect(parseDatePhrase('rằm tháng 8', '2026-12-17')?.lunar).toMatchObject({
      day: 15,
      month: 8,
    });
    expect(parseDatePhrase('mai họp', '2026-12-17')).toBeNull();
    expect(parseDatePhrase('9h', '2026-12-17')).toBeNull();
    expect(parseDatePhrase('hằng ngày', '2026-12-17')).toBeNull();
  });
});

describe('quickEventPayload', () => {
  it('sự kiện có giờ: mặc định 60 phút, không ghi đè nhắc mặc định', () => {
    const r = quickEventPayload(q('mai 9h họp nhóm'));
    expect(r).toEqual({
      ok: true,
      value: {
        title: 'Họp nhóm',
        location: null,
        recurrence: null,
        allDay: false,
        start: '2026-12-18T09:00',
        end: '2026-12-18T10:00',
      },
    });
  });

  it('giờ kết thúc, thời lượng, qua đêm, nhắc trước', () => {
    expect(quickEventPayload(q('họp 9h-11h30 mai'))).toMatchObject({
      value: { start: '2026-12-18T09:00', end: '2026-12-18T11:30' },
    });
    expect(quickEventPayload(q('họp 9h mai trong 2 tiếng'))).toMatchObject({
      value: { end: '2026-12-18T11:00' },
    });
    expect(quickEventPayload(q('22h-1h trực ca'))).toMatchObject({
      value: { start: '2026-12-17T22:00', end: '2026-12-18T01:00' },
    });
    expect(quickEventPayload(q('họp 9h mai nhắc trước 30 phút'))).toMatchObject({
      value: { reminders: [30] },
    });
  });

  it('cả ngày, nhiều ngày, lặp âm lịch', () => {
    expect(quickEventPayload(q('nghỉ phép 24/12 - 26/12'))).toMatchObject({
      value: { allDay: true, start: '2026-12-24', end: '2026-12-26' },
    });
    expect(quickEventPayload(q('giỗ ông 10/3 âm hằng năm'))).toMatchObject({
      value: {
        allDay: true,
        start: '2027-04-16',
        end: '2027-04-16',
        recurrence: { freq: 'yearly', interval: 1, calendar: 'lunar' },
      },
    });
  });

  it('lỗi: thiếu tiêu đề / thiếu thời gian', () => {
    expect(quickEventPayload(q('mai 9h'))).toEqual({ ok: false, error: QUICK_ERROR_NO_TITLE });
    expect(quickEventPayload(q('lịch: gặp khách'))).toEqual({
      ok: false,
      error: QUICK_ERROR_NO_TIME,
    });
  });
});

describe('quickTaskInput', () => {
  it('có giờ → nhắc đúng giờ (hoặc trước N phút)', () => {
    expect(quickTaskInput(q('mai 9h nộp bài', 'task'))).toEqual({
      ok: true,
      value: {
        title: 'Nộp bài',
        due: '2026-12-18T09:00',
        remindAt: '2026-12-18T09:00',
        recurrence: null,
      },
    });
    expect(quickTaskInput(q('mai 9h nộp bài nhắc trước 30 phút', 'task'))).toMatchObject({
      value: { remindAt: '2026-12-18T08:30' },
    });
  });

  it('chỉ có ngày: không nhắc, trừ khi remindDateOnly', () => {
    const p = q('nộp báo cáo 25/12');
    expect(quickTaskInput(p)).toMatchObject({ value: { due: '2026-12-25', remindAt: null } });
    expect(quickTaskInput(p, { remindDateOnly: true })).toMatchObject({
      value: { remindAt: '2026-12-25T08:00' },
    });
    expect(quickTaskInput(q('nộp báo cáo 25/12 nhắc trước 1 ngày'))).toMatchObject({
      value: { remindAt: '2026-12-24T08:00' },
    });
  });

  it('không có hạn', () => {
    expect(quickTaskInput(q('mua sữa'), { remindDateOnly: true })).toEqual({
      ok: true,
      value: { title: 'Mua sữa', due: null, remindAt: null, recurrence: null },
    });
    expect(quickTaskInput(q('mai'))).toEqual({ ok: false, error: QUICK_ERROR_NO_TITLE });
  });
});
