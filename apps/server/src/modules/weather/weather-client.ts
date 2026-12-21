import {
  describeWeather,
  type WeatherDayDto,
  type WeatherHourDto,
  type WeatherNowDto,
} from '@mc/shared';
import { z } from 'zod';
import type { Logger } from '../../lib/logger';

/*
 * Thời tiết từ Open-Meteo (miễn phí cho mục đích phi thương mại, không cần API key, dữ liệu CC BY 4.0).
 * Lỗi mạng / timeout / dữ liệu lạ: trả null và ghi log, không ném lỗi ra ngoài.
 */

export interface WeatherDay {
  /** Mã thời tiết WMO */
  weatherCode: number | null;
  tempMax: number | null;
  tempMin: number | null;
  /** Khả năng mưa cao nhất trong ngày (%) */
  precipitationChance: number | null;
}

export interface WeatherLocation {
  latitude: number;
  longitude: number;
}

/** Hiện tại + các giờ tới + các ngày tới (chưa kèm địa điểm / thời điểm lấy). */
export interface WeatherReport {
  current: WeatherNowDto;
  hourly: WeatherHourDto[];
  daily: WeatherDayDto[];
}

export interface WeatherClient {
  /** Dự báo cho ngày `date` ('YYYY-MM-DD' theo múi giờ của app); null nếu không lấy được. Cache 30 phút. */
  forecast(location: WeatherLocation, date: string): Promise<WeatherDay | null>;
  /** Thời tiết hiện tại, 24 giờ và 7 ngày tới; null nếu không lấy được. Không cache (xem weather.service). */
  report(location: WeatherLocation): Promise<WeatherReport | null>;
}

const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
const CACHE_MS = 30 * 60_000;
export const REPORT_HOURS = 24;
export const REPORT_DAYS = 7;

const num = z.number().nullable().optional();
const nums = z.array(z.number().nullable());
const optionalNums = nums.optional();
const strs = z.array(z.string().nullable());

const responseSchema = z.object({
  daily: z.object({
    time: z.array(z.string()),
    weather_code: nums,
    temperature_2m_max: nums,
    temperature_2m_min: nums,
    precipitation_probability_max: optionalNums,
  }),
});

const reportSchema = z.object({
  current: z.object({
    time: z.string(),
    temperature_2m: num,
    relative_humidity_2m: num,
    apparent_temperature: num,
    is_day: num,
    precipitation: num,
    weather_code: num,
    wind_speed_10m: num,
  }),
  hourly: z.object({
    time: z.array(z.string()),
    temperature_2m: optionalNums,
    precipitation_probability: optionalNums,
    weather_code: optionalNums,
    is_day: optionalNums,
  }),
  daily: z.object({
    time: z.array(z.string()),
    weather_code: optionalNums,
    temperature_2m_max: optionalNums,
    temperature_2m_min: optionalNums,
    precipitation_probability_max: optionalNums,
    sunrise: strs.optional(),
    sunset: strs.optional(),
    uv_index_max: optionalNums,
  }),
});

const at = <T>(arr: readonly (T | null)[] | undefined, i: number): T | null => arr?.[i] ?? null;

/**
 * JSON của Open-Meteo → WeatherReport. Giờ đã là giờ wall theo `timezone` gửi lên.
 * Các giờ trước giờ hiện tại bị bỏ (phòng khi Open-Meteo trả từ 0:00), tối đa 24 giờ và 7 ngày.
 */
export function toWeatherReport(json: unknown): WeatherReport {
  const { current: c, hourly: h, daily: d } = reportSchema.parse(json);
  const hourStart = `${c.time.slice(0, 13)}:00`;
  const hourly: WeatherHourDto[] = [];
  h.time.forEach((time, i) => {
    if (time < hourStart || hourly.length >= REPORT_HOURS) return;
    hourly.push({
      time,
      temperature: at(h.temperature_2m, i),
      weatherCode: at(h.weather_code, i),
      precipitationChance: at(h.precipitation_probability, i),
      isDay: at(h.is_day, i) !== 0,
    });
  });
  const daily: WeatherDayDto[] = d.time.slice(0, REPORT_DAYS).map((date, i) => ({
    date,
    weatherCode: at(d.weather_code, i),
    tempMax: at(d.temperature_2m_max, i),
    tempMin: at(d.temperature_2m_min, i),
    precipitationChance: at(d.precipitation_probability_max, i),
    sunrise: at(d.sunrise, i),
    sunset: at(d.sunset, i),
    uvIndexMax: at(d.uv_index_max, i),
  }));
  return {
    current: {
      time: c.time,
      temperature: c.temperature_2m ?? null,
      apparentTemperature: c.apparent_temperature ?? null,
      humidity: c.relative_humidity_2m ?? null,
      weatherCode: c.weather_code ?? null,
      isDay: c.is_day !== 0,
      windSpeed: c.wind_speed_10m ?? null,
      precipitation: c.precipitation ?? null,
    },
    hourly,
    daily,
  };
}

export function createWeatherClient(deps: {
  logger: Logger;
  timezone: string;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
  now?: () => number;
}): WeatherClient {
  const fetchFn = deps.fetchFn ?? fetch;
  const timeoutMs = deps.timeoutMs ?? 5000;
  const now = deps.now ?? Date.now;
  const cache = new Map<string, { at: number; value: WeatherDay }>();

  async function getJson(params: Record<string, string>): Promise<unknown> {
    const url = new URL(FORECAST_URL);
    url.search = new URLSearchParams({ ...params, timezone: deps.timezone }).toString();
    const res = await fetchFn(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) throw new Error(`Open-Meteo trả HTTP ${res.status}`);
    return res.json();
  }

  const coords = (location: WeatherLocation) => ({
    latitude: String(location.latitude),
    longitude: String(location.longitude),
  });

  return {
    async forecast(location, date) {
      const key = `${location.latitude},${location.longitude},${date}`;
      const nowMs = now();
      const hit = cache.get(key);
      if (hit && nowMs - hit.at < CACHE_MS) return hit.value;

      try {
        const json = await getJson({
          ...coords(location),
          daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
          start_date: date,
          end_date: date,
        });
        const { daily } = responseSchema.parse(json);
        const i = daily.time.indexOf(date);
        if (i < 0) throw new Error(`Open-Meteo không có dữ liệu ngày ${date}`);
        const value: WeatherDay = {
          weatherCode: daily.weather_code[i] ?? null,
          tempMax: daily.temperature_2m_max[i] ?? null,
          tempMin: daily.temperature_2m_min[i] ?? null,
          precipitationChance: daily.precipitation_probability_max?.[i] ?? null,
        };
        for (const [k, v] of cache) if (nowMs - v.at >= CACHE_MS) cache.delete(k);
        cache.set(key, { at: nowMs, value });
        return value;
      } catch (err) {
        deps.logger.warn({ err, date }, 'Không lấy được dự báo thời tiết');
        return null;
      }
    },

    async report(location) {
      try {
        const json = await getJson({
          ...coords(location),
          current:
            'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m',
          hourly: 'temperature_2m,precipitation_probability,weather_code,is_day',
          forecast_hours: String(REPORT_HOURS),
          daily:
            'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset,uv_index_max',
          forecast_days: String(REPORT_DAYS),
        });
        return toWeatherReport(json);
      } catch (err) {
        deps.logger.warn({ err }, 'Không lấy được thời tiết hiện tại');
        return null;
      }
    },
  };
}

/** "🌦️ Hà Nội: Mưa phùn · 15–19°C · khả năng mưa 27%" */
export function formatWeatherLine(locationName: string, w: WeatherDay): string {
  const { icon, text } = describeWeather(w.weatherCode);
  const parts = [`${icon} ${locationName}: ${text}`];
  if (w.tempMin !== null && w.tempMax !== null) {
    parts.push(`${Math.round(w.tempMin)}–${Math.round(w.tempMax)}°C`);
  }
  if (w.precipitationChance !== null)
    parts.push(`khả năng mưa ${Math.round(w.precipitationChance)}%`);
  return parts.join(' · ');
}
