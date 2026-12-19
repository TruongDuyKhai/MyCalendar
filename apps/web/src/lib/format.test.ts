import { describe, expect, it } from 'vitest';
import { formatShortTime, formatWallWhen } from './format';

const TZ = 'Asia/Ho_Chi_Minh';
const NOW = new Date('2026-12-17T10:00:00+07:00');

describe('formatShortTime', () => {
  it('hôm nay → giờ, trong năm → ngày/tháng, năm khác → kèm năm (theo múi giờ)', () => {
    expect(formatShortTime('2026-12-17T01:05:00Z', TZ, NOW)).toBe('08:05');
    // 23:30 UTC ngày 16 = 06:30 ngày 17 giờ VN → vẫn là hôm nay
    expect(formatShortTime('2026-12-16T23:30:00Z', TZ, NOW)).toBe('06:30');
    expect(formatShortTime('2026-03-02T05:00:00Z', TZ, NOW)).toBe('02/03');
    expect(formatShortTime('2025-12-31T05:00:00Z', TZ, NOW)).toBe('31/12/25');
  });
});

describe('formatWallWhen', () => {
  it('có giờ / cả ngày', () => {
    expect(formatWallWhen('2026-12-18T09:00', false)).toBe('09:00 18/12/2026');
    expect(formatWallWhen('2026-12-18', true)).toBe('18/12/2026');
  });
});
