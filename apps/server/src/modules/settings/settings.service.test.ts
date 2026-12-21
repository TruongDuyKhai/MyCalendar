import { SETTINGS_DEFAULTS } from '@mc/shared';
import { describe, expect, it } from 'vitest';
import { AppError } from '../../lib/errors';
import { createTestContext } from '../../test/helpers';

const at = (wall: string) => Date.parse(`${wall}:00+07:00`);

function setup() {
  const clock = { now: at('2026-12-17T09:00') };
  const { ctx, database } = createTestContext({ now: () => new Date(clock.now) });
  return { svc: ctx.services.settings, clock, database };
}

describe('settings.service', () => {
  it('chưa lưu gì thì dùng mặc định (updatedAt = 0)', () => {
    const { svc } = setup();
    expect(svc.get()).toEqual(SETTINGS_DEFAULTS);
    expect(svc.group('morningDigest')).toEqual({
      value: SETTINGS_DEFAULTS.morningDigest,
      updatedAt: 0,
    });
  });

  it('đổi từng phần; nhóm không đổi thì giữ nguyên updatedAt', () => {
    const { svc, clock } = setup();
    const r = svc.update({ morningDigest: { time: '06:30' }, eveningDigest: { enabled: true } });
    expect(r.morningDigest).toEqual({ enabled: true, time: '06:30' });
    expect(svc.group('morningDigest').updatedAt).toBe(clock.now);
    // eveningDigest gửi giá trị trùng mặc định → không ghi
    expect(svc.group('eveningDigest').updatedAt).toBe(0);

    clock.now = at('2026-12-17T10:00');
    svc.update({ morningDigest: { time: '06:30' } });
    expect(svc.group('morningDigest').updatedAt).toBe(at('2026-12-17T09:00'));

    svc.update({
      weather: { enabled: true, locationName: 'Đà Lạt', latitude: 11.94, longitude: 108.46 },
    });
    expect(svc.get().weather).toEqual({
      enabled: true,
      dashboard: true,
      locationName: 'Đà Lạt',
      latitude: 11.94,
      longitude: 108.46,
    });
  });

  it('từ chối dữ liệu sai, không ghi gì', () => {
    const { svc } = setup();
    for (const bad of [
      { morningDigest: { time: '25:00' } },
      { weather: { locationName: '  ' } },
      { unknown: true },
      'không phải object',
    ]) {
      expect(() => svc.update(bad)).toThrow(AppError);
    }
    expect(svc.get()).toEqual(SETTINGS_DEFAULTS);
  });

  it('giá trị hỏng trong DB → dùng mặc định thay vì lỗi', () => {
    const { svc, database } = setup();
    database.sqlite
      .prepare('insert into settings (key, value, updated_at) values (?, ?, ?)')
      .run('morningDigest', JSON.stringify({ time: 'sáng sớm' }), 1);
    expect(svc.get().morningDigest).toEqual(SETTINGS_DEFAULTS.morningDigest);
  });

  it('nhóm lưu từ bản cũ (thiếu trường mới) vẫn giữ giá trị đã lưu, trường mới lấy mặc định', () => {
    const { svc, database } = setup();
    // Bản <= 0.8.1 chưa có weather.dashboard
    database.sqlite.prepare('insert into settings (key, value, updated_at) values (?, ?, ?)').run(
      'weather',
      JSON.stringify({
        enabled: true,
        locationName: 'Huế',
        latitude: 16.4637,
        longitude: 107.5909,
      }),
      1,
    );
    expect(svc.get().weather).toEqual({
      enabled: true,
      dashboard: true,
      locationName: 'Huế',
      latitude: 16.4637,
      longitude: 107.5909,
    });
  });
});
