import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';

export const authKeys = {
  all: ['auth'] as const,
  me: ['auth', 'me'] as const,
};

export function useMe() {
  return useQuery({ queryKey: authKeys.me, queryFn: api.auth.me, retry: false, staleTime: 60_000 });
}

export function useLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.auth.login,
    onSuccess: (me) => qc.setQueryData(authKeys.me, me),
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.auth.logout,
    // Xoá toàn bộ cache: dữ liệu cá nhân không được ở lại sau khi đăng xuất.
    onSettled: () => qc.clear(),
  });
}
