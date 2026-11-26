// One question on each page, like an app's first-run screens: a back arrow and a progress bar on top, one big
// question, what to do in one sentence, the answer, and one button at the bottom. The start page and New Project use it.
import { ArrowLeft, Hand, Terminal } from "lucide-react";
import type { ReactNode } from "react";
import { MODE_WORDS, type Mode } from "../../../shared/mode.ts";
import { cx } from "../ui.tsx";

export function StepFrame({
  at,
  of,
  onBack,
  title,
  note,
  children,
  action,
  wide,
  hint,
  count = true,
}: {
  /** This page's number (0 is the first), and how many pages there are: the bar on top. */
  at: number;
  of: number;
  onBack?: () => void;
  title: ReactNode;
  note?: ReactNode;
  children?: ReactNode;
  /** The one button (or buttons) at the bottom. */
  action?: ReactNode;
  /** A wider body, for a row of cards. */
  wide?: boolean;
  /** A short line beside the button ("Pick 2 or 3 for the best ideas"). */
  hint?: ReactNode;
  /** False: the bar only, no "1 of 2" (the start page, where the number of pages depends on the pick). */
  count?: boolean;
}) {
  const pct = Math.round(((at + 1) / of) * 100);
  return (
    <div className="flow">
      <div className="flow-top drag">
        {onBack ? (
          <button className="flow-back no-drag" onClick={onBack} aria-label="Back">
            <ArrowLeft size={18} strokeWidth={2.25} />
          </button>
        ) : (
          <span className="flow-back" aria-hidden />
        )}
        <div className="flow-bar" role="progressbar" aria-valuenow={at + 1} aria-valuemin={1} aria-valuemax={of} aria-label={`Step ${at + 1} of ${of}`}>
          <i style={{ width: `${pct}%` }} />
        </div>
        <span className="flow-count">{count ? `${at + 1} of ${of}` : ""}</span>
      </div>
      <div className={cx("flow-body", wide && "flow-body-wide")}>
        <h1 className="flow-title">{title}</h1>
        {note && <p className="flow-note">{note}</p>}
        <div className="flow-answer">{children}</div>
        {action && (
          <div className="flow-act">
            <span className="flow-act-hint">{hint}</span>
            {action}
          </div>
        )}
      </div>
    </div>
  );
}

/** By hand or with Claude Code: two big cards, one picked. */
export function ModeChoice({ value, onChange }: { value: Mode; onChange: (m: Mode) => void }) {
  const options: { value: Mode; title: string; icon: ReactNode }[] = [
    { value: "hand", title: "By hand", icon: <Hand size={22} strokeWidth={1.75} /> },
    { value: "claude", title: "With Claude Code", icon: <Terminal size={22} strokeWidth={1.75} /> },
  ];
  return (
    <div role="radiogroup" aria-label="Who writes the code" className="flow-choices">
      {options.map((o) => (
        <button
          key={o.value}
          role="radio"
          aria-checked={value === o.value}
          className="flow-choice"
          onClick={() => onChange(o.value)}
        >
          <span className="flow-choice-icon">{o.icon}</span>
          <b>{o.title}</b>
          <span>{MODE_WORDS[o.value]}</span>
        </button>
      ))}
    </div>
  );
}

/** The last choice of mode, kept in this window only. */
const MODE_KEY = "gaide.mode";
export function savedMode(): Mode {
  try {
    return localStorage.getItem(MODE_KEY) === "claude" ? "claude" : "hand";
  } catch {
    return "hand";
  }
}
export function saveMode(m: Mode) {
  try {
    localStorage.setItem(MODE_KEY, m);
  } catch {
    /* not remembered: fine */
  }
}
