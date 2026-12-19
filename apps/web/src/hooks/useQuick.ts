import type { QuickCreateResult, QuickInput } from '@mc/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { eventKeys } from './useEvents';
import { taskKeys } from './useTasks';

function useRefreshAfterQuick() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: eventKeys.all }),
      qc.invalidateQueries({ queryKey: taskKeys.all }),
    ]);
}

/** Tạo sự kiện / việc từ một câu (POST /api/quick). */
export function useQuickCreate() {
  const refresh = useRefreshAfterQuick();
  return useMutation({
    mutationFn: (input: QuickInput) => api.quick.create(input),
    onSuccess: refresh,
  });
}

/** Hoàn tác lần nhập nhanh vừa rồi (xoá sự kiện / việc vừa tạo). */
export function useQuickUndo() {
  const refresh = useRefreshAfterQuick();
  return useMutation({
    mutationFn: (r: QuickCreateResult) =>
      r.kind === 'event' ? api.events.remove(r.event.id) : api.tasks.remove(r.task.id),
    onSuccess: refresh,
  });
}
