import { NOTE_BODY_MAX, NOTE_TITLE_MAX, taskFieldsFromNote, type NoteDto } from '@mc/shared';
import { useQueryClient } from '@tanstack/react-query';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { useNavigate } from 'react-router';
import { refreshNoteQueries, useDeleteNote } from '../hooks/useNotes';
import { useAppTimezone } from '../hooks/useSystemStatus';
import { api, describeError } from '../lib/api';
import { draftForNextHour } from '../lib/eventDraft';
import { formatDateTime, formatWallWhen } from '../lib/format';
import {
  draftChanges,
  draftFromNote,
  draftToCreateInput,
  emptyNoteDraft,
  hasContent,
  isDirty,
  type NoteDraft,
} from '../lib/noteDraft';
import { nowWall } from '../lib/wallTime';
import { EventDialog } from './EventDialog';
import { MarkdownView } from './MarkdownView';
import { TagInput } from './TagInput';
import { TaskDialog } from './TaskDialog';
import { Button, ErrorBanner } from './ui';

/** Tự lưu sau khi ngừng gõ chừng này mili giây. */
const AUTOSAVE_DELAY_MS = 800;

export interface NoteEditorProps {
  /** null = ghi chú mới (chỉ được tạo khi đã có tiêu đề hoặc nội dung) */
  note: NoteDto | null;
  /** Tag điền sẵn cho ghi chú mới */
  initialTags?: readonly string[];
  tagSuggestions?: readonly string[];
  onCreated: (id: number) => void;
  onDeleted: () => void;
  onBack: () => void;
}

/**
 * Trình soạn ghi chú, tự lưu:
 * - Mọi lần lưu được xếp hàng tuần tự (không có hai request chồng nhau, không ghi đè lộn thứ tự).
 * - PATCH chỉ gửi trường đã đổi so với bản đã lưu.
 * - Rời trình soạn (chọn ghi chú khác, sang trang khác) thì lưu nốt phần chưa lưu.
 */
export function NoteEditor(props: NoteEditorProps) {
  const qc = useQueryClient();
  const tz = useAppTimezone();
  const remove = useDeleteNote();
  const navigate = useNavigate();

  const [initial] = useState<NoteDraft>(() =>
    props.note ? draftFromNote(props.note) : emptyNoteDraft(props.initialTags),
  );
  const [draft, setDraft] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [serverNote, setServerNote] = useState<NoteDto | null>(props.note);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Đang mở hộp thoại chuyển ghi chú thành việc / sự kiện */
  const [convert, setConvert] = useState<'task' | 'event' | null>(null);
  const [tab, setTab] = useState<'write' | 'preview'>(() =>
    props.note?.body.trim() ? 'preview' : 'write',
  );

  const draftRef = useRef(draft);
  const savedRef = useRef(saved);
  const idRef = useRef<number | null>(props.note?.id ?? null);
  const chainRef = useRef<Promise<unknown>>(Promise.resolve());
  const pendingSaves = useRef(0);
  const mountedRef = useRef(false);
  /** Đã xoá / bỏ ghi chú: không lưu gì thêm. */
  const closedRef = useRef(false);
  const propsRef = useRef(props);

  useLayoutEffect(() => {
    draftRef.current = draft;
    propsRef.current = props;
  });

  /** Xếp một lần lưu vào hàng đợi; lúc chạy mới đọc bản nháp mới nhất. */
  const enqueueSave = useCallback((): Promise<void> => {
    const run = async () => {
      const current = draftRef.current;
      if (closedRef.current || !hasContent(current)) return;
      const id = idRef.current;
      let result: NoteDto;
      if (id === null) {
        result = await api.notes.create(draftToCreateInput(current));
        idRef.current = result.id;
      } else {
        const changes = draftChanges(current, savedRef.current);
        if (Object.keys(changes).length === 0) return;
        result = await api.notes.update(id, changes);
      }
      savedRef.current = current;
      void refreshNoteQueries(qc, result);
      if (mountedRef.current) {
        setSaved(current);
        setServerNote(result);
        if (id === null) propsRef.current.onCreated(result.id);
      }
    };
    const job = chainRef.current.then(run);
    chainRef.current = job.catch(() => undefined);
    return job;
  }, [qc]);

  const save = useCallback(async () => {
    pendingSaves.current += 1;
    setSaving(true);
    try {
      await enqueueSave();
      if (mountedRef.current) setError(null);
    } catch (err) {
      if (mountedRef.current) setError(describeError(err));
    } finally {
      pendingSaves.current -= 1;
      if (mountedRef.current) setSaving(pendingSaves.current > 0);
    }
  }, [enqueueSave]);

  const dirty = isDirty(draft, saved);
  const savable = hasContent(draft);

  // Tự lưu sau khi ngừng gõ. Lỗi thì chờ lần sửa tiếp theo hoặc bấm "Thử lại" (không lặp vô hạn).
  useEffect(() => {
    if (!dirty || !savable) return;
    const t = window.setTimeout(() => void save(), AUTOSAVE_DELAY_MS);
    return () => window.clearTimeout(t);
  }, [draft, dirty, savable, save]);

  // Rời trình soạn: lưu nốt phần chưa lưu (kể cả ghi chú mới).
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (hasContent(draftRef.current) && isDirty(draftRef.current, savedRef.current)) {
        enqueueSave().catch(() => undefined);
      }
    };
  }, [enqueueSave]);

  // Đóng/tải lại tab khi còn thay đổi chưa lưu → trình duyệt hỏi lại.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      const unsaved = hasContent(draftRef.current) && isDirty(draftRef.current, savedRef.current);
      if (!closedRef.current && (unsaved || pendingSaves.current > 0)) e.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  function change(patch: Partial<NoteDraft>, immediate = false) {
    const next = { ...draftRef.current, ...patch };
    draftRef.current = next;
    setDraft(next);
    if (immediate) void save();
  }

  async function onDelete() {
    const isNew = idRef.current === null;
    const question = isNew ? 'Bỏ ghi chú mới này?' : 'Xoá ghi chú này? Không thể hoàn tác.';
    if ((!isNew || hasContent(draftRef.current)) && !window.confirm(question)) return;
    closedRef.current = true;
    await chainRef.current; // chờ lần lưu đang chạy (có thể vừa tạo ghi chú)
    const id = idRef.current;
    if (id === null) {
      props.onDeleted();
      return;
    }
    remove.mutate(id, {
      onSuccess: () => props.onDeleted(),
      onError: (err) => {
        closedRef.current = false;
        setError(describeError(err));
      },
    });
  }

  /** Lưu nốt phần đang soạn rồi mới mở hộp thoại chuyển (lưu lỗi thì thôi, lỗi đã hiện). */
  async function startConvert(kind: 'task' | 'event') {
    await save();
    if (idRef.current === null || isDirty(draftRef.current, savedRef.current)) return;
    setConvert(kind);
  }

  function onKeyDown(e: KeyboardEvent) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      void save();
    }
  }

  const noteFields = taskFieldsFromNote({
    id: idRef.current ?? 0,
    title: draft.title.trim() || null,
    body: draft.body,
  });
  const noteId = idRef.current;

  const linkedEvent =
    draft.eventId !== null && serverNote?.event?.id === draft.eventId ? serverNote.event : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3" onKeyDown={onKeyDown}>
      <header className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" className="-ml-2 px-2 md:hidden" onClick={props.onBack}>
          ← Danh sách
        </Button>
        <SaveStatus
          saving={saving}
          error={error !== null}
          dirty={dirty}
          savable={savable}
          isNew={idRef.current === null}
        />
        <div className="ml-auto flex items-center gap-1">
          <Button
            variant="ghost"
            aria-pressed={draft.pinned}
            className={draft.pinned ? 'text-accent' : ''}
            onClick={() => change({ pinned: !draft.pinned }, true)}
          >
            📌 {draft.pinned ? 'Đã ghim' : 'Ghim'}
          </Button>
          <Button variant="danger" disabled={remove.isPending} onClick={() => void onDelete()}>
            Xoá
          </Button>
        </div>
      </header>

      {draft.inbox && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-500/30 bg-sky-500/10 px-4 py-2 text-sm text-sky-200">
          <span>📥 Ghi chú đang ở Hộp thư (lưu nhanh, chưa xử lý)</span>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" disabled={saving} onClick={() => void startConvert('task')}>
              → Việc cần làm
            </Button>
            {draft.eventId === null && (
              <Button
                variant="secondary"
                disabled={saving}
                onClick={() => void startConvert('event')}
              >
                → Sự kiện
              </Button>
            )}
            <Button variant="secondary" onClick={() => change({ inbox: false }, true)}>
              ✓ Đã xử lý
            </Button>
          </div>
        </div>
      )}

      {convert === 'task' && noteId !== null && (
        <TaskDialog
          heading="Chuyển thành việc cần làm"
          notice="Ghi chú sẽ được chuyển thành việc và bị xoá khỏi Ghi chú."
          initial={{ title: noteFields.title, description: noteFields.description ?? '' }}
          create={(input) => api.tasks.fromNote(noteId, input)}
          onSaved={() => {
            closedRef.current = true; // ghi chú đã bị xoá trên server
            void refreshNoteQueries(qc);
            navigate('/tasks');
          }}
          onClose={() => setConvert(null)}
        />
      )}

      {convert === 'event' && (
        <EventDialog
          heading="Tạo sự kiện từ ghi chú"
          initial={{ ...draftForNextHour(nowWall(tz)), title: noteFields.title }}
          onSaved={(event) => change({ eventId: event.id, inbox: false }, true)}
          onClose={() => setConvert(null)}
        />
      )}

      {error && (
        <ErrorBanner onClose={() => setError(null)}>
          Chưa lưu được: {error}{' '}
          <button type="button" className="font-semibold underline" onClick={() => void save()}>
            Thử lại
          </button>
        </ErrorBanner>
      )}

      <input
        value={draft.title}
        onChange={(e) => change({ title: e.target.value })}
        maxLength={NOTE_TITLE_MAX}
        placeholder="Tiêu đề"
        aria-label="Tiêu đề"
        autoFocus={idRef.current === null}
        className="w-full bg-transparent text-2xl font-bold text-white placeholder:text-slate-600 focus:outline-none"
      />

      <TagInput
        tags={draft.tags}
        onChange={(tags) => change({ tags })}
        {...(props.tagSuggestions ? { suggestions: props.tagSuggestions } : {})}
      />

      {linkedEvent && (
        <div className="flex w-fit max-w-full items-center gap-2 rounded-lg border border-line px-3 py-1.5 text-sm text-slate-300">
          <span className="truncate">
            📅 {linkedEvent.title} · {formatWallWhen(linkedEvent.start, linkedEvent.allDay)}
          </span>
          <button
            type="button"
            title="Bỏ gắn sự kiện"
            aria-label="Bỏ gắn sự kiện"
            onClick={() => change({ eventId: null })}
            className="rounded px-1 text-slate-500 hover:bg-white/5 hover:text-white"
          >
            ✕
          </button>
        </div>
      )}

      <div className="flex items-center gap-1 border-b border-line text-sm">
        {(
          [
            ['write', 'Soạn'],
            ['preview', 'Xem trước'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`-mb-px border-b-2 px-3 py-1.5 whitespace-nowrap transition-colors ${
              tab === key
                ? 'border-accent font-semibold text-accent'
                : 'border-transparent text-slate-400 hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
        <span className="ml-auto hidden text-xs text-slate-500 xl:inline">
          Hỗ trợ Markdown · Ctrl+S để lưu ngay
        </span>
      </div>

      {tab === 'write' ? (
        <textarea
          value={draft.body}
          onChange={(e) => change({ body: e.target.value })}
          maxLength={NOTE_BODY_MAX}
          placeholder={'Viết gì đó…\n\n- [ ] việc cần làm\n**đậm**, _nghiêng_, [link](https://…)'}
          aria-label="Nội dung"
          className="min-h-[45dvh] w-full flex-1 resize-none rounded-lg border border-line bg-ink/60 p-3 text-sm leading-relaxed text-slate-100 placeholder:text-slate-600 focus:border-accent focus:outline-none md:min-h-0"
        />
      ) : (
        <div className="min-h-[45dvh] flex-1 overflow-y-auto rounded-lg border border-line/60 p-3 md:min-h-0">
          {draft.body.trim() ? (
            <MarkdownView>{draft.body}</MarkdownView>
          ) : (
            <p className="text-sm text-slate-500">Chưa có nội dung.</p>
          )}
        </div>
      )}

      {serverNote && (
        <footer className="text-xs text-slate-500">
          Tạo {formatDateTime(serverNote.createdAt, tz)}
          {serverNote.source === 'discord' && ' từ Discord'} · Sửa lần cuối{' '}
          {formatDateTime(serverNote.updatedAt, tz)}
        </footer>
      )}
    </div>
  );
}

function SaveStatus(props: {
  saving: boolean;
  error: boolean;
  dirty: boolean;
  savable: boolean;
  isNew: boolean;
}) {
  let text: string;
  let tone = 'text-slate-500';
  if (props.saving) text = 'Đang lưu…';
  else if (props.error) {
    text = 'Lỗi khi lưu';
    tone = 'text-red-300';
  } else if (!props.savable) {
    text = props.isNew ? 'Ghi chú mới' : 'Ghi chú trống sẽ không được lưu';
    if (!props.isNew) tone = 'text-amber-300';
  } else if (props.dirty) text = 'Chưa lưu…';
  else text = 'Đã lưu ✓';
  return (
    <span className={`text-xs ${tone}`} aria-live="polite">
      {text}
    </span>
  );
}
