import { NOTE_FILTERS, type NoteFilter, type NoteListItem } from '@mc/shared';
import { useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { NoteEditor, type NoteEditorProps } from '../components/NoteEditor';
import { Button, ErrorBanner, inputClass } from '../components/ui';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { useNote, useNotesList, useNotesSummary } from '../hooks/useNotes';
import { useAppTimezone } from '../hooks/useSystemStatus';
import { describeError } from '../lib/api';
import { formatShortTime } from '../lib/format';

const FILTER_LABELS: Record<NoteFilter, string> = {
  all: 'Tất cả',
  inbox: '📥 Hộp thư',
  pinned: '📌 Đã ghim',
};

const parseFilter = (value: string | null): NoteFilter =>
  NOTE_FILTERS.includes(value as NoteFilter) ? (value as NoteFilter) : 'all';

/**
 * Trang Ghi chú. URL: /notes?id=<id> (mở ghi chú), /notes?id=new (ghi chú mới),
 * /notes?filter=inbox|pinned&tag=<tag> (bộ lọc ban đầu, dùng cho link từ trang Tổng quan).
 */
export function NotesPage() {
  const [params, setParams] = useSearchParams();
  const selected = params.get('id');
  const tz = useAppTimezone();

  const [search, setSearch] = useState('');
  const q = useDebouncedValue(search.trim(), 300);
  const [filter, setFilter] = useState<NoteFilter>(() => parseFilter(params.get('filter')));
  const [tag, setTag] = useState<string | null>(() => params.get('tag'));

  const summary = useNotesSummary();
  const list = useNotesList({ q, filter, tag });
  const items = useMemo(() => {
    // Phân trang theo offset: danh sách đổi thứ tự giữa các trang có thể làm trùng → bỏ trùng.
    const seen = new Set<number>();
    return (list.data?.pages ?? [])
      .flatMap((p) => p.items)
      .filter((n) => !seen.has(n.id) && seen.add(n.id));
  }, [list.data]);
  const total = list.data?.pages[0]?.total ?? 0;

  // Khoá của trình soạn: ghi chú mới vừa được tạo (URL đổi từ "new" sang id) vẫn giữ nguyên khoá
  // để trình soạn không bị dựng lại giữa chừng khi đang gõ.
  const [newCount, setNewCount] = useState(0);
  const aliasRef = useRef<{ id: string; key: string } | null>(null);
  const editorKey =
    selected === null
      ? null
      : aliasRef.current?.id === selected
        ? aliasRef.current.key
        : selected === 'new'
          ? `new-${newCount}`
          : `note-${selected}`;

  const select = (id: string | null) => setParams(id ? { id } : {});
  const startNew = () => {
    setNewCount((n) => n + 1);
    select('new');
  };

  const tagNames = summary.data?.tags.map((t) => t.name) ?? [];
  const tagChips = tag && !tagNames.includes(tag) ? [tag, ...tagNames] : tagNames;
  const counts: Record<NoteFilter, number | undefined> = {
    all: summary.data?.total,
    inbox: summary.data?.inbox,
    pinned: summary.data?.pinned,
  };
  const hasFilters = q !== '' || filter !== 'all' || tag !== null;

  const editorProps: Omit<NoteEditorProps, 'note'> = {
    initialTags: tag ? [tag] : [],
    tagSuggestions: tagNames,
    onCreated: (id) => {
      aliasRef.current = { id: String(id), key: `new-${newCount}` };
      setParams({ id: String(id) }, { replace: true });
    },
    onDeleted: () => select(null),
    onBack: () => select(null),
  };

  return (
    <div className="grid gap-5 md:h-[calc(100dvh-5rem)] md:grid-cols-[minmax(260px,340px)_1fr]">
      {/* ---- Danh sách ---- */}
      <section className={`${selected ? 'hidden md:flex' : 'flex'} min-h-0 flex-col gap-3`}>
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-2xl font-bold text-white">Ghi chú</h1>
          <Button onClick={startNew}>+ Mới</Button>
        </div>

        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Tìm ghi chú (gõ không dấu cũng được)…"
          aria-label="Tìm ghi chú"
          className={inputClass}
        />

        <div className="flex gap-1 rounded-lg bg-ink/50 p-1">
          {NOTE_FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`flex-1 rounded-md px-2 py-1.5 text-xs whitespace-nowrap transition-colors ${
                filter === f
                  ? 'bg-panel font-semibold text-white shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {FILTER_LABELS[f]}
              {counts[f] !== undefined && (
                <span className={f === 'inbox' && counts[f] ? 'text-sky-300' : 'text-slate-500'}>
                  {' '}
                  {counts[f]}
                </span>
              )}
            </button>
          ))}
        </div>

        {tagChips.length > 0 && (
          <div className="flex max-h-20 flex-wrap gap-1.5 overflow-y-auto">
            {tagChips.map((name) => (
              <button
                key={name}
                type="button"
                onClick={() => setTag(tag === name ? null : name)}
                className={`rounded-full border px-2.5 py-0.5 text-xs transition-colors ${
                  tag === name
                    ? 'border-accent bg-accent/15 text-accent'
                    : 'border-line text-slate-400 hover:bg-white/5 hover:text-white'
                }`}
              >
                #{name}
              </button>
            ))}
          </div>
        )}

        <div className="-mx-1 min-h-0 flex-1 space-y-1 overflow-y-auto px-1 pb-2">
          {list.isError && <ErrorBanner>{describeError(list.error)}</ErrorBanner>}
          {list.isPending && <ListSkeleton />}
          {list.isSuccess && items.length === 0 && (
            <p className="px-2 py-6 text-center text-sm text-slate-500">
              {hasFilters
                ? 'Không có ghi chú phù hợp.'
                : 'Chưa có ghi chú nào. Bấm “+ Mới”, hoặc nhắn tin cho bot trên Discord để lưu nhanh vào Hộp thư.'}
            </p>
          )}
          {items.map((item) => (
            <NoteListRow
              key={item.id}
              item={item}
              active={selected === String(item.id)}
              timeLabel={formatShortTime(item.updatedAt, tz)}
              onClick={() => select(String(item.id))}
            />
          ))}
          {list.hasNextPage && (
            <Button
              variant="secondary"
              className="mt-2 w-full"
              disabled={list.isFetchingNextPage}
              onClick={() => void list.fetchNextPage()}
            >
              {list.isFetchingNextPage ? 'Đang tải…' : `Tải thêm (${total - items.length})`}
            </Button>
          )}
        </div>
      </section>

      {/* ---- Trình soạn ---- */}
      <section
        className={`${selected ? 'flex' : 'hidden md:flex'} min-h-0 flex-col rounded-2xl border border-line bg-panel p-4 md:p-6`}
      >
        {editorKey && selected ? (
          <NotePane key={editorKey} selected={selected} {...editorProps} />
        ) : (
          <div className="m-auto max-w-sm space-y-3 text-center text-sm text-slate-500">
            <p className="text-4xl">📝</p>
            <p>Chọn một ghi chú bên trái, hoặc tạo ghi chú mới.</p>
            <p>
              Mẹo: nhắn tin trực tiếp cho bot trên Discord để lưu nhanh, viết <code>#tag</code> để
              gắn tag.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}

/** Quyết định một lần khi dựng: ghi chú mới hay ghi chú có sẵn (không đổi khi URL đổi sau lúc tạo). */
function NotePane(props: Omit<NoteEditorProps, 'note'> & { selected: string }) {
  const { selected, ...editorProps } = props;
  const [mode] = useState(() => (selected === 'new' ? 'new' : 'existing'));
  if (mode === 'new') return <NoteEditor note={null} {...editorProps} />;
  return <ExistingNote id={Number(selected)} {...editorProps} />;
}

function ExistingNote(props: Omit<NoteEditorProps, 'note'> & { id: number }) {
  const { id, ...editorProps } = props;
  const valid = Number.isInteger(id) && id > 0;
  const query = useNote(id, valid);
  if (!valid || query.isError) {
    return (
      <div className="m-auto space-y-3 text-center">
        <ErrorBanner>
          {valid ? describeError(query.error) : 'Đường dẫn ghi chú không hợp lệ'}
        </ErrorBanner>
        <Button variant="secondary" onClick={props.onBack}>
          ← Về danh sách
        </Button>
      </div>
    );
  }
  if (query.isPending) return <ListSkeleton />;
  return <NoteEditor note={query.data} {...editorProps} />;
}

function NoteListRow(props: {
  item: NoteListItem;
  active: boolean;
  timeLabel: string;
  onClick: () => void;
}) {
  const { item } = props;
  return (
    <button
      type="button"
      onClick={props.onClick}
      className={`w-full rounded-xl border px-3 py-2.5 text-left transition-colors ${
        props.active ? 'border-accent/60 bg-accent/10' : 'border-transparent hover:bg-white/5'
      }`}
    >
      <div className="flex items-center gap-2">
        <span className="truncate font-medium text-slate-100">{item.displayTitle}</span>
        {item.pinned && <span title="Đã ghim">📌</span>}
        {item.inbox && <span title="Hộp thư">📥</span>}
        <span className="ml-auto shrink-0 text-xs text-slate-500">{props.timeLabel}</span>
      </div>
      {item.excerpt && <p className="mt-0.5 line-clamp-2 text-sm text-slate-400">{item.excerpt}</p>}
      {(item.tags.length > 0 || item.event) && (
        <div className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 text-xs">
          {item.event && <span className="truncate text-slate-400">📅 {item.event.title}</span>}
          {item.tags.map((t) => (
            <span key={t} className="text-accent/80">
              #{t}
            </span>
          ))}
        </div>
      )}
    </button>
  );
}

function ListSkeleton() {
  return (
    <div className="space-y-3 p-2">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="h-12 animate-pulse rounded-lg bg-white/5" />
      ))}
    </div>
  );
}
