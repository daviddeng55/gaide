// The cursor guide's card (PRD §5.9), drawn like a figure in a manual: a FIG. label, the step, and numbered callouts:
// (1) what to do here, (2) what to type, (3) why it matters. A thin leader line runs from the card to the exact spot
// (Overlay.tsx). When the step's check passes, the card shows a green check; then the next card slides in.
import { Check } from "lucide-react";
import type { ReactNode } from "react";
import { bubbleParts } from "../../../shared/bubble.ts";
import type { StepCard } from "../../../shared/ipc.ts";

/** The card's width: 360 px, wider (up to 560) when a line of code to type is long, so lines don't wrap (Python's indents must stay clear). */
const CHAR_PX = 7.85; // one character of the 13 px code font
export function cardWidth(card: StepCard | null): number {
  if (!card?.type || card.gaideRuns) return 360;
  const longest = Math.max(...card.type.split("\n").map((l) => l.length));
  return Math.round(Math.min(560, Math.max(360, longest * CHAR_PX + 76)));
}

/** Words with commands and keys set apart, as in the speech bubble. */
function Words({ text }: { text: string }) {
  return bubbleParts(text).map((p, i) =>
    p.kind === "text" ? (
      p.text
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

const two = (n: number) => String(n).padStart(2, "0");

/**
 * `text`: the words of the moment (the step's own, or the way into its app first). `card`: null for words that aren't
 * a step (an explanation of a change): then only the words. `children`: the Copy row.
 */
export function CursorCard({ card, text, done, children }: { card: StepCard | null; text: string; done: boolean; children?: ReactNode }) {
  const parts: { label: string; body: ReactNode }[] = [{ label: card ? "Do" : "Note", body: <p><Words text={card?.say ?? text} /></p> }];
  if (card?.type) {
    parts.push({
      label: card.gaideRuns ? "Gaide runs" : "Type",
      body: (
        <div className="cc-code" data-runs={card.gaideRuns ? "" : undefined}>
          {card.type}
        </div>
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
