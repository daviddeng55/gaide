// The cursor guide's card (PRD §5.9), in pages so a beginner is never flooded, one teaching thing on each:
//   0. Before: how the last guess went, the last run, what this part of the project is for, a review question.
//   1. The idea: why this step, then the guess ("predict, then check"): Next waits for a pick.
//   2. What to do: the action strip (shared/strip.ts), the code a few lines at a time with a note under each line, Copy, Done.
// Under the pages: one status line (Claude writing or its part walked, what Gaide sees, Claude done, training), and
// Learn more, closed at first: what the lines do, Claude's changes, a picture, Stuck? as rows, one open at a time.
// A thin leader line runs from the card to the exact spot (Overlay.tsx). When the step's check passes, the card shows
// a green check; then the next card slides in.
import {
  AppWindow,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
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
import { useLook } from "../look.ts";
import { actionStrip, type Chip } from "../../../shared/strip.ts";
import { termParts } from "../../../shared/terms.ts";
import { conceptIn } from "../../../shared/concepts.ts";
import { LossChart } from "./LossChart.tsx";
import { DECIDE_ASK, SETTING_QUESTION } from "../../../shared/decideWords.ts";
import { shortRequestSay } from "../../../shared/requestPreview.ts";
import { CARD_PICTURE_SAYS, CardPicture } from "../explore/CardPicture.tsx";

/** The status line while training: "epoch 2 · loss 0.41 ↓" (the arrow: training loss went down or up since the last epoch). */
function trainingWords(points: { epoch: number; train?: number }[]): string {
  const last = points.at(-1);
  const losses = points.map((p) => p.train).filter((v): v is number => v !== undefined);
  const [prev, now] = [losses.at(-2), losses.at(-1)];
  if (!last || now === undefined) return `Training now: epoch ${last?.epoch ?? 1}.`;
  const arrow = prev === undefined ? "" : now < prev ? " ↓" : now > prev ? " ↑" : "";
  return `epoch ${last.epoch} · loss ${now.toFixed(2)}${arrow}`;
}

/** The full chart, under the status line: training and test loss, the last numbers, and one line on what the gap means. */
function ChartBlock({ points, overfit }: { points: { epoch: number; train?: number; test?: number }[]; overfit: { best: number; text: string } | null }) {
  const lastOf = (key: "train" | "test") => points.map((p) => p[key]).filter((v): v is number => v !== undefined).at(-1);
  const [train, test] = [lastOf("train"), lastOf("test")];
  return (
    <div className="cc-chart">
      <LossChart points={points} best={overfit?.best} />
      <div className="cc-chart-stats">
        <div>
          training loss<b>{train?.toFixed(2) ?? "–"}</b>
        </div>
        <div>
          test loss<b>{test?.toFixed(2) ?? "–"}</b>
        </div>
      </div>
      {overfit ? (
        <p className="cc-alert">
          <b>Overfitting. </b>
          {overfit.text}
        </p>
      ) : (
        train !== undefined &&
        test !== undefined &&
        test > train && (
          <p className="cc-chart-hint">
            Test loss is above training loss. <b>A small gap is normal.</b> A gap that grows means the model memorises.
          </p>
        )
      )}
    </div>
  );
}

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
const CHAR_PX = 7.25; // one character of the 12 px code font (.cc-code)
const CODE_SIDES = 68; // the card's and the code box's padding, both sides (Glow's, the wider of the two looks)
export function cardWidth(card: StepCard | null): number {
  if (card?.claude?.state === "picture") return 540; // the picture opens the card wider (step 6)
  if (!card?.type || card.gaideRuns || card.claude?.state === "walk" || card.claude?.state === "live") return 320;
  const longest = Math.max(...card.type.split("\n").map((l) => l.length));
  return Math.round(Math.min(500, Math.max(320, longest * CHAR_PX + CODE_SIDES)));
}

/** The card hanging from the notch (draft I) is wider: it reads like a sheet at the top of the screen, not a tag. */
export const NOTCH_CARD_W = 460;
export const widthAt = (card: StepCard | null, notch: boolean) => (notch ? Math.max(NOTCH_CARD_W, cardWidth(card)) : cardWidth(card));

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
function GuessBlock({ g, hot, onGuess, said }: { g: CardGuess; hot?: number; onGuess?: (i: number) => void; said?: string }) {
  const open = g.picked === null;
  // A course's guess leads in with the step's why (tutorPlan.ts guessFrom): already above it on the page, not twice.
  const plain = (t: string) => t.replace(/\s+/g, " ").replace(/[.!?\s]+$/, "").trim().toLowerCase();
  const shown = !!said && (plain(said).startsWith(plain(g.about)) || plain(g.about).startsWith(plain(said)));
  return (
    <div className="cc-guess">
      <span className="cc-label">{g.label ?? (open ? "Guess first" : "Your guess")}</span>
      {!shown && (
        <p className="cc-guess-about">
          <Termed text={g.about} />
        </p>
      )}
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
      <span className="cc-label">{REVIEW_LABELS.includes(r.title) ? r.title : `Your guess · ${r.title}`}</span>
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
      <span className="cc-label">{i.part}</span>
      {i.project && <p className="cc-intro-project">{i.project}</p>}
      <p>
        <Termed text={i.goal} />
      </p>
    </div>
  );
}

/**
 * Gaide is running the step for the learner (one-time setup): a spinner and the time so far, counting up each second,
 * so a download of minutes doesn't look stuck. The same count as in Gaide's window.
 */
function RunningBlock({ r }: { r: { since: number; minutes: number } }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const s = Math.max(0, Math.floor((now - r.since) / 1000));
  const over = r.minutes > 1 && s > r.minutes * 60;
  return (
    <div className="cc-running" role="status">
      <span className="cc-spin" aria-hidden />
      <span>
        Working · <span className="tabular-nums">{`${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`}</span>
        {r.minutes > 1 && <span className="cc-running-sub">{over ? " · a slow connection takes longer" : ` of about ${r.minutes} min`}</span>}
      </span>
    </div>
  );
}

/** The name of a review question's block, and of its answer's (shared/ipc.ts CardGuess.label). */
const REVIEW_LABELS = ["From last time", "From earlier"];


/** A button in the tutor block. Its click goes to the main process, like Done (the overlay takes clicks only on buttons). */
function TutorButton({ action, primary, choice, round, label, row, children }: { action: TutorAction; primary?: boolean; choice?: boolean; round?: boolean; label?: string; row?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      tabIndex={-1}
      className={row ? "cc-tutor-btn cc-more-row" : "cc-tutor-btn"}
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

/**
 * Gaide can't see the line in VS Code (a terminal pulled up over the code, most often): say how to bring the code back,
 * so the card isn't explaining a line the learner can't see.
 */
function HiddenLine() {
  return (
    <p className="cc-walk-hidden" role="status">
      Can’t see this line? The terminal may cover the code: make it smaller (drag its top edge down) to see the line.
    </p>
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
        {c.hidden && <HiddenLine />}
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
        {c.hidden && <HiddenLine />}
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
  notch = false,
  onPage,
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
  /** The card hangs from the notch (cardHome "notch"): Apple's look, and it can't be dragged (it has one place). */
  notch?: boolean;
  /** Told which page is open ("before", "idea", "do-0"…): the overlay shows some pages from the notch (cardHome.ts). */
  onPage?: (key: string | null) => void;
}) {
  // A request to the coding AI with its own explanation: the card says it short (the explanation is in Learn more).
  const shortRequest = card?.owner === "codingAi" && !!card.explain;
  // While Gaide runs the step, its timer says how long it takes: no "about 3 minutes" chip as well.
  const blocks = actionStrip(shortRequest ? shortRequestSay(card!.say ?? text) : (card?.say ?? text), { app: card?.app, title: card?.title }).flatMap((b) =>
    b.kind === "chips" && card?.running ? (b.chips.some((ch) => ch.kind !== "wait") ? [{ ...b, chips: b.chips.filter((ch) => ch.kind !== "wait") }] : []) : [b],
  );
  const own = card?.own ?? [];
  const root = useRef<HTMLDivElement>(null);
  const [requestShown, setRequestShown] = useState(false);
  /** A button that acts here on the card (Next, Back, Learn more and its rows). */
  const here = (cls: string, onPress: () => void, body: ReactNode, attrs?: Record<string, string | undefined>) => (
    <button
      type="button"
      tabIndex={-1}
      className={cls}
      {...attrs}
      onMouseDown={(e) => {
        e.preventDefault();
        onPress();
        window.api.overlayRelease();
      }}
      onMouseLeave={() => window.api.overlayRelease()}
    >
      {body}
    </button>
  );
  const stepId = card ? `${card.n}:${card.title}` : "";
  /** The question picked on this card (step and question): Next opens at once (the main process's "picked" comes
   * after). By question: a "From earlier" question answered doesn't open the way past the step's own guess after it. */
  const [pickedOn, setPickedOn] = useState<{ id: string | null; choice: number } | null>(null);
  const guessId = card?.guess ? `${stepId}:${card.guess.question}` : null;
  const [page, setPageState] = useState(() => partOf.get(stepId) ?? 0);
  const setPage = (f: number | ((p: number) => number)) =>
    setPageState((p) => {
      const next = typeof f === "function" ? f(p) : f;
      if (stepId && !all) partOf.set(stepId, next);
      return next;
    });

  const c = card?.claude;
  // Claude's parts walked one at a time, after its turn.
  const walking = c?.state === "walk";
  // Following Claude's code (while it writes, and the walk after): the card is the step's title and Claude's part,
  // under the line it is about. What to do comes back when the learner is done with the parts.
  const following = walking || c?.state === "live";

  // ---------- before what to do: what happened, then the idea and the guess, each on its own page ----------
  // These sat closed under Learn more (2026-11-30, to cut clutter): the guess and its answer were never seen, and the
  // card taught nothing (tester, 2026-12-04). One teaching thing per page keeps each page small.
  const parts: { key: string; node: ReactNode }[] = [];
  // A question from a review ("From earlier", "From last time": it has a label) is about what came before: on the
  // first page, where its answer shows once it is picked. The step's own guess is on the idea page, with the why.
  const review = card?.guess?.label ? card.guess : null;
  const stepGuess = card?.guess && !card.guess.label ? card.guess : null;
  // A new review question goes to the first page, where it is: the card keeps each step's page, and on a step paged
  // through before (Gaide opened again after hours away), it sat unseen behind Back.
  useEffect(() => {
    if (review && review.picked === null && !all) setPage(0);
  }, [guessId]);
  const guessBlock = (g: CardGuess, said?: string) => (
    <GuessBlock
      // The answer is marked at once: the main process sends the card again later (it looks for the arrow's place first).
      g={g.picked === null && pickedOn && pickedOn.id === guessId ? { ...g, picked: pickedOn.choice } : g}
      said={said}
      hot={hotChoice}
      onGuess={(i) => {
        setPickedOn({ id: guessId, choice: i });
        onGuess?.(i);
      }}
    />
  );
  if (card && (card.ran || card.result || card.intro || review))
    parts.push({
      key: "before",
      node: (
        <>
          {card.result && <ResultBlock r={card.result} />}
          {card.ran && (
            <div className="cc-ran">
              <span className="cc-label">What your run showed · {card.ran.title}</span>
              <p>
                <Termed text={card.ran.text} />
              </p>
            </div>
          )}
          {card.intro && <IntroBlock i={card.intro} />}
          {review && guessBlock(review)}
        </>
      ),
    });
  // The idea (why this step) has its own page when there is something to do with it: a guess, or lines of code to
  // write. A one-line command (a run, a link, one changed line) has it under its title: a page and a Next click for
  // "Now the data is in your folder." was too much.
  const ideaPage = !!card && !following && (!!stepGuess || (!!card.why && !!card.type && !card.gaideRuns && card.type.trim().includes("\n")));
  if (ideaPage)
    parts.push({
      key: "idea",
      node: (
        <>
          {card.why && (
            <div className="cc-idea">
              <span className="cc-label">Why this step</span>
              <p>
                <Words text={card.why} />
              </p>
            </div>
          )}
          {stepGuess && guessBlock(stepGuess, card.why)}
        </>
      ),
    });

  // ---------- what to do: the step's own words, then its code a few lines at a time ----------
  // Lines to paste are copied all at once: one part, not a few lines at a time (that is for typing).
  const pieces = card?.type && !card.gaideRuns && !card.owner ? codePieces(card.type.replace(/^(?:[ \t]*\n)+/, "").replace(/(?:\n[ \t]*)+$/, "")) : null;
  // Each line's note (card.notes lines up with card.type, before its empty first lines were cut off).
  const lead = card?.type ? (/^(?:[ \t]*\n)*/.exec(card.type)![0].match(/\n/g)?.length ?? 0) : 0;
  const noteFor = (piece: { from: number }, k: number) => card?.notes?.[lead + piece.from - 1 + k]?.trim() || "";
  // Where the lines go, in words (never line numbers: they read like the file's own). "In x.py, at the end": the
  // step adds to a file that has lines already.
  const appendTo = /^In ([\w.-]+\.py), at the end\b/.exec(card?.say ?? "")?.[1];
  const request = card?.owner === "codingAi";
  // Copy takes every line at once, and is on the last page: each page says so. ("Then, right under those, paste:" over a
  // Copy of all the lines had a learner who typed the first page paste those lines twice.) No Copy: the lines are typed.
  const pieceLabel = (i: number) => {
    const many = !!pieces && pieces.length > 1;
    const end = appendTo ? `at the end of ${appendTo}, under what's there` : null;
    if (!children) return i > 0 ? "Then, right under those, type:" : end ? `Type ${end}:` : many ? "Type these lines:" : null;
    if (!many) return end ? `Paste ${end}:` : null;
    if (i === 0) return `${end ? `To paste ${end}` : "The lines to paste"} (Copy is on the last page):`;
    return i === pieces.length - 1 ? "The last lines. Copy takes every page's lines at once:" : "The next lines:";
  };
  const thinkAt = pieces ? Math.max(0, pieces.findIndex((p) => p.lines.some((l) => l.includes("___")))) : 0;
  const doCount = pieces?.length ?? 1;
  // What to type comes right under the row that says to type or paste it: the words after that row (what happens
  // next, what to wait for) go under the box and its Copy button. "Type claude and press Return" first, then "press
  // Return at each question…", not the other way round. Only for one box (code in parts keeps its words on top).
  const typeRow = card?.type && doCount === 1 ? blocks.findIndex((b) => b.kind === "chips" && b.chips.some((ch) => ch.kind === "type" || ch.kind === "paste")) : -1;
  const [topBlocks, underBlocks] = typeRow >= 0 ? [blocks.slice(0, typeRow + 1), blocks.slice(typeRow + 1)] : [blocks, []];
  const strip = (bs: typeof blocks) =>
    bs.map((b, k) =>
      b.kind === "text" ? (
        <p key={k} className="cc-say">
          <Words text={b.text} />
        </p>
      ) : (
        <div key={k} className="cc-strip">
          {/* The arrow goes with the chip after it, so a row that wraps starts with "› Type", not ends with "›". */}
          {b.chips.map((ch, j) => (
            <span key={j} className="cc-step">
              {j > 0 && <ChevronRight className="cc-then" size={12} strokeWidth={2.4} aria-hidden />}
              <ChipView chip={ch} boxed={card?.type} at={card?.at} />
            </span>
          ))}
        </div>
      ),
    );
  for (let i = 0; i < doCount; i++) {
    const piece = pieces?.[i];
    const last = i === doCount - 1;
    parts.push({
      key: `do-${i}`,
      node: (
        <>
          {i === 0 && !ideaPage && card?.why && !following && (
            <p className="cc-why">
              <Words text={card.why} />
            </p>
          )}
          {i === 0 ? <div className="cc-do">{strip(topBlocks)}</div> : null}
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
          {/* A short request: only Copy here (the card's words said what it asks for). */}
          {card?.type && !shortRequest && (
            <div className="cc-type">
              {pieces && pieceLabel(i) && <p className="cc-where">{pieceLabel(i)}</p>}
              {(card.gaideRuns || own.length > 0 || card.owner) && (
                <span className="cc-label">{card.gaideRuns ? "Gaide runs" : card.owner === "ai" ? "The AI wrote these lines: copy them" : request ? "Your request: copy it" : "Change the orange parts"}</span>
              )}
              <div className="cc-code" data-runs={card.gaideRuns ? "" : undefined}>
                {card.gaideRuns ? (
                  <span className="cc-runs">{card.type}</span>
                ) : piece && card.notes && !own.length ? (
                  // Line by line: the code, then what it does, in another font and colour (never mistaken for code).
                  piece.lines.map((l, k) => (
                    <div key={k} className="cc-line">
                      <span className="cc-line-code">{l || " "}</span>
                      {noteFor(piece, k) && (
                        <span className="cc-line-note">
                          <Words text={noteFor(piece, k)} />
                        </span>
                      )}
                    </div>
                  ))
                ) : own.length ? (
                  <Code_ text={piece ? piece.lines.join("\n") : card.type} own={own.map((o) => o.example)} />
                ) : (
                  // One block per line: a line too long for the card wraps with its rest indented, so it can't be
                  // taken for a new line (`… == ⏎ 0)).sum()` read as two lines).
                  (piece ? piece.lines : card.type.split("\n")).map((l, k) => (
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
          {last && children}
          {/* A short request: the words to paste, closed at first, so the learner can read what they send. */}
          {last && shortRequest && card?.type && (
            <div className="cc-peek" data-open={requestShown ? "" : undefined}>
              {here(
                "cc-more-btn cc-peek-btn",
                () => setRequestShown(!requestShown),
                <>
                  <ChevronRight className="cc-more-chev" size={13} strokeWidth={2.4} aria-hidden />
                  {requestShown ? "Hide the request" : "See the request you paste"}
                </>,
              )}
              {requestShown && <pre className="cc-peek-text">{card.type.trim()}</pre>}
            </div>
          )}
          {i === 0 && underBlocks.length > 0 && <div className="cc-do cc-do-after">{strip(underBlocks)}</div>}
          {last && card?.running && !done && <RunningBlock r={card.running} />}
        </>
      ),
    });
  }

  // ---------- what's happening: one line that changes ----------
  // Claude writing or walked through: its part, under the line. Else what Gaide sees, Claude's turn done, or training.
  const ai = c?.state === "explained" ? c.ai : "Claude";
  let status: ReactNode = null;
  if (c && following) status = <ClaudeBlock c={c} />;
  else if (card?.hint && !card.tutor)
    status = (
      <div className="cc-status" data-tone="warn" role="status">
        <i aria-hidden />
        <p>
          <Words text={card.hint} />
        </p>
      </div>
    );
  else if (c && (c.state === "explained" || c.state === "guess" || c.state === "review"))
    status = (
      <div className="cc-status" data-tone={c.state === "review" ? "warn" : "done"} role="status">
        <i aria-hidden />
        <p>
          <b>{ai} is done.</b> {c.state === "review" ? "Gaide found a problem in its code: see below." : "See what it did below."}
        </p>
      </div>
    );

  // ---------- Learn more: the extras, closed, one open at a time ----------
  /** `node`: what the row opens to. `action`: it opens in the main process (Gaide's window, the tutor). Neither: plain words. */
  type Item = { key: string; label: string; node?: ReactNode; action?: TutorAction };
  const items: Item[] = [];
  const see = card ? conceptIn(card.title, card.why, card.explain, card.type) : null;
  // (The why, the guess, how the last one went, the run and the part's goal are pages of their own, above.)
  // A note is one line: shown as it is, not a row that opens to the same words again.
  if (card?.note) items.push({ key: "note", label: card.note });
  if (card?.explain) {
    // A request: say first what the request is for (the explanation is about lines the learner hasn't seen yet).
    const asks = request ? /^(Create|Add to the end of) ([\w./-]+)/.exec(card.type ?? "") : null;
    const aiName = /^Ask ([^:]+):/.exec(card.title)?.[1] ?? "the AI";
    const intro = asks ? `Your request asks ${aiName} to ${asks[1] === "Create" ? "create" : "add lines to the end of"} \`${asks[2]}\`. The lines it writes:` : null;
    items.push({
      key: "explain",
      label: request ? `What ${aiName} will write` : "What these lines do",
      node: (
        <p className="cc-more-text">
          {intro && (
            <>
              <Words text={intro} />{" "}
            </>
          )}
          <Words text={card.explain} />
        </p>
      ),
    });
  }
  if (c?.state === "guess") items.push({ key: "c-guess", label: c.picked === null ? "Guess what Claude's code does" : "Your guess on Claude's code", node: <ClaudeBlock c={c} /> });
  if (c?.state === "review") items.push({ key: "c-review", label: "Gaide checked Claude's code", node: <ClaudeBlock c={c} /> });
  if (c?.state === "explained") items.push({ key: "c-explained", label: `What ${c.ai} changed`, node: <ClaudeBlock c={c} /> });
  if (c?.state === "picture") items.push({ key: "c-picture", label: `See it: ${c.label}`, node: <ClaudeBlock c={c} /> });
  else if (c && "picture" in c && c.picture) items.push({ key: "picture", label: `See it: ${c.picture.label}`, action: "picture" });
  else if (see) items.push({ key: "see", label: `See it: ${see.label}`, action: "see" });
  if (card?.tutor) items.push({ key: "stuck", label: "Stuck? Gaide looked", node: <TutorBlock t={card.tutor} /> });
  else if (card?.canAsk || (askable && card)) items.push({ key: "stuck", label: "Stuck? Ask Gaide", action: "help" });

  // Opened by the learner (here, or in the main process: the tutor, a picture), or a problem in Claude's code.
  const forced = card?.tutor ? "stuck" : c?.state === "picture" ? "c-picture" : c?.state === "review" ? "c-review" : null;
  // Each new thing that opens by itself (the tutor's answer after its "thinking") is one: it opens the list again.
  const forcedId = forced && `${forced}:${card?.tutor?.state ?? c?.state ?? ""}`;
  const [moreOpen, setMoreOpen] = useState(false);
  const [openKey, setOpenKey] = useState<string | null>(null);
  // The opened-by-itself thing the learner has since clicked away from: from then on, their clicks decide (the list
  // could not be closed, and no other row opened, while the tutor's answer was there: tester, 2026-12-04).
  const [tookOver, setTookOver] = useState<string | null>(null);
  useEffect(() => {
    setMoreOpen(false);
    setOpenKey(null);
    setTookOver(null);
  }, [stepId]);
  // Training: the status line has a "chart" button; it opens the full chart under it (by itself on overfitting).
  const chart = !status && c?.state === "chart" ? c : null;
  // null: not clicked yet, so it follows the overfitting alert.
  const [chartOpen, setChartOpen] = useState<boolean | null>(null);
  useEffect(() => setChartOpen(null), [stepId]);
  const chartShown = chartOpen ?? !!chart?.overfit;
  const learnerDecides = !forcedId || tookOver === forcedId;
  const listOpen = learnerDecides ? moreOpen : true;
  const itemOpen = learnerDecides ? openKey : forced;
  /** A click in the list: the learner decides from now on (until something new opens by itself). */
  const setMore = (list: boolean, item: string | null) => {
    if (forcedId) setTookOver(forcedId);
    setMoreOpen(list);
    setOpenKey(item);
  };

  const shown = all ? -1 : Math.min(page, parts.length - 1);
  const onLast = all || shown === parts.length - 1;
  const pageKey = all ? null : (parts[shown]?.key ?? null);
  useLayoutEffect(() => onPage?.(pageKey), [pageKey]);
  // A hard word's meaning stays open until clicked again, or the learner moves to another part or step.
  const [meaning, setMeaning] = useState<Meaning | null>(null);
  useEffect(() => setMeaning(null), [stepId, shown, itemOpen]);
  const terms = { seen: new Set<string>(), open: meaning, toggle: (m: Meaning) => setMeaning((o) => (o?.word === m.word ? null : m)) };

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
      // Next and Back, and the Learn more list's own buttons (they open and close here, on the card).
      pages: q(".cc-page-btn, .cc-more-btn").map((b) => boxIn(el, b)),
      terms: q(".cc-term").map((b) => boxIn(el, b)),
      // The top bar and the step's title, as one handle (the bar alone was too thin to find).
      grip: bar && onGrip ? gripBox(boxIn(el, bar), title ? boxIn(el, title) : null) : null,
    };
    onLayout(l);
  });

  // A guess comes before doing: the page with it opens the next only once one is picked (no Next to skip it).
  const look = useLook();
  const waitsForGuess = !all && parts[shown]?.key === (review ? "before" : "idea") && !!card?.guess && card.guess.picked === null && pickedOn?.id !== guessId;
  const go = (to: number) => {
    setPage(Math.max(0, Math.min(parts.length - 1, to)));
    window.api.overlayRelease();
  };
  const pageButton = (to: number, label: ReactNode, primary?: boolean) => here("cc-page-btn", () => go(to), label, { "data-primary": primary ? "" : undefined });

  const chartLine = chart && (
    <>
      <div className="cc-status" data-tone={chart.overfit ? "warn" : "busy"} role="status">
        <i aria-hidden />
        <p>{chart.overfit ? "Training: it starts to overfit." : trainingWords(chart.points)}</p>
        {here("cc-more-btn cc-chart-btn", () => setChartOpen(!chartShown), chartShown ? "▴ chart" : "▾ chart")}
      </div>
      {chartShown && <ChartBlock points={chart.points} overfit={chart.overfit} />}
    </>
  );

  const more = items.length > 0 && (
    <div className="cc-more" data-open={listOpen ? "" : undefined}>
      {here(
        "cc-more-btn cc-more-head",
        () => setMore(!listOpen, null),
        <>
          {listOpen ? <ChevronDown size={13} strokeWidth={2.4} aria-hidden /> : <ChevronRight size={13} strokeWidth={2.4} aria-hidden />}
          Learn more{!listOpen && <span className="cc-more-n">{items.length}</span>}
        </>,
      )}
      {listOpen &&
        items.map((it) =>
          it.action ? (
            // Opens elsewhere (Gaide's window, the tutor): an arrow out, not a chevron that drops down.
            <TutorButton key={it.key} action={it.action} row>
              <span>{it.label}</span>
              <ArrowUpRight className="cc-more-out" size={13} strokeWidth={2.2} aria-hidden />
            </TutorButton>
          ) : !it.node ? (
            <p key={it.key} className="cc-more-plain">
              {it.label}
            </p>
          ) : (
            <div key={it.key} className="cc-more-item" data-open={itemOpen === it.key ? "" : undefined}>
              {here(
                "cc-more-btn cc-more-row",
                () => setMore(true, itemOpen === it.key ? null : it.key),
                <>
                  <ChevronRight className="cc-more-chev" size={13} strokeWidth={2.4} aria-hidden />
                  <span className="cc-more-label">{it.label}</span>
                </>,
              )}
              {itemOpen === it.key && <div className="cc-more-body">{it.node}</div>}
            </div>
          ),
        )}
    </div>
  );

  // The top bar, the title and the gap between them drag the card: the same box the main process takes the press in
  // (gripBox), so a press never lands on the card and does nothing.
  const press = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = root.current;
    const bar = el?.querySelector<HTMLElement>(".cc-bar");
    if (!onGrip || !el || !bar) return;
    const title = el.querySelector<HTMLElement>(".cc-title");
    const g = gripBox(boxIn(el, bar), title ? boxIn(el, title) : null);
    const at = el.getBoundingClientRect();
    const [x, y] = [e.clientX - at.x, e.clientY - at.y];
    if (x < g.x || x > g.x + g.w || y < g.y || y > g.y + g.h) return;
    e.preventDefault();
    if (e.detail >= 2) return onUngrip?.();
    onGrip({ x: e.clientX, y: e.clientY });
  };

  return (
    <TermsCtx.Provider value={terms}>
      <div ref={root} className="cc" data-done={done ? "" : undefined} data-home={notch ? "notch" : undefined} data-skin={look} style={{ width: widthAt(card, notch) }} onMouseDown={press}>
        <header
          className="cc-bar"
          data-grip={onGrip ? "" : undefined}
          title={onGrip ? "Drag to move the card. Double-click: Gaide places it again." : undefined}
        >
          {/* How far through the plan: a round bar, as on the course pages, then the step's number. */}
          <span className="cc-track" aria-hidden>
            {card && card.of > 0 && <i className="cc-progress" style={{ width: `${Math.min(100, ((card.n - (done ? 0 : 1)) / card.of) * 100)}%` }} />}
          </span>
          <span className="cc-fig">{done ? "Done" : card ? `${card.n} of ${card.of}` : "Gaide"}</span>
          {!all && !following && parts.length > 1 && (
            <span className="cc-dots" aria-label={`Part ${shown + 1} of ${parts.length}`}>
              {parts.map((p, i) => (
                <i key={p.key} data-on={i === shown ? "" : undefined} />
              ))}
            </span>
          )}
          <span className="cc-check" aria-hidden>
            <Check size={11} strokeWidth={3} />
          </span>
        </header>
        {card && (
          <p
            className="cc-title"
            data-grip={onGrip ? "" : undefined}
          >
            {card.title}
          </p>
        )}
        {following ? null : all ? parts.map((p) => <div key={p.key}>{p.node}</div>) : parts[shown]?.node}
        {/* You make the request (With Claude): that is what to do now. */}
        {c?.state === "decide" && <ClaudeBlock c={c} />}
        {status ?? chartLine}
        {meaning && !following && (
          <div className="cc-meaning" role="status" aria-live="polite">
            <span className="cc-label">{meaning.word}</span>
            <p>{meaning.means}</p>
          </div>
        )}
        {/* macOS doesn't let Gaide point (never given, or lost after an update): say so, where they look. Only on the pages with something to do: the others never had an arrow. */}
        {card?.noPermission && (all || !pageKey || pageKey.startsWith("do-")) && (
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
        {more}
        {!walking && (
          <footer className="cc-foot">
            {askable && (
              <>
                <kbd className="guide-key">⌥G</kbd>
                <span>Ask</span>
              </>
            )}
            <span className="cc-foot-end">
              {!all && !following && shown > 0 && pageButton(shown - 1, <ChevronLeft size={12} strokeWidth={2.4} aria-label="Back" />)}
              {!onLast && !following && waitsForGuess && <span className="cc-page-wait">Pick an answer to go on</span>}
              {!onLast &&
                !following &&
                !waitsForGuess &&
                pageButton(
                  shown + 1,
                  <>
                    Next
                    <ArrowRight size={14} strokeWidth={2.2} aria-hidden />
                  </>,
                  true,
                )}
              {card && !done && onDone && onLast && !following && (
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
