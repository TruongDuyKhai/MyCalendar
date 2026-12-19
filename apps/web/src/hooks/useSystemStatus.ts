import { DEFAULT_TIMEZONE } from '@mc/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';

export const systemKeys = {
  status: ['system', 'status'] as const,
};

export function useSystemStatus() {
  return useQuery({
    queryKey: systemKeys.status,
    queryFn: api.system.status,
    refetchInterval: 15_000,
  });
}

/** Múi giờ của server (APP_TIMEZONE); không tự làm mới định kỳ như useSystemStatus. */
export function useAppTimezone(): string {
  const query = useQuery({
    queryKey: systemKeys.status,
    queryFn: api.system.status,
    staleTime: 5 * 60_000,
    select: (data) => data.timezone,
  });
  return query.data ?? DEFAULT_TIMEZONE;
}
