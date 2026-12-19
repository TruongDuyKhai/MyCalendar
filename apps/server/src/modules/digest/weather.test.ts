import { describe, expect, it } from 'vitest';
import { createSilentLogger } from '../../lib/logger';
import { createWeatherClient, describeWeather, formatWeatherLine } from './weather';

const HANOI = { latitude: 21.0285, longitude: 105.8542 };

function sample(date: string) {
  return {
    daily: {
      time: [date],
      weather_code: [51],
      temperature_2m_max: [19.3],
      temperature_2m_min: [15.0],
      precipitation_probability_max: [27],
    },
  };
}

function setup(respond: (url: URL) => Response | Promise<Response>) {
  const calls: URL[] = [];
  const clock = { now: 0 };
  const client = createWeatherClient({
    logger: createSilentLogger(),
    timezone: 'Asia/Ho_Chi_Minh',
    now: () => clock.now,
    fetchFn: (async (input: URL) => {
      calls.push(input);
      return respond(input);
    }) as typeof fetch,
  });
  return { client, calls, clock };
}

describe('weather', () => {
  it('lấy dự báo theo ngày, gửi đúng tham số, có cache 30 phút', async () => {
    const t = setup(() => Response.json(sample('2026-12-18')));
    const w = await t.client.forecast(HANOI, '2026-12-18');
    expect(w).toEqual({ weatherCode: 51, tempMax: 19.3, tempMin: 15, precipitationChance: 27 });
    const url = t.calls[0]!;
    expect(url.origin + url.pathname).toBe('https://api.open-meteo.com/v1/forecast');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      latitude: '21.0285',
      longitude: '105.8542',
      timezone: 'Asia/Ho_Chi_Minh',
      start_date: '2026-12-18',
      end_date: '2026-12-18',
    });

    await t.client.forecast(HANOI, '2026-12-18');
    expect(t.calls).toHaveLength(1);
    t.clock.now = 31 * 60_000;
    await t.client.forecast(HANOI, '2026-12-18');
    expect(t.calls).toHaveLength(2);
  });

  it('lỗi mạng / HTTP / dữ liệu lạ → null, không cache lỗi', async () => {
    let mode: 'error' | 'http' | 'bad' = 'error';
    const t = setup(() => {
      if (mode === 'error') throw new Error('mất mạng');
      if (mode === 'http') return new Response('oops', { status: 500 });
      return Response.json({ hello: 'world' });
    });
    expect(await t.client.forecast(HANOI, '2026-12-18')).toBeNull();
    mode = 'http';
    expect(await t.client.forecast(HANOI, '2026-12-18')).toBeNull();
    mode = 'bad';
    expect(await t.client.forecast(HANOI, '2026-12-18')).toBeNull();
    expect(t.calls).toHaveLength(3);
  });

  it('định dạng dòng thời tiết', () => {
    expect(describeWeather(0).text).toBe('Trời quang');
    expect(describeWeather(95).text).toBe('Dông');
    expect(describeWeather(null).text).toBe('Không rõ');
    expect(
      formatWeatherLine('Hà Nội', {
        weatherCode: 51,
        tempMax: 19.3,
        tempMin: 15,
        precipitationChance: 27,
      }),
    ).toBe('🌦️ Hà Nội: Mưa phùn · 15–19°C · khả năng mưa 27%');
    expect(
      formatWeatherLine('Huế', {
        weatherCode: 3,
        tempMax: null,
        tempMin: null,
        precipitationChance: null,
      }),
    ).toBe('☁️ Huế: Nhiều mây');
  });
});
