import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';

export const weatherKeys = {
  all: ['weather'] as const,
};

/** Làm mới mỗi 10 phút (khớp thời gian server giữ dữ liệu) và khi quay lại tab. */
const REFRESH_MS = 10 * 60_000;

export function useWeather() {
  return useQuery({
    queryKey: weatherKeys.all,
    queryFn: api.weather.get,
    staleTime: 5 * 60_000,
    refetchInterval: REFRESH_MS,
    refetchOnWindowFocus: true,
  });
}
