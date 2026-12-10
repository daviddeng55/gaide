// The step runner: show the current step (arrow + bubble), poll its check, and the moment it passes mark it
// done and show the next one. No AI anywhere in this loop (PRD §4). A step is only left behind on proof: a check
// that went from "not done" to "done", or (where plain code can't tell) the learner's own "Done". Speed comes from:
//  1. checks are plain code, polled every ~250 ms (network checks back off);
//  2. the next step's target is located while the user works on this one (prefetch);
//  3. at start, every remaining step is checked at once, so things already installed are ticked off immediately;
//  4. the next step's spot is kept fresh while the guide follows this one, and a target that isn't showing (a closed
//     app) is looked for several times a second.
import { changeOf, neededLater } from "./changeLine.ts";
import type { CheckResult, CheckVars } from "./checks/run.ts";
import { pollInterval, QUIET_MS } from "./checks/run.ts";
import type { GuideDb } from "./db.ts";
import { currentStep, fillText, nextStepAfter, ownValuesIn, ownValuesSentence, type Check, type FillVars, type Plan, type Step, type TargetRef } from "../shared/plan.ts";
import { commandToCopy, markCode, type Copyable } from "../shared/bubble.ts";
import { appOfTarget, spotsIn } from "../shared/strip.ts";

/** The command (or link) a step asks for: its own, or the one its words name (commandToCopy). */
const stepCommand = (step: Step) => step.copyText ?? commandToCopy(step);
/** What to type: the step's own text, or, once the learner asked to be shown ("Show me"), its full answer (a step with blanks). */
const typeText = (step: Step, revealed: boolean) => (revealed && step.solution ? step.solution : step.copyText);
import { sameRect, type Point, type Rect } from "../shared/pointing.ts";
import { notesFromExplain, sentences } from "../shared/lineNotes.ts";
import type { CardClaude, CardGuess, CardIntro, CardTutor, GuessResult, RunnerView, StepCard } from "../shared/ipc.ts";
import { targetFor } from "./targets.ts";

/** The first sentence of `text` (10 to 160 characters), or all of it when it has no short first sentence. */
export function firstSentence(text: string): string {
  return /^\s*(.{10,160}?[.!?])(?:\s|$)/.exec(text)?.[1] ?? text.trim();
}

/**
 * The step's idea, for its own page on the card: whole sentences, up to about three short ones (the first one alone
 * often only set it up: "A model believes every message you give it." without "First you look: …").
 */
export function cardWhy(text: string): string {
  let out = "";
  for (const s of sentences(text)) {
    if (out && (out.length + s.length > 360 || sentences(out).length >= 3)) break;
    out = out ? `${out} ${s}` : s;
  }
  return out || text.trim();
}

export type { RunnerView };

export interface Pointer {
  /**
   * Arrow at `tip` with `text`; `tip` null = bubble only, near the cursor. `typing`: it's where you type (keep the line
   * clear). `area`: the whole target element (global points); the guide stands clear of it. `copy`: the step's command
   * (or link), for a Copy button in the bubble, so it can be pasted right where the arrow points.
   */
  point(tip: Point | null, text: string, opts?: { typing?: boolean; area?: Rect; copy?: Copyable; card?: StepCard }): Promise<void>;
  hide(): void;
  /** A step just passed (optional: the guide character cheers). Never delays the next point. */
  celebrate?(): void;
}

/**
 * Where a step's target is. `say` replaces the step's text while pointing somewhere else first (the button that
 * opens a closed panel). Missing: "app" = not open; "element" = open but not showing; "covered" = showing, but
 * another app's window is on top of it.
 */
export type Located =
  /** `spot`: the arrow is on one of the step's spots (a named button: see StepRunner.spots), not its own target. */
  | { tip: Point; say?: string; typing?: boolean; area?: Rect; watch?: Watch; spot?: string }
  | { missing: "app" | "element" | "covered"; appName: string };

/** The element a spot was found on, and its frame then: for a cheap look at whether it moved (Locator.frameOf). */
export type Watch = { ref: number; frame: Rect };

/** Something to do before a step (start Claude Code in the project): the words for it, and what to copy (if any). */
export type First = { say: string; copy?: string };

/**
 * What the card says at a target: first open what holds it (VS Code's closed panel: "First open VS Code's panel"),
 * then what to do first (start Claude Code), else the target's own words.
 */
const sayOf = (first: First | null, located: { say?: string }) => located.say ?? first?.say;

/** Where to click to open an app that isn't open (its Dock icon, or Spotlight), and what to say there. */
export type Opener = { tip: Point; text: string; area?: Rect };

export interface Locator {
  locate(target: TargetRef): Promise<Located>;
  /** The way into `appName` when it isn't open (or to switch to it). Optional: without it the bubble alone says how. */
  opener?(appName: string, why?: "open" | "switch"): Promise<Opener | null>;
  /** Where a found element is now, without a search (about 1 ms). null = it's gone. Optional: without it, only the regular lookup follows the target. */
  frameOf?(watch: Watch): Promise<Rect | null>;
  /**
   * A button or item by the name written on it (a step's spot: "Downloads", "Install"), in the app in front, else in
   * the app of `near` (the step's own target). Optional: without it, the arrow stays on the step's own target.
   */
  locateLabel?(label: string, near: TargetRef): Promise<Located>;
}

export type Checker = (check: Check, vars: CheckVars) => Promise<CheckResult>;

/**
 * How a step is shown, when not simply as written (core/coach.ts decides): other words for the bubble (`say`), a
 * reason to add to the words (`why`), and what the bubble's button does ("copy" is the usual Copy button).
 */
/** `gaide`: Gaide does (or offers to do) this step itself: the learner needn't open its app, so no arrow to the Dock. */
/** `hideType`: they do it from memory (or write their own request), so the cursor guide's card doesn't show what to type. */
/** `guess`: a question to guess before the step, for the cursor guide's card (it takes the place of the note). */
/** `result`: how the guess before the step just done went, for the card (shown with this step only). */
/** `stepWordsOnCard`: `say` is for the bubble only; the card keeps the step's own words (it shows what to type in its box). */
/** `hint`: a hint of the guide's own for the card (what Gaide saw when it ran the learner's file), when the check has none. */
/** `ran`: what the learner's last run showed, in their numbers, for the card (shown with the step after it). */
/** `tutor`: Gaide's AI tutor block for the card. `canAsk`: an AI is there, so a hint on the card can offer to have it look. */
export type StepHelp = { ran?: { title: string; text: string }; hint?: string; say?: string; why?: string; button: "copy" | "show" | "do" | "none"; command?: string; gaide?: boolean; runningSince?: number; hideType?: boolean; guess?: CardGuess; result?: GuessResult; stepWordsOnCard?: boolean; tutor?: CardTutor; claude?: CardClaude; canAsk?: boolean; line?: { n: number; change: string }; noPermission?: boolean };

export type RunnerOptions = {
  db: GuideDb;
  projectId: string;
  pointer: Pointer;
  locator: Locator;
  checker: Checker;
  /** Values for checks and for the words shown (FillVars: the project folder, Git's name and email, …). */
  vars: () => CheckVars & FillVars;
  onChange?: (view: RunnerView) => void;
  /** Shown instead of the bubble while the target's app isn't open. */
  openAppHint?: Record<string, string>;
  /** The Claude Code prompt written for a step, once it's ready (for the bubble's Copy button). */
  promptFor?: (stepId: string) => string | undefined;
  /**
   * The learner's own request for a coding AI's step (Decide, core/decide.ts), in place of the step's: its text, or
   * null while its checklist doesn't pass (no Copy then, and no request shown). Undefined: the step's own request.
   */
  requestFor?: (stepId: string) => string | null | undefined;
  /** What must happen before a step can be done, looked at again as the guide follows the target (null = nothing). */
  before?: (step: Step) => Promise<First | null>;
  /**
   * Where the step's arrow points, when the guide knows better than the step (its coding AI runs in VS Code's
   * terminal, not in Terminal). Without it: the step's own target (targetFor).
   */
  aim?: (step: Step) => Promise<TargetRef | undefined>;
  /** How long a prefetched location stays good (windows move). */
  prefetchMaxAgeMs?: number;
  /**
   * How much help the step gets (less as the learner gets better), or that Gaide offers to do it. `revealed`: the
   * learner asked to be shown. Null: the step as written, with its Copy button.
   */
  help?: (step: Step, revealed: boolean) => StepHelp | null;
  /** The learner did the current step (its check passed after they worked on it, or they said Done): for their record. */
  onPassed?: (step: Step, o: { revealed: boolean }) => void;
  /**
   * The learner's clicks (where they land on screen), so the arrow moves on after they clicked the spot it points
   * at. Returns the function that stops listening. Optional: without it, the arrow moves on when the next spot shows.
   */
  clicks?: (onClick: (p: Point) => void) => () => void;
};

/** While a step's target is shown, it's looked up again this often, and pointed at again if it moved this far. */
const TRACK_MS = 2000;
const MOVED_PX = 12;
/**
 * Between those lookups, the shown element's own frame is read this often (about 0.3 ms: no search). When it moved
 * and then stayed in place for one more look (a window dragged and let go), the target is looked up at once: the
 * arrow is back on it in about half a second, not two. While it still moves, the guide waits. Where you type, this
 * watches the text area, not the text cursor: the arrow doesn't chase each letter.
 */
const PROBE_MS = 300;
/**
 * While the target isn't showing (its app is closed or covered, a panel is shut), it's looked for this often, so the
 * arrow goes there right after the learner opens it. Asking about an app that isn't running costs about 1 ms. A slow
 * lookup, or a long quiet, brings the pace down to SEEK_SLOW_MS.
 */
const SEEK_MS = 300;
const SEEK_SLOW_MS = 1200;
/**
 * A new way into an app (its Dock icon, Spotlight) is shown only when it has stayed the same for this long.
 * An app that is starting is in the Dock a moment before its window shows: without this, the arrow jumped to the
 * Dock for a split second right after the learner opened the app from Spotlight.
 */
const CONFIRM_MS = 1500;
/** After a click on the spot the arrow points at, the next spot is looked for this soon (the app shows what the click opened). */
const CLICK_LOOK_MS = 300;
/** A click this close to the spot counts as on it (a list row is wider than its name, which is what's found). */
const CLICK_MARGIN = 16;
/**
 * A check's hint goes on the card only after the learner stopped changing files for this long: not while they type
 * (a line not typed yet isn't a mistake), but soon after they save and look up.
 */
export const HINT_QUIET_MS = 2500;
/** A step's first moment: a file change then is the step before's save, seen late (StepRunner.recheck). */
export const NEW_STEP_MS = 1500;
/**
 * A click on Done or Skip this soon after the step changed is the second half of a double click meant for the step
 * before: ignored. Without it, a double click on Done passed one step and confirmed (or skipped) the next, unseen.
 */
export const DOUBLE_CLICK_MS = 500;
/** Said after a Done that found the step not done yet. */
export const GO_ON = "Sure it's right? Click Done again to go on anyway.";

const usesNetwork = (c: Check) => JSON.stringify(c).includes('"kind":"http"');

/**
 * Checks fast and light enough to run for steps the learner isn't on yet: files, Git, installed apps, version
 * commands. Not builds, tests, deploys or Docker (they can take minutes and heat the laptop): those only run for
 * the current step.
 */
export function cheap(c: Check): boolean {
  if (c.kind === "all" || c.kind === "any") return c.checks.every(cheap);
  if (c.kind !== "command") return true;
  const [prog, ...args] = c.argv;
  if (["npm", "vercel", "docker"].includes(prog)) return false;
  if (prog === "xcodebuild") return args[0] === "-version";
  if (prog === "python3" || prog === ".venv/bin/python") return !["pytest", "unittest"].includes(args[1] ?? "");
  return true;
}

/**
 * Checks that prove nothing about the step's own work: "everything is committed" is true in a fresh repo, before
 * anything is built, and one commit makes it true for every later commit step at once. Such a step is never ticked
 * off ahead of time, and as the current step it passes only after there was something to commit during it.
 */
export function noEvidence(c: Check): boolean {
  if (c.kind === "all") return c.checks.every(noEvidence);
  if (c.kind === "any") return c.checks.some(noEvidence);
  return c.kind === "git" && c.is === "clean";
}

/**
 * Checks that are only true at this moment (a window is open, the coding AI is running), or that only the learner
 * can answer. They say nothing about a step that isn't the current one, so they never tick a step off ahead of time.
 */
export function momentary(c: Check): boolean {
  if (c.kind === "all" || c.kind === "any") return c.checks.some(momentary);
  return c.kind === "window" || c.kind === "codingAi" || c.kind === "confirm";
}

/*
 * A one-line change (an experiment, changeOf) is never ticked off ahead of time either: the new line can be there for
 * a moment while the learner types an earlier step (a value typed ahead, then put back), and the experiment is then
 * marked done although it never happened. (Found in a learner's test, 2026-11-20.)
 */
/**
 * Checks that depend on the order of things: "the output is newer than the script". A run before this step's own
 * (the first run of a file, before an experiment changes it) makes it true too, so it says nothing about a step that
 * isn't the current one: never ticked off ahead of time. (Found by the learner check: every "change, then run again"
 * step was ticked off before the change.)
 */
export function ordered(c: Check): boolean {
  if (c.kind === "all" || c.kind === "any") return c.checks.some(ordered);
  return c.kind === "file" && !!c.newerThan;
}

/**
 * Whether a step that isn't the current one may be ticked off ahead of time when its check passes (at start, and in
 * the sweep): only on a cheap check that says something about the step's own work. One rule for both places: at
 * start, a "change, then run again" step was ticked off when Gaide was opened again before the change.
 */
export function tickableAhead(s: Step): boolean {
  return cheap(s.check) && !momentary(s.check) && !ordered(s.check) && !changeOf(s);
}

/**
 * What the lines a step has the learner type do. Steps made before it was kept apart have it inside their
 * instructions (starter.ts write(): where, what to type, this, then "Then press ⌘S"): taken from there.
 */
export function explainOf(step: Pick<Step, "explain" | "instructions" | "doneWhen">): string | undefined {
  if (step.explain) return step.explain;
  if (!/ has the lines, saved\.$/.test(step.doneWhen)) return undefined;
  const m = /(?:Type the lines yourself\.|Copy the lines in\.|shows the answer\.)\s+(.+?)\s+Then press ⌘S\./.exec(step.instructions);
  return m?.[1]?.trim() || undefined;
}

/** Said in the bubble while the learner has to say that a step is done. */
export const ASK_DONE = "When that's done, click Done in Gaide.";

/** Saved per project: the steps whose check has been seen failing (see StepRunner.seenFailing). */
const failingKey = (projectId: string) => `seenFailing:${projectId}`;

export class StepRunner {
  private o: RunnerOptions;
  private plan!: Plan;
  private step: Step | null = null;
  /** Changes whenever the current step changes or the runner pauses, so stale async work can tell. */
  private epoch = 0;
  /** Only one polling loop may run: each new loop takes a new number and older loops stop. */
  private pollSeq = 0;
  private timer: NodeJS.Timeout | undefined;
  private relocateTimer: NodeJS.Timeout | undefined;
  /** How often a shown target is looked up again (slower for apps whose lookups are slow). */
  private trackMs = TRACK_MS;
  /** How long the last lookup of the current step's target took. */
  private lookMs = 0;
  private prefetched = new Map<string, { at: number; located: Located }>();
  private detail = "";
  private hinted = false;
  private needs: keyof CheckVars | undefined;
  private targetFound = false;
  private paused = false;
  private running = false;
  private lastAdvanceMs: number | undefined;
  /** When something last happened (a step was shown, a file changed, "Check" was pressed): after a long quiet the check runs less often. */
  private activeAt = 0;
  /**
   * Steps whose check has been seen failing. Some checks are true long before their step ("everything is
   * committed" in a fresh repo), so a build step is only ticked off ahead of time once it went from false to true.
   */
  private seenFailing = new Set<string>();
  /** The current step's check failed at least once while it was current (for noEvidence checks). */
  private failedOnStep = false;
  /** The current step waits for the learner's "Done": plain code can't tell (see poll). */
  private ask = false;
  /** The learner asked to be shown how to do the current step ("Show me"): full help for this step. */
  private revealed = false;
  /** When the learner last changed something while on this step (0: not yet), and the check's hint on the card now. */
  private workedAt = 0;
  /** When the learner last clicked Done on the card: the next look says what is missing at once. */
  private askedAt = -Infinity;
  /** Done was clicked on this step and its check still failed: a second Done moves on anyway (no dead ends). */
  private askedFailed = false;
  private cardHint: string | undefined;
  private hintTimer: NodeJS.Timeout | undefined;
  /**
   * The current step's spots: one per action done on a named button or item, in order (shared/strip.ts spotsIn).
   * `spotAt` is the furthest the learner has got (-1: none yet, the step's own target). The arrow points at the
   * furthest spot up to there that is showing, else at the step's own target.
   */
  private spots: string[] = [];
  private spotAt = -1;
  /** Whether the next spot was already showing when the arrow came to this one (then only a click on this one moves on). */
  private nextWasUp: boolean | undefined;
  /** The learner clicked the spot the arrow points at, since the arrow came there. */
  private spotClicked = false;
  /** Where the arrow points now (`at`: which spot; -1 the step's own target), to tell whether a click was on it. */
  private pointedArea: { rect: Rect; at: number } | null = null;
  private stopClicks: (() => void) | undefined;

  constructor(o: RunnerOptions) {
    this.o = o;
  }

  /** Ticks off every step that's already done, then shows the first one left. */
  async start() {
    this.running = true;
    this.paused = false;
    this.stopClicks ??= this.o.clicks?.(this.onClick);
    this.reload();
    this.loadSeenFailing();
    // Only cheap checks: `npm run build` for every later step would be minutes of work at every launch. And none that
    // are only true at this moment (an open window): those count for the current step alone.
    const todo = this.plan.milestones
      .flatMap((m) => m.steps.map((s) => ({ s, setup: m.kind === "setup" })))
      .filter(({ s }) => s.status === "todo" && tickableAhead(s));
    const results = await Promise.all(todo.map(({ s }) => this.o.checker(s.check, this.o.vars()).catch(() => null)));
    todo.forEach(({ s, setup }, i) => {
      if (!results[i]?.ok) this.seenFailing.add(s.id);
      // Setup is about this Mac: "Node is already installed" counts. Build steps need to have changed first.
      else if (setup || (this.seenFailing.has(s.id) && !noEvidence(s.check))) this.o.db.setStepStatus(s.id, "done", { already: true, checkMs: results[i]!.ms });
    });
    this.saveSeenFailing();
    await this.advance();
  }

  stop() {
    this.running = false;
    this.epoch++;
    this.stopClicks?.();
    this.stopClicks = undefined;
    clearTimeout(this.timer);
    clearTimeout(this.relocateTimer);
    clearTimeout(this.hintTimer);
    this.o.pointer.hide();
  }

  pause() {
    this.paused = true;
    this.epoch++;
    clearTimeout(this.timer);
    clearTimeout(this.relocateTimer);
    clearTimeout(this.hintTimer);
    this.o.pointer.hide();
    this.emit();
  }

  async resume() {
    if (!this.running) return this.start();
    this.paused = false;
    await this.advance();
  }

  /** The plan changed (edited, re-planned, a project picked): re-read it and move to the right step. */
  async refresh() {
    if (this.running && !this.paused) {
      await this.advance();
      // New steps: see now which checks fail, so one that passes later counts as proof (see poll).
      void this.sweep();
      return;
    }
    this.reload();
    const cur = currentStep(this.plan);
    this.step = cur?.step ?? null;
    this.emit();
  }

  /**
   * "Decide" in plain code (PRD §5.4): checks every open step, not just the current one. Claude Code often does two
   * steps in one go, or the learner works ahead; whatever already passes is ticked off, and if that includes the
   * current step the guide moves on. Network checks are left to the normal poll (they're rate-limited).
   */
  async sweep(): Promise<number> {
    if (!this.running || this.paused) return 0;
    this.reload();
    const open = this.plan.milestones
      .flatMap((m) => m.steps)
      .filter((s) => s.status === "todo" && s.id !== this.step?.id && tickableAhead(s) && !usesNetwork(s.check) && !noEvidence(s.check));
    const results = await Promise.all(open.map((s) => this.o.checker(s.check, this.o.vars()).catch(() => null)));
    let ticked = 0;
    open.forEach((s, i) => {
      if (!results[i]?.ok) this.seenFailing.add(s.id);
      // The current step may have changed during the checks: it goes through poll, not here.
      else if (s.id !== this.step?.id && this.seenFailing.has(s.id)) {
        this.o.db.setStepStatus(s.id, "done", { sweep: true, checkMs: results[i]!.ms });
        ticked++;
      }
    });
    this.saveSeenFailing();
    if (ticked) {
      this.reload();
      this.emit();
    }
    this.pollNow(); // the current step: through the normal path, so it advances (and times it) as usual
    return ticked;
  }

  /** Points at the current step again (after something else borrowed the arrow). */
  async reshow() {
    if (this.step && !this.paused && this.running) await this.show(this.step, this.epoch);
  }

  /**
   * Only the card's words changed (the tutor's answer streams in): the card is shown again at once where the arrow
   * is, with no new lookup (it took 35–75 ms in VS Code, for every piece of the answer). The follow loop keeps the
   * spot up to date as before. When the arrow isn't on the step's target, as reshow.
   */
  async rewrite() {
    const step = this.step;
    if (!step || this.paused || !this.running) return;
    const at = this.atTip;
    if (this.shown.kind !== "tip" || at?.stepId !== step.id) return this.reshow();
    await this.pointAt(step, at.located, at.first);
  }

  /**
   * "Done" from the learner, for a step plain code can't check (view().current.ask). Any other step moves on by its
   * check alone (or by Skip), so this does nothing for those.
   */
  async confirm(): Promise<boolean> {
    const step = this.step;
    if (!step || this.paused || !this.running || !(this.ask || step.check.kind === "confirm")) return false;
    const passedAt = performance.now();
    this.o.db.setStepStatus(step.id, "done", { confirmed: true });
    this.o.onPassed?.(step, { revealed: this.revealed });
    this.o.pointer.celebrate?.();
    await this.advance(passedAt);
    return true;
  }

  /** "Show me": the current step gets its full help back (its own words, the Copy button). */
  async reveal() {
    if (!this.step || this.revealed) return;
    this.revealed = true;
    this.emit();
    await this.reshow();
  }

  /** When the current step became the current one (performance.now). */
  private stepSince = -Infinity;

  /**
   * How long the current step has been the current one (ms). A click on Done or Skip sooner than DOUBLE_CLICK_MS is
   * the second half of a double click meant for the step before: main ignores it (see Guide.clicked).
   */
  get currentForMs(): number {
    return performance.now() - this.stepSince;
  }

  /** Whether the learner asked to be shown the current step. */
  get shownInFull(): boolean {
    return this.revealed;
  }

  private help(step: Step): StepHelp | null {
    return this.o.help?.(step, this.revealed) ?? null;
  }

  /**
   * On a milestone's first step: what the part is for (its goal), so the learner knows why before the first "do this".
   * The first build part also says what the whole project is. Null on any other step, or a part with no goal.
   */
  private intro(step: Step): CardIntro | null {
    const ms = this.plan.milestones;
    const m = ms.find((x) => x.steps[0]?.id === step.id);
    if (!m?.goal.trim()) return null;
    const vars = this.o.vars();
    const builds = ms.filter((x) => x.kind === "build");
    const i = builds.indexOf(m);
    const part = i < 0 ? m.title : `Part ${i + 1} of ${builds.length} · ${m.title}`;
    const project = i === 0 && this.plan.idea.pitch.trim() ? fillText(this.plan.idea.pitch, vars) : undefined;
    // Plans say "milestone"; the card says "part", as in its label.
    const goal = fillText(m.goal, vars).replace(/^By the end of this milestone\b/, "By the end of this part");
    return { part, goal, ...(project ? { project } : {}) };
  }

  /** The saved list of steps seen failing, without steps that are gone from the plan. */
  private loadSeenFailing() {
    try {
      const saved = JSON.parse(this.o.db.getState(failingKey(this.o.projectId)) ?? "[]") as unknown;
      const ids = new Set(this.plan.milestones.flatMap((m) => m.steps.map((s) => s.id)));
      if (Array.isArray(saved)) for (const id of saved) if (typeof id === "string" && ids.has(id)) this.seenFailing.add(id);
    } catch {
      /* a list that can't be read is an empty one */
    }
    this.savedFailing = this.seenFailing.size;
  }

  /** How many steps were in the list when it was last saved (it only grows, so the count says whether to save). */
  private savedFailing = 0;

  private saveSeenFailing() {
    if (this.seenFailing.size === this.savedFailing) return;
    this.savedFailing = this.seenFailing.size;
    this.o.db.setState(failingKey(this.o.projectId), JSON.stringify([...this.seenFailing]));
  }

  /** Skip the current step (the user did it another way, or doesn't need it). */
  async skip() {
    if (!this.step) return;
    this.o.db.setStepStatus(this.step.id, "skipped");
    await this.advance();
  }

  /** Something happened (a file changed, the user typed their GitHub username or pressed Check): check again right now, and keep checking fast. */
  recheck() {
    this.activeAt = performance.now();
    // A file change in a step's first moment is the last step's save, seen late: it isn't work on this step. (It
    // put "No new raw_spotify.csv yet. If it stopped with an error…" on a run's card before the learner ran anything.)
    if (performance.now() - this.stepSince >= NEW_STEP_MS) this.workedAt = this.activeAt;
    this.pollNow();
    // Once they stop, look again: a check that still fails then puts its hint on the card.
    clearTimeout(this.hintTimer);
    this.hintTimer = setTimeout(() => this.pollNow(), HINT_QUIET_MS + 50);
  }

  /** The learner clicked Done: check now. Done moves on; not done says what is missing now, not after a pause. */
  checkNow() {
    const step = this.step;
    if (!step || this.paused || !this.running) return;
    // Told what's missing, and still sure it's done: the learner's word goes. The step counts as skipped (the record
    // stays honest), and the guide goes on.
    if (this.askedFailed) {
      void this.skip();
      return;
    }
    this.askedAt = this.activeAt = performance.now();
    this.pollNow();
  }

  /**
   * Another app came to the front: look for the target again now, not at the next lookup (up to TRACK_MS away).
   * A switch can cover the target or show it, so the arrow follows it at once.
   */
  look() {
    const step = this.step;
    if (!step || this.paused || !this.running || !step.target) return;
    this.activeAt = performance.now();
    this.followSeq++;
    clearTimeout(this.relocateTimer);
    void this.relocate(step, this.epoch);
  }

  /** Checks the current step right now. The regular sweep uses this: it isn't a sign that anything happened. */
  private pollNow() {
    // Not guiding yet (or stopped): a recheck (the user typed their GitHub username) mustn't start the arrow.
    if (!this.step || this.paused || !this.running) return;
    clearTimeout(this.timer);
    void this.poll(this.epoch, 0, ++this.pollSeq);
  }

  view(): RunnerView {
    const vars = { ...this.o.vars() };
    const fill = (t: string) => fillText(t, vars);
    return {
      projectId: this.o.projectId,
      title: this.plan?.idea.title ?? "",
      steps: (this.plan?.milestones ?? []).flatMap((m) => m.steps.map((s) => ({ id: s.id, title: fill(s.title), status: s.status, milestone: m.title }))),
      current: this.step
        ? {
            id: this.step.id,
            title: fill(this.step.title),
            instructions: fill(this.step.instructions),
            doneWhen: fill(this.step.doneWhen),
            expect: this.step.expect ? fill(this.step.expect) : undefined,
            why: fill(this.step.whyItMatters),
            ask: this.ask || this.step.check.kind === "confirm",
            bubble: fill(this.step.bubble),
            copyText: (() => {
              const command = typeText(this.step, this.revealed) ?? stepCommand(this.step);
              return command && fill(command);
            })(),
            detail: this.detail,
            ...(this.hinted ? { hinted: true } : {}),
            needs: this.needs,
            targetFound: this.targetFound,
            ...(this.step.owner ? { owner: this.step.owner } : {}),
            ...(() => {
              const w = this.plan && neededLater(this.plan, this.step);
              return w ? { skipWarning: w } : {};
            })(),
          }
        : null,
      paused: this.paused,
      finished: this.running && !this.step,
      hasBuild: !!this.plan?.milestones.some((m) => m.kind === "build"),
      lastAdvanceMs: this.lastAdvanceMs,
    };
  }

  private emit() {
    this.o.onChange?.(this.view());
  }

  private reload() {
    const plan = this.o.db.getPlan(this.o.projectId);
    if (!plan) throw new Error(`No project ${this.o.projectId}`);
    this.plan = plan;
  }

  /** Shows the current step. `passedAt` (from performance.now) measures the step-to-arrow time. */
  private async advance(passedAt?: number) {
    const epoch = ++this.epoch;
    clearTimeout(this.timer);
    clearTimeout(this.relocateTimer);
    this.reload();
    const cur = currentStep(this.plan);
    const changed = cur?.step.id !== this.step?.id;
    if (changed) {
      this.failedOnStep = false;
      this.noQuickLook = null;
      this.ask = false;
      this.revealed = false;
      this.workedAt = 0;
      this.cardHint = undefined;
      this.askedFailed = false;
      this.askedAt = -Infinity; // a Done on the step before doesn't count for this one
      this.stepSince = performance.now();
      clearTimeout(this.hintTimer);
    }
    this.step = cur?.step ?? null;
    if (changed && this.step) this.planSpots(this.step);
    this.detail = "";
    this.hinted = false;
    this.needs = undefined;
    if (!this.step) {
      this.o.pointer.hide();
      this.emit();
      return;
    }
    if (this.paused) return this.emit();
    const step = this.step;
    // Watch the check right away, while the arrow is found. An app slow to answer the accessibility helper (each
    // lookup may wait seconds, for every app it tries) must not hold up noticing that the step is done.
    this.activeAt = performance.now();
    void this.poll(epoch, 0, ++this.pollSeq);
    await this.show(step, epoch);
    if (epoch !== this.epoch) return;
    if (passedAt !== undefined) this.lastAdvanceMs = Math.round(performance.now() - passedAt);
    this.logStarted(step, epoch, passedAt !== undefined ? { advanceMs: this.lastAdvanceMs } : {});
    this.emit();
    // While the user works on this step: find where the next step's arrow goes.
    const next = nextStepAfter(this.plan, step.id);
    if (next?.target) void this.prefetch(next);
  }

  /** The epoch whose step_started is logged (once per showing; the report needs it to time the step). */
  private startedEpoch = -1;
  private logStarted(step: Step, epoch: number, data: Record<string, unknown>) {
    if (this.startedEpoch === epoch) return;
    this.startedEpoch = epoch;
    this.o.db.logEvent({ projectId: this.o.projectId, stepId: step.id, kind: "step_started", text: step.title, data });
  }

  /** Steps whose spot is being looked up ahead of time right now (one lookup each at a time). */
  private prefetching = new Set<string>();

  private async prefetch(step: Step) {
    if (this.prefetching.has(step.id)) return;
    this.prefetching.add(step.id);
    try {
      this.prefetched.set(step.id, { at: Date.now(), located: await this.o.locator.locate((await this.aimOf(step))!) });
    } catch {
      /* located again when shown */
    } finally {
      this.prefetching.delete(step.id);
    }
  }

  private get prefetchMaxAgeMs() {
    return this.o.prefetchMaxAgeMs ?? 5000;
  }

  /**
   * Keeps the next step's spot fresh while the guide follows this one, so the next arrow needs no lookup. The same
   * target as this step (two Terminal steps in a row): the spot just found is the answer, for free. Another target:
   * looked up again when the saved spot would be too old by the next look (this also connects to an app opened
   * meanwhile, which costs 0.3–0.5 s the first time). Not after a long quiet.
   */
  private keepNext(step: Step, located: Located) {
    const next = nextStepAfter(this.plan, step.id);
    if (!next?.target) return;
    if (JSON.stringify(targetFor(next)) === JSON.stringify(targetFor(step))) {
      if ("tip" in located && !located.spot) this.prefetched.set(next.id, { at: Date.now(), located });
      return;
    }
    if (performance.now() - this.activeAt >= QUIET_MS) return;
    const age = Date.now() - (this.prefetched.get(next.id)?.at ?? 0);
    if (age + this.trackMs > this.prefetchMaxAgeMs) void this.prefetch(next);
  }

  /** How soon to look again for a target that isn't showing (see SEEK_MS). */
  private seekMs() {
    if (performance.now() - this.activeAt >= QUIET_MS) return SEEK_SLOW_MS;
    return Math.min(SEEK_SLOW_MS, Math.max(SEEK_MS, this.lookMs * 10));
  }

  /** Where the step's target is: the prefetched spot if it's fresh enough (`prefetched` true), else a new lookup. */
  private async locate(step: Step): Promise<{ located: Located | null; prefetched?: boolean }> {
    if (!step.target) return { located: null };
    const hit = this.prefetched.get(step.id);
    this.prefetched.delete(step.id);
    // A step with spots may start on one (not its own target, which is what was prefetched).
    if (hit && "tip" in hit.located && !this.spots.length && Date.now() - hit.at <= this.prefetchMaxAgeMs) return { located: hit.located, prefetched: true };
    return { located: await this.lookup(step) };
  }

  /** Where the step's arrow points: the guide's choice (see RunnerOptions.aim), else the step's own target. */
  private async aimOf(step: Step): Promise<TargetRef | undefined> {
    return this.o.aim ? await this.o.aim(step).catch(() => targetFor(step)) : targetFor(step);
  }

  /** A lookup that fails (the helper restarting) counts as "not showing": the guide keeps looking. */
  private async lookup(step: Step): Promise<Located> {
    const t0 = Date.now();
    try {
      return this.spots.length && step.id === this.step?.id ? await this.spotLookup(step) : await this.o.locator.locate((await this.aimOf(step))!);
    } catch {
      return { missing: "element", appName: "" };
    } finally {
      this.lookMs = Date.now() - t0;
    }
  }

  /** The current step's spots, from its own words (the coach's shorter words name the same actions, or fewer). */
  private planSpots(step: Step) {
    const s = this.o.locator.locateLabel && step.target ? spotsIn(fillText(step.bubble, this.o.vars()), { title: step.title }) : { labels: [], first: false };
    this.spots = s.labels;
    this.spotAt = s.first ? 0 : -1;
    this.nextWasUp = undefined;
    this.spotClicked = false;
    this.pointedArea = null;
  }

  /**
   * Where the arrow goes on a step with spots (see `spots`). It moves on to the next spot once that one shows and the
   * learner clicked the one it points at, or the next one came up since (a dialog that opened after Return), or the
   * one it points at went away. A spot that isn't showing (the learner went back a page): the furthest earlier one
   * that is, else the step's own target. After the last spot was clicked and went away: no arrow (nothing is left
   * to point at; the step's check moves on).
   */
  private async spotLookup(step: Step): Promise<Located> {
    const ref = (await this.aimOf(step))!;
    const look = async (i: number): Promise<Located> => {
      const r = i < 0 ? await this.o.locator.locate(ref) : await this.o.locator.locateLabel!(this.spots[i], ref);
      return "tip" in r && i >= 0 ? { ...r, spot: this.spots[i] } : r;
    };
    const point = (r: Located, i: number): Located => {
      this.pointedArea = "tip" in r ? { rect: r.area ?? { x: r.tip.x, y: r.tip.y, w: 1, h: 1 }, at: i } : null;
      return r;
    };
    // "Went away" counts only for a spot the arrow was on (not one that never showed: its app may be closed).
    const wasShown = this.pointedArea?.at === this.spotAt;
    const cur = await look(this.spotAt);
    const up = "tip" in cur;
    const n = this.spotAt + 1;
    if (n < this.spots.length) {
      const next = await look(n);
      if ("tip" in next && (this.spotClicked || this.nextWasUp === false || (!up && wasShown))) {
        this.spotAt = n;
        this.spotClicked = false;
        // Is the one after it already showing? Then only a click on this one moves on (see nextWasUp).
        this.nextWasUp = n + 1 < this.spots.length ? "tip" in (await look(n + 1)) : undefined;
        return point(next, n);
      }
      if (up && this.nextWasUp === undefined) this.nextWasUp = "tip" in next;
    }
    if (up) return point(cur, this.spotAt);
    if (this.spotAt === this.spots.length - 1 && this.spotClicked) return point({ missing: "element", appName: "" }, this.spotAt);
    for (let i = this.spotAt - 1; i >= 0; i--) {
      const r = await look(i);
      if ("tip" in r) return point(r, i);
    }
    return point(this.spotAt < 0 ? cur : await look(-1), -1);
  }

  /** A click on the spot the arrow points at: that action is done, and the next spot is looked for at once. */
  private onClick = (p: Point) => {
    const a = this.pointedArea;
    const step = this.step;
    if (!a || !step || this.paused || !this.running || a.at !== this.spotAt || !this.spots.length) return;
    const { x, y, w, h } = a.rect;
    if (p.x < x - CLICK_MARGIN || p.y < y - CLICK_MARGIN || p.x > x + w + CLICK_MARGIN || p.y > y + h + CLICK_MARGIN) return;
    this.spotClicked = true;
    this.activeAt = performance.now();
    this.track(step, this.epoch, CLICK_LOOK_MS);
  };

  /**
   * The bubble's words. The step's command is marked where the words quote it, so the bubble sets it apart. While the
   * step waits for the learner's "Done", the words end by saying so.
   */
  private text(step: Step, withWhy = true, onCard = false) {
    const vars = this.o.vars();
    const command = stepCommand(step);
    const help = this.help(step);
    const say = help?.say && !(onCard && help.stepWordsOnCard) ? help.say : undefined;
    let words = say ? fillText(say, vars) : markCode(fillText(step.bubble, vars), command && fillText(command, vars));
    // The card marks them in its command box instead.
    const change = onCard ? "" : ownValuesSentence(this.ownValues(step));
    if (change) words = `${words.replace(/[.\s]+$/, "")}. ${change}`;
    if (help?.why && withWhy) words = `${words.replace(/[.\s]+$/, "")}. Why: ${fillText(help.why, vars)}`;
    // How the last guess went: the card has its own block; the character's bubble ends with it, in one sentence (the
    // bubble starts with where to do the step, "In VS Code: …").
    const r = help?.result;
    if (r && !onCard) words = `${words.replace(/[.\s]+$/, "")}. Your guess at "${r.title}" ${r.right === false ? "wasn't right: Gaide's window shows why" : r.right ? "was right" : "is checked in Gaide's window"}.`;
    // What's wrong now (the card has its own block): the character says it first, after the step's own words.
    const sees = onCard ? undefined : (help?.hint ?? this.cardHint);
    if (sees) words = `${words.replace(/[.\s]+$/, "")}. Gaide sees: ${sees}`;
    // The card has its own block for what this part is for; the character's bubble ends with it.
    const intro = onCard ? null : this.intro(step);
    if (intro) words = `${words.replace(/[.\s]+$/, "")}. ${intro.project ? `${intro.project.replace(/[.\s]+$/, "")}. ` : ""}${intro.goal}`;
    if (!(this.ask || step.check.kind === "confirm") || /\bDone in Gaide\b/.test(words)) return words;
    return `${words.replace(/[.\s]+$/, "")}. ${ASK_DONE}`;
  }

  /**
   * The cursor guide's card (PRD §5.9): the step, (1) what to do here, (2) what to type, (3) why it matters. `say`
   * replaces the step's own words (a way into its app first). The character guide gets the same step, as words.
   */
  /** `at`: the spot the arrow points at (a named button), marked on the card's strip. */
  private card(step: Step, say?: string, at?: string): StepCard {
    const explain = explainOf(step);
    const vars = this.o.vars();
    const all = this.plan.milestones.flatMap((m) => m.steps);
    const help = this.help(step);
    const why = cardWhy(fillText(step.whyItMatters, vars));
    const extra = help?.why ? fillText(help.why, vars) : undefined;
    const runs = help?.button === "do" ? help.command : undefined;
    const mine = this.o.requestFor?.(step.id);
    const toType = mine !== undefined ? (mine ?? undefined) : typeText(step, this.revealed);
    const type = runs ?? (help?.hideType || help?.gaide ? undefined : toType ? fillText(toType, vars) : this.o.promptFor?.(step.id));
    const own = type && !runs ? this.ownValues(step) : [];
    const app = say ? undefined : appOfTarget(step.target);
    const t = step.target;
    const browser = !!t && ("web" in t || ("name" in t && t.name.startsWith("chrome.")));
    const intro = this.intro(step);
    // A note under each line it explains: the step's own, else its explanation cut up by plain code (lineNotes.ts).
    const lineNotes = type && !runs && !step.owner ? (step.notes ?? (explain ? notesFromExplain(type, fillText(explain, vars), step.solution && fillText(step.solution, vars)) : null)) : null;
    const notes = lineNotes && lineNotes.length === type!.split("\n").length ? lineNotes : null;
    return {
      title: step.title,
      n: all.findIndex((s) => s.id === step.id) + 1,
      of: all.length,
      say: say ?? this.text(step, false, true),
      ...(app ? { app } : {}),
      ...(browser ? { browser } : {}),
      ...(at ? { at } : {}),
      ...(type ? { type } : {}),
      ...(runs ? { gaideRuns: true } : {}),
      // A coding AI's piece: what it will write is taught even when there is nothing to copy.
      ...(step.owner && (type || step.owner === "codingAi") && !runs ? { owner: step.owner } : {}),
      ...(own.length ? { own } : {}),
      ...(why ? { why } : {}),
      ...(explain && (type || step.owner === "codingAi") && !runs ? { explain: fillText(explain, vars) } : {}),
      ...(notes ? { notes } : {}),
      ...(help?.guess ? { guess: help.guess } : extra && extra !== why ? { note: extra } : {}),
      ...(help?.result ? { result: help.result } : {}),
      ...(help?.ran ? { ran: help.ran } : {}),
      ...(step.think && !(step.solution && this.revealed) && type && !runs ? { think: fillText(step.think, vars) } : {}),
      // What Gaide saw when it ran their file says more than the check's "not there yet".
      ...(help?.hint || this.cardHint ? { hint: help?.hint ?? this.cardHint } : {}),
      ...(intro ? { intro } : {}),
      ...(help?.tutor ? { tutor: help.tutor } : help?.canAsk ? { canAsk: true } : {}),
      ...(help?.line ? { line: help.line } : {}),
      ...(help?.claude ? { claude: help.claude } : {}),
      ...(help?.noPermission ? { noPermission: true } : {}),
      ...(help?.runningSince ? { running: { since: help.runningSince, minutes: step.estimatedMinutes } } : {}),
    };
  }

  /** Examples in the step's command that the learner must change (none when Gaide runs it for them). */
  private ownValues(step: Step) {
    if (!step.copyText || this.help(step)?.button === "do") return [];
    return ownValuesIn(step.copyText, this.o.vars());
  }

  /** The milestone a step is in was written by the AI (not a pre-written checklist). */
  private aiWritten(step: Step): boolean {
    return this.plan.milestones.find((m) => m.steps.some((s) => s.id === step.id))?.kind === "build";
  }

  /**
   * What the bubble's Copy button copies: the step's own command or link; else, when they ask Claude Code for
   * something, the prompt written for it (once it's ready); else the one command the step's words name.
   */
  private copy(step: Step): Copyable | undefined {
    const vars = this.o.vars();
    const help = this.help(step);
    if (help?.button === "none") return undefined;
    if (help?.button === "show") return { text: "", action: "show" };
    if (help?.button === "do") return { text: help.command ?? "", action: "do" };
    const mine = this.o.requestFor?.(step.id);
    if (mine === null) return undefined; // their request doesn't pass its checklist yet: Copy waits
    const own = mine ?? typeText(step, this.revealed);
    if (own) return { text: fillText(own, vars) };
    const prompt = this.o.promptFor?.(step.id);
    if (prompt) return { text: prompt, prompt: true };
    const command = commandToCopy(step);
    return command ? { text: fillText(command, vars) } : undefined;
  }

  private async show(step: Step, epoch: number) {
    // What to do first is looked up while the arrow is found, not after it (it can take ~90 ms).
    const first = this.first(step);
    const { located, prefetched } = await this.locate(step);
    if (epoch !== this.epoch) return;
    await this.present(step, located, epoch, first);
    // A prefetched spot is used at once, then checked in case the window moved since. Only after it is drawn: a fresh
    // answer that came first would be drawn over by the older spot.
    if (prefetched && located) void this.lookup(step).then((fresh) => this.repointIfMoved(step, epoch, located, fresh));
  }

  /** What's on screen for the current step: "tip" (its target), "opener" (the way into its app) or "bubble". */
  private shown: { kind: "tip" | "opener" | "bubble"; missing?: Exclude<Located, { tip: Point }>["missing"]; at?: Point; say?: string; spot?: string } = {
    kind: "bubble",
  };

  /** Something to do before the step (start Claude Code in the project), said instead of the step's words. */
  private async first(step: Step): Promise<First | null> {
    return this.o.before ? await this.o.before(step).catch(() => null) : null;
  }

  /**
   * Looks for the target again in `ms`. The only place the lookup timer is set: it always clears the old one first,
   * so two lookups that end close together (the prefetch check and a relocate) can't leave two loops running.
   */
  private track(step: Step, epoch: number, ms: number) {
    this.followSeq++;
    clearTimeout(this.relocateTimer);
    if (epoch === this.epoch) this.relocateTimer = setTimeout(() => void this.relocate(step, epoch), ms);
  }

  /** Each follow() and track() takes a new number: a quick look that was under way when a newer one started stops. */
  private followSeq = 0;
  /** A step whose element was gone at the first quick look (the app makes a new one each time): no quick looks for it. */
  private noQuickLook: string | null = null;

  /**
   * Follows a shown target: the regular lookup in `trackMs`, and until then a quick look at the element's frame every
   * PROBE_MS (see there). Uses the same timer as track(), so there is still one loop per step.
   */
  private follow(step: Step, epoch: number, located: Extract<Located, { tip: Point }>) {
    const locator = this.o.locator;
    const watch = located.watch;
    // The arrow is on the way to the target (`say`: the address bar while the page isn't open, the button that opens a
    // panel): the target itself is looked for as often as one that isn't showing, so the arrow moves as it comes up.
    const every = located.say ? this.seekMs() : this.trackMs;
    // Nothing to read, or a long quiet (the learner is away): the regular lookup only.
    if (!watch || !locator.frameOf || this.noQuickLook === step.id || performance.now() - this.activeAt >= QUIET_MS) return this.track(step, epoch, every);
    const fullAt = performance.now() + every;
    const seq = ++this.followSeq;
    let last = watch.frame;
    let moved = false;
    let looks = 0;
    const next = () => {
      clearTimeout(this.relocateTimer);
      if (epoch !== this.epoch) return;
      const left = fullAt - performance.now();
      if (left <= PROBE_MS) return this.track(step, epoch, Math.max(0, left));
      this.relocateTimer = setTimeout(async () => {
        const now = await locator.frameOf!(watch).catch(() => null);
        if (epoch !== this.epoch || seq !== this.followSeq) return;
        if (!now) {
          // Gone: its window closed (find out now what to show). Gone at the very first look: this app can't be followed this way.
          if (!looks) this.noQuickLook = step.id;
          return void this.relocate(step, epoch);
        }
        looks++;
        // Moved, and at rest since the last look: find the target again now.
        if (moved && sameRect(now, last)) return void this.relocate(step, epoch);
        moved = !sameRect(now, watch.frame);
        last = now;
        next();
      }, PROBE_MS);
    };
    next();
  }

  /** A change to a way into an app, and when it was first seen: it waits to be seen that long (see CONFIRM_MS). */
  private unconfirmed: { change: string; since: number } | null = null;

  /**
   * True when `change` has been seen for CONFIRM_MS; else remembers it and looks again soon (so a window that shows
   * meanwhile gets the arrow at once).
   */
  private confirmed(change: string, step: Step, epoch: number): boolean {
    const now = performance.now();
    if (this.unconfirmed?.change !== change) this.unconfirmed = { change, since: now };
    const left = CONFIRM_MS - (now - this.unconfirmed.since);
    if (left <= 0) return true;
    this.track(step, epoch, Math.min(this.seekMs(), left));
    return false;
  }

  /** The target the arrow was last put on, and what to do first then (for rewrite: new words, the same spot). */
  private atTip: { stepId: string; located: Extract<Located, { tip: Point }>; first: First | null } | null = null;

  /** The arrow and the card at a found target. */
  private async pointAt(step: Step, located: Extract<Located, { tip: Point }>, first: First | null) {
    const say = sayOf(first, located);
    const opts = first ? { typing: located.typing, area: located.area, copy: first.copy ? { text: first.copy } : undefined } : this.pointOpts(step, located);
    await this.o.pointer.point(located.tip, say ?? this.text(step), { ...opts, card: this.card(step, say, located.spot) });
  }

  /** `known`: what to do first, when the caller has already asked. */
  private async present(step: Step, located: Located | null, epoch: number, known?: Promise<First | null>) {
    clearTimeout(this.relocateTimer); // one lookup loop per step
    this.followSeq++;
    this.unconfirmed = null;
    const first = await (known ?? this.first(step));
    if (epoch !== this.epoch) return;
    if (located && "tip" in located) {
      this.targetFound = true;
      this.shown = { kind: "tip", at: located.tip, say: sayOf(first, located), spot: located.spot };
      this.atTip = { stepId: step.id, located, first };
      await this.pointAt(step, located, first);
      // Keep following it: windows move and resize, and the text cursor drops a line after Return.
      this.follow(step, epoch, located);
      return;
    }
    this.targetFound = !located; // no target at all is fine: bubble only
    // Gaide does this one itself (after a yes): the bubble by the cursor, with its button. No app to open first.
    if (this.help(step)?.gaide) located = null;
    // The app isn't open: walk over to its Dock icon (or Spotlight) and point there, instead of a bubble by the cursor.
    // Or it's open but another window is on top: point at the same place, to switch to it.
    if ((located?.missing === "app" || located?.missing === "covered") && this.o.locator.opener) {
      const way = await this.o.locator.opener(located.appName, located.missing === "app" ? "open" : "switch").catch(() => null);
      if (epoch !== this.epoch) return;
      if (way) {
        this.shown = { kind: "opener", missing: located.missing, at: way.tip };
        await this.o.pointer.point(way.tip, way.text, { area: way.area, card: this.card(step, way.text) });
        this.track(step, epoch, this.seekMs());
        return;
      }
    }
    const hint = located && located.missing === "app" ? this.o.openAppHint?.[located.appName] : undefined;
    const where = located?.appName ? `In ${located.appName}: ` : "";
    this.shown = { kind: "bubble", missing: located?.missing, say: first?.say };
    // The step's own words come with its Copy button; a hint about opening an app doesn't.
    const copy = first ? (first.copy ? { text: first.copy } : undefined) : this.copy(step);
    const card = this.card(step, hint ?? (where || first ? `${where}${first?.say ?? this.text(step, false, true)}` : undefined));
    await this.o.pointer.point(null, hint ?? `${where}${first?.say ?? this.text(step)}`, hint ? { card } : { copy, card });
    // Keep looking: the user may open or switch to the app.
    if (located) this.track(step, epoch, this.seekMs());
  }

  private async relocate(step: Step, epoch: number) {
    if (epoch !== this.epoch) return;
    const located = await this.lookup(step);
    if (epoch !== this.epoch) return;
    // Lookups in big apps (Chrome, VS Code) can take a few hundred ms: then follow less often (at most ~10% busy).
    this.trackMs = Math.max(TRACK_MS, this.lookMs * 10);
    this.keepNext(step, located);
    // What to do first may have changed too (Claude Code started in the project): then say the step itself.
    const first = await this.first(step);
    if (epoch !== this.epoch) return;
    if (located && "tip" in located) {
      const at = this.shown.kind === "tip" ? this.shown.at : undefined;
      if (at && sayOf(first, located) === this.shown.say && located.spot === this.shown.spot && Math.hypot(located.tip.x - at.x, located.tip.y - at.y) <= MOVED_PX) {
        this.unconfirmed = null;
        this.follow(step, epoch, located);
        return;
      }
      await this.present(step, located, epoch, Promise.resolve(first));
      this.emit();
      return;
    }
    // Still not there. If the app has opened (but the spot isn't showing yet), or the way in moved, say so again.
    const missing = located?.missing;
    if (missing !== this.shown.missing || (this.shown.kind === "bubble" && first?.say !== this.shown.say)) {
      // Pointing at a way in (the app closed, or is covered): only once a second look agrees.
      if ((missing === "app" || missing === "covered") && !this.confirmed(`${missing} ${located?.appName}`, step, epoch)) return;
      return this.present(step, located, epoch, Promise.resolve(first));
    }
    if (this.shown.kind === "opener" && located && this.o.locator.opener) {
      const way = await this.o.locator.opener(located.appName, located.missing === "app" ? "open" : "switch").catch(() => null);
      if (epoch !== this.epoch) return;
      const at = this.shown.at!;
      if (way && Math.hypot(way.tip.x - at.x, way.tip.y - at.y) > 4) {
        // The way in moved: from Spotlight to the Dock as the app starts, or along the Dock. Only once it stays there.
        if (!this.confirmed(`way ${Math.round(way.tip.x)} ${Math.round(way.tip.y)}`, step, epoch)) return;
        return this.present(step, located, epoch);
      }
    }
    this.unconfirmed = null;
    this.track(step, epoch, this.seekMs());
  }

  private repointIfMoved(step: Step, epoch: number, was: Located, now: Located) {
    if (epoch !== this.epoch || !("tip" in was) || !("tip" in now)) return;
    if (Math.hypot(was.tip.x - now.tip.x, was.tip.y - now.tip.y) <= 4) return;
    void this.present(step, now, epoch);
  }

  /** How to point at a found target. The Copy button comes with the step's own words, not with `say` (a way there). */
  private pointOpts(step: Step, at: Extract<Located, { tip: Point }>) {
    return { typing: at.typing, area: at.area, copy: at.say ? undefined : this.copy(step) };
  }

  private async poll(epoch: number, attempt: number, seq: number) {
    const step = this.step;
    if (!step || epoch !== this.epoch || seq !== this.pollSeq) return;
    let r = await this.o.checker(step.check, this.o.vars()).catch((e) => ({ ok: false, detail: String(e), ms: 0 }) as CheckResult);
    if (epoch !== this.epoch) return;
    if (!r.ok) {
      this.failedOnStep = true;
      if (!r.ask && !this.seenFailing.has(step.id)) {
        this.seenFailing.add(step.id);
        this.saveSeenFailing();
      }
    } else if (!this.failedOnStep && noEvidence(step.check)) r = { ok: false, detail: "Nothing new to commit yet", ms: r.ms };
    // A check the AI wrote that was true before the learner did anything proves nothing (the page already answered,
    // the file was already there). Moving on would jump over the step: show it, and let the learner say when it's done.
    else if (this.aiWritten(step) && !this.seenFailing.has(step.id)) r = { ok: false, detail: "This was already true before the step, so Gaide can't tell when it's done", ask: true, ms: r.ms };
    // A pass counts even if a newer check started meanwhile (a burst of file changes mustn't starve it).
    if (r.ok) {
      const passedAt = performance.now();
      this.logStarted(step, epoch, {}); // it passed before its arrow was up
      this.o.db.setStepStatus(step.id, "done", { checkMs: r.ms, attempts: attempt + 1 });
      // Only when the check was seen failing while this step was the current one: a step that was already done when
      // it came up (the coding AI did two steps in one go) says nothing about what the learner can do.
      if (this.failedOnStep) this.o.onPassed?.(step, { revealed: this.revealed });
      this.o.pointer.celebrate?.();
      await this.advance(passedAt);
      return;
    }
    if (seq !== this.pollSeq) return;
    const ask = !!r.ask;
    if (r.detail !== this.detail || r.needs !== this.needs || ask !== this.ask) {
      const asked = ask !== this.ask;
      this.detail = r.detail;
      this.hinted = !!r.hinted;
      this.needs = r.needs;
      this.ask = ask;
      this.emit();
      if (asked) void this.reshow(); // the bubble says to click Done (or stops saying it)
    }
    // The check's hint on the card, once the learner stopped for a moment. While they work, a hint that no longer
    // fits (they fixed that line) goes; the next one waits for the next pause.
    const quiet = this.workedAt > 0 && performance.now() - this.workedAt >= HINT_QUIET_MS;
    // Just asked (Done): whatever the check says, said now. Otherwise only a hint, and only after a pause.
    const justAsked = performance.now() - this.askedAt < 1500;
    if (justAsked) this.askedFailed = true;
    const asked = justAsked || (this.askedFailed && this.cardHint?.startsWith(r.detail));
    // A check with no words for the learner ("xcode-select -p failed (exit 2)") says what the step needs instead.
    const plain = r.hinted ? r.detail : `Gaide doesn't see this yet: ${fillText(step.doneWhen, this.o.vars()).replace(/^./, (c) => c.toLowerCase())}`;
    // Going on anyway skips the step: say first which later step needs its lines.
    const later = neededLater(this.plan, step);
    const hint = asked
      ? `${plain.replace(/[.\s]+$/, "")}. ${later ? `${later} ` : ""}${GO_ON}`
      : quiet ? (r.hinted ? r.detail : undefined) : this.cardHint === r.detail ? this.cardHint : undefined;
    if (hint !== this.cardHint) {
      this.cardHint = hint;
      void this.reshow();
    }
    this.timer = setTimeout(() => void this.poll(epoch, attempt + 1, seq), pollInterval(step.check, attempt, r.ms, performance.now() - this.activeAt));
  }
}
