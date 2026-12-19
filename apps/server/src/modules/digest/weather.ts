import { z } from 'zod';
import type { Logger } from '../../lib/logger';

/*
 * Dự báo thời tiết theo ngày từ Open-Meteo (miễn phí, không cần API key).
 * Lỗi mạng / timeout không làm hỏng bản tin: trả null và ghi log.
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

export interface WeatherClient {
  /** Dự báo cho ngày `date` ('YYYY-MM-DD' theo múi giờ của app); null nếu không lấy được. */
  forecast(location: WeatherLocation, date: string): Promise<WeatherDay | null>;
}

const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
const CACHE_MS = 30 * 60_000;

const nullableNumbers = z.array(z.number().nullable());
const responseSchema = z.object({
  daily: z.object({
    time: z.array(z.string()),
    weather_code: nullableNumbers,
    temperature_2m_max: nullableNumbers,
    temperature_2m_min: nullableNumbers,
    precipitation_probability_max: nullableNumbers.optional(),
  }),
});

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

  return {
    async forecast(location, date) {
      const key = `${location.latitude},${location.longitude},${date}`;
      const nowMs = now();
      const hit = cache.get(key);
      if (hit && nowMs - hit.at < CACHE_MS) return hit.value;

      const url = new URL(FORECAST_URL);
      url.search = new URLSearchParams({
        latitude: String(location.latitude),
        longitude: String(location.longitude),
        daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
        timezone: deps.timezone,
        start_date: date,
        end_date: date,
      }).toString();

      try {
        const res = await fetchFn(url, { signal: AbortSignal.timeout(timeoutMs) });
        if (!res.ok) throw new Error(`Open-Meteo trả HTTP ${res.status}`);
        const { daily } = responseSchema.parse(await res.json());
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
  };
}

/** Mã WMO → biểu tượng + mô tả tiếng Việt. */
export function describeWeather(code: number | null): { icon: string; text: string } {
  if (code === null) return { icon: '🌡️', text: 'Không rõ' };
  if (code === 0) return { icon: '☀️', text: 'Trời quang' };
  if (code === 1) return { icon: '🌤️', text: 'Ít mây' };
  if (code === 2) return { icon: '⛅', text: 'Mây rải rác' };
  if (code === 3) return { icon: '☁️', text: 'Nhiều mây' };
  if (code === 45 || code === 48) return { icon: '🌫️', text: 'Sương mù' };
  if (code >= 51 && code <= 57) return { icon: '🌦️', text: 'Mưa phùn' };
  if (code === 61) return { icon: '🌧️', text: 'Mưa nhỏ' };
  if (code === 63) return { icon: '🌧️', text: 'Mưa vừa' };
  if (code === 65) return { icon: '🌧️', text: 'Mưa to' };
  if (code === 66 || code === 67) return { icon: '🌧️', text: 'Mưa lạnh' };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86)
    return { icon: '❄️', text: 'Tuyết' };
  if (code === 80) return { icon: '🌦️', text: 'Mưa rào nhẹ' };
  if (code === 81) return { icon: '🌧️', text: 'Mưa rào' };
  if (code === 82) return { icon: '⛈️', text: 'Mưa rào rất to' };
  if (code === 95) return { icon: '⛈️', text: 'Dông' };
  if (code === 96 || code === 99) return { icon: '⛈️', text: 'Dông kèm mưa đá' };
  return { icon: '🌡️', text: `Mã thời tiết ${code}` };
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
