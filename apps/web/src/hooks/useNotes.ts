import type { NoteDto, NoteFilter, NoteInput } from '@mc/shared';
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { api, type NotesListParams } from '../lib/api';

export const NOTES_PAGE_SIZE = 30;

export interface NotesListFilter {
  q: string;
  filter: NoteFilter;
  tag: string | null;
}

export const noteKeys = {
  all: ['notes'] as const,
  list: (f: NotesListFilter) => ['notes', 'list', f] as const,
  preview: (p: NotesListParams) => ['notes', 'preview', p] as const,
  summary: ['notes', 'summary'] as const,
  detail: (id: number) => ['notes', 'detail', id] as const,
};

/**
 * Cập nhật cache sau khi lưu: ghi thẳng bản chi tiết vừa nhận, làm mới mọi truy vấn ghi chú khác.
 * (Không làm mới chi tiết để trình soạn thảo đang mở không bị tải lại.)
 */
export function refreshNoteQueries(qc: QueryClient, saved?: NoteDto) {
  if (saved) qc.setQueryData(noteKeys.detail(saved.id), saved);
  return qc.invalidateQueries({
    queryKey: noteKeys.all,
    predicate: (query) => query.queryKey[1] !== 'detail',
  });
}

/** Danh sách có "Tải thêm" (phân trang theo offset). */
export function useNotesList(f: NotesListFilter) {
  return useInfiniteQuery({
    queryKey: noteKeys.list(f),
    queryFn: ({ pageParam }) =>
      api.notes.list({
        q: f.q || undefined,
        filter: f.filter,
        tag: f.tag ?? undefined,
        limit: NOTES_PAGE_SIZE,
        offset: pageParam,
      }),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((n, p) => n + p.items.length, 0);
      return loaded < last.total ? loaded : undefined;
    },
    placeholderData: keepPreviousData,
  });
}

/** Danh sách ngắn (Tổng quan, hộp thoại sự kiện). */
export function useNotesPreview(params: NotesListParams) {
  return useQuery({ queryKey: noteKeys.preview(params), queryFn: () => api.notes.list(params) });
}

/** Số lượng + tag; tự làm mới để thấy ghi chú lưu nhanh từ Discord. */
export function useNotesSummary() {
  return useQuery({
    queryKey: noteKeys.summary,
    queryFn: api.notes.summary,
    refetchInterval: 60_000,
  });
}

export function useNote(id: number, enabled = true) {
  return useQuery({ queryKey: noteKeys.detail(id), queryFn: () => api.notes.get(id), enabled });
}

export function useCreateNote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: NoteInput) => api.notes.create(input),
    onSuccess: (note) => refreshNoteQueries(qc, note),
  });
}

export function useDeleteNote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.notes.remove(id),
    onSuccess: () => refreshNoteQueries(qc),
  });
}
