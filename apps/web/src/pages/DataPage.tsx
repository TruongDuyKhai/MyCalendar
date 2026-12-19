import {
  formatBytes,
  ICS_IMPORT_STATUS_LABELS,
  ICS_IMPORT_STATUSES,
  ICS_MAX_BYTES,
  type BackupEntryDto,
  type BackupStatusDto,
  type IcsImportResult,
  type IcsImportStatus,
  type PendingRestoreDto,
  type RestoreResultDto,
} from '@mc/shared';
import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { Button, Card, ErrorBanner, inputClass } from '../components/ui';
import {
  useBackupStatus,
  useClearPending,
  useDisableIcsFeed,
  useEnableIcsFeed,
  useIcsFeed,
  useIcsImport,
  useRestartServer,
  useRunBackup,
  useStageBackup,
} from '../hooks/useData';
import { useAppTimezone } from '../hooks/useSystemStatus';
import { api, describeError } from '../lib/api';
import { formatDateTime, formatWallWhen } from '../lib/format';

const linkButton =
  'inline-flex shrink-0 items-center justify-center rounded-lg px-3 py-1.5 text-sm font-semibold whitespace-nowrap text-slate-300 transition-colors hover:bg-white/5 hover:text-white';
const small = 'px-3 py-1.5';

export function DataPage() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-white">Dữ liệu</h1>
      <BackupCard />
      <IcsFeedCard />
      <IcsImportCard />
    </div>
  );
}

// ── Sao lưu ────────────────────────────────────────────────────────────────

/** '20261218-0630__b7f3a1c9' → ISO của thời điểm sao lưu (UTC). */
function keyTime(key: string): string {
  const ts = key.slice(0, 13);
  return `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}T${ts.slice(9, 11)}:${ts.slice(11, 13)}:00Z`;
}

function formatHours(hours: number): string {
  return hours < 1 ? `${Math.round(hours * 60)} phút` : `${String(hours).replace('.', ',')} giờ`;
}

function BackupCard() {
  const tz = useAppTimezone();
  const status = useBackupStatus();
  const run = useRunBackup();
  const data = status.data;
  const busy = run.isPending || Boolean(data?.running);

  return (
    <Card
      title="Sao lưu & khôi phục"
      action={
        <Button
          variant="secondary"
          className={small}
          disabled={!data?.configured || busy}
          onClick={() => run.mutate(undefined)}
        >
          {busy ? 'Đang sao lưu…' : 'Sao lưu ngay'}
        </Button>
      }
    >
      {status.isError ? (
        <ErrorBanner>Không tải được: {describeError(status.error)}</ErrorBanner>
      ) : !data ? (
        <p className="text-sm text-slate-400">Đang tải…</p>
      ) : (
        <div className="space-y-4">
          {/* Lần khởi động bỏ qua đúng bản đang chờ: banner chờ đã nêu lý do. */}
          {data.lastRestore &&
            !(
              data.lastRestore.status !== 'restored' && data.pending?.key === data.lastRestore.key
            ) && <LastRestore result={data.lastRestore} tz={tz} />}
          {data.pending && (
            <PendingRestore pending={data.pending} canRestart={data.canRestart} tz={tz} />
          )}
          <BackupSummary data={data} tz={tz} />
          {run.isError && <ErrorBanner>{describeError(run.error)}</ErrorBanner>}
          {run.data?.ok && (
            <p className="text-sm text-emerald-300">
              Đã gửi bản sao lưu lên Discord ✓{' '}
              {run.data.messageUrl && (
                <a
                  className="underline"
                  href={run.data.messageUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  Mở tin nhắn
                </a>
              )}
            </p>
          )}
          {data.configured && <RecentBackups recent={data.recent} tz={tz} />}
          {data.configured && <StageFromLink />}
          <p className="text-xs text-slate-500">
            Khôi phục không cần web: tải mọi file của tin nhắn backup, đặt vào thư mục{' '}
            <code>restore/</code> của project trên server (bỏ <code>env.txt</code> nếu muốn giữ{' '}
            <code>.env</code> hiện tại) rồi khởi động lại. Dữ liệu cũ được cất thành{' '}
            <code>*.bak-&lt;thời điểm&gt;</code>; thiếu mảnh hoặc file hỏng thì không đụng gì.
          </p>
        </div>
      )}
    </Card>
  );
}

function BackupSummary(props: { data: BackupStatusDto; tz: string }) {
  const { data, tz } = props;
  if (!data.configured) {
    return (
      <div className="rounded-xl bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
        Chưa đặt <code>WEBHOOK_BACKUP</code> trong <code>.env</code>: dữ liệu đang <b>không</b> được
        sao lưu. Tạo webhook trong một kênh Discord riêng tư (Sửa kênh → Tích hợp → Webhook → Sao
        chép URL), dán vào <code>.env</code> rồi khởi động lại server.
      </div>
    );
  }
  const last = data.lastRun;
  return (
    <div className="space-y-1 text-sm text-slate-400">
      <p>
        Mỗi {formatHours(data.intervalHours)} (lần đầu 1 phút sau khi khởi động), gửi một tin nhắn
        vào kênh Discord qua webhook: database đã nén (cắt mảnh 9 MB) + file <code>.env</code>.
        Database hiện tại: {formatBytes(data.databaseSize)}.
      </p>
      {last && (
        <p className={last.ok ? 'text-slate-300' : 'text-red-300'}>
          Lần gần nhất ({last.trigger === 'auto' ? 'tự động' : 'thủ công'}):{' '}
          {formatDateTime(last.at, tz)}{' '}
          {last.ok
            ? `✓ ${formatBytes(last.rawSize)} → ${formatBytes(last.gzSize)}, ${last.pieces} mảnh`
            : `✗ ${last.error ?? 'lỗi'}`}
        </p>
      )}
      {data.nextRunAt && <p>Lần tới: {formatDateTime(data.nextRunAt, tz)}</p>}
    </div>
  );
}

function RecentBackups(props: { recent: BackupEntryDto[]; tz: string }) {
  const stage = useStageBackup();
  const [confirming, setConfirming] = useState<string | null>(null);
  const [includeEnv, setIncludeEnv] = useState(false);

  if (!props.recent.length) {
    return (
      <p className="text-sm text-slate-400">
        Chưa có bản nào được gửi từ server này. Bấm "Sao lưu ngay" hoặc đợi lượt tự động.
      </p>
    );
  }
  return (
    <div>
      {stage.isError && (
        <div className="mb-2">
          <ErrorBanner>{describeError(stage.error)}</ErrorBanner>
        </div>
      )}
      <ul className="divide-y divide-line/60">
        {props.recent.map((b) => (
          <li key={b.messageId} className="py-2 text-sm">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="min-w-36 font-medium text-slate-100">
                {formatDateTime(b.at, props.tz)}
              </span>
              <span className="text-xs text-slate-500">
                {formatBytes(b.rawSize)} · {b.pieces} mảnh{b.env ? ' · có .env' : ''} · {b.hash8}
              </span>
              <span className="ml-auto flex items-center gap-1">
                {b.messageUrl && (
                  <a className={linkButton} href={b.messageUrl} target="_blank" rel="noreferrer">
                    Discord
                  </a>
                )}
                {confirming !== b.messageId && (
                  <Button
                    variant="ghost"
                    className={small}
                    onClick={() => {
                      setConfirming(b.messageId);
                      setIncludeEnv(false);
                      stage.reset();
                    }}
                  >
                    Khôi phục…
                  </Button>
                )}
              </span>
            </div>
            {confirming === b.messageId && (
              <div className="mt-2 flex flex-wrap items-center gap-3 rounded-lg bg-white/5 px-3 py-2">
                {b.env && (
                  <label className="flex cursor-pointer items-center gap-2 text-slate-200">
                    <input
                      type="checkbox"
                      className="size-4 accent-amber-500"
                      checked={includeEnv}
                      onChange={(e) => setIncludeEnv(e.target.checked)}
                    />
                    Khôi phục cả .env
                  </label>
                )}
                <Button
                  variant="danger"
                  className={small}
                  disabled={stage.isPending}
                  onClick={() =>
                    stage.mutate(
                      { source: b.messageId, includeEnv },
                      { onSuccess: () => setConfirming(null) },
                    )
                  }
                >
                  {stage.isPending ? 'Đang tải và kiểm tra…' : 'Thay dữ liệu bằng bản này'}
                </Button>
                <Button variant="ghost" className={small} onClick={() => setConfirming(null)}>
                  Huỷ
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function StageFromLink() {
  const stage = useStageBackup();
  const [source, setSource] = useState('');
  const [includeEnv, setIncludeEnv] = useState(false);
  return (
    <form
      className="space-y-2 border-t border-line/60 pt-4"
      onSubmit={(e) => {
        e.preventDefault();
        stage.mutate({ source, includeEnv }, { onSuccess: () => setSource('') });
      }}
    >
      <p className="text-sm text-slate-300">
        Khôi phục từ link tin nhắn backup (trên Discord: chuột phải tin nhắn → Copy Message Link):
      </p>
      <div className="flex flex-wrap gap-2">
        <input
          className={`${inputClass} min-w-0 flex-1 font-mono text-xs`}
          placeholder="https://discord.com/channels/…/…/…"
          aria-label="Link tin nhắn backup"
          value={source}
          onChange={(e) => setSource(e.target.value)}
        />
        <Button type="submit" variant="secondary" disabled={!source.trim() || stage.isPending}>
          {stage.isPending ? 'Đang kiểm tra…' : 'Kiểm tra & chuẩn bị'}
        </Button>
      </div>
      <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-200">
        <input
          type="checkbox"
          className="size-4 accent-amber-500"
          checked={includeEnv}
          onChange={(e) => setIncludeEnv(e.target.checked)}
        />
        Khôi phục cả .env (chỉ khi chắc bản đó là cấu hình của chính server này)
      </label>
      {stage.isError && <ErrorBanner>{describeError(stage.error)}</ErrorBanner>}
    </form>
  );
}

function PendingRestore(props: { pending: PendingRestoreDto; canRestart: boolean; tz: string }) {
  const restart = useRestartServer();
  const clear = useClearPending();
  const { pending } = props;
  return (
    <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
      <p className="font-medium text-amber-200">
        ♻️ Đang chờ khôi phục bản{' '}
        {pending.key ? formatDateTime(keyTime(pending.key), props.tz) : ''}
        {pending.env ? ' (database + .env)' : ' (chỉ database)'}
      </p>
      <ul className="mt-1 font-mono text-xs text-amber-100/70">
        {pending.files.map((f) => (
          <li key={f.name}>
            restore/{f.name} · {formatBytes(f.size)}
          </li>
        ))}
      </ul>
      {pending.problem ? (
        <p className="mt-2 text-red-300">
          Sẽ KHÔNG khôi phục: {pending.problem}. Bổ sung file còn thiếu hoặc huỷ.
        </p>
      ) : (
        <p className="mt-2 text-amber-100/80">
          Áp dụng khi server khởi động lại. Sau đó có thể phải đăng nhập lại (phiên đăng nhập nằm
          trong dữ liệu được khôi phục).
        </p>
      )}
      {(restart.isError || clear.isError) && (
        <div className="mt-3">
          <ErrorBanner>{describeError(restart.error ?? clear.error)}</ErrorBanner>
        </div>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {props.canRestart ? (
          <Button
            className={small}
            disabled={restart.isPending || Boolean(pending.problem)}
            onClick={() => restart.mutate(undefined, { onSuccess: () => window.location.reload() })}
          >
            {restart.isPending ? 'Đang khởi động lại…' : 'Khởi động lại ngay'}
          </Button>
        ) : (
          <span className="text-amber-100/80">
            Hãy khởi động lại server: nút Restart trên panel, hoặc dừng rồi chạy lại{' '}
            <code>npm start</code>.
          </span>
        )}
        <Button
          variant="ghost"
          className={small}
          disabled={clear.isPending || restart.isPending}
          onClick={() => clear.mutate(undefined)}
        >
          Huỷ khôi phục
        </Button>
      </div>
    </div>
  );
}

function LastRestore(props: { result: RestoreResultDto; tz: string }) {
  const { result } = props;
  const when = result.key ? formatDateTime(keyTime(result.key), props.tz) : '';
  if (result.status === 'restored') {
    return (
      <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
        ♻️ Lần khởi động này đã khôi phục bản {when}
        {result.env ? ' (database + .env)' : ' (chỉ database)'}. Dữ liệu cũ được cất:{' '}
        <code>{result.bakFiles.join(', ') || 'không có'}</code>.
      </div>
    );
  }
  return (
    <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
      Lúc khởi động có file trong <code>restore/</code> nhưng không khôi phục: {result.message}
    </div>
  );
}

// ── Link đăng ký lịch ─────────────────────────────────────────────────────

function IcsFeedCard() {
  const feed = useIcsFeed();
  const enable = useEnableIcsFeed();
  const disable = useDisableIcsFeed();
  const [copied, setCopied] = useState(false);
  const [confirmRotate, setConfirmRotate] = useState(false);
  const url = feed.data?.path ? `${window.location.origin}${feed.data.path}` : null;
  const local = /^(localhost|127\.|\[::1\])/.test(window.location.hostname);
  const error = enable.error ?? disable.error;

  return (
    <Card
      title="Đăng ký lịch (điện thoại, Google Calendar)"
      action={
        <a className={linkButton} href={api.ics.exportUrl} download>
          Tải file .ics
        </a>
      }
    >
      <p className="mb-4 text-sm text-slate-400">
        Link chỉ đọc: ứng dụng lịch tự cập nhật sự kiện từ MyCelendar (Google Calendar làm mới vài
        giờ một lần). Ai có link đều xem được lịch của bạn, đừng chia sẻ. Lặp theo âm lịch được liệt
        kê từng lần (1 năm trước đến 3 năm sau).
      </p>
      {error && (
        <div className="mb-3">
          <ErrorBanner>{describeError(error)}</ErrorBanner>
        </div>
      )}
      {feed.isError ? (
        <ErrorBanner>Không tải được: {describeError(feed.error)}</ErrorBanner>
      ) : !feed.data ? (
        <p className="text-sm text-slate-400">Đang tải…</p>
      ) : !url ? (
        <Button disabled={enable.isPending} onClick={() => enable.mutate()}>
          Tạo link đăng ký
        </Button>
      ) : (
        <div className="space-y-3">
          <div className="flex gap-2">
            <input
              readOnly
              aria-label="Link đăng ký lịch"
              className={`${inputClass} font-mono text-xs`}
              value={url}
              onFocus={(e) => e.target.select()}
            />
            <Button
              variant="secondary"
              onClick={() =>
                void navigator.clipboard.writeText(url).then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                })
              }
            >
              {copied ? 'Đã chép ✓' : 'Chép'}
            </Button>
          </div>
          {local && (
            <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
              Đang mở web bằng địa chỉ trên máy này: ứng dụng lịch bên ngoài không truy cập được
              link. Mở web qua domain thật (HTTPS) rồi chép link ở đó.
            </p>
          )}
          <ul className="list-disc space-y-1 pl-5 text-xs text-slate-400">
            <li>
              <b className="text-slate-300">Google Calendar</b> (trên máy tính): Cài đặt → Thêm lịch
              → Từ URL → dán link. Lịch sẽ hiện cả trong app Google Calendar trên điện thoại.
            </li>
            <li>
              <b className="text-slate-300">iPhone</b>: Cài đặt → Lịch → Tài khoản → Thêm tài khoản
              → Khác → Thêm lịch đã đăng ký.
            </li>
          </ul>
          <div className="flex flex-wrap gap-2">
            {confirmRotate ? (
              <>
                <Button
                  variant="danger"
                  className={small}
                  disabled={enable.isPending}
                  onClick={() =>
                    enable.mutate(undefined, { onSuccess: () => setConfirmRotate(false) })
                  }
                >
                  Đổi link (link cũ ngừng hoạt động)
                </Button>
                <Button variant="ghost" className={small} onClick={() => setConfirmRotate(false)}>
                  Huỷ
                </Button>
              </>
            ) : (
              <Button variant="ghost" className={small} onClick={() => setConfirmRotate(true)}>
                Đổi link…
              </Button>
            )}
            <Button
              variant="danger"
              className={small}
              disabled={disable.isPending}
              onClick={() => disable.mutate()}
            >
              Tắt link
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}

// ── Nhập file .ics ─────────────────────────────────────────────────────────

const STATUS_STYLES: Record<IcsImportStatus, string> = {
  new: 'bg-emerald-500/15 text-emerald-300',
  exists: 'bg-white/5 text-slate-400',
  past: 'bg-white/5 text-slate-400',
  cancelled: 'bg-white/5 text-slate-400',
  invalid: 'bg-red-500/15 text-red-300',
};

function IcsImportCard() {
  const [file, setFile] = useState<{ name: string; content: string } | null>(null);
  const [options, setOptions] = useState({ skipPast: true, defaultReminders: false });
  const [readError, setReadError] = useState<string | null>(null);
  const preview = useIcsImport();
  const run = useIcsImport();
  const fileRef = useRef<HTMLInputElement>(null);

  const analyse = (f: { name: string; content: string }, opts: typeof options) => {
    run.reset();
    preview.mutate({ content: f.content, ...opts, dryRun: true });
  };

  const setOption = (patch: Partial<typeof options>) => {
    const next = { ...options, ...patch };
    setOptions(next);
    if (file) analyse(file, next);
  };

  return (
    <Card title="Nhập từ file .ics (Google Calendar, Outlook…)">
      <p className="mb-4 text-sm text-slate-400">
        Google Calendar: Cài đặt → Nhập và xuất → Xuất (giải nén file .zip ra các file .ics). Nhập
        lại cùng một file không tạo trùng.
      </p>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <span className="flex min-w-0 items-center gap-2">
          <Button variant="secondary" className={small} onClick={() => fileRef.current?.click()}>
            Chọn file .ics…
          </Button>
          {file && <span className="truncate text-sm text-slate-300">{file.name}</span>}
        </span>
        <input
          ref={fileRef}
          type="file"
          accept=".ics,text/calendar"
          aria-label="Chọn file .ics"
          className="hidden"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            setReadError(null);
            if (!f) return;
            if (f.size > ICS_MAX_BYTES) {
              setReadError(`File quá lớn (tối đa ${ICS_MAX_BYTES / 1024 / 1024} MB)`);
              return;
            }
            const next = { name: f.name, content: await f.text() };
            setFile(next);
            analyse(next, options);
          }}
        />
        <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-200">
          <input
            type="checkbox"
            className="size-4 accent-amber-500"
            checked={options.skipPast}
            onChange={(e) => setOption({ skipPast: e.target.checked })}
          />
          Bỏ qua sự kiện đã qua
        </label>
        <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-200">
          <input
            type="checkbox"
            className="size-4 accent-amber-500"
            checked={options.defaultReminders}
            onChange={(e) => setOption({ defaultReminders: e.target.checked })}
          />
          Sự kiện không có nhắc: dùng nhắc mặc định
        </label>
      </div>

      {(readError || preview.error || run.error) && (
        <div className="mt-3">
          <ErrorBanner>{readError ?? describeError(preview.error ?? run.error)}</ErrorBanner>
        </div>
      )}

      {run.data ? (
        <p className="mt-4 text-sm text-emerald-300">
          Đã nhập {run.data.created} sự kiện từ {file?.name} ✓{' '}
          <Link to="/calendar" className="underline">
            Xem lịch
          </Link>
        </p>
      ) : (
        file &&
        preview.data && (
          <ImportPreview
            result={preview.data}
            busy={preview.isPending || run.isPending}
            onImport={() => run.mutate({ content: file.content, ...options, dryRun: false })}
          />
        )
      )}
      {file && preview.isPending && <p className="mt-4 text-sm text-slate-400">Đang đọc file…</p>}
    </Card>
  );
}

function ImportPreview(props: { result: IcsImportResult; busy: boolean; onImport: () => void }) {
  const { result } = props;
  return (
    <div className="mt-4 space-y-3">
      <p className="text-sm text-slate-300">
        {result.total} sự kiện trong file:{' '}
        {ICS_IMPORT_STATUSES.filter((s) => result.counts[s] > 0)
          .map((s) => `${result.counts[s]} ${ICS_IMPORT_STATUS_LABELS[s].toLowerCase()}`)
          .join(' · ')}
      </p>
      {result.warnings.map((w) => (
        <p key={w} className="text-xs text-amber-200">
          ⚠️ {w}
        </p>
      ))}
      <ul className="max-h-80 divide-y divide-line/60 overflow-y-auto rounded-xl border border-line">
        {result.items.map((item, i) => (
          <li key={i} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm">
            <span className={`rounded px-2 py-0.5 text-xs ${STATUS_STYLES[item.status]}`}>
              {ICS_IMPORT_STATUS_LABELS[item.status]}
            </span>
            <span className="font-medium text-slate-100">
              {item.recurring && <span title="Sự kiện lặp">🔁 </span>}
              {item.title}
            </span>
            {item.start && (
              <span className="text-xs text-slate-400">
                {formatWallWhen(item.start, item.allDay)}
              </span>
            )}
            {item.note && <span className="w-full text-xs text-slate-500">{item.note}</span>}
          </li>
        ))}
      </ul>
      {result.items.length < result.total && (
        <p className="text-xs text-slate-500">
          Chỉ hiện {result.items.length} / {result.total} dòng.
        </p>
      )}
      <Button disabled={props.busy || result.counts.new === 0} onClick={props.onImport}>
        {result.counts.new === 0 ? 'Không có sự kiện mới' : `Nhập ${result.counts.new} sự kiện`}
      </Button>
    </div>
  );
}
