// The cursor guide's card (PRD §5.9): a FIG. label, the step's title, and what to do as an action strip, a row of
// small pictures (the app, then paste, then Return; shared/strip.ts), then the command to type. Words stay only for
// what the strip can't show. A thin leader line runs from the card to the exact spot (Overlay.tsx). When the step's
// check passes, the card shows a green check; then the next card slides in. Why a step matters is in Gaide's window.
import {
  AppWindow,
  ArrowRight,
  Check,
  ChevronLeft,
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
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { bubbleParts } from "../../../shared/bubble.ts";
import type { CardClaude, CardGuess, CardIntro, CardTutor, GuessResult, StepCard, TutorAction } from "../../../shared/ipc.ts";
import { codePieces, lineChangeWords } from "../../../shared/pieces.ts";
import { actionStrip, type Chip } from "../../../shared/strip.ts";
import { termParts } from "../../../shared/terms.ts";
import { conceptIn } from "../../../shared/concepts.ts";
import { LossChart } from "./LossChart.tsx";
import { DECIDE_ASK, SETTING_QUESTION } from "../../../shared/decideWords.ts";
import { requestPreview, shortRequestSay } from "../../../shared/requestPreview.ts";
import { CARD_PICTURE_SAYS, CardPicture } from "../explore/CardPicture.tsx";

/** A hard word the learner clicked: the word, and what it means. */
type Meaning = { word: string; means: string };
/** The card's hard words: the meanings marked so far (each once per card), the one open, and what a click does. */
const TermsCtx = createContext<{ seen: Set<string>; open: Meaning | null; toggle: (m: Meaning) => void } | null>(null);

/** Plain words with each hard word (shared/terms.ts) underlined: a click on it shows what it means, under the part. */
function Termed({ text }: { text: string }) {
  const ctx = useContext(TermsCtx);
  if (!ctx) return text;
  const parts = termParts(text, ctx.seen);
  // Punctuation right after a hard word stays on its line (a button is a box: a comma could wrap alone).
  const stuck = (i: number) => {
    const next = parts[i + 1];
    return next?.kind === "text" ? (/^[.,;:!?)”’]+/.exec(next.text)?.[0] ?? "") : "";
  };
  return parts.map((p, i) => {
    if (p.kind === "text") {
      const prev = i > 0 ? stuck(i - 1) : "";
      return prev ? p.text.slice(prev.length) : p.text;
    }
    const after = stuck(i);
    const button = (
      <button
        type="button"
        tabIndex={-1}
        className="cc-term"
        data-open={ctx.open?.word === p.text ? "" : undefined}
        title="What this word means"
        onMouseDown={(e) => {
          e.preventDefault();
          ctx.toggle({ word: p.text, means: p.means });
        }}
        onMouseLeave={() => window.api.overlayRelease()}
      >
        {p.text}
      </button>
    );
    return after ? (
      <span key={i} className="whitespace-nowrap">
        {button}
        {after}
      </span>
    ) : (
      <span key={i}>{button}</span>
    );
  });
}

/** The card's width: 320 px, wider (up to 500) when a line of code to type is long, so lines don't wrap (Python's indents must stay clear). */
const CHAR_PX = 7.0; // one character of the 11.5 px code font
export function cardWidth(card: StepCard | null): number {
  if (card?.claude?.state === "picture") return 540; // the picture opens the card wider (step 6)
  if (!card?.type || card.gaideRuns || card.claude?.state === "walk" || card.claude?.state === "live") return 320;
  const longest = Math.max(...card.type.split("\n").map((l) => l.length));
  return Math.round(Math.min(500, Math.max(320, longest * CHAR_PX + 40)));
}

/** Words with commands and keys set apart, and the words to skim for in bold, as in the speech bubble. */
function Words({ text }: { text: string }) {
  return bubbleParts(text, { strong: true }).map((p, i) =>
    p.kind === "text" ? (
      <Termed key={i} text={p.text} />
    ) : p.kind === "strong" ? (
      <strong key={i}>
        <Termed text={p.text} />
      </strong>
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
      <p className="cc-guess-about">
        <Termed text={g.about} />
      </p>
      <p className="cc-guess-q">
        <Termed text={g.question} />
      </p>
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
      <p>
        <Termed text={r.text} />
      </p>
    </div>
  );
}

/** On a part's first step: what the project is (first part only) and what this part is for, before the first "do this". */
function IntroBlock({ i }: { i: CardIntro }) {
  return (
    <div className="cc-intro">
      {i.pause && (
        <p className="cc-intro-pause">
          You finished {i.pause.done}. A good place to stop for today: Gaide keeps your place. The next part takes about {i.pause.minutes} minutes.
        </p>
      )}
      <span className="cc-label">{i.part}</span>
      {i.project && <p className="cc-intro-project">{i.project}</p>}
      <p>
        <Termed text={i.goal} />
      </p>
    </div>
  );
}

/** The name of a review question's block, and of its answer's (shared/ipc.ts CardGuess.label). */
const REVIEW_LABEL = "From last time";


/** A button in the tutor block. Its click goes to the main process, like Done (the overlay takes clicks only on buttons). */
function TutorButton({ action, primary, choice, round, label, children }: { action: TutorAction; primary?: boolean; choice?: boolean; round?: boolean; label?: string; children: ReactNode }) {
  return (
    <button
      type="button"
      tabIndex={-1}
      className="cc-tutor-btn"
      data-action={action}
      data-primary={primary ? "" : undefined}
      data-choice={choice ? "" : undefined}
      data-round={round ? "" : undefined}
      aria-label={label}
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

/** The file and its line, short: "train.py:14". */
function where(file: string, line?: number) {
  return `${file.split("/").pop()}${line ? `:${line}` : ""}`;
}

/**
 * Claude's turn on the card (With Claude): what it writes now, then a guess on one key line, then what it changed.
 * The same as Gaide's window shows, here where the learner looks. Buttons go to the main process like the tutor's.
 */
function ClaudeBlock({ c }: { c: CardClaude }) {
  if (c.state === "live")
    // Claude is writing: the same slim look as the walk (the part, its boxed words, one sentence), with no buttons:
    // VS Code already shows the line (Follow Along), and the walk after the turn goes through every part.
    return (
      <div className="cc-walk" data-boxed={c.words ? "" : undefined} role="status" aria-live="polite">
        <p className="cc-walk-top">
          <span>Claude is writing</span>
          <span>{where(c.file, c.line)}</span>
        </p>
        <p className="cc-walk-part">
          {(c.part ?? "this part")[0]!.toUpperCase() + (c.part ?? "this part").slice(1)}
          {c.words && (
            <>
              {" "}
              <code className="cc-boxed">{c.words}</code>
            </>
          )}
        </p>
        <p className="cc-walk-text">{c.text}</p>
        {c.picture && (
          <div className="cc-tutor-row">
            <TutorButton action="picture">See it: {c.picture.label}</TutorButton>
          </div>
        )}
      </div>
    );
  if (c.state === "walk")
    // Slim: where, the part and its boxed words, one sentence, then dots and round ‹ › (the step's own text waits).
    return (
      <div className="cc-walk" data-boxed={c.words ? "" : undefined} role="status" aria-live="polite">
        <p className="cc-walk-top">
          <span>Claude wrote this</span>
          <span>{where(c.file, c.line)}</span>
        </p>
        <p className="cc-walk-part">
          {c.part[0]!.toUpperCase() + c.part.slice(1)}
          {c.words && (
            <>
              {" "}
              <code className="cc-boxed">{c.words}</code>
            </>
          )}
        </p>
        <p className="cc-walk-text">{c.text.replace(/^Right now Claude is writing [^.]*\.\s*/, "").replace(/^Claude wrote [^.]*\.\s*/, "") || c.text}</p>
        <div className="cc-walk-bot">
          <span className="cc-walk-dots" aria-label={`Part ${c.at} of ${c.of}`}>
            {Array.from({ length: c.of }, (_, i) => (
              <i key={i} data-on={i === c.at - 1 ? "" : undefined} />
            ))}
          </span>
          <span className="cc-walk-btns">
            {c.at > 1 && (
              <TutorButton action="walk-back" round label="Back">
                <ChevronLeft size={14} strokeWidth={2.4} aria-hidden />
              </TutorButton>
            )}
            <TutorButton action="walk-next" primary round={c.at < c.of} label={c.at < c.of ? "Next part" : "Done"}>
              {c.at < c.of ? <ChevronRight size={14} strokeWidth={2.4} aria-hidden /> : "Done"}
            </TutorButton>
          </span>
        </div>
      </div>
    );
  if (c.state === "decide")
    return (
      <div className="cc-claude" role="status" aria-live="polite">
        <span className="cc-label">You make the request</span>
        <p>{DECIDE_ASK[c.level]}</p>
        {c.level === "choices" &&
          c.choices.map((row, r) => (
            <div key={row.name} className="cc-decide-row">
              <p className="cc-guess-q">{SETTING_QUESTION[row.name] ?? row.name}</p>
              <div className="cc-tutor-row cc-decide-chips">
                {row.options.map((o, i) => (
                  <TutorButton key={i} action={`pick-${r}-${i}` as TutorAction} primary={i === row.picked}>
                    {o}
                  </TutorButton>
                ))}
              </div>
              <p className="cc-decide-why">{row.why}</p>
            </div>
          ))}
        <p className="cc-decide-checks">
          {c.checks.map((x) => (
            <span key={x.label} data-ok={x.ok ? "" : undefined}>
              {x.ok ? "✓" : "○"} {x.label}
            </span>
          ))}
        </p>
        {c.level !== "choices" && (
          <div className="cc-tutor-row">
            <TutorButton action="decide-open" primary>
              Write It in Gaide
            </TutorButton>
            <TutorButton action="decide-gaide">Show Gaide’s Version</TutorButton>
          </div>
        )}
      </div>
    );
  if (c.state === "picture")
    return (
      <div className="cc-claude" role="status" aria-live="polite">
        <span className="cc-label">See it: {c.label}</span>
        <p>{CARD_PICTURE_SAYS[c.id]}</p>
        <div style={{ marginTop: 6 }}>
          <CardPicture id={c.id} />
        </div>
        <div className="cc-tutor-row">
          <TutorButton action="picture-close" primary>
            Got It
          </TutorButton>
          <TutorButton action="picture-try">Try It in Gaide</TutorButton>
        </div>
      </div>
    );
  if (c.state === "chart")
    return (
      <div className="cc-claude" role="status" aria-live="polite">
        <span className="cc-label">Training now</span>
        <p className="cc-claude-file">metrics.jsonl · epoch {c.points.at(-1)?.epoch}</p>
        <LossChart points={c.points} best={c.overfit?.best} />
        {c.overfit && (
          <p className="cc-alert">
            <b>Overfitting. </b>
            {c.overfit.text}
          </p>
        )}
      </div>
    );
  if (c.state === "review")
    return (
      <div className="cc-claude" role="status" aria-live="polite">
        <span className="cc-label">Gaide checked Claude’s code</span>
        <p className="cc-claude-file">{where(c.file, c.line)}</p>
        <pre className="cc-claude-line">{c.code}</pre>
        <p className="cc-guess-q">{c.title}.</p>
        <p>{c.why}</p>
        <p>
          <b>Fix: </b>
          {c.fix}
        </p>
        <div className="cc-tutor-row">
          <TutorButton action="review-ok" primary>
            Got It
          </TutorButton>
          <TutorButton action="showme">Show Me</TutorButton>
        </div>
      </div>
    );
  if (c.state === "guess") {
    const answered = c.picked !== null;
    const picks: TutorAction[] = ["turn-0", "turn-1", "turn-2", "turn-3"];
    return (
      <div className="cc-claude" role="status" aria-live="polite">
        <span className="cc-label">{c.label ?? "Your guess"}</span>
        <p className="cc-claude-file">{where(c.file)}</p>
        {c.line && <pre className="cc-claude-line">{c.line}</pre>}
        <p className="cc-guess-q">{c.question}</p>
        {!answered && (
          <div className="cc-claude-picks">
            {c.options.slice(0, 4).map((o, i) => (
              <TutorButton key={i} action={picks[i]} choice>
                {o}
              </TutorButton>
            ))}
            <TutorButton action="turn-unsure" choice>
              Not sure yet
            </TutorButton>
          </div>
        )}
        {answered && (
          <p className="cc-claude-answer">
            <b>{c.picked === "not sure" ? "Here is the answer. " : c.picked === c.answer ? "Right. " : "Not quite. "}</b>
            {c.answer !== undefined && c.picked !== c.answer && <>It is “{c.options[c.answer]}”. </>}
            {c.why}
          </p>
        )}
        {!answered && (
          <div className="cc-tutor-row">
            <TutorButton action="showme">Show Me</TutorButton>
          </div>
        )}
      </div>
    );
  }
  const files = c.files.slice(0, 3);
  return (
    <div className="cc-claude" role="status" aria-live="polite">
      <span className="cc-label">What {c.ai} changed</span>
      <p className="cc-claude-file">
        {files.map((f) => `${where(f.path)} +${f.added}${f.removed ? ` −${f.removed}` : ""}`).join(" · ")}
        {c.files.length > files.length ? ` · ${c.files.length - files.length} more` : ""}
      </p>
      {c.error ? (
        <p>{c.error}</p>
      ) : (
        <p>
          <Words text={c.text} />
          {!c.done && <span className="cc-tutor-dots" aria-hidden />}
        </p>
      )}
      {(c.done || c.error) && (
        <div className="cc-tutor-row">
          <TutorButton action="claude-close" primary>
            Got It
          </TutorButton>
          {c.picture && <TutorButton action="picture">See it: {c.picture.label}</TutorButton>}
        </div>
      )}
    </div>
  );
}

/** Where the card's buttons are, inside the card (its top left corner), and how tall it is now. */
export type CardLayout = {
  h: number;
  copy: Box | null;
  choices: Box[];
  done: Box | null;
  tutor: (Box & { action: TutorAction })[];
  pages: Box[];
  /** The hard words, each a button that shows what it means. */
  terms: Box[];
  /** The top bar, to drag the card by. */
  grip: Box | null;
};
type Box = { x: number; y: number; w: number; h: number };

/**
 * The part each step's card was on. The card is made again when its words change for the same step (the way into its
 * app, then the step itself): without this, switching apps sent the learner back to part 1.
 */
const partOf = new Map<string, number>();

/** Where a button is inside the card (its offsets added up to the card's own corner). */
/** The bar and the title below it, as one box (the gap between them too, so no press falls through it). */
function gripBox(bar: Box, title: Box | null): Box {
  if (!title) return bar;
  const [x, y] = [Math.min(bar.x, title.x), Math.min(bar.y, title.y)];
  return { x, y, w: Math.max(bar.x + bar.w, title.x + title.w) - x, h: Math.max(bar.y + bar.h, title.y + title.h) - y };
}

function boxIn(card: HTMLElement, b: HTMLElement): Box {
  let [x, y] = [0, 0];
  for (let e: HTMLElement | null = b; e && e !== card; e = e.offsetParent as HTMLElement | null) [x, y] = [x + e.offsetLeft, y + e.offsetTop];
  return { x, y, w: b.offsetWidth, h: b.offsetHeight };
}

/**
 * `text`: the words of the moment (the step's own, or the way into its app first). `card`: null for words that aren't
 * a step (an explanation of a change): then only the words. `children`: the Copy row.
 *
 * A step is shown in small parts, one at a time, so the card covers little of the screen: what happened before (the
 * last run, the guess's answer, what this part of the project is for), the guess (before the learner acts), then what
 * to do, with long code a few lines at a time. Next and Back move between them; Done is on the last. A hint or the
 * tutor's answer shows on whichever part is open: it's what matters now. `all`: every part at once (to measure the
 * biggest the card can be, for placing it).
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
  all = false,
  onLayout,
  onGrip,
  onUngrip,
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
  all?: boolean;
  /** Told where the buttons are after each change (the overlay takes clicks only there). */
  onLayout?: (l: CardLayout) => void;
  /** The top bar was pressed (a drag starts), or double-clicked (Gaide places the card again). */
  onGrip?: (e: { x: number; y: number }) => void;
  onUngrip?: () => void;
}) {
  // A request to the coding AI comes in two pages: what it will write (learn), then paste and Copy (do).
  const twoPages = card?.owner === "codingAi" && !!card.explain;
  const blocks = actionStrip(twoPages ? shortRequestSay(card!.say ?? text) : (card?.say ?? text), { app: card?.app, title: card?.title });
  const own = card?.own ?? [];
  const root = useRef<HTMLDivElement>(null);
  const stepId = card ? `${card.n}:${card.title}` : "";
  const [page, setPageState] = useState(() => partOf.get(stepId) ?? 0);
  const setPage = (f: number | ((p: number) => number)) =>
    setPageState((p) => {
      const next = typeof f === "function" ? f(p) : f;
      if (stepId && !all) partOf.set(stepId, next);
      return next;
    });

  // Claude's parts walked one at a time: the card is only the step's title and the part (the rest comes back after).
  const walking = card?.claude?.state === "walk";
  // Following Claude's code (while it writes, and the walk after): the card is only Claude's part, under the line it
  // is about. No step bar, title, "Gaide sees" or "Stuck?": they come back when the learner is done with the part.
  const following = walking || card?.claude?.state === "live";
  // ---------- the parts ----------
  const parts: { key: string; node: ReactNode }[] = [];
  const before = card && (card.ran || card.result || card.intro || card.guess?.label || card.note);
  if (before)
    parts.push({
      key: "before",
      node: (
        <>
          {card.ran && (
            <div className="cc-ran">
              <span className="cc-label">Your run · {card.ran.title}</span>
              <p>
                <Termed text={card.ran.text} />
              </p>
            </div>
          )}
          {card.result && <ResultBlock r={card.result} />}
          {card.intro && <IntroBlock i={card.intro} />}
          {card.guess?.label && <GuessBlock g={card.guess} hot={hotChoice} onGuess={onGuess} />}
          {card.note && <p className="cc-note">{card.note}</p>}
        </>
      ),
    });
  // A guess about the step comes before doing it: guess, then do, then see.
  if (card?.guess && !card.guess.label) parts.push({ key: "guess", node: <GuessBlock g={card.guess} hot={hotChoice} onGuess={onGuess} /> });
  // Page 1 of a request: what the coding AI will write (the step's why is above it, on the first page).
  if (twoPages)
    parts.push({
      key: "learn",
      node: (
        <div className="cc-explain">
          <span className="cc-label">What it will write</span>
          <p>
            <Words text={card!.explain!} />
          </p>
        </div>
      ),
    });

  // Lines to paste are copied all at once: one part, not a few lines at a time (that is for typing).
  const pieces = card?.type && !card.gaideRuns && !card.owner ? codePieces(card.type.replace(/^(?:[ \t]*\n)+/, "").replace(/(?:\n[ \t]*)+$/, "")) : null;
  // Each line's note (card.notes lines up with card.type, before its empty first lines were cut off).
  const lead = card?.type ? (/^(?:[ \t]*\n)*/.exec(card.type)![0].match(/\n/g)?.length ?? 0) : 0;
  const noteFor = (piece: { from: number }, k: number) => card?.notes?.[lead + piece.from - 1 + k]?.trim() || "";
  // Where the lines go, in words (never line numbers: they read like the file's own). "In x.py, at the end": the
  // step adds to a file that has lines already.
  const appendTo = /^In ([\w.-]+\.py), at the end\b/.exec(card?.say ?? "")?.[1];
  // Lines shown on the card are copied (typing out what you can see teaches nothing): "paste", with Copy under them.
  const verb = "paste";
  const request = card?.owner === "codingAi";
  const pieceLabel = (i: number) =>
    i > 0 ? `Then, right under those, ${verb}:` : appendTo ? `At the end of ${appendTo}, under what's there, ${verb}:` : pieces && pieces.length > 1 ? `${verb === "paste" ? "Paste" : "Type"} these lines:` : null;
  const thinkAt = pieces ? Math.max(0, pieces.findIndex((p) => p.lines.some((l) => l.includes("___")))) : 0;
  const doCount = pieces?.length ?? 1;
  for (let i = 0; i < doCount; i++) {
    const piece = pieces?.[i];
    const last = i === doCount - 1;
    parts.push({
      key: `do-${i}`,
      node: (
        <>
          {i === 0 ? (
            <div className="cc-do">
              {blocks.map((b, k) =>
                b.kind === "text" ? (
                  <p key={k} className="cc-say">
                    <Words text={b.text} />
                  </p>
                ) : (
                  <div key={k} className="cc-strip">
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
          ) : null}
          {i === 0 && card?.line && (
            <div className="cc-change">
              <span className="cc-label">Line {card.line.n} of your file</span>
              <p>
                <Words text={`On line ${card.line.n}, ${lineChangeWords(card.line.change, card.type)}.`} />
              </p>
              <div className="cc-tutor-row">
                <TutorButton action="line" primary>
                  Show Me the Line
                </TutorButton>
              </div>
            </div>
          )}
          {card?.think && i === thinkAt && (
            <div className="cc-think">
              <span className="cc-label">Work it out</span>
              <p>
                <Words text={card.think} />
              </p>
            </div>
          )}
          {/* A request to the coding AI: first what it will write and why, then the request (teach, then do). */}
          {request && card?.explain && !twoPages && (
            <div className="cc-explain">
              <span className="cc-label">What it will write</span>
              <p>
                <Words text={card.explain} />
              </p>
            </div>
          )}
          {/* A request on two pages: only Copy here (page 1 said what it asks for). */}
          {card?.type && !twoPages && (
            <div className="cc-type">
              {pieces && pieceLabel(i) && <p className="cc-where">{pieceLabel(i)}</p>}
              {(card.gaideRuns || own.length > 0 || card.owner) && (
                <span className="cc-label">{card.gaideRuns ? "Gaide runs" : card.owner === "ai" ? "The AI wrote these lines: copy them" : request ? (card.explain ? "Your request, in short (Copy gives all of it)" : "Your request: copy it") : "Change the orange parts"}</span>
              )}
              <div className="cc-code" data-runs={card.gaideRuns ? "" : undefined}>
                {card.gaideRuns ? (
                  <span className="cc-runs">{card.type}</span>
                ) : piece && card.notes && !own.length ? (
                  // Line by line: the code, then what it does, in another font and colour (never mistaken for code).
                  piece.lines.map((l, k) => (
                    <div key={k} className="cc-line">
                      <span>{l || " "}</span>
                      {noteFor(piece, k) && <span className="cc-line-note">{noteFor(piece, k)}</span>}
                    </div>
                  ))
                ) : own.length ? (
                  <Code_ text={piece ? piece.lines.join("\n") : card.type} own={own.map((o) => o.example)} />
                ) : (
                  // One block per line: a line too long for the card wraps with its rest indented, so it can't be
                  // taken for a new line (`… == ⏎ 0)).sum()` read as two lines).
                  (piece ? piece.lines : request && card.explain ? requestPreview(card.type) : card.type.split("\n")).map((l, k) => (
                    <div key={k} className="cc-cline">
                      {l || " "}
                    </div>
                  ))
                )}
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
          {last && !request && card?.explain && (
            <div className="cc-explain">
              <span className="cc-label">What these lines do</span>
              <p>
                <Words text={card.explain} />
              </p>
            </div>
          )}
          {last && children}
        </>
      ),
    });
  }

  const shown = all ? -1 : Math.min(page, parts.length - 1);
  const onLast = all || shown === parts.length - 1;
  // A hard word's meaning stays open until clicked again, or the learner moves to another part or step.
  const [meaning, setMeaning] = useState<Meaning | null>(null);
  const see = card ? conceptIn(card.title, card.why, card.explain, card.type) : null;
  useEffect(() => setMeaning(null), [stepId, shown]);
  const terms = { seen: new Set<string>(), open: meaning, toggle: (m: Meaning) => setMeaning((o) => (o?.word === m.word ? null : m)) };
  // A guess picked: on to doing the step.
  const picked = card?.guess && !card.guess.label ? card.guess.picked : null;
  const guessPart = parts.findIndex((p) => p.key === "guess");
  useEffect(() => {
    if (picked !== null && picked !== undefined && guessPart >= 0) setPage((p) => (p === guessPart ? p + 1 : p));
  }, [picked, guessPart]);

  // Where the buttons are now, for the overlay (it takes clicks only on them). Said after every render: the overlay
  // may have put its own (measured) boxes back for the same step, and keeps ours only if they differ.
  useLayoutEffect(() => {
    const el = root.current;
    if (!el || !onLayout) return;
    const q = (sel: string) => [...el.querySelectorAll<HTMLElement>(sel)];
    const copy = q(".guide-copy")[0];
    const doneBtn = q(".cc-done-btn")[0];
    const bar = q(".cc-bar")[0];
    const title = q(".cc-title")[0];
    const l: CardLayout = {
      h: el.offsetHeight,
      copy: copy ? boxIn(el, copy) : null,
      choices: q(".cc-choice").map((b) => boxIn(el, b)),
      done: doneBtn ? boxIn(el, doneBtn) : null,
      tutor: q(".cc-tutor-btn").map((b) => ({ ...boxIn(el, b), action: b.dataset.action as TutorAction })),
      pages: q(".cc-page-btn").map((b) => boxIn(el, b)),
      terms: q(".cc-term").map((b) => boxIn(el, b)),
      // The top bar and the step's title, as one handle (the bar alone was too thin to find).
      grip: bar && onGrip ? gripBox(boxIn(el, bar), title ? boxIn(el, title) : null) : null,
    };
    onLayout(l);
  });

  const go = (to: number) => {
    setPage(Math.max(0, Math.min(parts.length - 1, to)));
    window.api.overlayRelease();
  };
  const pageButton = (to: number, label: ReactNode, primary?: boolean) => (
    <button
      type="button"
      tabIndex={-1}
      className="cc-page-btn"
      data-primary={primary ? "" : undefined}
      onMouseDown={(e) => {
        e.preventDefault();
        go(to);
      }}
      onMouseLeave={() => window.api.overlayRelease()}
    >
      {label}
    </button>
  );

  return (
    <TermsCtx.Provider value={terms}>
      <div ref={root} className="cc" data-done={done ? "" : undefined} style={{ width: cardWidth(card) }}>
      {!following && (<header
        className="cc-bar"
        data-grip={onGrip ? "" : undefined}
        title={onGrip ? "Drag to move the card. Double-click: Gaide places it again." : undefined}
        onMouseDown={(e) => {
          if (!onGrip) return;
          e.preventDefault();
          if (e.detail >= 2) return onUngrip?.();
          onGrip({ x: e.clientX, y: e.clientY });
        }}
      >
        {/* How far through the plan: a round bar, as on the course pages, then the step's number. */}
        <span className="cc-track" aria-hidden>
          {card && card.of > 0 && <i className="cc-progress" style={{ width: `${Math.min(100, ((card.n - (done ? 0 : 1)) / card.of) * 100)}%` }} />}
        </span>
        <span className="cc-fig">{done ? "Done" : card ? `${card.n} of ${card.of}` : "Gaide"}</span>
        {!all && !walking && parts.length > 1 && (
          <span className="cc-dots" aria-label={`Part ${shown + 1} of ${parts.length}`}>
            {parts.map((p, i) => (
              <i key={p.key} data-on={i === shown ? "" : undefined} />
            ))}
          </span>
        )}
        <span className="cc-check" aria-hidden>
          <Check size={11} strokeWidth={3} />
        </span>
      </header>)}
      {card && !following && (
        <p
          className="cc-title"
          data-grip={onGrip ? "" : undefined}
          onMouseDown={(e) => {
            if (!onGrip) return;
            e.preventDefault();
            if (e.detail >= 2) return onUngrip?.();
            onGrip({ x: e.clientX, y: e.clientY });
          }}
        >
          {card.title}
        </p>
      )}
      {/* Why this step, in a line: on the first part, so the code that follows has a reason. */}
      {card?.why && !following && (all || shown === 0) && (
        <p className="cc-why">
          <Termed text={card.why} />
        </p>
      )}
      {/* A hard idea in this step: its interactive picture is in Gaide's window. */}
      {see && !following && (all || shown === 0) && (
        <div className="cc-tutor-row">
          <TutorButton action="see">See it: {see.label}</TutorButton>
        </div>
      )}
      {following ? null : all ? parts.map((p) => <div key={p.key}>{p.node}</div>) : parts[shown]?.node}
      {meaning && !following && (
        <div className="cc-meaning" role="status" aria-live="polite">
          <span className="cc-label">{meaning.word}</span>
          <p>{meaning.means}</p>
        </div>
      )}
      {/* Once the tutor has looked, its answer takes the check's place: one explanation, not two. */}
      {/* One thing at a time: while a question about Claude's code is open, or its parts are walked through, the
          check's words wait (they come back after). */}
      {card?.hint && !following && !(card.tutor && card.tutor.state !== "offer") && !(card.claude?.state === "walk" || (card.claude?.state === "guess" && card.claude.picked === null)) && (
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
      {card?.tutor && !following && <TutorBlock t={card.tutor} />}
      {card?.claude && <ClaudeBlock c={card.claude} />}
      {/* macOS doesn't let Gaide point (never given, or lost after an update): say so, where they look. */}
      {card?.noPermission && (
        <div className="cc-hint" role="alert">
          <span className="cc-label">Gaide can’t point</span>
          <p>Your Mac turned off Gaide’s Accessibility switch, so there is no arrow. The steps and checks still work.</p>
          <div className="cc-tutor-row">
            <TutorButton action="permission" primary>
              Fix in Settings
            </TutorButton>
          </div>
        </div>
      )}
      {!walking && (
      <footer className="cc-foot">
        {askable && (
          <>
            <kbd className="guide-key">⌥G</kbd>
            <span>Ask</span>
          </>
        )}
        <span className="cc-foot-end">
          {!all && shown > 0 && pageButton(shown - 1, <ChevronLeft size={12} strokeWidth={2.4} aria-label="Back" />)}
          {!onLast &&
            pageButton(
              shown + 1,
              <>
                Next
                <ArrowRight size={14} strokeWidth={2.2} aria-hidden />
              </>,
              true,
            )}
          {card && !done && onDone && onLast && (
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
              <ArrowRight size={14} strokeWidth={2.2} aria-hidden />
            </button>
          )}
        </span>
      </footer>
      )}
      </div>
    </TermsCtx.Provider>
  );
}
