import type { EventDto } from '@mc/shared';
import { Link } from 'react-router';
import { useUpcomingEvents } from '../hooks/useEvents';
import { useAppTimezone } from '../hooks/useSystemStatus';
import { describeError } from '../lib/api';
import { eventKey } from '../lib/calendarLayers';
import { eventColorStyle } from '../lib/eventColors';
import { formatWallDay, relativeDayLabel, todayWall } from '../lib/wallTime';
import { Card } from './ui';

const DAYS = 7;

/** Giờ hiển thị của sự kiện trong ngày `day`. */
function timeLabel(e: EventDto, day: string): string {
  if (e.allDay) return 'Cả ngày';
  const startDay = e.start.slice(0, 10);
  const endDay = e.end.slice(0, 10);
  const startTime = e.start.slice(11, 16);
  const endTime = e.end.slice(11, 16);
  if (startDay < day) return endDay === day ? `→ ${endTime}` : 'Cả ngày';
  return endDay === day ? `${startTime} – ${endTime}` : `${startTime} →`;
}

/** Nhóm theo ngày; sự kiện bắt đầu từ trước nhưng chưa kết thúc được xếp vào hôm nay. */
function groupByDay(events: EventDto[], today: string) {
  const groups = new Map<string, EventDto[]>();
  for (const e of events) {
    const start = e.start.slice(0, 10);
    const day = start < today ? today : start;
    groups.set(day, [...(groups.get(day) ?? []), e]);
  }
  return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b));
}

export function UpcomingEvents(props: { className?: string }) {
  const tz = useAppTimezone();
  const query = useUpcomingEvents(DAYS);
  const today = todayWall(tz);

  return (
    <Card
      title={`Sắp tới · ${DAYS} ngày`}
      className={props.className}
      action={
        <Link to="/calendar" className="text-xs font-medium text-accent hover:underline">
          Mở lịch →
        </Link>
      }
    >
      {query.isError ? (
        <p className="text-sm text-red-300">Không tải được: {describeError(query.error)}</p>
      ) : !query.data ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-4 animate-pulse rounded bg-white/5" />
          ))}
        </div>
      ) : query.data.length === 0 ? (
        <p className="text-sm text-slate-400">
          Không có lịch nào trong {DAYS} ngày tới.{' '}
          <Link to="/calendar" className="text-accent hover:underline">
            Thêm sự kiện
          </Link>
        </p>
      ) : (
        <div className="space-y-4">
          {groupByDay(query.data, today).map(([day, events]) => {
            const relative = relativeDayLabel(day, today);
            return (
              <section key={day}>
                <h3 className="mb-1.5 text-xs font-semibold text-slate-400">
                  {relative && <span className="text-accent">{relative} · </span>}
                  {formatWallDay(day, today)}
                </h3>
                <ul className="space-y-1">
                  {events.map((e) => (
                    <li key={eventKey(e)} className="flex items-baseline gap-3 text-sm">
                      <span
                        aria-hidden
                        className="size-2 shrink-0 translate-y-[-1px] rounded-full"
                        style={{ backgroundColor: eventColorStyle(e.color).bg }}
                      />
                      <span className="w-24 shrink-0 text-slate-400 tabular-nums">
                        {timeLabel(e, day)}
                      </span>
                      <span className="min-w-0 truncate font-medium text-slate-100">
                        {e.recurrence && (
                          <span className="mr-1 text-slate-400" title="Sự kiện lặp lại">
                            ↻
                          </span>
                        )}
                        {e.title}
                      </span>
                      {e.location && (
                        <span className="hidden min-w-0 truncate text-xs text-slate-500 sm:inline">
                          📍 {e.location}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </Card>
  );
}
