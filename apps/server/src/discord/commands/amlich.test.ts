import { describe, expect, it } from 'vitest';
import { buildLunarInfo } from './amlich';

describe('/amlich', () => {
  it('ngày âm, Can Chi, đếm ngược Tết, ngày lễ sắp tới', () => {
    const text = buildLunarInfo('2026-12-17', '2026-12-17');
    expect(text).toContain('Âm lịch: **Mùng 9 tháng Mười Một năm Bính Ngọ**');
    expect(text).toMatch(/Còn \*\*51\*\* ngày nữa là Tết Đinh Mùi \(06\/02\/2027\)/);
    expect(text).toContain('Giáng sinh');
  });

  it('ngày lễ của chính ngày đó', () => {
    expect(buildLunarInfo('2026-09-25', '2026-09-01')).toContain('🎉 Tết Trung thu');
  });
});
