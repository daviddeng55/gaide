// Gaide's components. Every page is built from these, so spacing, colour and behaviour stay consistent.
import { Check, Copy, Info, TriangleAlert, X } from "lucide-react";
import { useEffect, useId, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from "react";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

// ---------- buttons ----------

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
  icon?: ReactNode;
  busy?: boolean;
};

const VARIANT = {
  primary: "bg-accent text-white hover:bg-accent-hover disabled:opacity-50 shadow-[0_1px_2px_rgb(0_0_0/0.12)]",
  secondary: "bg-surface text-ink shadow-card hover:bg-hover disabled:opacity-50",
  ghost: "text-ink-2 hover:bg-hover hover:text-ink disabled:opacity-40",
  danger: "bg-surface text-bad shadow-card hover:bg-bad-soft disabled:opacity-50",
};
const SIZE = { sm: "h-7 px-2.5 text-[12.5px] gap-1.5 rounded-md", md: "h-8 px-3.5 text-[13px] gap-2 rounded-lg", lg: "h-10 px-5 text-[14px] gap-2 rounded-lg" };

export function Button({ variant = "secondary", size = "md", icon, busy, children, className, disabled, ...rest }: ButtonProps) {
  return (
    <button
      className={cx("inline-flex shrink-0 items-center justify-center font-medium transition-colors select-none disabled:pointer-events-none", VARIANT[variant], SIZE[size], className)}
      disabled={disabled || busy}
      {...rest}
    >
      {busy ? <Spinner size={13} /> : icon}
      {children}
    </button>
  );
}

export function IconButton({ label, children, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      aria-label={label}
      title={label}
      className={cx("inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-hover hover:text-ink disabled:opacity-30", className)}
      {...rest}
    >
      {children}
    </button>
  );
}

// ---------- surfaces ----------

export function Card({ children, className, ...rest }: { children: ReactNode; className?: string } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cx("rounded-xl bg-surface shadow-card", className)} {...rest}>
      {children}
    </div>
  );
}

export function SectionTitle({ children, action, className }: { children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cx("mb-2.5 flex items-center justify-between gap-3", className)}>
      <h2 className="text-[12px] font-semibold tracking-[0.04em] text-muted uppercase">{children}</h2>
      {action}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-7 flex items-end justify-between gap-6">
      <div className="min-w-0">
        <h1 className="text-[26px] leading-tight font-semibold tracking-[-0.02em]">{title}</h1>
        {subtitle && <p className="mt-1.5 max-w-2xl text-[14px] leading-relaxed text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </header>
  );
}

// ---------- status ----------

export function Spinner({ size = 14 }: { size?: number }) {
  return (
    <span
      aria-hidden
      className="inline-block shrink-0 rounded-full border-2 border-line-strong border-t-accent"
      style={{ width: size, height: size, animation: "spin 0.8s linear infinite" }}
    />
  );
}

export function Progress({ value, max, className, label }: { value: number; max: number; className?: string; label?: string }) {
  const pct = max > 0 ? Math.round((value / max) * 100) : 0;
  return (
    <div className={cx("h-1.5 w-full overflow-hidden rounded-full bg-well", className)} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div className="h-full rounded-full bg-accent transition-[width] duration-500 ease-out" style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Badge({ children, tone = "neutral", className }: { children: ReactNode; tone?: "neutral" | "accent" | "good" | "warn" | "bad"; className?: string }) {
  const t = { neutral: "bg-well text-ink-2", accent: "bg-accent-soft text-accent-ink", good: "bg-good-soft text-good", warn: "bg-warn-soft text-warn", bad: "bg-bad-soft text-bad" }[tone];
  return <span className={cx("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] font-medium whitespace-nowrap", t, className)}>{children}</span>;
}

/** A small dot: live (pulsing accent), done, waiting, off. */
export function Dot({ state }: { state: "live" | "good" | "warn" | "off" }) {
  const c = { live: "bg-accent", good: "bg-good", warn: "bg-warn", off: "bg-faint" }[state];
  return <span aria-hidden className={cx("inline-block h-2 w-2 shrink-0 rounded-full", c)} style={state === "live" ? { animation: "pulse-dot 1.8s ease-in-out infinite" } : undefined} />;
}

export function Banner({ tone = "info", title, children, action, onDismiss }: { tone?: "info" | "warn" | "bad"; title?: ReactNode; children?: ReactNode; action?: ReactNode; onDismiss?: () => void }) {
  const t = { info: "bg-accent-soft text-ink", warn: "bg-warn-soft text-ink", bad: "bg-bad-soft text-ink" }[tone];
  const Icon = tone === "info" ? Info : TriangleAlert;
  const iconColor = { info: "text-accent", warn: "text-warn", bad: "text-bad" }[tone];
  return (
    <div className={cx("flex items-start gap-3 rounded-xl px-4 py-3 appear", t)} role={tone === "info" ? "status" : "alert"}>
      <Icon size={16} className={cx("mt-0.5 shrink-0", iconColor)} aria-hidden />
      <div className="min-w-0 flex-1 text-[13px] leading-relaxed">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className="text-ink-2">{children}</div>}
      </div>
      {action}
      {onDismiss && (
        <IconButton label="Dismiss" onClick={onDismiss} className="-mt-0.5 -mr-1">
          <X size={14} />
        </IconButton>
      )}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={cx("rounded-lg", className)}
      style={{ background: "linear-gradient(90deg, var(--well) 0, var(--hover) 50%, var(--well) 100%) 0 0 / 400px 100%", animation: "shimmer 1.4s linear infinite" }}
    />
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded-[5px] bg-well px-1.5 font-sans text-[11.5px] font-medium text-ink-2 shadow-[inset_0_-1px_0_var(--line-strong)]">{children}</kbd>;
}

// ---------- inputs ----------

const FIELD = "w-full rounded-lg bg-well px-3 text-[13.5px] text-ink placeholder:text-faint shadow-[inset_0_0_0_1px_var(--line)] transition-shadow focus:shadow-[inset_0_0_0_1.5px_var(--accent)] focus-visible:outline-none disabled:opacity-60";

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cx(FIELD, "h-9", className)} spellCheck={false} {...rest} />;
}

export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cx(FIELD, "min-h-20 resize-y py-2 leading-relaxed", className)} {...rest} />;
}

export function Field({ label, hint, children, className }: { label: ReactNode; hint?: ReactNode; children: (id: string) => ReactNode; className?: string }) {
  const id = useId();
  return (
    <div className={cx("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-[12.5px] font-medium text-ink-2">
        {label}
      </label>
      {children(id)}
      {hint && <p className="text-[12px] text-muted">{hint}</p>}
    </div>
  );
}

/** Words typed one by one (interests, apps): Enter or comma adds one, Backspace on empty removes the last. */
export function TagInput({ id, value, onChange, placeholder, max = 10 }: { id?: string; value: string[]; onChange: (v: string[]) => void; placeholder?: string; max?: number }) {
  const [draft, setDraft] = useState("");
  const add = (raw: string) => {
    const words = raw.split(",").map((w) => w.trim()).filter(Boolean);
    const next = [...value];
    for (const w of words) if (next.length < max && !next.some((x) => x.toLowerCase() === w.toLowerCase())) next.push(w.slice(0, 60));
    onChange(next);
    setDraft("");
  };
  return (
    <div className={cx(FIELD, "flex min-h-9 flex-wrap items-center gap-1.5 py-1.5 focus-within:shadow-[inset_0_0_0_1.5px_var(--accent)]")}>
      {value.map((v) => (
        <span key={v} className="inline-flex items-center gap-1 rounded-md bg-surface py-0.5 pr-1 pl-2 text-[12.5px] shadow-card">
          {v}
          <button type="button" aria-label={`Remove ${v}`} className="rounded p-0.5 text-muted hover:bg-hover hover:text-ink" onClick={() => onChange(value.filter((x) => x !== v))}>
            <X size={11} />
          </button>
        </span>
      ))}
      <input
        id={id}
        className="min-w-24 flex-1 bg-transparent py-0.5 text-[13.5px] outline-none placeholder:text-faint"
        value={draft}
        placeholder={value.length ? "" : placeholder}
        onChange={(e) => (e.target.value.includes(",") ? add(e.target.value) : setDraft(e.target.value))}
        onKeyDown={(e) => {
          if (e.key === "Enter" && draft.trim()) {
            e.preventDefault();
            add(draft);
          } else if (e.key === "Backspace" && !draft && value.length) onChange(value.slice(0, -1));
        }}
        onBlur={() => draft.trim() && add(draft)}
      />
    </div>
  );
}

/** ← and → move between options (and focus follows), like native macOS controls. */
function arrowKeys<T extends string>(e: React.KeyboardEvent<HTMLElement>, items: { value: T }[], value: T, onChange: (v: T) => void) {
  if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
  e.preventDefault();
  const i = items.findIndex((x) => x.value === value);
  const next = items[(i + (e.key === "ArrowRight" ? 1 : items.length - 1)) % items.length];
  const group = e.currentTarget; // cleared once the event is over, so keep it
  onChange(next.value);
  // Focus the new option once it's really selected (a page change can take a few frames).
  let frames = 0;
  const focusWhenReady = () => {
    const el = group.querySelector(`[data-value="${CSS.escape(next.value)}"]`) as HTMLElement | null;
    if (el?.tabIndex === 0 || frames++ > 30) el?.focus();
    else requestAnimationFrame(focusWhenReady);
  };
  requestAnimationFrame(focusWhenReady);
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-lg bg-well p-0.5" onKeyDown={(e) => arrowKeys(e, options, value, onChange)}>
      {options.map((o) => (
        <button
          key={o.value}
          role="radio"
          data-value={o.value}
          aria-checked={value === o.value}
          tabIndex={value === o.value ? 0 : -1}
          onClick={() => onChange(o.value)}
          className={cx(
            "h-7 rounded-md px-3 text-[12.5px] font-medium transition-colors",
            value === o.value ? "bg-surface text-ink shadow-card" : "text-muted hover:text-ink",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Tabs<T extends string>({ value, tabs, onChange }: { value: T; tabs: { value: T; label: ReactNode }[]; onChange: (v: T) => void }) {
  return (
    <div role="tablist" className="flex gap-1 border-b border-line" onKeyDown={(e) => arrowKeys(e, tabs, value, onChange)}>
      {tabs.map((t) => (
        <button
          key={t.value}
          role="tab"
          data-value={t.value}
          aria-selected={value === t.value}
          tabIndex={value === t.value ? 0 : -1}
          onClick={() => onChange(t.value)}
          className={cx(
            "-mb-px flex h-9 items-center gap-1.5 border-b-2 px-3 text-[13px] font-medium transition-colors",
            value === t.value ? "border-accent text-ink" : "border-transparent text-muted hover:text-ink",
          )}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

// ---------- copy ----------

/** Text to copy with one click (a command, a prompt). */
export function CopyBox({ text, mono = true, label }: { text: string; mono?: boolean; label?: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => setCopied(false), [text]);
  return (
    <div className="group flex items-start gap-2 rounded-lg bg-well py-2 pr-2 pl-3 shadow-[inset_0_0_0_1px_var(--line)]">
      <p className={cx("selectable min-w-0 flex-1 py-0.5 leading-relaxed break-words whitespace-pre-wrap", mono ? "font-mono text-[12.5px]" : "text-[13px]")}>{text}</p>
      <Button
        size="sm"
        variant={copied ? "ghost" : "secondary"}
        icon={copied ? <Check size={13} className="text-good" /> : <Copy size={13} />}
        aria-label={label ? `Copy ${label}` : "Copy"}
        onClick={() => {
          void window.api.guide.copy(text);
          setCopied(true);
        }}
      >
        {copied ? "Copied" : "Copy"}
      </Button>
    </div>
  );
}

// ---------- dialogs ----------

/** A confirm dialog in the app's own style (Esc or the backdrop cancels). */
export function Confirm({
  open,
  title,
  children,
  confirmLabel,
  danger,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  children?: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onCancel]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 appear" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div role="alertdialog" aria-modal aria-label={title} className="w-[380px] rounded-2xl bg-surface p-5 shadow-pop">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {children && <div className="mt-2 text-[13px] leading-relaxed text-muted">{children}</div>}
        <div className="mt-5 flex justify-end gap-2">
          <Button onClick={onCancel}>Cancel</Button>
          <Button autoFocus variant={danger ? "danger" : "primary"} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}

/** `code` and **bold** in step text. */
export function inline(text: string): ReactNode[] {
  return text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith("`") && part.endsWith("`") ? (
      <code key={i} className="rounded-[5px] bg-well px-1.5 py-px font-mono text-[0.9em]">
        {part.slice(1, -1)}
      </code>
    ) : part.startsWith("**") ? (
      <strong key={i} className="font-semibold">
        {part.slice(2, -2)}
      </strong>
    ) : (
      part
    ),
  );
}

/** Streamed text that may hold "- " bullets (the line-by-line setting). */
export function Prose({ text, className }: { text: string; className?: string }) {
  const lines = text.split("\n").filter((l) => l.trim());
  if (lines.filter((l) => /^\s*[-•]\s/.test(l)).length >= 2)
    return (
      <ul className={cx("selectable flex list-disc flex-col gap-1 pl-4 text-[13.5px] leading-relaxed", className)}>
        {lines.map((l, i) => (
          <li key={i}>{inline(l.replace(/^\s*[-•]\s/, ""))}</li>
        ))}
      </ul>
    );
  return <p className={cx("selectable text-[13.5px] leading-relaxed whitespace-pre-wrap", className)}>{inline(text)}</p>;
}

export const Typing = () => <span className="typing" aria-label="Writing" />;
