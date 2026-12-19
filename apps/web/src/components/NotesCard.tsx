import { Link } from 'react-router';
import { useNotesPreview, useNotesSummary } from '../hooks/useNotes';
import { Card } from './ui';

/** Khối Ghi chú trên trang Tổng quan: số lượng, Hộp thư mới nhất, ghi chú đã ghim. */
export function NotesCard(props: { className?: string }) {
  const summary = useNotesSummary();
  const inbox = useNotesPreview({ filter: 'inbox', limit: 3 });
  const pinned = useNotesPreview({ filter: 'pinned', limit: 5 });
  const s = summary.data;

  const stats = [
    { label: 'Ghi chú', value: s?.total, to: '/notes' },
    {
      label: 'Hộp thư',
      value: s?.inbox,
      to: '/notes?filter=inbox',
      highlight: (s?.inbox ?? 0) > 0,
    },
    { label: 'Đã ghim', value: s?.pinned, to: '/notes?filter=pinned' },
  ];

  return (
    <Card
      title="Ghi chú"
      className={props.className}
      action={
        <Link to="/notes?id=new" className="text-sm font-semibold text-accent hover:underline">
          + Mới
        </Link>
      }
    >
      <div className="grid grid-cols-3 gap-2">
        {stats.map((st) => (
          <Link
            key={st.label}
            to={st.to}
            className="rounded-xl border border-line px-3 py-2 transition-colors hover:bg-white/5"
          >
            <div className={`text-xl font-bold ${st.highlight ? 'text-sky-300' : 'text-white'}`}>
              {st.value ?? '–'}
            </div>
            <div className="text-xs text-slate-400">{st.label}</div>
          </Link>
        ))}
      </div>

      <NoteLinks title="📥 Mới lưu nhanh" items={inbox.data?.items} />
      <NoteLinks title="📌 Đã ghim" items={pinned.data?.items} />

      {s && s.total === 0 && (
        <p className="mt-4 text-sm text-slate-400">
          Nhắn tin cho bot trên Discord để lưu nhanh ý tưởng vào Hộp thư.
        </p>
      )}
    </Card>
  );
}

function NoteLinks(props: { title: string; items?: { id: number; displayTitle: string }[] }) {
  if (!props.items?.length) return null;
  return (
    <div className="mt-4">
      <h3 className="mb-1 text-xs font-medium text-slate-400">{props.title}</h3>
      <ul className="space-y-0.5">
        {props.items.map((n) => (
          <li key={n.id}>
            <Link
              to={`/notes?id=${n.id}`}
              className="block truncate rounded-md px-2 py-1 text-sm text-slate-200 hover:bg-white/5 hover:text-white"
            >
              {n.displayTitle}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
