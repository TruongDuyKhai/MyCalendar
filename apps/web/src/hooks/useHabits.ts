import type { HabitDto, HabitInput, HabitListResponse, HabitPatch } from '@mc/shared';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';

export const habitKeys = {
  all: ['habits'] as const,
};

export function useHabits() {
  return useQuery({
    queryKey: habitKeys.all,
    queryFn: api.habits.list,
    // "Hôm nay" và chuỗi ngày đổi lúc nửa đêm.
    refetchInterval: 5 * 60_000,
  });
}

/** Thay một thói quen trong cache bằng bản server trả về (không cần tải lại cả danh sách). */
function replaceHabit(qc: QueryClient, habit: HabitDto) {
  qc.setQueryData<HabitListResponse>(habitKeys.all, (old) =>
    old ? { ...old, items: old.items.map((h) => (h.id === habit.id ? habit : h)) } : old,
  );
}

export function useCreateHabit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: HabitInput) => api.habits.create(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: habitKeys.all }),
  });
}

export function useUpdateHabit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: number; input: HabitPatch }) => api.habits.update(v.id, v.input),
    // Lưu trữ / khôi phục đổi thứ tự danh sách → tải lại.
    onSuccess: () => qc.invalidateQueries({ queryKey: habitKeys.all }),
  });
}

export function useDeleteHabit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.habits.remove(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: habitKeys.all }),
  });
}

export function useSetHabitDone() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: number; date: string; done: boolean }) =>
      api.habits.setDone(v.id, v.date, v.done),
    onSuccess: (habit) => replaceHabit(qc, habit),
  });
}
