// Gaide's components, modelled on macOS controls (push buttons, grouped lists, segmented controls, token fields,
// alerts) rather than a web UI kit. Every page is built from these.
import { Check, Copy, MoreHorizontal, X, type LucideIcon } from "lucide-react";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
  type TextareaHTMLAttributes,
} from "react";

export const cx = (...c: (string | false | null | undefined)[]) =>
  c.filter(Boolean).join(" ");

/** Gaide's mark: the arrow, white on the look's own colour. */
export function Logo({ size = 20 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden
      className="shrink-0"
    >
      <rect width="24" height="24" rx="5.5" fill="var(--brand)" />
      <path
        d="M7 6.2 L18.3 10.7 L13.4 12.4 L11.6 17.4 Z"
        fill="white"
        stroke="white"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
    </svg>
  );
}

// ---------- buttons ----------

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "plain" | "destructive";
  /** `pill` is the big round button on the home page; the rest are macOS push buttons. */
  size?: "small" | "regular" | "large" | "pill";
  busy?: boolean;
};

const VARIANT = {
  primary: "bg-cta text-on-accent shadow-control hover:bg-cta-hover",
  secondary:
    "bg-elevated text-label shadow-control hover:brightness-[0.96] dark:hover:brightness-125",
  plain: "text-accent hover:bg-accent-soft",
  destructive: "bg-elevated text-red shadow-control hover:bg-red-soft",
};
const SIZE = {
  small: "h-[22px] px-2 text-[13px] rounded-[5px] gap-1",
  regular: "h-7 px-3 text-[13px] rounded-[6px] gap-1.5",
  large: "h-8 px-4 text-[13px] rounded-[7px] gap-1.5",
  pill: "h-9 px-[18px] text-[13px] rounded-full gap-1.5",
};

export function Button({
  variant = "secondary",
  size = "regular",
  busy,
  children,
  className,
  disabled,
  ...rest
}: ButtonProps) {
  return (
    <button
      data-btn={variant}
      className={cx(
        "inline-flex shrink-0 items-center justify-center whitespace-nowrap select-none disabled:pointer-events-none disabled:opacity-45",
        VARIANT[variant],
        SIZE[size],
        className,
      )}
      disabled={disabled || busy}
      {...rest}
    >
      {busy && <Spinner size={12} />}
      {children}
    </button>
  );
}

export function IconButton({
  label,
  children,
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      aria-label={label}
      title={label}
      className={cx(
        "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[5px] text-label-2 hover:bg-fill-2 hover:text-label disabled:opacity-30",
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

// ---------- page structure ----------

/** The top of every page: the title (and a line under it), an optional view switcher in the middle, actions on the right. */
export function Toolbar({
  title,
  meta,
  center,
  actions,
}: {
  title: ReactNode;
  meta?: ReactNode;
  center?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="drag sticky top-0 z-30 grid h-[52px] shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-3 border-b border-sep bg-bg/80 px-5 backdrop-blur-xl">
      <div className="min-w-0">
        <h1 className="page-name truncate text-[13px] leading-tight font-semibold">
          {title}
        </h1>
        {meta && (
          <div className="mt-px flex items-center gap-1.5 truncate text-[13px] text-label-2">
            {meta}
          </div>
        )}
      </div>
      <div>{center}</div>
      <div className="flex items-center justify-end gap-2">{actions}</div>
    </header>
  );
}

/**
 * Where you are, under the toolbar: a trail back (Home › Car Fuel), one sentence on what to do on this page, and,
 * for a page done in stages, which stage you're on. So a learner always knows what the page is for.
 */
export function Where({
  trail,
  children,
  steps,
  at,
}: {
  trail: { label: string; onClick?: () => void }[];
  children: ReactNode;
  /** The page's stages, in order ("1 Tell Gaide what you like"…), and the index of the one you're on. */
  steps?: string[];
  at?: number;
}) {
  return (
    <div className="where" role="note" aria-label="Where you are">
      <nav className="where-trail" aria-label="You are here">
        {trail.map((t, i) => (
          <span key={i} className="inline-flex items-center gap-1">
            {i > 0 && <span aria-hidden className="text-label-3">›</span>}
            {t.onClick ? <button onClick={t.onClick}>{t.label}</button> : <span aria-current={i === trail.length - 1 ? "page" : undefined}>{t.label}</span>}
          </span>
        ))}
      </nav>
      <span>{children}</span>
      {steps && (
        <span className="where-steps">
          {steps.map((s, i) => (
            <span key={s} data-now={i === at ? "" : undefined} data-done={at !== undefined && i < at ? "" : undefined}>
              {i + 1}. {s}
            </span>
          ))}
        </span>
      )}
    </div>
  );
}

/** The page body under the toolbar: centred, with a width cap set by each page. */
export function Page({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx("mx-auto w-full px-8 pt-6 pb-14", className)}>
      {children}
    </div>
  );
}

/** Nothing to show here yet (or anymore): a short title, a sentence or two, the way forward. */
export function EmptyState({
  art,
  title,
  children,
  actions,
}: {
  art?: ReactNode;
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mx-auto mt-14 flex max-w-[400px] flex-col items-center text-center">
      {art && <div className="mb-5">{art}</div>}
      <h2 className="text-[20px] font-semibold">{title}</h2>
      {children && (
        <div className="mt-2 text-[13px] leading-relaxed text-label-2">
          {children}
        </div>
      )}
      {actions && <div className="mt-5 flex gap-2">{actions}</div>}
    </div>
  );
}

/** A grouped list (System Settings style): an optional title, rows separated by hairlines, an optional footnote. */
export function Group({
  title,
  action,
  footer,
  children,
  className,
}: {
  title?: ReactNode;
  action?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cx("flex min-w-0 flex-col", className)}>
      {(title || action) && (
        <div className="mb-1.5 flex min-h-6 items-center justify-between gap-3 px-1">
          {title && (
            <h2 className="glass-title min-w-0">{title}</h2>
          )}
          {action}
        </div>
      )}
      <div className="glass overflow-hidden rounded-[9px] [&>*+*]:border-t [&>*+*]:border-sep">
        {children}
      </div>
      {footer && (
        <div className="mt-1.5 px-1 text-[13px] leading-snug text-label-2">
          {footer}
        </div>
      )}
    </section>
  );
}

export function Row({
  children,
  className,
  ...rest
}: {
  children: ReactNode;
  className?: string;
} & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cx(
        "flex min-h-[38px] items-center gap-3 px-3 py-2",
        className,
      )}
      {...rest}
    >
      {children}
    </div>
  );
}

/** A label on the left and a control on the right: one setting. `children` gets the id to put on the control. */
export function FormRow({
  label,
  children,
  align = "center",
}: {
  label: ReactNode;
  children: (id: string) => ReactNode;
  align?: "center" | "start";
}) {
  const id = useId();
  return (
    <Row className={align === "start" ? "items-start" : undefined}>
      <label
        htmlFor={id}
        className={cx(
          "w-[168px] shrink-0 text-[13px]",
          align === "start" && "pt-1",
        )}
      >
        {label}
      </label>
      <div className="min-w-0 flex-1">{children(id)}</div>
    </Row>
  );
}

// ---------- status ----------

/** A page that is still getting its data. It shows after a moment: a quick load never flashes it. */
export function Loading({ children = "Opening…" }: { children?: ReactNode }) {
  return (
    <p role="status" className="page-loading">
      <Spinner size={12} /> {children}
    </p>
  );
}

export function Spinner({ size = 14 }: { size?: number }) {
  return (
    <span
      aria-hidden
      className="inline-block shrink-0 rounded-full border-[1.5px] border-fill-3 border-t-label-2"
      style={{
        width: size,
        height: size,
        animation: "spin 0.75s linear infinite",
      }}
    />
  );
}

/** Progress as a pie in a ring (like Things): empty, part-filled, full. */
export function Pie({
  value,
  max,
  size = 14,
  className,
}: {
  value: number;
  max: number;
  size?: number;
  className?: string;
}) {
  const pct = max > 0 ? Math.min(1, value / max) : 0;
  const c = size / 2;
  const ring = c - 0.75;
  const r = (ring - 1.5) / 2; // a stroke as wide as the inner diameter draws a pie
  const len = 2 * Math.PI * r;
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      className={cx("shrink-0", className)}
      role="img"
      aria-label={`${Math.round(pct * 100)}% done`}
    >
      <circle
        cx={c}
        cy={c}
        r={ring}
        fill="none"
        stroke={pct >= 1 ? "var(--accent)" : "var(--label-3)"}
        strokeWidth="1.25"
      />
      {pct > 0 && (
        <circle
          cx={c}
          cy={c}
          r={r}
          fill="none"
          stroke="var(--accent)"
          strokeWidth={r * 2}
          strokeDasharray={`${pct * len} ${len}`}
          transform={`rotate(-90 ${c} ${c})`}
        />
      )}
    </svg>
  );
}

/** Finished: a filled green circle with a tick (the system's "done" mark). */
export function DoneMark({ size = 36 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      aria-hidden
      className="shrink-0"
    >
      <circle cx="18" cy="18" r="18" fill="var(--green)" />
      <path
        d="M10.5 18.5 L15.5 23.5 L25.5 12.5"
        fill="none"
        stroke="white"
        strokeWidth="2.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** A step's state, like a reminder's circle: empty, filled with a tick, crossed out, or ringed when it's the one you're on. */
export function StepMark({
  status,
  now,
}: {
  status: "todo" | "done" | "skipped";
  now?: boolean;
}) {
  const label =
    status === "done"
      ? "Done"
      : status === "skipped"
        ? "Skipped"
        : now
          ? "Current step"
          : "To do";
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 16 16"
      role="img"
      aria-label={label}
      className="shrink-0"
    >
      {status === "done" ? (
        <>
          <circle cx="8" cy="8" r="7.5" fill="var(--accent)" />
          <path
            d="M4.8 8.3 L7 10.5 L11.2 5.9"
            fill="none"
            stroke="white"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      ) : status === "skipped" ? (
        <>
          <circle
            cx="8"
            cy="8"
            r="7"
            fill="none"
            stroke="var(--label-3)"
            strokeWidth="1.2"
          />
          <path
            d="M5 8 H11"
            stroke="var(--label-3)"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </>
      ) : now ? (
        <>
          <circle
            cx="8"
            cy="8"
            r="7"
            fill="none"
            stroke="var(--accent)"
            strokeWidth="1.4"
          />
          <circle cx="8" cy="8" r="3.4" fill="var(--accent)" />
        </>
      ) : (
        <circle
          cx="8"
          cy="8"
          r="7"
          fill="none"
          stroke="var(--label-3)"
          strokeWidth="1.2"
        />
      )}
    </svg>
  );
}

/** A small status dot: live (pulsing accent), good, warn, off. */
export function Dot({ state }: { state: "live" | "good" | "warn" | "off" }) {
  const c = {
    live: "bg-accent",
    good: "bg-green",
    warn: "bg-orange",
    off: "bg-label-3",
  }[state];
  return (
    <span
      aria-hidden
      className={cx("inline-block h-[7px] w-[7px] shrink-0 rounded-full", c)}
      style={
        state === "live"
          ? // A few pulses when it turns on, then it stays lit: pulsing for good kept the window drawing (about 1% CPU and 1% GPU while guiding).
            { animation: "pulse-dot 1.8s ease-in-out 3" }
          : undefined
      }
    />
  );
}

/** A one-line note in the page: what's wrong or missing, and what to do about it. */
export function Notice({
  tone = "neutral",
  children,
  action,
}: {
  tone?: "neutral" | "warn" | "bad";
  children: ReactNode;
  action?: ReactNode;
}) {
  const t = { neutral: "glass", warn: "bg-orange-soft", bad: "bg-red-soft" }[
    tone
  ];
  return (
    <div
      className={cx(
        "flex items-center gap-2.5 rounded-[8px] px-3 py-2 text-[13px] leading-snug",
        t,
      )}
      role={tone === "neutral" ? "status" : "alert"}
    >
      <span
        aria-hidden
        className={cx(
          "h-[7px] w-[7px] shrink-0 rounded-full",
          tone === "bad"
            ? "bg-red"
            : tone === "warn"
              ? "bg-orange"
              : "bg-accent",
        )}
      />
      <div className="min-w-0 flex-1">{children}</div>
      {action}
    </div>
  );
}

export function Tag({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center rounded-[4px] bg-fill-2 px-1.5 py-px text-[13px] text-label-2">
      {children}
    </span>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-[4px] bg-fill-2 px-1 font-sans text-[13px] text-label-2">
      {children}
    </kbd>
  );
}

// ---------- fields ----------

const FIELD =
  "w-full rounded-[6px] border border-field-border bg-field px-2 text-[13px] text-label placeholder:text-label-3 disabled:opacity-50";

export function Input({
  className,
  ...rest
}: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cx(FIELD, "h-7", className)}
      spellCheck={false}
      {...rest}
    />
  );
}

export function Textarea({
  className,
  ...rest
}: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cx(FIELD, "min-h-16 resize-y py-1.5 leading-snug", className)}
      {...rest}
    />
  );
}

/** Label above a control (for forms inside a row). */
export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: ReactNode;
  hint?: ReactNode;
  children: (id: string) => ReactNode;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={cx("flex flex-col gap-1", className)}>
      <label htmlFor={id} className="text-[13px] text-label-2">
        {label}
      </label>
      {children(id)}
      {hint && <p className="text-[13px] text-label-2">{hint}</p>}
    </div>
  );
}

/** A token field (like Mail's To: field): Return or a comma adds, Backspace on empty removes the last. */
export function TagInput({
  id,
  value,
  onChange,
  placeholder,
  max = 10,
  big,
}: {
  id?: string;
  value: string[];
  onChange: (v: string[]) => void;
  placeholder?: string;
  max?: number;
  /** The large field on a question page (Flow.tsx). */
  big?: boolean;
}) {
  const [draft, setDraft] = useState("");
  const add = (raw: string) => {
    const next = [...value];
    for (const w of raw
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean)) {
      if (
        next.length < max &&
        !next.some((x) => x.toLowerCase() === w.toLowerCase())
      )
        next.push(w.slice(0, 60));
    }
    onChange(next);
    setDraft("");
  };
  return (
    <div
      className={
        big
          ? "flow-tags"
          : cx(
              FIELD,
              "flex min-h-7 flex-wrap items-center gap-1 py-[3px] focus-within:outline-3 focus-within:outline-[color-mix(in_srgb,var(--accent)_45%,transparent)]",
            )
      }
    >
      {value.map((v) => (
        <span
          key={v}
          className={big ? "flow-tag" : "inline-flex items-center gap-0.5 rounded-[4px] bg-accent-soft py-px pr-0.5 pl-1.5 text-[13px] text-label"}
        >
          {v}
          <button
            type="button"
            aria-label={`Remove ${v}`}
            className="rounded-[3px] p-px text-label-2 hover:text-label"
            onClick={() => onChange(value.filter((x) => x !== v))}
          >
            <X size={big ? 12 : 10} />
          </button>
        </span>
      ))}
      <input
        id={id}
        className={cx("min-w-20 flex-1 bg-transparent placeholder:text-label-3", big ? "text-[15px]" : "text-[13px]")}
        style={{ outline: "none" }}
        value={draft}
        placeholder={value.length ? (big && value.length < max ? "Add another…" : "") : placeholder}
        onChange={(e) =>
          e.target.value.includes(",")
            ? add(e.target.value)
            : setDraft(e.target.value)
        }
        onKeyDown={(e) => {
          if (e.key === "Enter" && draft.trim()) {
            e.preventDefault();
            add(draft);
          } else if (e.key === "Backspace" && !draft && value.length)
            onChange(value.slice(0, -1));
        }}
        onBlur={() => draft.trim() && add(draft)}
      />
    </div>
  );
}

/** A preset in a ChipPicker: a box with a small icon and a short line under the name. */
export type ChipPreset = { label: string; icon: LucideIcon; hint: string };

/**
 * Boxes to switch on and off, plus a field to add your own (from Buildpath's ChipPicker). Each preset is a box with an
 * icon. Your own ones (and old saved ones that are no longer presets) show as small chips under the boxes.
 */
export function ChipPicker({
  id,
  presets,
  value,
  onChange,
  placeholder,
  max = 10,
}: {
  id?: string;
  presets: ChipPreset[];
  value: string[];
  onChange: (v: string[]) => void;
  placeholder?: string;
  max?: number;
}) {
  const [draft, setDraft] = useState("");
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  const labels = presets.map((p) => p.label);
  const own = value.filter((v) => !labels.some((p) => same(p, v)));
  const options = [...labels, ...own];
  const toggle = (o: string) =>
    onChange(
      value.includes(o)
        ? value.filter((x) => x !== o)
        : value.length < max
          ? [...value, o]
          : value,
    );
  const add = () => {
    const w = draft.trim().slice(0, 60);
    setDraft("");
    if (!w) return;
    const known = options.find((o) => same(o, w));
    if (known) !value.includes(known) && toggle(known);
    else if (value.length < max) onChange([...value, w]);
  };
  return (
    <div className="flex flex-col gap-2 py-1">
      <div className="grid grid-cols-3 gap-2">
        {presets.map(({ label, icon: Icon, hint }) => {
          const on = value.includes(label);
          return (
            <button
              key={label}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(label)}
              className={cx(
                "flex flex-col items-start gap-1.5 rounded-[10px] px-3 pt-2.5 pb-3 text-left transition-colors",
                on
                  ? "bg-accent-soft shadow-[0_0_0_1.5px_var(--accent)]"
                  : "shadow-[0_0_0_1px_var(--sep)] hover:bg-fill",
              )}
            >
              <span
                aria-hidden
                className={cx(
                  "flex h-7 w-7 items-center justify-center rounded-[7px]",
                  on ? "bg-accent text-on-accent" : "bg-fill-2 text-label-2",
                )}
              >
                <Icon size={16} strokeWidth={1.75} />
              </span>
              <span className="text-[13px] leading-snug font-semibold text-label">
                {label}
              </span>
              <span className="text-[13px] leading-snug text-label-2">
                {hint}
              </span>
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-1.5 empty:hidden">
        {own.map((o) => {
          const on = value.includes(o);
          return (
            <button
              key={o}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(o)}
              className={cx(
                "rounded-full px-2.5 py-[3px] text-[13px] transition-colors",
                on
                  ? "bg-accent-soft text-label shadow-[0_0_0_1px_var(--accent)]"
                  : "text-label-2 shadow-[0_0_0_1px_var(--sep)] hover:text-label",
              )}
            >
              {o}
            </button>
          );
        })}
      </div>
      <Input
        id={id}
        className="max-w-[280px]"
        value={draft}
        placeholder={placeholder}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && draft.trim()) {
            e.preventDefault();
            add();
          }
        }}
        onBlur={add}
      />
    </div>
  );
}

/** ← and → move between options, and focus follows once the new one is really selected (like native controls). */
export function arrowKeys<T extends string>(
  e: KeyboardEvent<HTMLElement>,
  items: { value: T }[],
  value: T,
  onChange: (v: T) => void,
) {
  if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
  e.preventDefault();
  const i = items.findIndex((x) => x.value === value);
  const next =
    items[(i + (e.key === "ArrowRight" ? 1 : items.length - 1)) % items.length];
  const group = e.currentTarget; // cleared once the event is over, so keep it
  onChange(next.value);
  let frames = 0;
  const focusWhenReady = () => {
    const el = group.querySelector(
      `[data-value="${CSS.escape(next.value)}"]`,
    ) as HTMLElement | null;
    if (el?.tabIndex === 0 || frames++ > 30) el?.focus();
    else requestAnimationFrame(focusWhenReady);
  };
  requestAnimationFrame(focusWhenReady);
}

/** The macOS segmented control. `as="tabs"` makes it a view switcher (tablist) instead of a choice (radiogroup). */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  as = "choice",
}: {
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (v: T) => void;
  label: string;
  as?: "choice" | "tabs";
}) {
  const tabs = as === "tabs";
  return (
    <div
      role={tabs ? "tablist" : "radiogroup"}
      aria-label={label}
      className="inline-flex rounded-[7px] bg-fill-2 p-[2px]"
      onKeyDown={(e) => arrowKeys(e, options, value, onChange)}
    >
      {options.map((o) => {
        const on = value === o.value;
        return (
          <button
            key={o.value}
            role={tabs ? "tab" : "radio"}
            aria-selected={tabs ? on : undefined}
            aria-checked={tabs ? undefined : on}
            data-value={o.value}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(o.value)}
            className={cx(
              "flex h-[22px] items-center gap-1.5 rounded-[5px] px-3 text-[13px] whitespace-nowrap",
              on
                ? "bg-elevated text-label shadow-control"
                : "text-label-2 hover:text-label",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

// ---------- copy ----------

/** A small Copy button that says "Copied" once it has. */
export function CopyButton({
  text,
  label,
  className,
}: {
  text: string;
  label?: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  useEffect(() => setCopied(false), [text]);
  return (
    <Button
      size="small"
      className={className}
      aria-label={label ? `Copy ${label}` : "Copy"}
      onClick={() => {
        void window.api.guide.copy(text);
        setCopied(true);
      }}
    >
      {copied ? <Check size={11} className="text-green" /> : <Copy size={11} />}
      {copied ? "Copied" : "Copy"}
    </Button>
  );
}

/** Text to copy with one click (a command, a prompt, a resume line). */
export function CopyBox({
  text,
  mono = true,
  label,
}: {
  text: string;
  mono?: boolean;
  label?: string;
}) {
  return (
    <div className="copy-box flex items-start gap-2 rounded-[8px] bg-fill py-1.5 pr-1.5 pl-3">
      <p
        className={cx(
          "selectable min-w-0 flex-1 py-[3px] leading-relaxed break-words whitespace-pre-wrap",
          mono ? "font-mono text-[13px]" : "text-[13px]",
        )}
      >
        {text}
      </p>
      <CopyButton text={text} label={label} className="mt-0.5" />
    </div>
  );
}

// ---------- menus and alerts ----------

/** A "⋯" button with a small menu (macOS style). */
export function MoreMenu({
  label,
  items,
}: {
  label: string;
  items: {
    label: string;
    destructive?: boolean;
    disabled?: boolean;
    onSelect: () => void;
  }[];
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) =>
      !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: globalThis.KeyboardEvent) =>
      e.key === "Escape" && setOpen(false);
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <IconButton
        label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(!open);
        }}
      >
        <MoreHorizontal size={14} />
      </IconButton>
      {open && (
        <div
          role="menu"
          className="absolute top-7 right-0 z-40 min-w-44 rounded-[8px] bg-elevated p-[5px] shadow-pop"
          style={{ animation: "pop-in 90ms ease-out" }}
        >
          {items.map((it) => (
            <button
              key={it.label}
              role="menuitem"
              disabled={it.disabled}
              className={cx(
                "flex h-[22px] w-full items-center rounded-[4px] px-2 text-left text-[13px] whitespace-nowrap hover:bg-fill-2 disabled:text-label-3 disabled:hover:bg-transparent",
                it.destructive && "text-red",
              )}
              onClick={(e) => {
                e.stopPropagation();
                setOpen(false);
                it.onSelect();
              }}
            >
              {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** A macOS alert: the app icon, a bold title, a short message, two buttons. Esc or the backdrop cancels. */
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
    const onKey = (e: globalThis.KeyboardEvent) =>
      e.key === "Escape" && onCancel();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onCancel]);
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55"
      onMouseDown={(e) => e.target === e.currentTarget && onCancel()}
    >
      <div
        role="alertdialog"
        aria-modal
        aria-label={title}
        className="flex w-[264px] flex-col items-center rounded-[12px] bg-elevated px-4 pt-5 pb-4 text-center shadow-pop"
        style={{ animation: "pop-in 120ms ease-out" }}
      >
        <Logo size={44} />
        <h2 className="mt-3 text-[13px] font-semibold">{title}</h2>
        {children && (
          <div className="mt-1.5 text-[13px] leading-snug text-label-2">
            {children}
          </div>
        )}
        <div className="mt-4 grid w-full grid-cols-2 gap-2">
          <Button onClick={onCancel}>Cancel</Button>
          <Button
            autoFocus
            variant={danger ? "destructive" : "primary"}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}

// ---------- text ----------

/** `code` and **bold** in step text. */
export function inline(text: string): ReactNode[] {
  return text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith("`") && part.endsWith("`") ? (
      <code
        key={i}
        className="rounded-[4px] bg-fill-2 px-1 py-px font-mono text-[13px]"
      >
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
export function Prose({
  text,
  className,
}: {
  text: string;
  className?: string;
}) {
  const lines = text.split("\n").filter((l) => l.trim());
  if (lines.filter((l) => /^\s*[-•]\s/.test(l)).length >= 2)
    return (
      <ul
        className={cx(
          "selectable flex list-disc flex-col gap-1 pl-4 text-[13px] leading-relaxed",
          className,
        )}
      >
        {lines.map((l, i) => (
          <li key={i}>{inline(l.replace(/^\s*[-•]\s/, ""))}</li>
        ))}
      </ul>
    );
  return (
    <p
      className={cx(
        "selectable text-[13px] leading-relaxed whitespace-pre-wrap",
        className,
      )}
    >
      {inline(text)}
    </p>
  );
}

export const Typing = () => <span className="typing" aria-label="Writing" />;

/** What guiding looks like: a bit of a window, the arrow, the bubble. Shows the product, not decoration. */
export function GuidePreview({ className }: { className?: string }) {
  return (
    <div
      className={cx(
        "relative h-[92px] w-[176px] shrink-0 overflow-hidden rounded-[10px] bg-fill",
        className,
      )}
      aria-hidden
    >
      <div className="absolute top-3 left-3 flex gap-1">
        {[0, 1, 2].map((i) => (
          <span key={i} className="h-[6px] w-[6px] rounded-full bg-fill-3" />
        ))}
      </div>
      <div className="absolute top-[30px] left-4 h-[18px] w-[86px] rounded-[5px] bg-elevated shadow-control" />
      <svg
        width="20"
        height="20"
        viewBox="0 0 22 22"
        className="absolute top-[40px] left-[62px]"
        style={{ filter: "drop-shadow(0 1px 1.5px rgb(0 0 0 / 0.3))" }}
      >
        <path
          d="M2 2 L20 9.2 L12.2 11.9 L9.4 19.8 Z"
          fill="var(--brand)"
          stroke="white"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </svg>
      <div className="absolute top-[58px] left-[78px] rounded-[7px] bg-bubble px-2 py-0.5 text-[13px] whitespace-nowrap text-bubble-ink shadow-pop">
        Click here next
      </div>
    </div>
  );
}

/** The one line at the top of a page that says what the page is for: what to do here. Same place and look on every page. */
export function Lead({ children }: { children: ReactNode }) {
  return <p className="mb-6 max-w-[640px] px-1 text-[13px] leading-snug text-label-2">{children}</p>;
}
