/**
 * Small React components on top of the CSS kit (`ravelon.css`). Visible
 * words come in as props, so every plugin passes its own translations.
 */
import { type MouseEvent as ReactMouseEvent, type ReactNode, useEffect, useRef, useState } from "react";

export type Tone = "ok" | "warn" | "err" | "info" | "accent" | undefined;

const ICONS: Record<string, ReactNode> = {
  star: <path d="M8 1.5l1.9 4 4.4.5-3.3 3 .9 4.3L8 11.1l-3.9 2.2.9-4.3-3.3-3 4.4-.5z" />,
  starFilled: <path d="M8 1.5l1.9 4 4.4.5-3.3 3 .9 4.3L8 11.1l-3.9 2.2.9-4.3-3.3-3 4.4-.5z" fill="currentColor" />,
  copy: (
    <>
      <rect x="5" y="5" width="8.5" height="8.5" rx="1.5" />
      <path d="M10.5 5V3.5A1.5 1.5 0 0 0 9 2H3.5A1.5 1.5 0 0 0 2 3.5V9a1.5 1.5 0 0 0 1.5 1.5H5" />
    </>
  ),
  refresh: <path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2.5v3h-3" />,
  plus: <path d="M8 3v10M3 8h10" />,
  back: <path d="M10 3L5 8l5 5" />,
  more: (
    <>
      <circle cx="3.5" cy="8" r="1" fill="currentColor" />
      <circle cx="8" cy="8" r="1" fill="currentColor" />
      <circle cx="12.5" cy="8" r="1" fill="currentColor" />
    </>
  ),
  external: <path d="M9 2.5h4.5V7M13.5 2.5L7 9M11.5 9.5v3a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1h3" />,
  terminal: <path d="M2.5 3.5h11v9h-11zM5 6.5l2 1.5-2 1.5M8.5 10h2.5" />,
  folder: <path d="M2 4.5a1 1 0 0 1 1-1h3.5l1.5 1.5h5a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1z" />,
  file: <path d="M4 1.5h5l3 3v10H4zM9 1.5v3h3" />,
  server: (
    <>
      <rect x="2.5" y="2.5" width="11" height="4.5" rx="1" />
      <rect x="2.5" y="9" width="11" height="4.5" rx="1" />
    </>
  ),
  pane: <path d="M2.5 3h11v10h-11zM8.5 3v10" />,
  close: <path d="M4 4l8 8M12 4l-8 8" />,
  key: <path d="M10 2.5a3.5 3.5 0 1 1-2.6 5.8L3 12.7V14H1.5v-1.5l4.4-4.4A3.5 3.5 0 0 1 10 2.5z" />,
  link: <path d="M6.5 9.5l3-3M7 4.5l1.5-1.5a2.5 2.5 0 0 1 3.5 3.5L10.5 8M9 11.5L7.5 13a2.5 2.5 0 0 1-3.5-3.5L5.5 8" />,
  users: (
    <>
      <circle cx="6" cy="5.5" r="2.5" />
      <path d="M1.5 13.5c0-2.5 2-4 4.5-4s4.5 1.5 4.5 4M11 3.5a2.2 2.2 0 0 1 0 4.4M12.5 9.8c1.3.6 2 1.9 2 3.7" />
    </>
  ),
  nodes: (
    <>
      <rect x="2" y="2" width="5" height="5" rx="1" />
      <rect x="9" y="2" width="5" height="5" rx="1" />
      <rect x="2" y="9" width="5" height="5" rx="1" />
      <rect x="9" y="9" width="5" height="5" rx="1" />
    </>
  ),
};

export function Icon({ name, size = 14 }: { name: keyof typeof ICONS | string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.4}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {ICONS[name] ?? null}
    </svg>
  );
}

export function Button({
  children,
  onClick,
  kind,
  small,
  disabled,
  title,
  type = "button",
  icon,
  label,
}: {
  children?: ReactNode;
  onClick?: (event: ReactMouseEvent<HTMLButtonElement>) => void;
  kind?: "primary" | "danger" | "ghost";
  small?: boolean;
  disabled?: boolean;
  title?: string;
  type?: "button" | "submit";
  icon?: string;
  /** For an icon-only button. */
  label?: string;
}) {
  const classes = ["rv-btn", kind ? `rv-btn-${kind}` : "", small ? "rv-btn-sm" : "", icon && !children ? "rv-btn-icon" : ""]
    .filter(Boolean)
    .join(" ");
  return (
    <button type={type} className={classes} onClick={onClick} disabled={disabled} title={title ?? label} aria-label={label}>
      {icon ? <Icon name={icon} size={small ? 12 : 14} /> : null}
      {children}
    </button>
  );
}

export function Dot({ tone }: { tone?: Tone | "idle" }) {
  return <span className="rv-dot" data-tone={tone === "idle" ? undefined : tone} aria-hidden="true" />;
}

export function Badge({ tone, children, title }: { tone?: Tone; children: ReactNode; title?: string }) {
  return (
    <span className="rv-badge" data-tone={tone} title={title}>
      {children}
    </span>
  );
}

export function Loading({ text }: { text: string }) {
  return (
    <div className="rv-loading" role="status">
      <span className="rv-spinner" aria-hidden="true" />
      <span>{text}</span>
    </div>
  );
}

export function Empty({ title, hint, children, dashed }: { title: string; hint?: string; children?: ReactNode; dashed?: boolean }) {
  return (
    <div className="rv-empty" data-dashed={dashed ? "" : undefined}>
      <p className="rv-empty-title">{title}</p>
      {hint ? <p>{hint}</p> : null}
      {children}
    </div>
  );
}

export function Banner({ tone, children, action }: { tone?: Tone; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="rv-banner" data-tone={tone} role={tone === "err" ? "alert" : undefined}>
      <div className="rv-grow">{children}</div>
      {action}
    </div>
  );
}

export function Dialog({
  title,
  subtitle,
  children,
  actions,
  onClose,
  wide,
}: {
  title: string;
  subtitle?: string;
  children?: ReactNode;
  actions: ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const first = box.current?.querySelector<HTMLElement>("input, select, textarea, button");
    first?.focus();
    return () => previous?.focus?.();
  }, []);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: a click on the backdrop closes the dialog; Escape does too
    <div
      className="rv-dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={box}
        className={`rv-dialog${wide ? " rv-dialog-wide" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.stopPropagation();
            onClose();
          }
        }}
      >
        <div className="rv-stack" style={{ gap: 2 }}>
          <h2 className="rv-heading">{title}</h2>
          {subtitle ? <p className="rv-muted">{subtitle}</p> : null}
        </div>
        {children}
        <div className="rv-dialog-actions">{actions}</div>
      </div>
    </div>
  );
}

export function Confirm({
  title,
  body,
  confirm,
  cancel,
  danger,
  onConfirm,
  onClose,
}: {
  title: string;
  body: string;
  confirm: string;
  cancel: string;
  danger?: boolean;
  onConfirm: () => Promise<void> | void;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <Dialog
      title={title}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{cancel}</Button>
          <Button
            kind={danger ? "danger" : "primary"}
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError("");
              try {
                await onConfirm();
                onClose();
              } catch (problem) {
                setError(problem instanceof Error ? problem.message : String(problem));
                setBusy(false);
              }
            }}
          >
            {confirm}
          </Button>
        </>
      }
    >
      <p className="rv-muted">{body}</p>
      {error ? <p className="rv-error">{error}</p> : null}
    </Dialog>
  );
}

export function SearchField({ value, onChange, label }: { value: string; onChange: (value: string) => void; label: string }) {
  return (
    <input
      className="rv-input"
      type="search"
      value={value}
      placeholder={label}
      aria-label={label}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === "Escape" && value) {
          event.stopPropagation();
          onChange("");
        }
      }}
    />
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div className="rv-segmented" role="group" aria-label={label}>
      {options.map((option) => (
        <button key={option.value} type="button" aria-pressed={option.value === value} onClick={() => onChange(option.value)}>
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** A "more" button with a small menu of actions. */
export function Menu({ label, items }: { label: string; items: { label: string; run: () => void; tone?: "err"; hidden?: boolean }[] }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  const shown = items.filter((item) => !item.hidden);
  if (!shown.length) return null;
  return (
    <div ref={box} style={{ position: "relative" }}>
      <Button small icon="more" label={label} onClick={() => setOpen((value) => !value)} />
      {open ? (
        <div
          className="rv-menu"
          role="menu"
          style={{ right: 0, top: "100%" }}
          onKeyDown={(event) => {
            if (event.key === "Escape") setOpen(false);
          }}
        >
          {shown.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              data-tone={item.tone}
              onClick={() => {
                setOpen(false);
                item.run();
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the control is the child
    <label className="rv-field">
      <span className="rv-label">{label}</span>
      {children}
      {hint ? <span className="rv-hint">{hint}</span> : null}
    </label>
  );
}

export function Meter({ percent, tone }: { percent: number | null; tone?: "warn" | "err" }) {
  if (percent === null) return null;
  return (
    <div className="rv-progress" data-tone={tone} role="presentation">
      <span style={{ width: `${Math.max(0, Math.min(100, percent))}%` }} />
    </div>
  );
}
