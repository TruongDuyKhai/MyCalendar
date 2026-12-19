import type { TaskDto, TaskInput } from '@mc/shared';
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { api } from '../lib/api';

export const DONE_PAGE_SIZE = 30;

export const taskKeys = {
  all: ['tasks'] as const,
  open: ['tasks', 'open'] as const,
  done: ['tasks', 'done'] as const,
  detail: (id: number) => ['tasks', 'detail', id] as const,
};

export function refreshTaskQueries(qc: QueryClient, saved?: TaskDto) {
  if (saved) qc.setQueryData(taskKeys.detail(saved.id), saved);
  return qc.invalidateQueries({ queryKey: taskKeys.all });
}

/** Mọi việc chưa xong (đã sắp xếp); tự làm mới để thấy việc thêm / đánh dấu từ Discord. */
export function useOpenTasks() {
  return useQuery({
    queryKey: taskKeys.open,
    queryFn: () => api.tasks.list({ status: 'open', limit: 500 }),
    refetchInterval: 60_000,
  });
}

/** Việc đã xong, mới nhất trước, có "Tải thêm". */
export function useDoneTasks(enabled: boolean) {
  return useInfiniteQuery({
    queryKey: taskKeys.done,
    queryFn: ({ pageParam }) =>
      api.tasks.list({ status: 'done', limit: DONE_PAGE_SIZE, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((n, p) => n + p.items.length, 0);
      return loaded < last.total ? loaded : undefined;
    },
    enabled,
  });
}

export function useTask(id: number, enabled = true) {
  return useQuery({ queryKey: taskKeys.detail(id), queryFn: () => api.tasks.get(id), enabled });
}

export function useCreateTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: TaskInput) => api.tasks.create(input),
    onSuccess: (task) => refreshTaskQueries(qc, task),
  });
}

export function useUpdateTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (args: { id: number; input: TaskInput }) => api.tasks.update(args.id, args.input),
    onSuccess: (task) => refreshTaskQueries(qc, task),
  });
}

export function useDeleteTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.tasks.remove(id),
    onSuccess: () => refreshTaskQueries(qc),
  });
}
