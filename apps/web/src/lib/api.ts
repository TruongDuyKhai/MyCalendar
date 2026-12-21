import type {
  ApiErrorBody,
  AppSettings,
  BackupRunDto,
  BackupStageInput,
  BackupStageResult,
  BackupStatusDto,
  CountdownDto,
  DigestKind,
  DigestPreviewResponse,
  EventDto,
  EventEditScope,
  EventPayload,
  HabitDto,
  HabitInput,
  HabitListResponse,
  HabitPatch,
  HealthResponse,
  IcsFeedDto,
  IcsImportInput,
  IcsImportResult,
  LoginInput,
  MeResponse,
  NoteDto,
  NoteFilter,
  NoteInput,
  NoteListResponse,
  NotesSummary,
  QuickCreateResult,
  QuickInput,
  SettingsPatch,
  SystemStatusResponse,
  TaskDto,
  TaskInput,
  TaskListResponse,
  TasksSummary,
  TaskStatus,
  ValidationIssue,
  WeatherResponse,
} from '@mc/shared';

/** Một lần diễn ra của sự kiện lặp + phạm vi áp dụng khi sửa / xoá. */
export interface OccurrenceScope {
  occurrence: string;
  scope: EventEditScope;
}

const scopeQuery = (s?: OccurrenceScope) =>
  s ? `?${new URLSearchParams({ occurrence: s.occurrence, scope: s.scope })}` : '';

/** Lỗi khi gọi API: status = 0 nghĩa là không kết nối được server. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const isUnauthorized = (err: unknown) => err instanceof ApiError && err.status === 401;

/** Thông điệp lỗi để hiển thị, kèm chi tiết từng trường khi lỗi validate. */
export function describeError(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  if (err instanceof ApiError && Array.isArray(err.details)) {
    const issues = (err.details as ValidationIssue[])
      .map((i) => (i.path ? `${i.path}: ${i.message}` : i.message))
      .join('; ');
    if (issues) return `${err.message} (${issues})`;
  }
  return err.message;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined && !headers.has('content-type')) {
    headers.set('content-type', 'application/json');
  }

  let res: Response;
  try {
    res = await fetch(`/api${path}`, { ...init, headers, credentials: 'same-origin' });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Không kết nối được tới server');
  }

  const text = await res.text();
  const data = text ? parseJson(text) : null;
  if (!res.ok) {
    const body = data as Partial<ApiErrorBody> | null;
    // 413 từ nginx (không phải từ server): giới hạn client_max_body_size của site quá nhỏ.
    const fallback =
      res.status === 413
        ? 'File quá lớn: máy chủ web (nginx) từ chối. Tăng client_max_body_size của site.'
        : `Lỗi HTTP ${res.status}`;
    throw new ApiError(
      res.status,
      body?.error?.code ?? 'HTTP_ERROR',
      body?.error?.message ?? fallback,
      body?.error?.details,
    );
  }
  return data as T;
}

const post = <T>(path: string, body?: unknown) =>
  request<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) });
const put = <T>(path: string, body: unknown) =>
  request<T>(path, { method: 'PUT', body: JSON.stringify(body) });
const patch = <T>(path: string, body: unknown) =>
  request<T>(path, { method: 'PATCH', body: JSON.stringify(body) });
const del = (path: string) => request<null>(path, { method: 'DELETE' });

/** Bỏ qua giá trị undefined/rỗng khi dựng query string. */
function toQueryString(params: Record<string, string | number | undefined>): string {
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') sp.set(key, String(value));
  }
  return sp.toString();
}

export type NotesListParams = {
  q?: string;
  tag?: string;
  filter?: NoteFilter;
  eventId?: number;
  limit?: number;
  offset?: number;
};

/** Toàn bộ endpoint, nhóm theo tính năng (khớp với modules/ ở server). */
export const api = {
  auth: {
    me: () => request<MeResponse>('/auth/me'),
    login: (input: LoginInput) => post<MeResponse>('/auth/login', input),
    logout: () => post<{ ok: true }>('/auth/logout'),
  },
  system: {
    status: () => request<SystemStatusResponse>('/system/status'),
    health: () => request<HealthResponse>('/system/health'),
    /** Chỉ được khi server chạy dưới pm2 (BackupStatusDto.canRestart). */
    restart: () => post<{ ok: true }>('/system/restart'),
  },
  events: {
    list: (from: string, to: string) =>
      request<EventDto[]>(`/events?${new URLSearchParams({ from, to })}`),
    upcoming: (days = 7) => request<EventDto[]>(`/events/upcoming?days=${days}`),
    countdowns: () => request<CountdownDto[]>('/events/countdowns'),
    create: (input: EventPayload) => post<EventDto>('/events', input),
    /** scope: sửa / xoá một lần của sự kiện lặp (không có = cả chuỗi hoặc sự kiện thường) */
    update: (id: number, input: EventPayload, scope?: OccurrenceScope) =>
      put<EventDto>(`/events/${id}${scopeQuery(scope)}`, input),
    remove: (id: number, scope?: OccurrenceScope) => del(`/events/${id}${scopeQuery(scope)}`),
  },
  habits: {
    list: () => request<HabitListResponse>('/habits'),
    create: (input: HabitInput) => post<HabitDto>('/habits', input),
    update: (id: number, input: HabitPatch) => patch<HabitDto>(`/habits/${id}`, input),
    remove: (id: number) => del(`/habits/${id}`),
    /** Đánh dấu đã làm / bỏ đánh dấu ngày `date` ('YYYY-MM-DD') */
    setDone: (id: number, date: string, done: boolean) =>
      put<HabitDto>(`/habits/${id}/checkins/${date}`, { done }),
  },
  notes: {
    list: (params: NotesListParams = {}) =>
      request<NoteListResponse>(`/notes?${toQueryString(params)}`),
    summary: () => request<NotesSummary>('/notes/summary'),
    get: (id: number) => request<NoteDto>(`/notes/${id}`),
    create: (input: NoteInput) => post<NoteDto>('/notes', input),
    /** Chỉ gửi trường cần đổi. */
    update: (id: number, input: NoteInput) => patch<NoteDto>(`/notes/${id}`, input),
    remove: (id: number) => del(`/notes/${id}`),
  },
  tasks: {
    list: (params: { status?: TaskStatus; limit?: number; offset?: number } = {}) =>
      request<TaskListResponse>(`/tasks?${toQueryString(params)}`),
    summary: () => request<TasksSummary>('/tasks/summary'),
    get: (id: number) => request<TaskDto>(`/tasks/${id}`),
    create: (input: TaskInput) => post<TaskDto>('/tasks', input),
    /** Chỉ gửi trường cần đổi. `done` = đánh dấu xong / mở lại. */
    update: (id: number, input: TaskInput) => patch<TaskDto>(`/tasks/${id}`, input),
    remove: (id: number) => del(`/tasks/${id}`),
    /** Chuyển ghi chú thành việc (ghi chú bị xoá). */
    fromNote: (noteId: number, input: TaskInput) =>
      post<TaskDto>(`/tasks/from-note/${noteId}`, input),
  },
  quick: {
    /** Tạo sự kiện / việc từ một câu tiếng Việt ("mai 9h họp nhóm"). */
    create: (input: QuickInput) => post<QuickCreateResult>('/quick', input),
  },
  settings: {
    get: () => request<AppSettings>('/settings'),
    update: (input: SettingsPatch) => patch<AppSettings>('/settings', input),
  },
  backups: {
    status: () => request<BackupStatusDto>('/backups'),
    /** Sao lưu ngay: gửi một tin nhắn vào kênh Discord của WEBHOOK_BACKUP. */
    run: () => post<BackupRunDto>('/backups/run'),
    /** Tải các file của một tin nhắn backup về restore/ (thay dữ liệu khi khởi động lại). */
    stage: (input: BackupStageInput) => post<BackupStageResult>('/backups/stage', input),
    clearPending: () => del('/backups/pending'),
  },
  ics: {
    feed: () => request<IcsFeedDto>('/ics/feed'),
    /** Bật, hoặc đổi link (link cũ hết hiệu lực). */
    enableFeed: () => post<IcsFeedDto>('/ics/feed'),
    disableFeed: () => request<IcsFeedDto>('/ics/feed', { method: 'DELETE' }),
    import: (input: IcsImportInput) => post<IcsImportResult>('/ics/import', input),
    exportUrl: '/api/ics/export',
  },
  weather: {
    /** Thời tiết hiện tại + 24 giờ + 7 ngày (server giữ 10 phút, lỗi thì trả dữ liệu cũ kèm stale). */
    get: () => request<WeatherResponse>('/weather'),
  },
  digest: {
    preview: (kind: DigestKind) => request<DigestPreviewResponse>(`/digest/preview?kind=${kind}`),
    send: (kind: DigestKind) => post<{ ok: true; notifier: string }>('/digest/send', { kind }),
  },
};
