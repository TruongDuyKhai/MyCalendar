import type {
  DateSelectArg,
  DatesSetArg,
  DayCellContentArg,
  DayHeaderContentArg,
  EventChangeArg,
  EventClickArg,
} from '@fullcalendar/core';
import viLocale from '@fullcalendar/core/locales/vi';
import dayGridPlugin from '@fullcalendar/daygrid';
import interactionPlugin from '@fullcalendar/interaction';
import listPlugin from '@fullcalendar/list';
import FullCalendar from '@fullcalendar/react';
import timeGridPlugin from '@fullcalendar/timegrid';
import { formatLunarShort, solarToLunar, type EventDto } from '@mc/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { EventDialog } from '../components/EventDialog';
import { Button, ErrorBanner } from '../components/ui';
import { useEventsInRange, useUpdateEvent, type DateRange } from '../hooks/useEvents';
import { useAppTimezone } from '../hooks/useSystemStatus';
import { useOpenTasks } from '../hooks/useTasks';
import { describeError } from '../lib/api';
import {
  eventInput,
  eventKey,
  holidayInputs,
  LAYER_LABELS,
  loadLayers,
  lunarDayLabel,
  saveLayers,
  taskInputs,
  type CalendarItemKind,
  type CalendarLayers,
} from '../lib/calendarLayers';
import {
  draftForNextHour,
  draftFromEvent,
  draftFromRange,
  movedEventPayload,
  type EventDraft,
} from '../lib/eventDraft';
import { addDays, dateToWallDate, dateToWallDateTime, nowWall } from '../lib/wallTime';

const PLUGINS = [dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin];
const TIME_FORMAT = { hour: '2-digit', minute: '2-digit', hour12: false } as const;

const isMobileScreen = () => window.matchMedia('(max-width: 767px)').matches;

interface DialogState {
  initial: EventDraft;
  event?: EventDto;
}

export function CalendarPage() {
  const tz = useAppTimezone();
  const navigate = useNavigate();
  const [mobile] = useState(isMobileScreen);
  const [range, setRange] = useState<DateRange | null>(null);
  // ?date=YYYY-MM-DD (ví dụ từ "Xem" sau khi nhập nhanh) → nhảy tới ngày đó.
  const [params] = useSearchParams();
  const focusParam = params.get('date');
  const focusDate = focusParam && /^\d{4}-\d{2}-\d{2}$/.test(focusParam) ? focusParam : null;
  const calendarRef = useRef<FullCalendar>(null);
  useEffect(() => {
    if (focusDate) calendarRef.current?.getApi().gotoDate(focusDate);
  }, [focusDate]);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [layers, setLayers] = useState<CalendarLayers>(loadLayers);

  const query = useEventsInRange(range);
  const tasks = useOpenTasks();
  const update = useUpdateEvent();

  const byKey = useMemo(
    () => new Map((query.data ?? []).map((e) => [eventKey(e), e])),
    [query.data],
  );
  const inputs = useMemo(() => {
    const list = (query.data ?? []).map(eventInput);
    if (range && layers.holidays) list.push(...holidayInputs(range.from, range.to));
    if (range && layers.tasks)
      list.push(...taskInputs(tasks.data?.items ?? [], range.from, range.to));
    return list;
  }, [query.data, tasks.data, range, layers.holidays, layers.tasks]);
  // Lịch chạy ở "UTC" với giờ wall → "bây giờ" phải là giờ wall của APP_TIMEZONE.
  const now = useCallback(() => nowWall(tz), [tz]);

  function toggleLayer(key: keyof CalendarLayers) {
    setLayers((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      saveLayers(next);
      return next;
    });
  }

  const onDatesSet = useCallback((arg: DatesSetArg) => {
    const from = dateToWallDate(arg.start);
    const to = addDays(dateToWallDate(arg.end), -1);
    setRange((prev) => (prev?.from === from && prev.to === to ? prev : { from, to }));
  }, []);

  const onSelect = useCallback((arg: DateSelectArg) => {
    arg.view.calendar.unselect();
    const initial = arg.allDay
      ? draftFromRange(dateToWallDate(arg.start), addDays(dateToWallDate(arg.end), -1), true)
      : draftFromRange(dateToWallDateTime(arg.start), dateToWallDateTime(arg.end), false);
    setDialog({ initial });
  }, []);

  const onEventClick = useCallback(
    (arg: EventClickArg) => {
      arg.jsEvent.preventDefault();
      const kind = arg.event.extendedProps.kind as CalendarItemKind | undefined;
      if (kind === 'holiday') return;
      if (kind === 'task') {
        navigate(`/tasks?id=${String(arg.event.extendedProps.taskId)}`);
        return;
      }
      const event = byKey.get(arg.event.id);
      if (event) setDialog({ initial: draftFromEvent(event), event });
    },
    [byKey, navigate],
  );

  const mutateUpdate = update.mutate;
  // Kéo thả / kéo giãn (chỉ sự kiện thường): lưu ngay, lỗi thì trả sự kiện về chỗ cũ.
  const onEventChange = useCallback(
    (arg: EventChangeArg) => {
      const event = byKey.get(arg.event.id);
      const start = arg.event.start;
      if (!event || event.recurrence || !start) {
        arg.revert();
        return;
      }
      setNotice(null);
      mutateUpdate(
        { id: event.id, input: movedEventPayload(event, arg.event.allDay, start, arg.event.end) },
        {
          onError: (err) => {
            arg.revert();
            setNotice(`Không lưu được thay đổi: ${describeError(err)}`);
          },
        },
      );
    },
    [byKey, mutateUpdate],
  );

  // Ô ngày (lịch tháng): thêm ngày âm lịch nhỏ bên cạnh ngày dương.
  const dayCellContent = useCallback(
    (arg: DayCellContentArg) => {
      if (!layers.lunar || arg.view.type !== 'dayGridMonth') return true;
      const lunar = lunarDayLabel(dateToWallDate(arg.date));
      return (
        <span className="inline-flex items-baseline gap-1">
          <span
            className={`text-[10px] ${lunar.highlight ? 'text-accent' : 'text-slate-500'}`}
            title="Âm lịch"
          >
            {lunar.text}
          </span>
          <span>{arg.dayNumberText}</span>
        </span>
      );
    },
    [layers.lunar],
  );

  // Tiêu đề ngày (tuần / ngày / danh sách): thêm ngày âm lịch.
  const dayHeaderContent = useCallback(
    (arg: DayHeaderContentArg) => {
      const type = arg.view.type;
      if (!layers.lunar || type === 'dayGridMonth') return true;
      const lunar = formatLunarShort(solarToLunar(dateToWallDate(arg.date)));
      if (type.startsWith('list')) {
        return (
          <>
            <a className="fc-list-day-text">{arg.text}</a>
            <a className="fc-list-day-side-text">
              {String(arg.sideText ?? '')} · {lunar} âm
            </a>
          </>
        );
      }
      return (
        <span>
          {arg.text}{' '}
          <span className="text-[11px] font-normal text-slate-500" title="Âm lịch">
            ({lunar})
          </span>
        </span>
      );
    },
    [layers.lunar],
  );

  return (
    <div className="space-y-4">
      <header className="flex items-start justify-between gap-3">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-bold text-white">Lịch</h1>
          <div className="flex flex-wrap items-center gap-1.5">
            {LAYER_LABELS.map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={layers[key]}
                onClick={() => toggleLayer(key)}
                className={`rounded-full border px-2.5 py-0.5 text-xs transition-colors ${
                  layers[key]
                    ? 'border-accent/60 bg-accent/10 text-accent'
                    : 'border-line text-slate-500 hover:bg-white/5'
                }`}
              >
                {layers[key] ? '✓ ' : ''}
                {label}
              </button>
            ))}
            <span className="text-xs text-slate-500">
              · {tz}
              {query.isFetching && ' · đang tải…'}
            </span>
          </div>
        </div>
        <Button onClick={() => setDialog({ initial: draftForNextHour(nowWall(tz)) })}>
          + Thêm sự kiện
        </Button>
      </header>

      {query.isError && (
        <ErrorBanner>Không tải được sự kiện: {describeError(query.error)}</ErrorBanner>
      )}
      {notice && <ErrorBanner onClose={() => setNotice(null)}>{notice}</ErrorBanner>}

      <div className="calendar-shell h-[calc(100dvh-21rem)] min-h-[540px] rounded-2xl border border-line bg-panel p-2 md:h-[calc(100dvh-19rem)] md:p-4">
        <FullCalendar
          ref={calendarRef}
          {...(focusDate ? { initialDate: focusDate } : {})}
          plugins={PLUGINS}
          locale={viLocale}
          timeZone="UTC"
          now={now}
          initialView={mobile ? 'listWeek' : 'dayGridMonth'}
          headerToolbar={
            mobile
              ? { left: 'prev,next', center: 'title', right: 'today' }
              : {
                  left: 'prev,next today',
                  center: 'title',
                  right: 'dayGridMonth,timeGridWeek,timeGridDay,listWeek',
                }
          }
          footerToolbar={mobile ? { center: 'dayGridMonth,timeGridDay,listWeek' } : false}
          height="100%"
          firstDay={1}
          nowIndicator
          editable
          selectable
          selectMirror
          dayMaxEvents
          longPressDelay={350}
          scrollTime="07:00:00"
          eventTimeFormat={TIME_FORMAT}
          slotLabelFormat={TIME_FORMAT}
          noEventsText="Không có sự kiện"
          events={inputs}
          datesSet={onDatesSet}
          select={onSelect}
          eventClick={onEventClick}
          eventDrop={onEventChange}
          eventResize={onEventChange}
          dayCellContent={dayCellContent}
          dayHeaderContent={dayHeaderContent}
        />
      </div>

      {dialog && (
        <EventDialog
          key={dialog.event ? eventKey(dialog.event) : 'new'}
          initial={dialog.initial}
          event={dialog.event}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}
