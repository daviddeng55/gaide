// The cursor guide's card (PRD §5.9), drawn like a figure in a manual: a FIG. label, the step, and numbered callouts:
// (1) what to do here, (2) what to type, (3) why it matters. A thin leader line runs from the card to the exact spot
// (Overlay.tsx). When the step's check passes, the card shows a green check; then the next card slides in.
import { Check } from "lucide-react";
import type { ReactNode } from "react";
import { bubbleParts } from "../../../shared/bubble.ts";
import type { StepCard } from "../../../shared/ipc.ts";

/** The card's width: 320 px, wider (up to 480) when a line of code to type is long, so lines don't wrap (Python's indents must stay clear). */
const CHAR_PX = 6.7; // one character of the 11 px code font
export function cardWidth(card: StepCard | null): number {
  if (!card?.type || card.gaideRuns) return 320;
  const longest = Math.max(...card.type.split("\n").map((l) => l.length));
  return Math.round(Math.min(480, Math.max(320, longest * CHAR_PX + 66)));
}

/** Words with commands and keys set apart, as in the speech bubble. */
function Words({ text }: { text: string }) {
  return bubbleParts(text, { strong: true }).map((p, i) =>
    p.kind === "text" ? (
      p.text
    ) : p.kind === "strong" ? (
      <strong key={i}>{p.text}</strong>
    ) : p.kind === "code" ? (
      <code key={i} className="guide-code">
        {p.text}
      </code>
    ) : (
      <kbd key={i} className="guide-key">
        {p.text}
      </kbd>
    ),
  );
}

/** The command, with each example the learner must change marked (orange, dashed edge). */
function Code({ text, own }: { text: string; own: string[] }) {
  if (!own.length) return text;
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return text.split(new RegExp(`(${own.map(esc).join("|")})`)).map((p, i) =>
    own.includes(p) ? (
      <mark key={i} className="cc-own">
        {p}
      </mark>
    ) : (
      p
    ),
  );
}

const two = (n: number) => String(n).padStart(2, "0");

/**
 * `text`: the words of the moment (the step's own, or the way into its app first). `card`: null for words that aren't
 * a step (an explanation of a change): then only the words. `children`: the Copy row.
 */
export function CursorCard({ card, text, done, children }: { card: StepCard | null; text: string; done: boolean; children?: ReactNode }) {
  const parts: { label: string; body: ReactNode }[] = [{ label: card ? "Do" : "Note", body: <p><Words text={card?.say ?? text} /></p> }];
  if (card?.type) {
    const own = card.own ?? [];
    parts.push({
      label: card.gaideRuns ? "Gaide runs" : own.length ? "Type, then change the orange parts" : "Type",
      body: (
        <>
          <div className="cc-code" data-runs={card.gaideRuns ? "" : undefined}>
            <Code text={card.type} own={own.map((o) => o.example)} />
          </div>
          {own.length > 0 && (
            <p className="cc-own-list">
              {own.map((o) => (
                <span key={o.example}>
                  <mark className="cc-own">{o.example}</mark> → {o.what}
                </span>
              ))}
            </p>
          )}
        </>
      ),
    });
  }
  if (card?.why) parts.push({ label: "Why this matters", body: <p>{card.why}</p> });
  return (
    <div className="cc" data-done={done ? "" : undefined} style={{ width: cardWidth(card) }}>
      <header className="cc-bar">
        <span className="cc-fig">{card ? `FIG. ${two(card.n)}` : "FIG. —"}</span>
        <span className="cc-count">{done ? "Checked" : card ? `Step ${card.n} of ${card.of}` : ""}</span>
        <span className="cc-check" aria-hidden>
          <Check size={11} strokeWidth={3} />
        </span>
      </header>
      {card && <p className="cc-title">{card.title}</p>}
      <ol className="cc-list">
        {parts.map((p, i) => (
          <li key={p.label}>
            <span className="cc-n">{i + 1}</span>
            <div className="cc-body">
              <span className="cc-label">{p.label}</span>
              {p.body}
            </div>
          </li>
        ))}
      </ol>
      {card?.note && <p className="cc-note">{card.note}</p>}
      {children}
      <footer className="cc-foot">
        <kbd className="guide-key">⌥G</kbd>
        <span>Ask about this step</span>
      </footer>
    </div>
  );
}
