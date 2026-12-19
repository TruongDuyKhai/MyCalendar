import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import {
  backupStageSchema,
  ErrorCode,
  type BackupEntryDto,
  type BackupRunDto,
  type BackupStageResult,
  type BackupStatusDto,
  type RestoreResultDto,
} from '@mc/shared';
import type Database from 'better-sqlite3';
import { DISCORD_WEBHOOK_REGEX } from '../../config/env';
import { MIGRATIONS_DIR } from '../../config/paths';
import { AppError, badRequest, fromZodError, notConfigured } from '../../lib/errors';
import type { Logger } from '../../lib/logger';
import { assembleGroup, buildArchive, groupNames, stampToDate, type Archive } from './archive';
import { clearRestoreDir, inspectDatabaseFile, inspectRestoreDir } from './restore';

/*
 * Sao lưu lên Discord: giống phần BACKUP của template-discord-bot (BACKUP.md, B1–B9).
 * - Lần đầu 1 phút sau khi khởi động, sau đó mỗi BACKUP_INTERVAL_HOURS giờ. Không phụ thuộc bot
 *   Discord (gửi qua webhook), nên vẫn sao lưu khi bot không đăng nhập được.
 * - Mỗi lượt: VACUUM INTO (ảnh chụp nhất quán, gộp cả WAL) → hash → gzip → cắt mảnh → MỘT tin nhắn
 *   vào kênh của WEBHOOK_BACKUP. Lỗi chỉ ghi log, không bao giờ làm chết server.
 * Thêm so với template (cho trang Dữ liệu trên web):
 * - ghi danh sách tin đã gửi vào data/backup-index.json (ngoài database: khôi phục không xoá mất nó);
 * - `stage`: tải các file của một tin nhắn backup (qua chính webhook đó) về restore/, kiểm tra đủ
 *   mảnh + checksum trước; việc thay dữ liệu vẫn do restore.ts làm lúc khởi động lại.
 */

const FIRST_RUN_DELAY_MS = 60_000;
const INDEX_KEEP = 100;
const RECENT_SHOWN = 20;
const SEND_TIMEOUT_MS = 5 * 60_000;
const FETCH_TIMEOUT_MS = 2 * 60_000;
const MESSAGE_LINK_RE =
  /^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/channels\/(?:\d{15,25}|@me)\/(\d{15,25})\/(\d{15,25})\/?$/;
const MESSAGE_ID_RE = /^\d{15,25}$/;

interface IndexEntry {
  key: string;
  hash8: string;
  ts: string;
  rawSize: number;
  gzSize: number;
  pieces: number;
  env: boolean;
  messageId: string;
  channelId: string;
  guildId: string | null;
}

interface DiscordMessage {
  id: string;
  channel_id: string;
  attachments?: { filename: string; url: string; size: number }[];
}

export interface BackupServiceDeps {
  /** Kết nối SQLite đang dùng (chụp bằng VACUUM INTO) */
  sqlite: Database.Database;
  /** Đường dẫn file database (':memory:' trong test) */
  databasePath: string;
  envFile: string;
  restoreDir: string;
  tmpDir: string;
  webhookUrl: string | null;
  intervalHours: number;
  logger: Logger;
  /** Server có tự khởi động lại được không (chạy dưới pm2) */
  canRestart?: boolean;
  /** Kết quả khôi phục lúc khởi động (restoreFromDir) */
  lastRestore?: RestoreResultDto | null;
  /** Danh sách tin đã gửi; mặc định cạnh database; null = chỉ giữ trong RAM */
  indexFile?: string | null;
  migrationsDir?: string;
  /** fetch giả lập cho test */
  fetch?: typeof fetch;
  now?: () => Date;
}

const discordError = (message: string) => new AppError(503, ErrorCode.Internal, message);

export function createBackupService(deps: BackupServiceDeps) {
  const { sqlite, logger } = deps;
  const now = deps.now ?? (() => new Date());
  const doFetch = deps.fetch ?? fetch;
  const migrationsDir = deps.migrationsDir ?? MIGRATIONS_DIR;
  const intervalMs = deps.intervalHours * 60 * 60 * 1000;
  const indexFile =
    deps.indexFile !== undefined
      ? deps.indexFile
      : deps.databasePath === ':memory:'
        ? null
        : path.join(path.dirname(deps.databasePath), 'backup-index.json');

  const match = deps.webhookUrl ? DISCORD_WEBHOOK_REGEX.exec(deps.webhookUrl) : null;
  const apiBase = match ? `https://discord.com/api/v10/webhooks/${match[1]}/${match[2]}` : null;

  let running: Promise<BackupRunDto> | null = null;
  let lastRun: BackupRunDto | null = null;
  let timer: NodeJS.Timeout | null = null;
  let nextRunAt: Date | null = null;
  let memoryIndex: IndexEntry[] = [];
  let guildId: string | null | undefined;

  // ── danh sách tin đã gửi ────────────────────────────────────────────────

  function readIndex(): IndexEntry[] {
    if (!indexFile) return memoryIndex;
    try {
      const parsed = JSON.parse(readFileSync(indexFile, 'utf8')) as { entries?: IndexEntry[] };
      return Array.isArray(parsed.entries) ? parsed.entries : [];
    } catch {
      return [];
    }
  }

  function writeIndex(entries: IndexEntry[]): void {
    const kept = entries.slice(-INDEX_KEEP);
    if (!indexFile) {
      memoryIndex = kept;
      return;
    }
    mkdirSync(path.dirname(indexFile), { recursive: true });
    const tmp = `${indexFile}.tmp`;
    writeFileSync(tmp, JSON.stringify({ entries: kept }, null, 2));
    renameSync(tmp, indexFile);
  }

  const messageUrl = (guild: string | null, channelId: string, messageId: string) =>
    guild ? `https://discord.com/channels/${guild}/${channelId}/${messageId}` : null;

  // ── Discord ─────────────────────────────────────────────────────────────

  async function discordFetch(url: string, init: RequestInit, timeoutMs: number) {
    try {
      return await doFetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    } catch (err) {
      throw discordError(`Không kết nối được Discord: ${(err as Error).message}`);
    }
  }

  /** Server (guild) của kênh backup, để ghép link tin nhắn. Hỏi một lần. */
  async function webhookGuild(): Promise<string | null> {
    if (guildId !== undefined || !apiBase) return guildId ?? null;
    try {
      const res = await discordFetch(apiBase, {}, FETCH_TIMEOUT_MS);
      if (!res.ok) return null;
      const info = (await res.json()) as { guild_id?: string | null };
      guildId = info.guild_id ?? null;
    } catch {
      return null;
    }
    return guildId;
  }

  /** B7: một POST multipart, đính kèm env.txt + các mảnh. */
  async function send(archive: Archive): Promise<DiscordMessage> {
    if (!apiBase) throw notConfigured('Chưa đặt WEBHOOK_BACKUP trong .env');
    const form = new FormData();
    form.append('content', archive.content);
    archive.files.forEach((file, i) => {
      form.append(`files[${i}]`, new Blob([new Uint8Array(file.data)]), file.name);
    });
    const res = await discordFetch(
      `${apiBase}?wait=true`,
      { method: 'POST', body: form },
      SEND_TIMEOUT_MS,
    );
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw discordError(`Webhook trả về ${res.status} ${body.slice(0, 200)}`);
    }
    return (await res.json()) as DiscordMessage;
  }

  // ── sao lưu ─────────────────────────────────────────────────────────────

  /** B2: ảnh chụp nhất quán (gộp cả WAL, bỏ trang trống) bằng VACUUM INTO. */
  function snapshot(): Buffer {
    rmSync(deps.tmpDir, { recursive: true, force: true });
    mkdirSync(deps.tmpDir, { recursive: true });
    const file = path.join(deps.tmpDir, 'snapshot.sqlite');
    sqlite.exec(`VACUUM INTO '${file.replace(/\\/g, '/').replace(/'/g, "''")}'`);
    return readFileSync(file);
  }

  async function runOnce(trigger: BackupRunDto['trigger']): Promise<BackupRunDto> {
    const at = now();
    const base: BackupRunDto = {
      at: at.toISOString(),
      trigger,
      ok: false,
      error: null,
      key: null,
      rawSize: 0,
      gzSize: 0,
      pieces: 0,
      env: false,
      messageUrl: null,
    };
    // B1
    if (!apiBase) return { ...base, error: 'Chưa đặt WEBHOOK_BACKUP trong .env' };
    try {
      const envData = existsSync(deps.envFile) ? readFileSync(deps.envFile) : null;
      if (!envData) logger.warn('Không tìm thấy .env, bản sao lưu này chỉ có database');
      const archive = buildArchive({ db: snapshot(), env: envData, now: at });
      const message = await send(archive);
      const guild = await webhookGuild();
      const entry: IndexEntry = {
        key: archive.key,
        hash8: archive.hash8,
        ts: archive.ts,
        rawSize: archive.rawSize,
        gzSize: archive.gzSize,
        pieces: archive.pieces,
        env: archive.env,
        messageId: message.id,
        channelId: message.channel_id,
        guildId: guild,
      };
      writeIndex([...readIndex(), entry]);
      logger.info(
        { key: archive.key, rawSize: archive.rawSize, pieces: archive.pieces, trigger },
        `Đã gửi bản sao lưu lên Discord (${archive.files.length} file)`,
      );
      return {
        ...base,
        ok: true,
        key: archive.key,
        rawSize: archive.rawSize,
        gzSize: archive.gzSize,
        pieces: archive.pieces,
        env: archive.env,
        messageUrl: messageUrl(guild, message.channel_id, message.id),
      };
    } catch (err) {
      // B9: sao lưu hỏng không bao giờ được làm chết server.
      const error = (err as Error).message;
      logger.warn({ trigger, error }, 'Sao lưu thất bại');
      return { ...base, error };
    } finally {
      rmSync(deps.tmpDir, { recursive: true, force: true }); // B8
    }
  }

  /** Một lượt sao lưu; lượt trước còn chạy thì dùng chung kết quả của nó. */
  async function backupOnce(trigger: BackupRunDto['trigger']): Promise<BackupRunDto> {
    if (running) return running;
    const job = runOnce(trigger).then((r) => {
      lastRun = r;
      return r;
    });
    running = job;
    try {
      return await job;
    } finally {
      running = null;
    }
  }

  function schedule(delayMs: number): void {
    nextRunAt = new Date(now().getTime() + delayMs);
    timer = setTimeout(() => {
      timer = null;
      void backupOnce('auto').finally(() => {
        if (nextRunAt) schedule(intervalMs);
      });
    }, delayMs);
    timer.unref();
  }

  function databaseSize(): number {
    if (deps.databasePath === ':memory:') return 0;
    return ['', '-wal'].reduce((sum, suffix) => {
      const file = `${deps.databasePath}${suffix}`;
      return sum + (existsSync(file) ? statSync(file).size : 0);
    }, 0);
  }

  // ── khôi phục: chuẩn bị file trong restore/ ─────────────────────────────

  function messageIdOf(source: string): string {
    const link = MESSAGE_LINK_RE.exec(source);
    if (link?.[2]) return link[2];
    if (MESSAGE_ID_RE.test(source)) return source;
    throw badRequest(
      'Không nhận ra link tin nhắn. Trên Discord: chuột phải (giữ) tin nhắn backup → Copy Message Link',
    );
  }

  async function download(url: string): Promise<Buffer> {
    const res = await discordFetch(url, {}, FETCH_TIMEOUT_MS);
    if (!res.ok) throw discordError(`Không tải được file từ Discord (${res.status})`);
    return Buffer.from(await res.arrayBuffer());
  }

  return {
    /** Hẹn giờ sao lưu (gọi sau khi server đã chạy). */
    start(): void {
      if (!apiBase) {
        logger.info('Chưa đặt WEBHOOK_BACKUP: không sao lưu tự động');
        return;
      }
      if (timer) return;
      schedule(FIRST_RUN_DELAY_MS);
      logger.info(
        `Hẹn giờ sao lưu: lần đầu sau 1 phút, sau đó mỗi ${deps.intervalHours} giờ (gửi vào kênh Discord)`,
      );
    },

    stop(): void {
      if (timer) clearTimeout(timer);
      timer = null;
      nextRunAt = null;
    },

    backupOnce,

    status(): BackupStatusDto {
      const recent: BackupEntryDto[] = readIndex()
        .slice()
        .reverse()
        .slice(0, RECENT_SHOWN)
        .map((e) => ({
          key: e.key,
          hash8: e.hash8,
          at: stampToDate(e.ts).toISOString(),
          rawSize: e.rawSize,
          gzSize: e.gzSize,
          pieces: e.pieces,
          env: e.env,
          messageId: e.messageId,
          messageUrl: messageUrl(e.guildId, e.channelId, e.messageId),
        }));
      return {
        configured: apiBase !== null,
        intervalHours: deps.intervalHours,
        running: running !== null,
        nextRunAt: nextRunAt?.toISOString() ?? null,
        lastRun,
        recent,
        pending: inspectRestoreDir(deps.restoreDir),
        lastRestore: deps.lastRestore ?? null,
        canRestart: deps.canRestart ?? false,
        databaseSize: databaseSize(),
      };
    },

    /**
     * Tải các file của một tin nhắn backup về restore/ (thay mọi file backup đang chờ ở đó).
     * Kiểm tra đủ mảnh, checksum, đúng database MyCelendar trước khi ghi. Dữ liệu được thay khi
     * server khởi động lại.
     */
    async stage(input: unknown): Promise<BackupStageResult> {
      const parsed = backupStageSchema.safeParse(input);
      if (!parsed.success) throw fromZodError(parsed.error);
      if (!apiBase) throw notConfigured('Chưa đặt WEBHOOK_BACKUP trong .env');
      const { source, includeEnv } = parsed.data;
      const messageId = messageIdOf(source);

      const res = await discordFetch(`${apiBase}/messages/${messageId}`, {}, FETCH_TIMEOUT_MS);
      if (res.status === 404) {
        throw badRequest(
          'Webhook sao lưu không đọc được tin nhắn này: chỉ đọc được tin do chính webhook này gửi. ' +
            'Với tin khác: tải các file về, đặt vào thư mục restore/ của server rồi khởi động lại.',
        );
      }
      if (!res.ok) throw discordError(`Discord trả về ${res.status} khi đọc tin nhắn`);
      const message = (await res.json()) as DiscordMessage;
      const attachments = new Map((message.attachments ?? []).map((a) => [a.filename, a]));

      const { groups } = groupNames([...attachments.keys()]);
      const group = groups[groups.length - 1];
      if (!group) throw badRequest('Tin nhắn này không có file sao lưu');

      const wanted = [...group.parts.values()];
      if (includeEnv && group.env) wanted.push(group.env);
      const files = new Map<string, Buffer>();
      for (const name of wanted) {
        const attachment = attachments.get(name);
        if (attachment) files.set(name, await download(attachment.url));
      }

      const assembled = assembleGroup(group, (name) => files.get(name) ?? Buffer.alloc(0));
      if (!assembled.ok) throw badRequest(assembled.reason);
      mkdirSync(deps.tmpDir, { recursive: true });
      const check = path.join(deps.tmpDir, 'stage-check.sqlite');
      try {
        writeFileSync(check, assembled.data);
        const problem = inspectDatabaseFile(check, migrationsDir);
        if (problem) throw badRequest(problem);
      } finally {
        rmSync(deps.tmpDir, { recursive: true, force: true });
      }

      clearRestoreDir(deps.restoreDir);
      mkdirSync(deps.restoreDir, { recursive: true });
      for (const [name, data] of files) writeFileSync(path.join(deps.restoreDir, name), data);
      const env = includeEnv && group.env !== null;
      logger.warn(
        { key: group.key, env },
        'Đã đặt bản sao lưu vào restore/: áp dụng khi khởi động lại',
      );
      return {
        key: group.key,
        dbSize: assembled.data.length,
        pieces: group.total,
        env,
        files: [...files.keys()].sort(),
      };
    },

    /** Xoá các file backup đang chờ trong restore/. */
    clearPending(): string[] {
      const removed = clearRestoreDir(deps.restoreDir);
      if (removed.length) logger.info({ removed }, 'Đã xoá các file chờ khôi phục trong restore/');
      return removed;
    },
  };
}

export type BackupService = ReturnType<typeof createBackupService>;
