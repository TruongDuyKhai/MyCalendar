import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react';

export function Card(props: {
  title?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-2xl border border-line bg-panel p-5 ${props.className ?? ''}`}>
      {(props.title || props.action) && (
        <header className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold tracking-wide text-slate-300 uppercase">
            {props.title}
          </h2>
          {props.action}
        </header>
      )}
      {props.children}
    </section>
  );
}

export function StatusDot(props: { ok: boolean; label: string }) {
  return (
    <span className="inline-flex items-center gap-2 text-sm">
      <span
        className={`size-2.5 rounded-full ${props.ok ? 'bg-emerald-400 shadow-[0_0_8px] shadow-emerald-400/60' : 'bg-slate-500'}`}
      />
      {props.label}
    </span>
  );
}

const BUTTON_VARIANTS = {
  primary: 'bg-accent text-ink hover:bg-amber-400 disabled:opacity-50',
  secondary: 'border border-line text-slate-200 hover:bg-white/5 disabled:opacity-50',
  ghost: 'text-slate-300 hover:bg-white/5 hover:text-white',
  danger: 'text-red-300 hover:bg-red-500/10 disabled:opacity-50',
} as const;

export function Button({
  className,
  variant = 'primary',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof BUTTON_VARIANTS }) {
  const styles = BUTTON_VARIANTS[variant];
  return (
    <button
      className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed ${styles} ${className ?? ''}`}
      {...rest}
    />
  );
}

export function InfoRow(props: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line/60 py-2 text-sm last:border-0">
      <dt className="text-slate-400">{props.label}</dt>
      <dd className="text-right font-medium text-slate-100">{props.value}</dd>
    </div>
  );
}

export function FullScreenMessage(props: { children: ReactNode }) {
  return (
    <div className="grid min-h-dvh place-items-center p-6 text-center text-slate-400">
      {props.children}
    </div>
  );
}

export const inputClass =
  'w-full rounded-lg border border-line bg-ink/60 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-accent focus:outline-none disabled:opacity-50';

export function Field(props: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={`block space-y-1.5 ${props.className ?? ''}`}>
      <span className="text-xs font-medium text-slate-400">{props.label}</span>
      {props.children}
    </label>
  );
}

export function ErrorBanner(props: { children: ReactNode; onClose?: () => void }) {
  return (
    <div className="flex items-start justify-between gap-3 rounded-lg bg-red-500/10 px-4 py-3 text-sm text-red-300">
      <span>{props.children}</span>
      {props.onClose && (
        <button
          type="button"
          aria-label="Ẩn"
          onClick={props.onClose}
          className="text-red-300/70 hover:text-red-200"
        >
          ✕
        </button>
      )}
    </div>
  );
}

/** Hộp thoại: đóng bằng Esc, nút ✕ hoặc bấm ra ngoài. Trên điện thoại hiện dạng sheet từ dưới lên. */
export function Modal(props: { title: ReactNode; onClose: () => void; children: ReactNode }) {
  const onCloseRef = useRef(props.onClose);
  useEffect(() => {
    onCloseRef.current = props.onClose;
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) props.onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="max-h-[92dvh] w-full overflow-y-auto rounded-t-2xl border border-line bg-panel p-5 shadow-2xl sm:max-w-lg sm:rounded-2xl"
      >
        <header className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-white">{props.title}</h2>
          <button
            type="button"
            aria-label="Đóng"
            onClick={props.onClose}
            className="rounded-lg px-2 py-1 text-slate-400 hover:bg-white/5 hover:text-white"
          >
            ✕
          </button>
        </header>
        {props.children}
      </div>
    </div>
  );
}
