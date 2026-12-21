import { describeWeather } from '@mc/shared';
import { describe, expect, it } from 'vitest';
import { createSilentLogger } from '../../lib/logger';
import { createWeatherClient, formatWeatherLine, toWeatherReport } from './weather-client';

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

/** Rút gọn từ một phản hồi thật của Open-Meteo (current + hourly + daily, timezone Asia/Ho_Chi_Minh). */
function reportSample(hours = 26) {
  const time: string[] = [];
  for (let i = 0; i < hours; i++) {
    const h = 16 + i; // bắt đầu 16:00 (trước giờ hiện tại 18:15) để kiểm tra phần bị bỏ
    const day = h < 24 ? '21' : '22';
    time.push(`2026-12-${day}T${String(h % 24).padStart(2, '0')}:00`);
  }
  return {
    latitude: 21.05448,
    longitude: 105.898476,
    timezone: 'Asia/Ho_Chi_Minh',
    current: {
      time: '2026-12-21T18:15',
      interval: 900,
      temperature_2m: 14.1,
      relative_humidity_2m: 66,
      apparent_temperature: 13.3,
      is_day: 0,
      precipitation: 0.0,
      weather_code: 0,
      wind_speed_10m: 1.8,
    },
    hourly: {
      time,
      temperature_2m: time.map((_, i) => 14 + i / 10),
      precipitation_probability: time.map((_, i) => (i === 3 ? null : i)),
      weather_code: time.map(() => 1),
      is_day: time.map((t) => (t.slice(11, 13) >= '07' && t.slice(11, 13) < '17' ? 1 : 0)),
    },
    daily: {
      time: [
        '2026-12-21',
        '2026-12-22',
        '2026-12-23',
        '2026-12-24',
        '2026-12-25',
        '2026-12-26',
        '2026-12-27',
        '2026-12-28',
      ],
      weather_code: [3, 3, 51, 51, 3, 3, 0, 0],
      temperature_2m_max: [16.7, 18.5, 20.0, 23.7, 22.5, 17.8, 18.1, 19],
      temperature_2m_min: [9.4, 10.1, 15.7, 16.2, 16.7, 11.8, 9.7, 10],
      precipitation_probability_max: [0, 0, 8, 13, 18, 0, 0, 0],
      sunrise: ['2026-12-21T06:28', null, '', '', '', '', '', ''],
      sunset: ['2026-12-21T17:20', null, '', '', '', '', '', ''],
      uv_index_max: [5.7, null, 1.25, 4.8, 3.75, 3.95, 5.65, 5],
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

describe('weather client: dự báo theo ngày (bản tin)', () => {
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

describe('weather client: hiện tại + 24 giờ + 7 ngày (web)', () => {
  it('đọc phản hồi: hiện tại, bỏ giờ đã qua, tối đa 24 giờ và 7 ngày, giữ null', () => {
    const r = toWeatherReport(reportSample());
    expect(r.current).toEqual({
      time: '2026-12-21T18:15',
      temperature: 14.1,
      apparentTemperature: 13.3,
      humidity: 66,
      weatherCode: 0,
      isDay: false,
      windSpeed: 1.8,
      precipitation: 0,
    });
    // 16:00, 17:00 đã qua; còn lại 24 giờ từ 18:00 (giờ hiện tại)
    expect(r.hourly).toHaveLength(24);
    expect(r.hourly[0]).toEqual({
      time: '2026-12-21T18:00',
      temperature: 14.2,
      weatherCode: 1,
      precipitationChance: 2,
      isDay: false,
    });
    expect(r.hourly[1]!.precipitationChance).toBeNull();
    expect(r.hourly[23]!.time).toBe('2026-12-22T17:00');
    expect(r.hourly.find((h) => h.time === '2026-12-22T09:00')!.isDay).toBe(true);

    expect(r.daily).toHaveLength(7);
    expect(r.daily[0]).toEqual({
      date: '2026-12-21',
      weatherCode: 3,
      tempMax: 16.7,
      tempMin: 9.4,
      precipitationChance: 0,
      sunrise: '2026-12-21T06:28',
      sunset: '2026-12-21T17:20',
      uvIndexMax: 5.7,
    });
    expect(r.daily[1]).toMatchObject({ sunrise: null, sunset: null, uvIndexMax: null });
    expect(r.daily[6]!.date).toBe('2026-12-27');
  });

  it('thiếu cả mảng (biến không có) → null, không lỗi', () => {
    const s = reportSample(2);
    const r = toWeatherReport({
      current: { time: '2026-12-21T16:00' },
      hourly: { time: s.hourly.time },
      daily: { time: ['2026-12-21'] },
    });
    expect(r.current.temperature).toBeNull();
    expect(r.current.isDay).toBe(true);
    expect(r.hourly[0]).toEqual({
      time: '2026-12-21T16:00',
      temperature: null,
      weatherCode: null,
      precipitationChance: null,
      isDay: true,
    });
    expect(r.daily[0]!.tempMax).toBeNull();
  });

  it('report(): gửi đúng tham số, không cache; lỗi → null', async () => {
    let fail = false;
    const t = setup(() =>
      fail ? new Response('down', { status: 503 }) : Response.json(reportSample()),
    );
    const r = await t.client.report(HANOI);
    expect(r?.current.temperature).toBe(14.1);
    expect(Object.fromEntries(t.calls[0]!.searchParams)).toEqual({
      latitude: '21.0285',
      longitude: '105.8542',
      timezone: 'Asia/Ho_Chi_Minh',
      current:
        'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m',
      hourly: 'temperature_2m,precipitation_probability,weather_code,is_day',
      forecast_hours: '24',
      daily:
        'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset,uv_index_max',
      forecast_days: '7',
    });
    await t.client.report(HANOI);
    expect(t.calls).toHaveLength(2);
    fail = true;
    expect(await t.client.report(HANOI)).toBeNull();
  });
});
