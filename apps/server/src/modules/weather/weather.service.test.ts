import { describe, expect, it } from 'vitest';
import { AppError } from '../../lib/errors';
import { createTestContext } from '../../test/helpers';
import type { WeatherClient, WeatherLocation, WeatherReport } from './weather-client';

const START = Date.parse('2026-12-21T18:20:00+07:00');
const MIN = 60_000;

function report(temperature: number): WeatherReport {
  return {
    current: {
      time: '2026-12-21T18:15',
      temperature,
      apparentTemperature: temperature - 1,
      humidity: 66,
      weatherCode: 0,
      isDay: false,
      windSpeed: 1.8,
      precipitation: 0,
    },
    hourly: [
      {
        time: '2026-12-21T18:00',
        temperature,
        weatherCode: 0,
        precipitationChance: 0,
        isDay: false,
      },
    ],
    daily: [
      {
        date: '2026-12-21',
        weatherCode: 3,
        tempMax: 16.7,
        tempMin: 9.4,
        precipitationChance: 0,
        sunrise: '2026-12-21T06:28',
        sunset: '2026-12-21T17:20',
        uvIndexMax: 5.7,
      },
    ],
  };
}

function setup() {
  const clock = { now: START };
  const state = { fail: false, temperature: 14 };
  const calls: WeatherLocation[] = [];
  const weather: WeatherClient = {
    forecast: async () => null,
    report: async (location) => {
      calls.push({ latitude: location.latitude, longitude: location.longitude });
      return state.fail ? null : report(state.temperature++);
    },
  };
  const { ctx } = createTestContext({ now: () => new Date(clock.now), weather });
  return { s: ctx.services, clock, state, calls };
}

describe('weather.service', () => {
  it('mặc định hiện trên Tổng quan, địa điểm Hà Nội; tắt thì không gọi Open-Meteo', async () => {
    const t = setup();
    const r = await t.s.weather.get();
    expect(r.enabled).toBe(true);
    expect(r.report).toMatchObject({
      location: { name: 'Hà Nội', latitude: 21.0285, longitude: 105.8542 },
      current: { temperature: 14 },
      fetchedAt: new Date(START).toISOString(),
      stale: false,
    });
    expect(r.report?.hourly).toHaveLength(1);
    expect(r.report?.daily).toHaveLength(1);

    t.s.settings.update({ weather: { dashboard: false } });
    expect(await t.s.weather.get()).toEqual({ enabled: false, report: null });
    expect(t.calls).toHaveLength(1);
  });

  it('giữ 10 phút rồi mới lấy lại; đổi địa điểm thì lấy ngay', async () => {
    const t = setup();
    await t.s.weather.get();
    t.clock.now = START + 9 * MIN;
    expect((await t.s.weather.get()).report?.current.temperature).toBe(14);
    expect(t.calls).toHaveLength(1);

    t.clock.now = START + 10 * MIN;
    expect((await t.s.weather.get()).report?.current.temperature).toBe(15);
    expect(t.calls).toHaveLength(2);

    t.s.settings.update({
      weather: { locationName: 'Đà Lạt', latitude: 11.9404, longitude: 108.4583 },
    });
    const r = await t.s.weather.get();
    expect(r.report?.location.name).toBe('Đà Lạt');
    expect(t.calls.at(-1)).toEqual({ latitude: 11.9404, longitude: 108.4583 });

    // Chỉ đổi tên hiển thị (cùng toạ độ): dùng lại dữ liệu, tên mới
    t.s.settings.update({ weather: { locationName: 'Nhà' } });
    const renamed = await t.s.weather.get();
    expect(renamed.report?.location.name).toBe('Nhà');
    expect(t.calls).toHaveLength(3);
  });

  it('lấy lỗi: dùng dữ liệu cũ (stale) tới 6 giờ, thử lại sau 1 phút; không có gì thì 503', async () => {
    const t = setup();
    t.state.fail = true;
    const first = await t.s.weather.get().catch((e: unknown) => e);
    expect(first).toBeInstanceOf(AppError);
    expect((first as AppError).status).toBe(503);
    expect((first as AppError).code).toBe('SERVICE_UNAVAILABLE');

    // Trong 1 phút sau lỗi không gọi lại
    t.clock.now = START + 30_000;
    await expect(t.s.weather.get()).rejects.toBeInstanceOf(AppError);
    expect(t.calls).toHaveLength(1);

    t.state.fail = false;
    t.clock.now = START + MIN;
    const ok = await t.s.weather.get();
    expect(ok.report?.stale).toBe(false);
    const okAt = t.clock.now;

    t.state.fail = true;
    t.clock.now = okAt + 15 * MIN;
    const stale = await t.s.weather.get();
    expect(stale.report?.stale).toBe(true);
    expect(stale.report?.fetchedAt).toBe(new Date(okAt).toISOString());
    expect(t.calls).toHaveLength(3);

    t.clock.now = okAt + 6 * 60 * MIN;
    await expect(t.s.weather.get()).rejects.toBeInstanceOf(AppError);
  });

  it('nhiều yêu cầu cùng lúc dùng chung một lần gọi', async () => {
    const t = setup();
    const [a, b, c] = await Promise.all([t.s.weather.get(), t.s.weather.get(), t.s.weather.get()]);
    expect(t.calls).toHaveLength(1);
    expect(a.report?.current.temperature).toBe(14);
    expect(b.report?.current.temperature).toBe(14);
    expect(c.report?.current.temperature).toBe(14);
  });
});
