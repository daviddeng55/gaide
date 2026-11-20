// The cursor guide's card (PRD §5.9): a FIG. label, the step's title, and what to do as an action strip, a row of
// small pictures (the app, then paste, then Return; shared/strip.ts), then the command to type. Words stay only for
// what the strip can't show. A thin leader line runs from the card to the exact spot (Overlay.tsx). When the step's
// check passes, the card shows a green check; then the next card slides in. Why a step matters is in Gaide's window.
import {
  AppWindow,
  Check,
  ChevronRight,
  ClipboardPaste,
  Clock,
  Code,
  CornerDownLeft,
  Folder,
  Globe,
  Hand,
  Keyboard,
  MousePointer,
  MousePointerClick,
  PanelBottom,
  SquareTerminal,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { bubbleParts } from "../../../shared/bubble.ts";
import type { CardGuess, CardIntro, CardTutor, GuessResult, StepCard, TutorAction } from "../../../shared/ipc.ts";
import { actionStrip, type Chip } from "../../../shared/strip.ts";

/** The card's width: 320 px, wider (up to 480) when a line of code to type is long, so lines don't wrap (Python's indents must stay clear). */
const CHAR_PX = 6.7; // one character of the 11 px code font
export function cardWidth(card: StepCard | null): number {
  if (!card?.type || card.gaideRuns) return 320;
  const longest = Math.max(...card.type.split("\n").map((l) => l.length));
  return Math.round(Math.min(480, Math.max(320, longest * CHAR_PX + 40)));
}

/** Words with commands and keys set apart, and the words to skim for in bold, as in the speech bubble. */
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
function Code_({ text, own }: { text: string; own: string[] }) {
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

const APP_ICON: Record<string, LucideIcon> = { Terminal: SquareTerminal, "VS Code": Code, Chrome: Globe, Safari: Globe, Finder: Folder };

/**
 * One picture of the strip: an icon and a few words. `boxed`: the command in the card's box (not shown twice). `at`:
 * the spot the arrow points at now: its chip is marked.
 */
function ChipView({ chip, boxed, at }: { chip: Chip; boxed?: string; at?: string }) {
  const here = !!at && ((chip.kind === "click" && chip.label === at) || (chip.kind === "drag" && chip.from === at));
  const pill = (Icon: LucideIcon, body: ReactNode, kind: string) => (
    <span className="cc-chip" data-kind={kind} data-at={here ? "" : undefined}>
      <Icon size={13} strokeWidth={2} aria-hidden />
      {body}
    </span>
  );
  switch (chip.kind) {
    case "app":
      return pill(APP_ICON[chip.app] ?? AppWindow, chip.app, "app");
    case "place":
      return pill(PanelBottom, chip.text, "app");
    case "paste":
      return pill(ClipboardPaste, chip.code && chip.code !== boxed ? <code>{chip.code}</code> : <kbd className="guide-key">⌘V</kbd>, "do");
    case "key":
      return /^(return|enter)$/i.test(chip.key)
        ? pill(CornerDownLeft, <kbd className="guide-key">Return</kbd>, "do")
        : pill(Keyboard, <kbd className="guide-key">{chip.key}</kbd>, "do");
    case "click":
      return pill(
        MousePointerClick,
        <>
          {chip.double && <span className="cc-chip-sub">2×</span>}
          {chip.label ? <strong>{chip.label}</strong> : "Click"}
          {chip.when && <span className="cc-chip-sub">{chip.when}</span>}
        </>,
        "do",
      );
    case "hover":
      return pill(MousePointer, <span>{chip.label}</span>, "do");
    case "type":
      return pill(Keyboard, chip.text && chip.text !== boxed ? <code>{chip.text}</code> : "Type", "do");
    case "drag":
      return pill(
        Hand,
        <>
          <strong>{chip.from}</strong> → <strong>{chip.to}</strong>
        </>,
        "do",
      );
    case "wait":
      return pill(Clock, chip.text, "wait");
  }
}

/**
 * A guess before the step ("predict, then check"): what's about to happen, the question, and the choices, clicked
 * right here (the overlay takes clicks on them, as on the Copy button). After the pick: the pick, and when the answer
 * comes. `hot`: the choice the cursor is on (the overlay window can't see hover itself).
 */
function GuessBlock({ g, hot, onGuess }: { g: CardGuess; hot?: number; onGuess?: (i: number) => void }) {
  const open = g.picked === null;
  return (
    <div className="cc-guess">
      <span className="cc-label">{g.label ?? (open ? "Guess first" : "Your guess")}</span>
      <p className="cc-guess-about">{g.about}</p>
      <p className="cc-guess-q">{g.question}</p>
      <div className="cc-choices">
        {g.options.map((o, i) => (
          <button
            key={i}
            type="button"
            tabIndex={-1}
            className="cc-choice"
            data-hot={open && hot === i ? "" : undefined}
            data-picked={g.picked === i ? "" : undefined}
            data-other={!open && g.picked !== i ? "" : undefined}
            onMouseDown={(e) => {
              e.preventDefault();
              if (open) onGuess?.(i);
            }}
            onMouseLeave={() => window.api.overlayRelease()}
          >
            {g.picked === i && <Check size={11} strokeWidth={3} aria-hidden />}
            {o}
          </button>
        ))}
      </div>
      {!open && <p className="cc-guess-after">Gaide tells you how it went after this step.</p>}
    </div>
  );
}

/** How the guess before the step just done went ("You were right. … It got 96.4%."), at the top of the next card. */
function ResultBlock({ r }: { r: GuessResult }) {
  return (
    <div className="cc-result" data-right={r.right === true ? "" : undefined} data-wrong={r.right === false ? "" : undefined}>
      <span className="cc-label">{r.title === REVIEW_LABEL ? r.title : `Your guess · ${r.title}`}</span>
      <p>{r.text}</p>
    </div>
  );
}

/** On a part's first step: what the project is (first part only) and what this part is for, before the first "do this". */
function IntroBlock({ i }: { i: CardIntro }) {
  return (
    <div className="cc-intro">
      <span className="cc-label">{i.part}</span>
      {i.project && <p className="cc-intro-project">{i.project}</p>}
      <p>{i.goal}</p>
    </div>
  );
}

/** The name of a review question's block, and of its answer's (shared/ipc.ts CardGuess.label). */
const REVIEW_LABEL = "From last time";


/** A button in the tutor block. Its click goes to the main process, like Done (the overlay takes clicks only on buttons). */
function TutorButton({ action, primary, children }: { action: TutorAction; primary?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      tabIndex={-1}
      className="cc-tutor-btn"
      data-action={action}
      data-primary={primary ? "" : undefined}
      onMouseDown={(e) => {
        e.preventDefault();
        void window.api.overlayTutor(action);
      }}
      onMouseLeave={() => window.api.overlayRelease()}
    >
      {children}
    </button>
  );
}

/** Gaide's AI tutor on the card: an offer to look, the answer as it's written, or what went wrong. */
function TutorBlock({ t }: { t: CardTutor }) {
  return (
    <div className="cc-tutor" data-state={t.state} role="status" aria-live="polite">
      <span className="cc-label">{t.state === "offer" ? "Stuck?" : t.state === "error" ? "Gaide's tutor" : "Gaide looked"}</span>
      <p>
        <Words text={t.text} />
        {t.state === "thinking" && <span className="cc-tutor-dots" aria-hidden />}
      </p>
      {t.state === "offer" && (
        <div className="cc-tutor-row">
          <TutorButton action="help" primary>
            Look at My Code
          </TutorButton>
          <TutorButton action="close">Not Now</TutorButton>
        </div>
      )}
      {t.state === "answer" && (
        <div className="cc-tutor-row">
          {t.more && <TutorButton action="more">Tell Me More</TutorButton>}
          <TutorButton action="close" primary>
            Got It
          </TutorButton>
        </div>
      )}
      {t.state === "error" && (
        <div className="cc-tutor-row">
          <TutorButton action="help" primary>
            Try Again
          </TutorButton>
          <TutorButton action="close">Close</TutorButton>
        </div>
      )}
    </div>
  );
}

/**
 * `text`: the words of the moment (the step's own, or the way into its app first). `card`: null for words that aren't
 * a step (an explanation of a change): then only the words. `children`: the Copy row.
 */
export function CursorCard({
  card,
  text,
  done,
  children,
  hotChoice,
  onGuess,
  hotDone,
  onDone,
  askable = true,
}: {
  card: StepCard | null;
  text: string;
  done: boolean;
  children?: ReactNode;
  /** The guess choice the cursor is on, and what a click on one does (see GuessBlock). */
  hotChoice?: number;
  onGuess?: (i: number) => void;
  /** The Done button: the cursor is on it, and what a click does (it checks the step now). None: no button. */
  hotDone?: boolean;
  onDone?: () => void;
  /** ⌥G can answer (an AI is set up). Without one the card doesn't offer it: the panel would only say to add one. */
  askable?: boolean;
}) {
  const blocks = actionStrip(card?.say ?? text, { app: card?.app, title: card?.title });
  const own = card?.own ?? [];
  return (
    <div className="cc" data-done={done ? "" : undefined} style={{ width: cardWidth(card) }}>
      <header className="cc-bar">
        <span className="cc-fig">{card ? `Step ${card.n}` : "Gaide"}</span>
        <span className="cc-count">{done ? "Checked" : card ? `of ${card.of}` : ""}</span>
        <span className="cc-check" aria-hidden>
          <Check size={11} strokeWidth={3} />
        </span>
      </header>
      {card?.ran && (
        <div className="cc-ran">
          <span className="cc-label">Your run · {card.ran.title}</span>
          <p>{card.ran.text}</p>
        </div>
      )}
      {card?.result && <ResultBlock r={card.result} />}
      {card?.intro && <IntroBlock i={card.intro} />}
      {/* A review question from last time comes before the step; a guess about the step comes after it. */}
      {card?.guess?.label && <GuessBlock g={card.guess} hot={hotChoice} onGuess={onGuess} />}
      {card && <p className="cc-title">{card.title}</p>}
      <div className="cc-do">
        {blocks.map((b, i) =>
          b.kind === "text" ? (
            <p key={i} className="cc-say">
              <Words text={b.text} />
            </p>
          ) : (
            <div key={i} className="cc-strip">
              {/* The arrow goes with the chip after it, so a row that wraps starts with "› Type", not ends with "›". */}
              {b.chips.map((c, j) => (
                <span key={j} className="cc-step">
                  {j > 0 && <ChevronRight className="cc-then" size={12} strokeWidth={2.4} aria-hidden />}
                  <ChipView chip={c} boxed={card?.type} at={card?.at} />
                </span>
              ))}
            </div>
          ),
        )}
      </div>
      {card?.think && (
        <div className="cc-think">
          <span className="cc-label">Work it out</span>
          <p>
            <Words text={card.think} />
          </p>
        </div>
      )}
      {card?.type && (
        <div className="cc-type">
          {(card.gaideRuns || own.length > 0) && <span className="cc-label">{card.gaideRuns ? "Gaide runs" : "Change the orange parts"}</span>}
          <div className="cc-code" data-runs={card.gaideRuns ? "" : undefined}>
            {card.gaideRuns ? <span className="cc-runs">{card.type}</span> : <Code_ text={card.type} own={own.map((o) => o.example)} />}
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
        </div>
      )}
      {/* Once the tutor has looked, its answer takes the check's place: one explanation, not two. */}
      {card?.hint && !(card.tutor && card.tutor.state !== "offer") && (
        <div className="cc-hint" role="status">
          <span className="cc-label">Gaide sees</span>
          <p>
            <Words text={card.hint} />
          </p>
          {card.canAsk && !card.tutor && (
            <div className="cc-tutor-row">
              <TutorButton action="help" primary>
                Why? Ask Gaide
              </TutorButton>
            </div>
          )}
        </div>
      )}
      {card?.tutor && <TutorBlock t={card.tutor} />}
      {card?.guess && !card.guess.label && <GuessBlock g={card.guess} hot={hotChoice} onGuess={onGuess} />}
      {card?.note && <p className="cc-note">{card.note}</p>}
      {children}
      <footer className="cc-foot">
        {askable && (
          <>
            <kbd className="guide-key">⌥G</kbd>
            <span>Ask about this step</span>
          </>
        )}
        {card && !done && onDone && (
          <button
            type="button"
            tabIndex={-1}
            className="cc-done-btn"
            data-hot={hotDone ? "" : undefined}
            onMouseDown={(e) => {
              e.preventDefault();
              onDone();
            }}
            onMouseLeave={() => window.api.overlayRelease()}
          >
            Done
            <ChevronRight size={12} strokeWidth={2.4} aria-hidden />
          </button>
        )}
      </footer>
    </div>
  );
}
