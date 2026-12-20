import { formatDaysLeft } from '@mc/shared';
import { Link } from 'react-router';
import { useCountdowns } from '../hooks/useEvents';
import { useAppTimezone } from '../hooks/useSystemStatus';
import { describeError } from '../lib/api';
import { eventKey } from '../lib/calendarLayers';
import { eventColorStyle } from '../lib/eventColors';
import { formatWallDay, todayWall } from '../lib/wallTime';
import { Card } from './ui';

/** Thẻ "Đếm ngược" trên Tổng quan: sự kiện bật đếm ngược, gần nhất trước. */
export function CountdownCard(props: { className?: string }) {
  const tz = useAppTimezone();
  const query = useCountdowns();
  const today = todayWall(tz);

  // Chưa có sự kiện nào bật đếm ngược: ẩn thẻ cho Tổng quan gọn.
  if (query.data && query.data.length === 0) return null;

  return (
    <Card title="Đếm ngược" className={props.className}>
      {query.isError ? (
        <p className="text-sm text-red-300">Không tải được: {describeError(query.error)}</p>
      ) : !query.data ? (
        <div className="space-y-3">
          {[0, 1].map((i) => (
            <div key={i} className="h-4 animate-pulse rounded bg-white/5" />
          ))}
        </div>
      ) : (
        <ul className="space-y-3">
          {query.data.map(({ event: e, daysLeft }) => (
            <li key={eventKey(e)} className="flex items-center gap-3">
              <div
                className="w-14 shrink-0 rounded-xl border border-line px-2 py-1.5 text-center"
                style={{ borderColor: eventColorStyle(e.color).bg }}
              >
                <div className="text-lg leading-tight font-bold text-white tabular-nums">
                  {daysLeft > 0 ? daysLeft : '🎉'}
                </div>
                <div className="text-[10px] text-slate-400 uppercase">
                  {daysLeft > 0 ? 'ngày' : 'hôm nay'}
                </div>
              </div>
              <div className="min-w-0">
                <Link
                  to={`/calendar?date=${e.start.slice(0, 10)}`}
                  className="block truncate text-sm font-medium text-slate-100 hover:text-accent"
                >
                  {e.recurrence && (
                    <span className="mr-1 text-slate-400" title="Sự kiện lặp lại">
                      ↻
                    </span>
                  )}
                  {e.title}
                </Link>
                <p className="text-xs text-slate-400">
                  {formatWallDay(e.start, today)} · {formatDaysLeft(daysLeft)}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
