import { describe, expect, it } from 'vitest';
import { describeWeather, uvLevel } from './weather';

describe('describeWeather', () => {
  it('mã WMO → biểu tượng + mô tả, ban đêm hiện trăng khi trời quang / ít mây', () => {
    expect(describeWeather(0)).toEqual({ icon: '☀️', text: 'Trời quang' });
    expect(describeWeather(0, false)).toEqual({ icon: '🌙', text: 'Trời quang' });
    expect(describeWeather(1, false).icon).toBe('🌙');
    expect(describeWeather(2, false).icon).toBe('☁️');
    expect(describeWeather(61, false)).toEqual({ icon: '🌧️', text: 'Mưa nhỏ' });
    expect(describeWeather(96).text).toBe('Dông kèm mưa đá');
    expect(describeWeather(null).text).toBe('Không rõ');
    expect(describeWeather(42).text).toBe('Mã thời tiết 42');
  });
});

describe('uvLevel', () => {
  it('theo thang WHO, làm tròn trước khi xếp mức', () => {
    expect(uvLevel(0)).toBe('Thấp');
    expect(uvLevel(2.4)).toBe('Thấp');
    expect(uvLevel(2.5)).toBe('Trung bình');
    expect(uvLevel(5.7)).toBe('Cao');
    expect(uvLevel(8)).toBe('Rất cao');
    expect(uvLevel(11)).toBe('Cực cao');
  });
});
