import {
  DIGEST_KINDS,
  DIGEST_LABELS,
  WEATHER_LOCATIONS,
  WEEKDAY_NAMES_VI,
  type AppSettings,
  type DigestKind,
  type DigestSettings,
} from '@mc/shared';
import { useState } from 'react';
import { MarkdownView } from '../components/MarkdownView';
import { Button, Card, ErrorBanner, Field, inputClass } from '../components/ui';
import {
  useDigestPreview,
  useSendDigest,
  useSettings,
  useUpdateSettings,
} from '../hooks/useSettings';
import { useAiStatus, useAppTimezone } from '../hooks/useSystemStatus';
import { describeError } from '../lib/api';

const CUSTOM = '__custom';

const DIGEST_HINTS: Record<DigestKind, string> = {
  morning:
    'Lịch hôm nay, thói quen, đếm ngược, việc quá hạn / đến hạn, Hộp thư, thời tiết. Kèm nút "✓".',
  evening:
    'Việc đã xong / còn lại hôm nay, thói quen hôm nay, lịch và việc ngày mai. Kèm nút đánh dấu thói quen.',
  weekly:
    'Việc đã xong trong 7 ngày qua, thói quen (số ngày đã làm / có lịch), ghi chú mới, lịch và việc 7 ngày tới.',
};

export function SettingsPage() {
  const settings = useSettings();
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-white">Cài đặt</h1>
      {settings.isError ? (
        <ErrorBanner>Không tải được cài đặt: {describeError(settings.error)}</ErrorBanner>
      ) : !settings.data ? (
        <p className="text-sm text-slate-400">Đang tải…</p>
      ) : (
        // Đổi key khi dữ liệu trên server đổi → form nhận giá trị mới.
        <SettingsForm key={JSON.stringify(settings.data)} initial={settings.data} />
      )}
      <DigestPreview />
    </div>
  );
}

function SettingsForm(props: { initial: AppSettings }) {
  const tz = useAppTimezone();
  const [form, setForm] = useState(props.initial);
  const update = useUpdateSettings();
  const dirty = JSON.stringify(form) !== JSON.stringify(props.initial);

  const setDigest = (key: 'morningDigest' | 'eveningDigest', patch: Partial<DigestSettings>) =>
    setForm((f) => ({ ...f, [key]: { ...f[key], ...patch } }));
  const setWeekly = (patch: Partial<AppSettings['weeklyDigest']>) =>
    setForm((f) => ({ ...f, weeklyDigest: { ...f.weeklyDigest, ...patch } }));
  const setWeather = (patch: Partial<AppSettings['weather']>) =>
    setForm((f) => ({ ...f, weather: { ...f.weather, ...patch } }));

  const w = form.weather;
  const weatherOn = w.enabled || w.dashboard;
  const preset = WEATHER_LOCATIONS.find(
    (l) => l.name === w.locationName && l.latitude === w.latitude && l.longitude === w.longitude,
  );
  const [custom, setCustom] = useState(!preset);

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        update.mutate(form);
      }}
    >
      <Card title="Bản tin qua Discord">
        <p className="mb-4 text-sm text-slate-400">
          Gửi DM mỗi ngày theo giờ dưới đây (múi giờ {tz}). Server tắt qua giờ gửi thì gửi bù khi
          bật lại, trễ tối đa 3 giờ.
        </p>
        <div className="space-y-4">
          {(
            [
              ['morningDigest', 'morning'],
              ['eveningDigest', 'evening'],
            ] as const
          ).map(([key, kind]) => (
            <div
              key={key}
              className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-line px-4 py-3"
            >
              <label className="flex min-w-44 cursor-pointer items-center gap-2 text-sm font-medium text-slate-100">
                <input
                  type="checkbox"
                  className="size-4 accent-amber-500"
                  checked={form[key].enabled}
                  onChange={(e) => setDigest(key, { enabled: e.target.checked })}
                />
                {DIGEST_LABELS[kind]}
              </label>
              <input
                type="time"
                aria-label={`Giờ gửi ${DIGEST_LABELS[kind]}`}
                className={`${inputClass} w-32`}
                value={form[key].time}
                disabled={!form[key].enabled}
                required
                onChange={(e) => setDigest(key, { time: e.target.value })}
              />
              <p className="w-full text-xs text-slate-500">{DIGEST_HINTS[kind]}</p>
            </div>
          ))}
          <WeeklyDigestRow value={form.weeklyDigest} onChange={setWeekly} />
        </div>
      </Card>

      <Card title="Tin nhắn DM cho bot">
        <label className="flex w-fit cursor-pointer items-center gap-2 text-sm text-slate-100">
          <input
            type="checkbox"
            className="size-4 accent-amber-500"
            checked={form.dmCapture.autoCreate}
            onChange={(e) =>
              setForm((f) => ({
                ...f,
                dmCapture: { ...f.dmCapture, autoCreate: e.target.checked },
              }))
            }
          />
          Tự hiểu tin có ngày giờ thành lịch / việc
        </label>
        <p className="mt-2 text-xs text-slate-500">
          Bật: nhắn "mai 9h họp nhóm" là bot tạo luôn sự kiện, kèm nút Hoàn tác và "📝 Giữ làm ghi
          chú". Tin không có thời gian, tin có #tag hoặc bắt đầu bằng <code>!</code> vẫn lưu vào Hộp
          thư. Tắt: mọi tin đều lưu vào Hộp thư, kèm nút "⏰ Thành lịch" để tự chuyển.
        </p>
      </Card>

      <Card title="Thời tiết">
        <div className="mb-4 space-y-2">
          <label className="flex w-fit cursor-pointer items-center gap-2 text-sm text-slate-100">
            <input
              type="checkbox"
              className="size-4 accent-amber-500"
              checked={w.dashboard}
              onChange={(e) => setWeather({ dashboard: e.target.checked })}
            />
            Hiện trên trang Tổng quan (hiện tại, 24 giờ, 7 ngày tới, tự làm mới mỗi 10 phút)
          </label>
          <label className="flex w-fit cursor-pointer items-center gap-2 text-sm text-slate-100">
            <input
              type="checkbox"
              className="size-4 accent-amber-500"
              checked={w.enabled}
              onChange={(e) => setWeather({ enabled: e.target.checked })}
            />
            Thêm dự báo vào bản tin sáng / tổng kết tối
          </label>
        </div>
        <p className="mb-4 text-xs text-slate-500">
          Nguồn: Open-Meteo (miễn phí, không cần key). Server chỉ gửi toạ độ của địa điểm dưới đây.
        </p>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Địa điểm" className="sm:col-span-3">
            <select
              className={inputClass}
              disabled={!weatherOn}
              value={custom ? CUSTOM : (preset?.name ?? CUSTOM)}
              onChange={(e) => {
                const found = WEATHER_LOCATIONS.find((l) => l.name === e.target.value);
                setCustom(!found);
                if (found) {
                  setWeather({
                    locationName: found.name,
                    latitude: found.latitude,
                    longitude: found.longitude,
                  });
                }
              }}
            >
              {WEATHER_LOCATIONS.map((l) => (
                <option key={l.name} value={l.name}>
                  {l.name}
                </option>
              ))}
              <option value={CUSTOM}>Tuỳ chỉnh (nhập toạ độ)…</option>
            </select>
          </Field>
          {custom && (
            <>
              <Field label="Tên hiển thị">
                <input
                  className={inputClass}
                  disabled={!weatherOn}
                  value={w.locationName}
                  maxLength={100}
                  onChange={(e) => setWeather({ locationName: e.target.value })}
                />
              </Field>
              <Field label="Vĩ độ">
                <input
                  type="number"
                  step="any"
                  min={-90}
                  max={90}
                  className={inputClass}
                  disabled={!weatherOn}
                  value={Number.isFinite(w.latitude) ? w.latitude : ''}
                  onChange={(e) => setWeather({ latitude: e.target.valueAsNumber })}
                />
              </Field>
              <Field label="Kinh độ">
                <input
                  type="number"
                  step="any"
                  min={-180}
                  max={180}
                  className={inputClass}
                  disabled={!weatherOn}
                  value={Number.isFinite(w.longitude) ? w.longitude : ''}
                  onChange={(e) => setWeather({ longitude: e.target.valueAsNumber })}
                />
              </Field>
            </>
          )}
        </div>
      </Card>

      {update.isError && <ErrorBanner>Chưa lưu được: {describeError(update.error)}</ErrorBanner>}
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={!dirty || update.isPending}>
          {update.isPending ? 'Đang lưu…' : 'Lưu cài đặt'}
        </Button>
        {dirty ? (
          <Button type="button" variant="ghost" onClick={() => setForm(props.initial)}>
            Bỏ thay đổi
          </Button>
        ) : (
          update.isSuccess && <span className="text-sm text-emerald-300">Đã lưu ✓</span>
        )}
      </div>
    </form>
  );
}

function WeeklyDigestRow(props: {
  value: AppSettings['weeklyDigest'];
  onChange: (patch: Partial<AppSettings['weeklyDigest']>) => void;
}) {
  const { value: v, onChange } = props;
  const ai = useAiStatus();
  return (
    <div className="space-y-3 rounded-xl border border-line px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <label className="flex min-w-44 cursor-pointer items-center gap-2 text-sm font-medium text-slate-100">
          <input
            type="checkbox"
            className="size-4 accent-amber-500"
            checked={v.enabled}
            onChange={(e) => onChange({ enabled: e.target.checked })}
          />
          {DIGEST_LABELS.weekly}
        </label>
        <select
          aria-label="Thứ gửi tổng kết tuần"
          className={`${inputClass} w-36`}
          value={v.day}
          disabled={!v.enabled}
          onChange={(e) => onChange({ day: Number(e.target.value) })}
        >
          {[1, 2, 3, 4, 5, 6, 7].map((d) => (
            <option key={d} value={d}>
              {WEEKDAY_NAMES_VI[d]}
            </option>
          ))}
        </select>
        <input
          type="time"
          aria-label="Giờ gửi tổng kết tuần"
          className={`${inputClass} w-32`}
          value={v.time}
          disabled={!v.enabled}
          required
          onChange={(e) => onChange({ time: e.target.value })}
        />
        <p className="w-full text-xs text-slate-500">{DIGEST_HINTS.weekly}</p>
      </div>
      <div className="border-t border-line/60 pt-3">
        <label className="flex w-fit cursor-pointer items-center gap-2 text-sm text-slate-100">
          <input
            type="checkbox"
            className="size-4 accent-amber-500"
            checked={v.aiSummary}
            disabled={!v.enabled}
            onChange={(e) => onChange({ aiSummary: e.target.checked })}
          />
          🤖 Thêm đoạn tóm tắt bằng AI (Google Gemini)
        </label>
        <p className="mt-1.5 text-xs text-slate-500">
          {ai === undefined
            ? 'Đang kiểm tra cấu hình AI…'
            : ai.configured
              ? `Đang dùng model ${ai.model}.`
              : 'Chưa đặt GEMINI_API_KEY trong .env nên đoạn này sẽ được bỏ qua.'}{' '}
          Khi bật, nội dung ghi chú, việc và thói quen trong tuần được gửi tới Google để tóm tắt.
          Với key miễn phí của Google AI Studio, Google có thể dùng dữ liệu này để cải thiện sản
          phẩm.
        </p>
      </div>
    </div>
  );
}

/** Xem trước nội dung bản tin (dùng cài đặt đã lưu) và gửi thử qua Discord. */
function DigestPreview() {
  const [kind, setKind] = useState<DigestKind>('morning');
  const [requested, setRequested] = useState(false);
  const preview = useDigestPreview(kind, requested);
  const send = useSendDigest();

  return (
    <Card title="Xem trước bản tin">
      <div className="flex flex-wrap items-center gap-2">
        {DIGEST_KINDS.map((k) => (
          <Button
            key={k}
            variant={k === kind ? 'secondary' : 'ghost'}
            aria-pressed={k === kind}
            onClick={() => {
              setKind(k);
              send.reset();
            }}
          >
            {DIGEST_LABELS[k]}
          </Button>
        ))}
        <div className="ml-auto flex gap-2">
          <Button
            variant="secondary"
            disabled={preview.isFetching}
            onClick={() => (requested ? void preview.refetch() : setRequested(true))}
          >
            {preview.isFetching ? 'Đang tạo…' : 'Xem trước'}
          </Button>
          <Button disabled={send.isPending} onClick={() => send.mutate(kind)}>
            {send.isPending ? 'Đang gửi…' : 'Gửi thử qua Discord'}
          </Button>
        </div>
      </div>

      {send.isSuccess && (
        <p className="mt-3 text-sm text-emerald-300">
          Đã gửi {DIGEST_LABELS[send.variables].toLowerCase()} qua kênh "{send.data.notifier}".
        </p>
      )}
      {send.isError && (
        <div className="mt-3">
          <ErrorBanner>Không gửi được: {describeError(send.error)}</ErrorBanner>
        </div>
      )}

      {requested &&
        (preview.isError ? (
          <div className="mt-3">
            <ErrorBanner>Không tạo được bản xem trước: {describeError(preview.error)}</ErrorBanner>
          </div>
        ) : (
          preview.data && (
            <div className="mt-4 rounded-xl border border-line bg-ink/60 p-4">
              {/* Discord xuống dòng theo từng dòng → thêm "  " cuối dòng để markdown giữ ngắt dòng. */}
              <MarkdownView className="text-sm">
                {preview.data.text.replace(/\n/g, '  \n')}
              </MarkdownView>
              {preview.data.buttons.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2 border-t border-line/60 pt-3">
                  {preview.data.buttons.map((label) => (
                    <span
                      key={label}
                      className="rounded-md bg-white/10 px-2.5 py-1 text-xs text-slate-200"
                    >
                      {label}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )
        ))}
    </Card>
  );
}
