import type { EventDto } from '@mc/shared';
import { useNavigate } from 'react-router';
import { useCreateNote, useNotesPreview } from '../hooks/useNotes';
import { describeError } from '../lib/api';
import { Button } from './ui';

/** Ghi chú gắn với sự kiện (trong hộp thoại sửa sự kiện). */
export function EventNotes(props: { event: EventDto; onNavigate: () => void }) {
  const { event } = props;
  const navigate = useNavigate();
  const notes = useNotesPreview({ eventId: event.id, limit: 20 });
  const create = useCreateNote();

  const open = (id: number) => {
    props.onNavigate();
    void navigate(`/notes?id=${id}`);
  };

  return (
    <div className="space-y-2">
      <span className="text-xs font-medium text-slate-400">Ghi chú liên quan</span>
      {notes.data?.items.map((n) => (
        <button
          key={n.id}
          type="button"
          onClick={() => open(n.id)}
          className="block w-full truncate rounded-lg border border-line px-3 py-2 text-left text-sm text-slate-200 hover:bg-white/5"
        >
          📝 {n.displayTitle}
        </button>
      ))}
      <Button
        type="button"
        variant="secondary"
        disabled={create.isPending}
        onClick={() =>
          create.mutate({ title: event.title, eventId: event.id }, { onSuccess: (n) => open(n.id) })
        }
      >
        + Ghi chú cho sự kiện
      </Button>
      {create.isError && <p className="text-xs text-red-300">{describeError(create.error)}</p>}
    </div>
  );
}
