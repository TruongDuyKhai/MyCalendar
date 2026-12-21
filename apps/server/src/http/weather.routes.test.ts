import type { ApiErrorBody, WeatherResponse } from '@mc/shared';
import { describe, expect, it } from 'vitest';
import { hashPassword } from '../lib/password';
import type { WeatherClient } from '../modules/weather/weather-client';
import { createTestContext } from '../test/helpers';
import { createHttpApp } from './app';

const PASSWORD = 'test-password-123';

async function setup(weather?: WeatherClient) {
  const { ctx, runtime } = createTestContext({
    passwordHash: await hashPassword(PASSWORD),
    now: () => new Date('2026-12-21T11:20:00Z'),
    ...(weather ? { weather } : {}),
  });
  const app = createHttpApp(ctx, runtime, { serveWeb: false });
  const login = await app.request('/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ password: PASSWORD }),
  });
  const cookie = (login.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  const req = (url: string, init: RequestInit = {}) =>
    app.request(url, {
      ...init,
      headers: { cookie, 'content-type': 'application/json', ...(init.headers ?? {}) },
    });
  return { app, req };
}

const fakeWeather: WeatherClient = {
  forecast: async () => null,
  report: async () => ({
    current: {
      time: '2026-12-21T18:15',
      temperature: 14.1,
      apparentTemperature: 13.3,
      humidity: 66,
      weatherCode: 0,
      isDay: false,
      windSpeed: 1.8,
      precipitation: 0,
    },
    hourly: [],
    daily: [],
  }),
};

describe('API /api/weather', () => {
  it('cần đăng nhập', async () => {
    const { app } = await setup(fakeWeather);
    expect((await app.request('/api/weather')).status).toBe(401);
  });

  it('trả thời tiết theo địa điểm trong cài đặt; tắt trên Tổng quan thì report = null', async () => {
    const { req } = await setup(fakeWeather);
    const res = await req('/api/weather');
    expect(res.status).toBe(200);
    const body = (await res.json()) as WeatherResponse;
    expect(body.enabled).toBe(true);
    expect(body.report).toMatchObject({
      location: { name: 'Hà Nội' },
      current: { temperature: 14.1, isDay: false },
      fetchedAt: '2026-12-21T11:20:00.000Z',
      stale: false,
    });

    await req('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify({ weather: { dashboard: false } }),
    });
    expect(await (await req('/api/weather')).json()).toEqual({ enabled: false, report: null });
  });

  it('Open-Meteo lỗi, chưa có dữ liệu cũ → 503 SERVICE_UNAVAILABLE', async () => {
    const { req } = await setup(); // mặc định của test: luôn "không lấy được"
    const res = await req('/api/weather');
    expect(res.status).toBe(503);
    expect(((await res.json()) as ApiErrorBody).error.code).toBe('SERVICE_UNAVAILABLE');
  });
});
