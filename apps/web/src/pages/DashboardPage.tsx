import { CountdownCard } from '../components/CountdownCard';
import { HabitsCard } from '../components/HabitsCard';
import { NotesCard } from '../components/NotesCard';
import { TasksCard } from '../components/TasksCard';
import { Card, InfoRow, StatusDot } from '../components/ui';
import { UpcomingEvents } from '../components/UpcomingEvents';
import { WeatherCard } from '../components/WeatherCard';
import { useSystemStatus } from '../hooks/useSystemStatus';
import { formatDateTime, formatDuration, formatFullDate } from '../lib/format';

const ROADMAP = [
  { phase: 'Phase 1', title: 'Lịch & nhắc lịch qua Discord', done: true },
  { phase: 'Phase 2', title: 'Ghi chú & lưu nhanh qua DM', done: true },
  { phase: 'Phase 3', title: 'Việc cần làm & bản tin', done: true },
  { phase: 'Phase 4', title: 'Sự kiện lặp & âm lịch', done: true },
  { phase: 'Phase 5', title: 'Nhập nhanh bằng tiếng Việt tự nhiên', done: true },
  { phase: 'Phase 6', title: 'Sao lưu, lịch ICS, chạy 24/7 trên VPS', done: true },
  { phase: 'Phase 7', title: 'Đếm ngược, thói quen, tổng kết tuần, tóm tắt AI', done: true },
];

export function DashboardPage() {
  const status = useSystemStatus();
  const data = status.data;
  const tz = data?.timezone;

  return (
    <div className="space-y-8">
      <header>
        <p className="text-sm text-accent">{formatFullDate(new Date(), tz)}</p>
        <h1 className="mt-1 text-3xl font-bold text-white">Chào bạn 👋</h1>
      </header>

      {status.isError && (
        <p className="rounded-lg bg-red-500/10 px-4 py-3 text-sm text-red-300">
          Không lấy được trạng thái hệ thống: {status.error.message}
        </p>
      )}

      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        <UpcomingEvents className="md:col-span-2" />
        <WeatherCard />
        <TasksCard />
        <HabitsCard />
        <CountdownCard />
        <NotesCard />

        <Card title="Discord bot">
          {data ? (
            <dl>
              <InfoRow
                label="Trạng thái"
                value={
                  <StatusDot
                    ok={data.discord.connected}
                    label={
                      !data.discord.enabled
                        ? 'Chưa cấu hình'
                        : data.discord.connected
                          ? 'Đang kết nối'
                          : 'Mất kết nối'
                    }
                  />
                }
              />
              <InfoRow label="Tài khoản bot" value={data.discord.username ?? '—'} />
              <InfoRow
                label="Độ trễ"
                value={data.discord.pingMs !== null ? `${data.discord.pingMs} ms` : '—'}
              />
              <InfoRow label="Kênh thông báo" value={data.notifier} />
            </dl>
          ) : (
            <Skeleton />
          )}
        </Card>

        <Card title="Hệ thống">
          {data ? (
            <dl>
              <InfoRow label="Phiên bản" value={data.version} />
              <InfoRow label="Môi trường" value={data.environment} />
              <InfoRow label="Múi giờ" value={data.timezone} />
              <InfoRow label="Đã chạy" value={formatDuration(data.uptimeSec)} />
              <InfoRow
                label="Tóm tắt AI"
                value={data.ai.configured ? `Gemini · ${data.ai.model}` : 'Chưa cấu hình'}
              />
            </dl>
          ) : (
            <Skeleton />
          )}
        </Card>

        <Card title="Lộ trình">
          <ol className="space-y-2 text-sm">
            {ROADMAP.map((r) => (
              <li key={r.phase} className="flex gap-3">
                <span className="w-16 shrink-0 text-slate-500">{r.phase}</span>
                <span className={r.done ? 'text-emerald-300' : 'text-slate-300'}>
                  {r.title}
                  {r.done && ' ✓'}
                </span>
              </li>
            ))}
          </ol>
        </Card>
      </div>

      <Card title="Tác vụ định kỳ">
        {data ? (
          data.scheduler.jobs.length === 0 ? (
            <p className="text-sm text-slate-400">Chưa có tác vụ nào.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-slate-400">
                  <tr>
                    <th className="py-2 pr-4 font-medium">Tác vụ</th>
                    <th className="py-2 pr-4 font-medium">Lịch (cron)</th>
                    <th className="py-2 pr-4 font-medium">Lần chạy tới</th>
                    <th className="py-2 pr-4 font-medium">Lần chạy trước</th>
                    <th className="py-2 font-medium">Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  {data.scheduler.jobs.map((job) => (
                    <tr key={job.name} className="border-t border-line/60">
                      <td className="py-2 pr-4">
                        <div className="font-medium text-slate-100">{job.name}</div>
                        <div className="text-xs text-slate-400">{job.description}</div>
                      </td>
                      <td className="py-2 pr-4 font-mono text-xs text-slate-300">{job.cron}</td>
                      <td className="py-2 pr-4">{formatDateTime(job.nextRunAt, tz)}</td>
                      <td className="py-2 pr-4">{formatDateTime(job.lastRunAt, tz)}</td>
                      <td className="py-2">
                        {job.lastError ? (
                          <span className="text-red-300" title={job.lastError}>
                            Lỗi
                          </span>
                        ) : (
                          <StatusDot ok={!job.running} label={job.running ? 'Đang chạy' : 'OK'} />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : (
          <Skeleton />
        )}
      </Card>
    </div>
  );
}

function Skeleton() {
  return (
    <div className="space-y-3">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-4 animate-pulse rounded bg-white/5" />
      ))}
    </div>
  );
}
