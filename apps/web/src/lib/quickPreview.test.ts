import { parseQuick } from '@mc/shared';
import { describe, expect, it } from 'vitest';
import { quickPreview, quickSegments } from './quickPreview';

const NOW = '2026-12-17T10:00';
const TODAY = '2026-12-17';
const preview = (text: string, kind?: 'event' | 'task') =>
  quickPreview(parseQuick(text, { now: NOW, ...(kind ? { kind } : {}) }), TODAY);

describe('quickPreview', () => {
  it('sự kiện có giờ: ngày, giờ + thời lượng mặc định, địa điểm', () => {
    expect(preview('mai 9h họp nhóm ở phòng 301')).toEqual({
      kind: 'event',
      title: 'Họp nhóm',
      chips: [
        { icon: '📅', label: 'Ngày mai' },
        { icon: '🕘', label: '09:00 · 1 giờ' },
        { icon: '📍', label: 'phòng 301' },
      ],
      warnings: [],
      error: null,
    });
  });

  it('khoảng giờ, nhắc trước, lặp, âm lịch', () => {
    expect(preview('họp 9h-11h mai nhắc trước 30 phút').chips).toEqual([
      { icon: '📅', label: 'Ngày mai' },
      { icon: '🕘', label: '09:00–11:00' },
      { icon: '🔔', label: 'Trước 30 phút' },
    ]);
    const lunar = preview('giỗ ông 10/3 âm hằng năm').chips.map((c) => c.icon);
    expect(lunar).toEqual(['📅', '🕘', '🔁', '🌙']);
  });

  it('việc: giờ nhắc lấy từ hạn', () => {
    expect(preview('30 phút nữa gọi mẹ').chips).toEqual([
      { icon: '📅', label: 'Hôm nay' },
      { icon: '🕘', label: '10:30' },
      { icon: '🔔', label: 'Hôm nay 10:30' },
    ]);
    expect(preview('mua sữa').chips).toEqual([]);
  });

  it('báo lỗi khi chưa tạo được', () => {
    expect(preview('mai 9h').error).toContain('Thiếu nội dung');
    expect(preview('mua sữa', 'event').error).toContain('cần có thời gian');
    expect(preview('mua sữa').error).toBeNull();
  });
});

describe('quickSegments', () => {
  it('tô màu đúng đoạn đã hiểu', () => {
    const text = 'mai 9h họp nhóm';
    expect(quickSegments(text, parseQuick(text, { now: NOW }))).toEqual([
      { text: 'mai', kind: 'date' },
      { text: ' ', kind: null },
      { text: '9h', kind: 'time' },
      { text: ' họp nhóm', kind: null },
    ]);
  });
});
