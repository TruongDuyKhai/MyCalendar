import type { WeatherResponse } from '@mc/shared';
import { unavailable } from '../../lib/errors';
import type { SettingsService } from '../settings/settings.service';
import type { WeatherClient, WeatherLocation, WeatherReport } from './weather-client';

/** Dữ liệu "hiện tại" của Open-Meteo đổi mỗi 15 phút: giữ 10 phút rồi mới hỏi lại. */
export const WEATHER_REFRESH_MS = 10 * 60_000;
/** Lấy lỗi thì dùng tạm dữ liệu cũ (đánh dấu `stale`) nếu chưa quá 6 giờ. */
export const WEATHER_STALE_MAX_MS = 6 * 60 * 60_000;
/** Sau một lần lỗi, chờ 1 phút mới thử lại (không dồn request khi Open-Meteo đang trục trặc). */
export const WEATHER_RETRY_MS = 60_000;

export interface WeatherServiceDeps {
  client: Pick<WeatherClient, 'report'>;
  settings: Pick<SettingsService, 'group'>;
  now?: () => Date;
}

interface CacheEntry {
  key: string;
  at: number;
  report: WeatherReport;
}

/**
 * Thời tiết cho thẻ trên Tổng quan, theo địa điểm trong cài đặt `weather`.
 * Một bản cache cho địa điểm đang chọn; nhiều tab hỏi cùng lúc thì dùng chung một request.
 */
export function createWeatherService(deps: WeatherServiceDeps) {
  const now = deps.now ?? (() => new Date());
  let cache: CacheEntry | null = null;
  let lastFailure: { key: string; at: number } | null = null;
  let inflight: { key: string; promise: Promise<WeatherReport | null> } | null = null;

  function load(key: string, location: WeatherLocation): Promise<WeatherReport | null> {
    if (inflight?.key === key) return inflight.promise;
    const promise = deps.client.report(location).finally(() => {
      if (inflight?.promise === promise) inflight = null;
    });
    inflight = { key, promise };
    return promise;
  }

  return {
    async get(): Promise<WeatherResponse> {
      const w = deps.settings.group('weather').value;
      if (!w.dashboard) return { enabled: false, report: null };

      const key = `${w.latitude},${w.longitude}`;
      const respond = (entry: CacheEntry, stale: boolean): WeatherResponse => ({
        enabled: true,
        report: {
          location: { name: w.locationName, latitude: w.latitude, longitude: w.longitude },
          ...entry.report,
          fetchedAt: new Date(entry.at).toISOString(),
          stale,
        },
      });

      const nowMs = now().getTime();
      const cached = cache?.key === key ? cache : null;
      if (cached && nowMs - cached.at < WEATHER_REFRESH_MS) return respond(cached, false);

      const failedRecently = lastFailure?.key === key && nowMs - lastFailure.at < WEATHER_RETRY_MS;
      if (!failedRecently) {
        const report = await load(key, w);
        if (report) {
          cache = { key, at: nowMs, report };
          lastFailure = null;
          return respond(cache, false);
        }
        lastFailure = { key, at: nowMs };
      }

      if (cached && nowMs - cached.at < WEATHER_STALE_MAX_MS) return respond(cached, true);
      throw unavailable('Không lấy được thời tiết từ Open-Meteo, thử lại sau ít phút');
    },
  };
}

export type WeatherService = ReturnType<typeof createWeatherService>;
