import type { EventPayload } from '@mc/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type OccurrenceScope } from '../lib/api';
import { noteKeys } from './useNotes';

export const eventKeys = {
  all: ['events'] as const,
  range: (from: string, to: string) => ['events', 'range', from, to] as const,
  upcoming: (days: number) => ['events', 'upcoming', days] as const,
  countdowns: ['events', 'countdowns'] as const,
};

export interface DateRange {
  from: string;
  to: string;
}

/** Sự kiện giao với khoảng ngày (cả hai đầu đều tính). */
export function useEventsInRange(range: DateRange | null) {
  return useQuery({
    queryKey: range ? eventKeys.range(range.from, range.to) : eventKeys.range('', ''),
    queryFn: () => (range ? api.events.list(range.from, range.to) : Promise.resolve([])),
    enabled: range !== null,
    // Giữ dữ liệu cũ khi chuyển tháng/tuần để lịch không nháy trắng.
    placeholderData: keepPreviousData,
  });
}

export function useUpcomingEvents(days = 7) {
  return useQuery({
    queryKey: eventKeys.upcoming(days),
    queryFn: () => api.events.upcoming(days),
    refetchInterval: 60_000,
  });
}

/** Sự kiện bật đếm ngược (lần kế tiếp). */
export function useCountdowns() {
  return useQuery({
    queryKey: eventKeys.countdowns,
    queryFn: api.events.countdowns,
    // Số ngày còn lại đổi lúc nửa đêm.
    refetchInterval: 10 * 60_000,
  });
}

function useInvalidateEvents() {
  const qc = useQueryClient();
  // Ghi chú hiển thị tên/giờ sự kiện được gắn → làm mới cả ghi chú.
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: eventKeys.all }),
      qc.invalidateQueries({ queryKey: noteKeys.all }),
    ]);
}

export function useCreateEvent() {
  const invalidate = useInvalidateEvents();
  return useMutation({
    mutationFn: (input: EventPayload) => api.events.create(input),
    onSuccess: invalidate,
  });
}

export function useUpdateEvent() {
  const invalidate = useInvalidateEvents();
  return useMutation({
    mutationFn: (args: { id: number; input: EventPayload; scope?: OccurrenceScope }) =>
      api.events.update(args.id, args.input, args.scope),
    onSuccess: invalidate,
  });
}

export function useDeleteEvent() {
  const invalidate = useInvalidateEvents();
  return useMutation({
    mutationFn: (args: { id: number; scope?: OccurrenceScope }) =>
      api.events.remove(args.id, args.scope),
    onSuccess: invalidate,
  });
}
