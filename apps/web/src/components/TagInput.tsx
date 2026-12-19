import { useId, useState } from 'react';
import { addTags } from '../lib/noteDraft';

/** Ô nhập tag dạng chip: Enter / dấu cách / dấu phẩy để thêm, Backspace để xoá tag cuối. */
export function TagInput(props: {
  tags: string[];
  onChange: (tags: string[]) => void;
  suggestions?: readonly string[];
}) {
  const { tags, onChange } = props;
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const listId = useId();

  /**
   * Tách `value` theo dấu cách/phẩy và thêm các tag đã gõ xong. `final` = thêm cả phần cuối
   * (Enter, rời ô); nếu không, phần cuối chưa có dấu phân cách được giữ lại để gõ tiếp.
   * Dán "a b c" cũng thêm đủ 3 tag; tag sai được giữ lại trong ô kèm thông báo lỗi.
   */
  function apply(value: string, final: boolean) {
    const parts = value.split(/[\s,]+/);
    const last = final || /[\s,]$/.test(value) ? '' : (parts.pop() ?? '');
    const result = addTags(tags, parts.filter(Boolean));
    if (result.tags.length !== tags.length) onChange(result.tags);
    setError(result.error);
    setText([...result.remaining, last].filter(Boolean).join(' '));
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-line bg-ink/60 px-2 py-1.5 focus-within:border-accent">
        {tags.map((t) => (
          <span
            key={t}
            className="inline-flex items-center gap-1 rounded-full bg-accent/15 py-0.5 pr-1 pl-2 text-xs text-accent"
          >
            #{t}
            <button
              type="button"
              aria-label={`Bỏ tag ${t}`}
              onClick={() => onChange(tags.filter((x) => x !== t))}
              className="rounded-full px-1 text-accent/70 hover:bg-accent/20 hover:text-accent"
            >
              ✕
            </button>
          </span>
        ))}
        <input
          list={listId}
          value={text}
          placeholder={tags.length ? '' : 'Thêm tag (Enter)…'}
          className="min-w-28 flex-1 bg-transparent py-0.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
          onChange={(e) => {
            const value = e.target.value;
            if (/[\s,]/.test(value)) {
              apply(value, false);
            } else {
              setText(value);
              setError(null);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              apply(text, true);
            } else if (e.key === 'Backspace' && text === '' && tags.length > 0) {
              onChange(tags.slice(0, -1));
            }
          }}
          onBlur={() => apply(text, true)}
        />
      </div>
      <datalist id={listId}>
        {(props.suggestions ?? [])
          .filter((s) => !tags.includes(s))
          .map((s) => (
            <option key={s} value={s} />
          ))}
      </datalist>
      {error && <p className="mt-1 text-xs text-red-300">{error}</p>}
    </div>
  );
}
