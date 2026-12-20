/** Endpoint công khai: chỉ trả thông tin tối thiểu. */
export interface HealthResponse {
  status: 'ok';
  version: string;
  uptimeSec: number;
  /** ISO 8601 */
  serverTime: string;
}

export interface DiscordStatus {
  /** Bot có được cấu hình (DISCORD_TOKEN) hay không */
  enabled: boolean;
  /** Bot đang kết nối tới Discord */
  connected: boolean;
  username: string | null;
  pingMs: number | null;
}

export interface JobStatus {
  name: string;
  description: string;
  cron: string;
  nextRunAt: string | null;
  lastRunAt: string | null;
  lastError: string | null;
  running: boolean;
}

export interface SystemStatusResponse {
  version: string;
  environment: string;
  timezone: string;
  uptimeSec: number;
  serverTime: string;
  discord: DiscordStatus;
  scheduler: { jobs: JobStatus[] };
  notifier: string;
  /** Tóm tắt bằng AI (Gemini): đã đặt GEMINI_API_KEY chưa, dùng model nào */
  ai: AiStatus;
}

export interface AiStatus {
  configured: boolean;
  provider: 'gemini';
  model: string | null;
}
