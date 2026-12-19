import type { BackupStageInput, IcsImportInput } from '@mc/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { eventKeys } from './useEvents';

export const dataKeys = {
  backups: ['backups'] as const,
  icsFeed: ['ics', 'feed'] as const,
};

/** Trạng thái sao lưu; tự làm mới mỗi phút (lượt tự động, file chờ trong restore/). */
export function useBackupStatus() {
  return useQuery({
    queryKey: dataKeys.backups,
    queryFn: api.backups.status,
    refetchInterval: (q) => (q.state.data?.running ? 3000 : 60_000),
  });
}

/** Mutation làm thay đổi trạng thái sao lưu → tải lại khi xong. */
function useBackupMutation<V, R>(fn: (vars: V) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSettled: () => qc.invalidateQueries({ queryKey: dataKeys.backups }),
  });
}

export const useRunBackup = () => useBackupMutation(() => api.backups.run());
export const useStageBackup = () =>
  useBackupMutation((input: BackupStageInput) => api.backups.stage(input));
export const useClearPending = () => useBackupMutation(() => api.backups.clearPending());

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Yêu cầu khởi động lại rồi đợi server bật lại (tiến trình mới: uptime nhỏ hơn thời gian đã đợi). */
export function useRestartServer() {
  return useMutation({
    mutationFn: async () => {
      const started = Date.now();
      await api.system.restart();
      await sleep(1500);
      while (Date.now() - started < 90_000) {
        try {
          const health = await api.system.health();
          if (health.uptimeSec * 1000 <= Date.now() - started) return;
        } catch {
          // Server đang tắt / đang bật lại.
        }
        await sleep(1000);
      }
      throw new Error('Server chưa bật lại sau 90 giây: hãy kiểm tra trên panel.');
    },
  });
}

export function useIcsFeed() {
  return useQuery({ queryKey: dataKeys.icsFeed, queryFn: api.ics.feed });
}

function useFeedMutation(fn: () => ReturnType<typeof api.ics.feed>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (data) => qc.setQueryData(dataKeys.icsFeed, data),
  });
}

export const useEnableIcsFeed = () => useFeedMutation(() => api.ics.enableFeed());
export const useDisableIcsFeed = () => useFeedMutation(() => api.ics.disableFeed());

export function useIcsImport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: IcsImportInput) => api.ics.import(input),
    onSuccess: (result) => {
      if (result.created > 0) return qc.invalidateQueries({ queryKey: eventKeys.all });
    },
  });
}
