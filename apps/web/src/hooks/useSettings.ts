import type { DigestKind, SettingsPatch } from '@mc/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';

export const settingsKeys = {
  all: ['settings'] as const,
  preview: (kind: DigestKind) => ['digest', 'preview', kind] as const,
};

export function useSettings() {
  return useQuery({ queryKey: settingsKeys.all, queryFn: api.settings.get });
}

export function useUpdateSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: SettingsPatch) => api.settings.update(input),
    onSuccess: (data) => {
      qc.setQueryData(settingsKeys.all, data);
      // Đổi địa điểm / bật tắt thời tiết thì thẻ trên Tổng quan lấy lại ngay.
      return Promise.all([
        qc.invalidateQueries({ queryKey: ['digest'] }),
        qc.invalidateQueries({ queryKey: ['weather'] }),
      ]);
    },
  });
}

/** Xem trước bản tin (chỉ tải khi được yêu cầu). */
export function useDigestPreview(kind: DigestKind, enabled: boolean) {
  return useQuery({
    queryKey: settingsKeys.preview(kind),
    queryFn: () => api.digest.preview(kind),
    enabled,
    staleTime: 0,
  });
}

export function useSendDigest() {
  return useMutation({ mutationFn: (kind: DigestKind) => api.digest.send(kind) });
}
