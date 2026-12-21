import { describeWeather, uvLevel, type WeatherReportDto } from '@mc/shared';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useNowWall } from '../hooks/useNowWall';
import { useAppTimezone } from '../hooks/useSystemStatus';
import { useWeather } from '../hooks/useWeather';
import { describeError } from '../lib/api';
import { formatShortTime } from '../lib/format';
import {
  dayLabel,
  formatTemp,
  hourLabel,
  rainLabel,
  shortDate,
  tempBar,
  wallClock,
  weekRange,
} from '../lib/weatherView';
import { Card } from './ui';

/**
 * Thẻ "Thời tiết" trên Tổng quan: hiện tại, 24 giờ, 7 ngày tới (Open-Meteo, qua /api/weather).
 * Tự làm mới mỗi 10 phút. Ẩn khi tắt "Hiện trên Tổng quan" trong Cài đặt.
 */
export function WeatherCard(props: { className?: string }) {
  const tz = useAppTimezone();
  const query = useWeather();
  const data = query.data;
  if (data && !data.enabled) return null;
  const report = data?.report ?? null;

  return (
    <Card
      title="Thời tiết"
      // min-w-0: ô lưới mặc định rộng theo nội dung, dải 24 giờ sẽ kéo giãn cả cột thay vì cuộn ngang.
      // @container: thẻ rộng (≥ 36rem) thì chia hai cột, xem WeatherBody.
      className={`min-w-0 @container ${props.className ?? ''}`}
      action={
        <Link
          to="/settings"
          className="truncate text-xs font-medium text-accent hover:underline"
          title="Đổi địa điểm trong Cài đặt"
        >
          📍 {report?.location.name ?? 'Cài đặt'}
        </Link>
      }
    >
      {report ? (
        <WeatherBody report={report} tz={tz} refreshFailed={query.isError} />
      ) : query.isError ? (
        <p className="text-sm text-red-300">Không tải được: {describeError(query.error)}</p>
      ) : (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-4 animate-pulse rounded bg-white/5" />
          ))}
        </div>
      )}
    </Card>
  );
}

function WeatherBody(props: { report: WeatherReportDto; tz: string; refreshFailed: boolean }) {
  const { report, tz } = props;
  const now = useNowWall(tz);
  const today = now.slice(0, 10);
  const hourKey = now.slice(0, 13);
  // Dữ liệu cũ (stale) có thể còn giờ / ngày đã qua: bỏ đi.
  const hours = report.hourly.filter((h) => h.time.slice(0, 13) >= hourKey);
  const days = report.daily.filter((d) => d.date >= today);
  const todayInfo = days[0]?.date === today ? days[0] : undefined;
  const c = report.current;
  const look = describeWeather(c.weatherCode, c.isDay);
  const range = weekRange(days);
  const sunrise = wallClock(todayInfo?.sunrise ?? null);
  const sunset = wallClock(todayInfo?.sunset ?? null);

  return (
    <div className="space-y-5">
      <div className="grid gap-5 @xl:grid-cols-2 @xl:gap-8">
        <div className="min-w-0 space-y-5">
          <div className="flex items-center gap-4">
            <span className="text-5xl leading-none" aria-hidden>
              {look.icon}
            </span>
            <div className="min-w-0">
              <div className="text-4xl leading-none font-bold text-white tabular-nums">
                {formatTemp(c.temperature)}
              </div>
              <div className="mt-1 truncate text-sm text-slate-300">{look.text}</div>
            </div>
            <div className="ml-auto shrink-0 text-right text-xs leading-5 text-slate-400">
              {todayInfo && (
                <div>
                  Cao <span className="text-slate-200">{formatTemp(todayInfo.tempMax)}</span> · Thấp{' '}
                  <span className="text-slate-200">{formatTemp(todayInfo.tempMin)}</span>
                </div>
              )}
              {c.apparentTemperature !== null && (
                <div>
                  Cảm giác như{' '}
                  <span className="text-slate-200">{formatTemp(c.apparentTemperature)}</span>
                </div>
              )}
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
            {c.humidity !== null && <Stat label="💧 Độ ẩm">{Math.round(c.humidity)}%</Stat>}
            {c.windSpeed !== null && <Stat label="💨 Gió">{Math.round(c.windSpeed)} km/h</Stat>}
            {todayInfo?.precipitationChance != null && (
              <Stat label="☔ Mưa hôm nay">{Math.round(todayInfo.precipitationChance)}%</Stat>
            )}
            {todayInfo?.uvIndexMax != null && (
              <Stat label="🕶️ UV cao nhất">
                {Math.round(todayInfo.uvIndexMax)} · {uvLevel(todayInfo.uvIndexMax)}
              </Stat>
            )}
            {sunrise && <Stat label="🌅 Mặt trời mọc">{sunrise}</Stat>}
            {sunset && <Stat label="🌇 Mặt trời lặn">{sunset}</Stat>}
          </dl>

          {hours.length > 0 && (
            <div>
              <SectionLabel>24 giờ tới</SectionLabel>
              <div
                className="-mx-1 flex gap-1 overflow-x-auto pb-1 [scrollbar-color:var(--color-line)_transparent] [scrollbar-width:thin]"
                aria-label="24 giờ tới"
              >
                {hours.map((h, i) => {
                  const hl = describeWeather(h.weatherCode, h.isDay);
                  return (
                    <div
                      key={h.time}
                      title={hl.text}
                      className={`flex w-12 shrink-0 flex-col items-center gap-1 rounded-lg py-1.5 text-xs ${i === 0 ? 'bg-white/5' : ''}`}
                    >
                      <span className="whitespace-nowrap text-slate-400">
                        {hourLabel(h.time, i)}
                      </span>
                      <span className="text-lg leading-none" aria-hidden>
                        {hl.icon}
                      </span>
                      <span className="font-medium text-slate-100 tabular-nums">
                        {formatTemp(h.temperature)}
                      </span>
                      <span className="h-4 text-[10px] text-sky-300 tabular-nums">
                        {rainLabel(h.precipitationChance) ?? ''}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {days.length > 0 && (
          <div className="min-w-0">
            <SectionLabel>7 ngày tới</SectionLabel>
            <ul className="space-y-1.5">
              {days.map((d) => {
                const dl = describeWeather(d.weatherCode);
                const bar = tempBar(d, range);
                return (
                  <li key={d.date} className="flex items-center gap-2 text-sm" title={dl.text}>
                    <span className="w-24 shrink-0 truncate">
                      <span className="text-slate-100">{dayLabel(d.date, today)}</span>{' '}
                      <span className="text-xs text-slate-500">{shortDate(d.date)}</span>
                    </span>
                    <span className="w-6 shrink-0 text-center" aria-hidden>
                      {dl.icon}
                    </span>
                    <span className="w-8 shrink-0 text-xs text-sky-300 tabular-nums">
                      {rainLabel(d.precipitationChance) ?? ''}
                    </span>
                    <span className="w-8 shrink-0 text-right text-slate-400 tabular-nums">
                      {formatTemp(d.tempMin)}
                    </span>
                    <span className="relative h-1.5 min-w-10 flex-1 rounded-full bg-white/5">
                      {bar && (
                        <span
                          className="absolute inset-y-0 rounded-full bg-linear-to-r from-sky-400 to-amber-400"
                          style={{ left: `${bar.left}%`, width: `${bar.width}%` }}
                        />
                      )}
                    </span>
                    <span className="w-8 shrink-0 text-slate-100 tabular-nums">
                      {formatTemp(d.tempMax)}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>

      <p className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-slate-500">
        <span className={report.stale || props.refreshFailed ? 'text-amber-300/80' : ''}>
          {report.stale
            ? `⚠️ Open-Meteo đang lỗi, hiện dữ liệu lúc ${formatShortTime(report.fetchedAt, tz)}`
            : props.refreshFailed
              ? `⚠️ Chưa tải lại được, hiện dữ liệu lúc ${formatShortTime(report.fetchedAt, tz)}`
              : `Cập nhật ${formatShortTime(report.fetchedAt, tz)} · tự làm mới mỗi 10 phút`}
        </span>
        <a
          href="https://open-meteo.com/"
          target="_blank"
          rel="noreferrer"
          className="hover:text-slate-300"
        >
          Dữ liệu: Open-Meteo.com
        </a>
      </p>
    </div>
  );
}

function SectionLabel(props: { children: ReactNode }) {
  return <h3 className="mb-2 text-xs font-medium text-slate-400">{props.children}</h3>;
}

function Stat(props: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <dt className="text-slate-400">{props.label}</dt>
      <dd className="font-medium text-slate-100 tabular-nums">{props.children}</dd>
    </div>
  );
}
