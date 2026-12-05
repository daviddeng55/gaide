// The teaching layer in the main process (PRD §5.5): explains each Claude Code change with the arrow on the file,
// keeps a Claude Code prompt ready for every step, runs the hint ladder, asks predict / explain-back questions,
// and notices when the learner seems stuck.
import { readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname } from "node:path";
import type { AiClient } from "../core/ai/client.ts";
import type { AxHelper } from "../core/ax.ts";
import type { GuideDb } from "../core/db.ts";
import { memoryFor, memoryText } from "../core/memory.ts";
import { addedCode, LiveCards, liveSentence, partsIn, type LiveCard } from "../core/observe/liveParts.ts";
import { lineSpot } from "../core/observe/lineSpot.ts";
import { afterReview, readReviewRecord, REVIEW_IDEAS, reviewLevel, reviewQuestion, reviewTurn, type Finding } from "../core/codeReview.ts";
import { diffPriority, type Changes } from "../core/observe/snapshot.ts";
import { METRICS_FILE, overfitting, overfitWords, readMetrics } from "../core/metrics.ts";
import { isStarter } from "../core/setup/starter.ts";
import { askTurnGuess, fairTurnGuess, GuessRest, taughtBefore, type TurnGuess } from "../core/turnGuess.ts";
import { CommandWatch, scrub, TerminalWatch, TERMINAL_APPS, type EndedCommand, type Seen } from "../core/observe/trouble.ts";
import { firstSentence, worthPredicting, type HintLevel } from "../core/prompts/teach.ts";
import {
  checkExplainBack,
  explainBackQuestion,
  explainChange,
  hint,
  knownTrouble,
  missedStep,
  plainExplanation,
  plainTrouble,
  predictQuestion,
  promptHelp,
  saveFirst,
  StuckDetector,
  troubleHelp,
  wantsPrompt,
  type Predict,
  type PromptHelp,
  type TroubleHelp,
} from "../core/teach.ts";
import { CODING_AIS, DEFAULT_CODING_AI } from "../shared/codingAi.ts";
import { pictureInCode } from "../shared/concepts.ts";
import { checklist, choiceFor, decideLevel, needsOf, passes, withGaps, withSettings, type Needs } from "../core/decide.ts";
import { settingWords } from "../core/observe/liveValues.ts";
import type { CardClaude, CardTutor, Dial, TeachView, TutorAction } from "../shared/ipc.ts";
import { isWritingStep, nextStepAfter, type Plan, type Step } from "../shared/plan.ts";
import { terminalLabel } from "./editorTerminal.ts";
import type { GuideService } from "./guide.ts";
import type { TurnChanges } from "./observer.ts";

const DIAL = "teach.dial";
const FOLLOW = "teach.follow";
/** When Gaide reads where Claude's line is, after asking VS Code to show it: once it has scrolled, then once more. */
const SPOT_READS_MS = [300, 700, 2500];
/** What the learner did with each problem the review finds (core/codeReview.ts ReviewRecord). */
const REVIEW = "teach.review";
/** The ideas whose picture the learner already opened or closed on the card: not offered again. */
const PICTURES = "teach.pictures";
/** Decide: how many requests the learner made on their own (Gaide's version not counted). */
const DECIDE = "teach.decide";

/** Gaide's helper in VS Code: the commands that ended in its terminal, and (follow along) a file to open there. */
export type EditorHelper = { poll(): EndedCommand[]; follow?(path: string, line?: number, words?: { from: number; to: number }): void };
const VSCODE = "com.microsoft.VSCode";
/** How often the terminal in front is read for a new error, while a step is on screen. */
const LOOK_MS = 1500;
/** In the bubble while the AI reads the error. */
const READING = "That gave an error. One moment: Gaide is reading it.";

/** While an answer streams in, Gaide's window is sent the text at most this often. */
const PUSH_MS = 50;

export class TeachService {
  private db: GuideDb;
  private ai: AiClient;
  private aiReady: () => boolean;
  private guide: GuideService;
  private send: (v: TeachView) => void;
  /** Two minutes without progress: soon enough to help before they give up, not so soon that it interrupts thinking. */
  private stuck = new StuckDetector({ slowMs: 2 * 60_000 });
  private state: Omit<TeachView, "dial" | "aiReady" | "follow"> = { explanation: null, live: null, walk: null, turnGuess: null, review: null, metrics: null, picture: null, decide: null, prompt: null, hint: null, predict: null, explainBack: null, stuck: null };
  /** The full predict question, including the answer (only shown after they pick). */
  private predictFull: Predict | null = null;
  private stepId: string | null = null;
  private pushTimer: NodeJS.Timeout | undefined;
  private tickTimer: NodeJS.Timeout;
  private thinking: (on: boolean) => void;
  private ax: () => AxHelper | null;
  private watch = new TerminalWatch();
  /** Commands that ended in VS Code's terminal, from Gaide's helper there (main/editorTerminal.ts). */
  private editor: EditorHelper | null;
  private commands = new CommandWatch();
  private lookTimer: NodeJS.Timeout | undefined;
  private looking = false;
  /** Each error (and each new step) takes a new number: an answer for an older one is dropped. */
  private troubleSeq = 0;
  /** While the coding AI writes: one card for each different ML part in its turn. */
  private live: LiveCards;
  /** The guess after the turn, with its answer (sent only once they pick). */
  private guessFull: TurnGuess | null = null;
  /** The turn's explanation, waiting until the guess is answered. */
  private afterGuess: (() => void) | null = null;
  /** Each turn takes a new number: a guess that comes back for an older turn is dropped. */
  private turnSeq = 0;
  /** metrics.jsonl as last read (its size and time): read again only when it changed. */
  private metricsSeen = "";
  /** When metrics.jsonl last changed: while training writes it, the chart takes the Claude block's place. */
  private metricsAt = 0;
  private metricsTimer: NodeJS.Timeout | undefined;
  /** The problem the review found this turn, while it is on the card (shown, or asked about in `turnGuess`). */
  private reviewing: Finding | null = null;
  /** "Not sure yet" twice in a row: the next 3 turns explain with no guess. */
  private guessRest = new GuessRest();

  constructor(o: {
    db: GuideDb;
    ai: AiClient;
    aiReady: () => boolean;
    guide: GuideService;
    send: (v: TeachView) => void;
    /** The AI started/finished a hint (the guide character thinks meanwhile). */
    thinking?: (on: boolean) => void;
    /** Reads the terminal in front, to notice an error there. Without it the guide only follows the steps' checks. */
    ax?: () => AxHelper | null;
    /** VS Code's terminal can't be read from outside: Gaide's helper in the editor reports each command that ended. */
    editor?: EditorHelper;
    /** How often the terminal is read (0 = never; a test calls look() itself). */
    lookMs?: number;
    /** How long each live card stays before the next (a test makes it short). */
    liveMs?: number;
    /** How long a live card must be up to count as read (tests). */
    readMs?: number;
    /** How often metrics.jsonl is read while training writes it (0 = never; a test calls readMetrics() itself). */
    metricsMs?: number;
  }) {
    this.thinking = o.thinking ?? (() => {});
    this.ax = o.ax ?? (() => null);
    this.editor = o.editor ?? null;
    const lookMs = o.lookMs ?? LOOK_MS;
    if ((o.ax || o.editor) && lookMs > 0) this.lookTimer = setInterval(() => void this.look(), lookMs);
    this.db = o.db;
    this.ai = o.ai;
    this.aiReady = o.aiReady;
    this.guide = o.guide;
    this.send = o.send;
    this.live = new LiveCards((c) => {
      // The card stays at the last part's line until this one's is read (no jump to the screen's edge in between).
      const was = this.state.live?.spot;
      this.state.live = { part: c.id, what: c.what, text: c.text, file: c.file, ...(c.line ? { line: c.line } : {}), ...(c.words ? { words: c.words.text } : {}), ...(was ? { spot: was } : {}), ...(this.state.live?.hidden ? { hidden: true } : {}) };
      this.push();
      // Follow along: the helper in VS Code opens the file beside the terminal, and the keyboard stays where it is.
      // It marks the line, and draws a blue box round the words the card names.
      this.followTo(c, "live");
    }, o.liveMs, { readMs: o.readMs });
    o.guide.setListener({
      stepShown: (_p, stepId) => void this.stepShown(stepId),
      milestoneDone: (_p, milestoneId) => void this.milestoneDone(milestoneId),
      checked: (detail) => this.checked(detail),
      activity: () => this.stuck.attempted(),
      turn: (c) => void this.turn(c),
      edit: (c) => this.edited(c),
      turnStart: () => {
        this.live.newTurn();
        // A new turn: the walk through the last one is over.
        this.state.walk = null;
        this.walkThen = null;
        this.decideSent();
        if (this.state.picture && !this.state.picture.open) this.state.picture = null; // an offer is for its own turn
      },
      reset: () => {
        this.endLive();
        this.guessRest.reset();
      },
    });
    this.tickTimer = setInterval(() => this.tick(), 30_000);
    const metricsMs = o.metricsMs ?? 1000;
    if (metricsMs > 0) this.metricsTimer = setInterval(() => this.readMetrics(), metricsMs);
  }

  /**
   * The live loss chart: metrics.jsonl in the project (one line per epoch, which Claude's request asks its training
   * loop to write), read when it changes. A file started again is a new run. Gone: no chart.
   */
  readMetrics() {
    const path = this.guide.projectFile(METRICS_FILE);
    let seen = "";
    try {
      const st = path ? statSync(path) : null;
      seen = st ? `${st.size}:${st.mtimeMs}` : "";
    } catch {
      /* no file */
    }
    if (seen === this.metricsSeen) return;
    this.metricsSeen = seen;
    this.metricsAt = Date.now();
    let points: ReturnType<typeof readMetrics> = [];
    try {
      points = seen && path ? readMetrics(readFileSync(path, "utf8")) : [];
    } catch {
      /* gone again */
    }
    const before = this.state.metrics;
    if (!points.length) {
      if (!before) return;
      this.state.metrics = null;
      return this.push();
    }
    const o = overfitting(points);
    this.state.metrics = { points, overfit: o ? { ...o, text: overfitWords(o) } : null };
    if (o && !before?.overfit) this.log("understanding", "overfitting alert", { kind: "overfit_alert", at: o.at, best: o.best });
    this.push();
  }

  stop() {
    this.live.stop();
    clearInterval(this.metricsTimer);
    clearInterval(this.tickTimer);
    clearInterval(this.lookTimer);
    for (const t of this.spotTimers) clearTimeout(t);
    this.spotTimers.clear();
  }

  dial(): Dial {
    const d = this.db.getState(DIAL);
    return d === "ship" || d === "line" ? d : "big";
  }

  setDial(d: Dial) {
    this.db.setState(DIAL, d);
    this.push();
  }

  follow(): boolean {
    return this.db.getState(FOLLOW) !== "off"; // on unless the learner turned it off: following Claude is the point of the card
  }

  setFollow(on: boolean) {
    this.db.setState(FOLLOW, on ? "on" : "off");
    this.push();
  }

  /** Show me: VS Code opens the file of the live card (at its line) or of the guess (at the guessed line). */
  async showMe(what: "live" | "guess" | "review") {
    if (what === "review") {
      const r = this.state.review;
      if (r) await this.guide.openFile(r.file, r.line);
      return;
    }
    if (what === "live") {
      const v = this.state.live;
      if (v) await this.guide.openFile(v.file, v.line);
      return;
    }
    const g = this.state.turnGuess;
    if (!g) return;
    if (!g.line.trim()) return void (await this.guide.openFile(g.file)); // "which line?": the line would give it away
    const path = this.guide.projectFile(g.file);
    let n: number | undefined;
    try {
      const i = path ? readFileSync(path, "utf8").split("\n").findIndex((l) => l.trim() === g.line.trim()) : -1;
      if (i >= 0 && !g.file.endsWith(".ipynb")) n = i + 1;
    } catch {
      /* the file is gone: VS Code says so */
    }
    await this.guide.openFile(g.file, n);
  }

  view(): TeachView {
    return { dial: this.dial(), aiReady: this.aiReady(), follow: this.follow(), ...this.state };
  }

  /**
   * Sends now, or at most every PUSH_MS while text streams in: the first piece of an answer goes out at once, later ones
   * wait for the rest of the PUSH_MS. The card's tutor block follows at once.
   */
  private push(now = true) {
    this.syncTutor();
    const left = PUSH_MS - (performance.now() - this.pushedAt);
    if (now || (!this.pushTimer && left <= 0)) {
      clearTimeout(this.pushTimer);
      this.pushTimer = undefined;
      this.pushedAt = performance.now();
      this.send(this.view());
    } else if (!this.pushTimer) {
      this.pushTimer = setTimeout(() => {
        this.pushTimer = undefined;
        this.pushedAt = performance.now();
        this.send(this.view());
      }, left);
    }
  }
  private pushedAt = -Infinity;

  // ---------- the tutor on the card ----------

  /** The hint, as the card's tutor block (the window shows it too). The stuck offer stays in the window only. */
  private tutorCard(): CardTutor | null {
    const h = this.state.hint;
    if (h?.error) return { state: "error", text: `Gaide couldn’t answer: ${h.error}` };
    if (h && !h.done) return { state: "thinking", text: h.text.trim() ? h.text : "Gaide is looking at your code and your screen" };
    if (h) return { state: "answer", text: h.text.trim(), more: h.level !== "show" };
    return null;
  }

  private syncTutor() {
    this.guide.setTutor(this.stepId, this.tutorCard(), this.aiReady() && !this.onWritingStep(), this.claudeCard());
  }

  /**
   * Claude's turn, as the card's Claude block: the same as the window shows (live card, then the guess, then the
   * explanation once they picked), so the learner sees it where they look, in VS Code.
   */
  private claudeCard(): CardClaude | null {
    const { live, turnGuess: g, explanation: x, review: r, picture: p, walk: w } = this.state;
    const offer = p && !p.open ? { picture: { label: p.label } } : {};
    const wp = w?.parts[w.at];
    if (w && wp) return { state: "walk", at: w.at + 1, of: w.parts.length, part: wp.what, ...(wp.words ? { words: wp.words } : {}), file: wp.file, ...(wp.line ? { line: wp.line } : {}), text: wp.text, ...(w.spot ? { spot: w.spot } : {}), ...(w.hidden ? { hidden: true } : {}) };
    if (p?.open && !r && !(g && g.picked === null)) return { state: "picture", id: p.id, label: p.label };
    const d = this.state.decide;
    if (d && !r && !g && !live && !(p?.open))
      return { state: "decide", level: d.level, choices: d.choices.map((c) => ({ name: c.name, options: c.options, picked: c.picked, why: c.why[c.picked]! })), checks: d.checks, ok: d.ok };
    if (r) return { state: "review", title: r.title, file: r.file, line: r.line, code: r.code, why: r.why, fix: r.fix };
    // Training now (metrics.jsonl changed in the last 2 minutes), or nothing else to show: the loss chart.
    const m = this.state.metrics;
    const chart = m && { state: "chart" as const, points: m.points, overfit: m.overfit && { best: m.overfit.best, text: m.overfit.text } };
    if (chart && !(g && g.picked === null) && (Date.now() - this.metricsAt < 120_000 || (!x && !live))) return chart;
    if (g && (g.picked === null || !x)) return { state: "guess", file: g.file, line: g.line, question: g.question, options: g.options, picked: g.picked, ...(g.answer !== undefined ? { answer: g.answer } : {}), ...(g.why ? { why: g.why } : {}), ...(g.label ? { label: g.label } : {}) };
    if (x) {
      const ai = CODING_AIS[this.planAndStep()?.plan.codingAi ?? DEFAULT_CODING_AI].name;
      return { state: "explained", ai, files: x.files, text: x.text, done: x.done, ...(x.error ? { error: x.error } : {}), ...offer };
    }
    if (live) return { state: "live", text: live.text, file: live.file, ...(live.line ? { line: live.line } : {}), ...(live.words ? { words: live.words, part: live.what } : {}), follow: this.follow(), ...(live.spot ? { spot: live.spot } : {}), ...(live.hidden ? { hidden: true } : {}), ...offer };
    return null;
  }

  /** On "Wait while Gaide writes this part" there is nothing to be stuck on: no stuck offer, no AI help (it would only
   * use a call of a free key's few a day). */
  private onWritingStep(): boolean {
    const step = this.planAndStep()?.step;
    return !!step && isWritingStep(step);
  }

  /** A button in the card's tutor block: look now, one level deeper, or close it. */
  tutorAction(action: TutorAction) {
    // The Claude block's buttons (no AI call): the same as the window's.
    if (action === "showme") return void this.showMe(this.state.review ? "review" : this.state.turnGuess && this.state.turnGuess.picked === null ? "guess" : "live");
    if (action === "follow") return this.setFollow(!this.follow());
    if (action === "turn-unsure") return this.turnGuess("not sure");
    if (action.startsWith("turn-")) return this.turnGuess(Number(action.slice(5)));
    if (action === "claude-close") return this.dismiss("explanation");
    if (action === "review-ok") return this.reviewOk();
    if (action === "walk-next") return this.walkStep(1);
    if (action === "walk-back") return this.walkStep(-1);
    if (action === "decide-gaide") return this.decideGaide();
    const pick = /^pick-(\d)-(\d)$/.exec(action);
    if (pick) return this.decidePick(Number(pick[1]), Number(pick[2]));
    if (action === "picture") return this.picture(true);
    if (action === "picture-close" || action === "picture-try") return this.picture(false);
    if (action === "close") {
      this.state.hint = null;
      this.state.stuck = null;
      return this.push();
    }
    if (!this.aiReady()) return;
    const h = this.state.hint;
    if (h && !h.done) return; // still answering
    // First the cause and the idea behind it; "more" gives the fix itself.
    const level: HintLevel = action === "more" && h ? (h.level === "nudge" ? "hint" : "show") : "hint";
    this.state.stuck = null;
    void this.askHint(level);
  }

  private planAndStep(): { plan: Plan; step: Step | null } | null {
    const plan = this.guide.activePlan();
    if (!plan) return null;
    const step = plan.milestones.flatMap((m) => m.steps).find((s) => s.id === this.stepId) ?? null;
    return { plan, step };
  }

  private log(kind: "hint_shown" | "explanation_given" | "understanding" | "error_seen" | "stuck", text: string, data: Record<string, unknown>) {
    const ps = this.planAndStep();
    this.db.logEvent({ projectId: ps?.plan.id ?? null, stepId: this.stepId, kind, text, data });
  }

  // ---------- a new step ----------

  private async stepShown(stepId: string | null) {
    this.stepId = stepId;
    this.stuck.step(stepId);
    this.watch.step();
    this.commands.step();
    this.troubleSeq++;
    this.guide.setTrouble(null, null);
    this.state.hint = null;
    this.state.stuck = null;
    this.state.predict = null;
    this.predictFull = null;
    this.state.prompt = null;
    this.startDecide();
    const ps = this.planAndStep();
    if (!ps?.step) return this.push();
    const step = ps.step;
    const isBuild = ps.plan.milestones.find((m) => m.steps.some((s) => s.id === step.id))?.kind === "build";
    // The Claude Code prompt: cached (often written while the step before was on), or written now.
    const forClaude = wantsPrompt(ps.plan, step);
    const cached = this.db.getCached<PromptHelp>("prompt", step.id);
    if (forClaude) this.state.prompt = { stepId: step.id, loading: false };
    if (cached && forClaude) {
      this.state.prompt = { stepId: step.id, ...cached, loading: false };
      this.guide.setStepPrompt(step.id, cached.prompt); // the guide's bubble offers it to copy
    } else if (forClaude && this.aiReady()) void this.writePrompt();
    // The next step's prompt is written now, so its Copy button is there the moment that step comes up.
    const next = nextStepAfter(ps.plan, step.id);
    if (next && wantsPrompt(ps.plan, next) && !this.db.getCached("prompt", next.id) && this.aiReady()) void this.promptFor(ps.plan, next).catch(() => {});
    // Predict before you run (not when they just want to ship).
    // Not in the starter: its questions are pre-written (predict.ts: the guess on the card), and it makes no AI calls but
    // the ones the learner asks for (PRD §10). An AI plan's step named like a starter step still gets its own question.
    if (isBuild && this.dial() !== "ship" && worthPredicting(step) && !isStarter(ps.plan) && this.aiReady())
      void this.preparePredict(ps.plan, step);
    this.push();
  }

  /** Prompts on their way, by step id: a step that comes up while its prompt is being written waits for that one. */
  private writing = new Map<string, Promise<PromptHelp>>();

  /** Writes a step's Claude Code prompt (once at a time per step), saves it, and hands it to the guide's bubble. */
  private promptFor(plan: Plan, step: Step): Promise<PromptHelp> {
    let p = this.writing.get(step.id);
    if (!p) {
      p = promptHelp(this.ai, plan, step)
        .then((r) => {
          this.db.setCached("prompt", step.id, r);
          this.guide.setStepPrompt(step.id, r.prompt);
          return r;
        })
        .finally(() => this.writing.delete(step.id));
      this.writing.set(step.id, p);
    }
    return p;
  }

  async writePrompt() {
    const ps = this.planAndStep();
    if (!ps?.step || this.state.prompt?.loading) return;
    const stepId = ps.step.id;
    this.state.prompt = { stepId, loading: true };
    this.push();
    try {
      const r = await this.promptFor(ps.plan, ps.step);
      if (this.stepId === stepId) this.state.prompt = { stepId, ...r, loading: false };
    } catch (e) {
      if (this.stepId === stepId) this.state.prompt = { stepId, loading: false, error: (e as Error).message };
    }
    this.push();
  }

  private async preparePredict(plan: Plan, step: Step) {
    if (this.db.getCached("predicted", step.id)) return; // already answered once
    try {
      const q = this.db.getCached<Predict>("predict", step.id) ?? (await predictQuestion(this.ai, plan, step));
      this.db.setCached("predict", step.id, q);
      if (this.stepId !== step.id) return;
      this.predictFull = q;
      this.state.predict = { stepId: step.id, question: q.question, options: q.options, picked: null };
      this.push();
    } catch {
      /* a missing question is fine */
    }
  }

  predict(option: number) {
    const p = this.state.predict;
    const q = this.predictFull;
    if (!p || !q || p.picked !== null || !Number.isInteger(option) || option < 0 || option >= q.options.length) return;
    this.state.predict = { ...p, picked: option, answer: q.answer, why: q.why };
    this.db.setCached("predicted", p.stepId, { option });
    this.log("understanding", q.question, { kind: "predict", correct: option === q.answer, picked: q.options[option] });
    this.push();
  }

  // ---------- Claude Code changed files: explain it, arrow on the file ----------

  /** One of the coding AI's edits: plain code names the ML part it wrote (no AI call, so no cost per edit). */
  private edited(c: Changes) {
    this.stuck.attempted();
    this.live.add(partsIn(c.diff));
    // An idea with a tested picture in the lines Claude added (a ReLU, a Conv2d, a split): the card offers it once.
    if (this.state.picture) return;
    const code = addedCode(c.diff).map((l) => l.code.replace(/(["'])(?:\\.|(?!\1).)*\1/g, '""').replace(/#.*$/, ""));
    const idea = pictureInCode(code);
    if (!idea || this.picturesSeen().includes(idea.id)) return;
    this.state.picture = { id: idea.id, label: idea.label, open: false };
    this.push();
  }

  private picturesSeen(): string[] {
    try {
      const v = JSON.parse(this.db.getState(PICTURES) ?? "[]");
      return Array.isArray(v) ? v : [];
    } catch {
      return [];
    }
  }

  /** "See it" on the card: the picture opens (the card grows wider); Got It closes it, and it isn't offered again. */
  private picture(open: boolean) {
    const p = this.state.picture;
    if (!p) return;
    if (open) {
      this.state.picture = { ...p, open: true };
      this.log("understanding", p.label, { kind: "card_picture", idea: p.id });
    } else {
      this.db.setState(PICTURES, JSON.stringify([...new Set([...this.picturesSeen(), p.id])]));
      this.state.picture = null;
    }
    this.push();
  }

  /** No more live cards: the ones in line are dropped. The parts shown stay known (the guess after the turn needs them). */
  private endLive() {
    this.live.stop();
    if (!this.state.live && !this.state.walk) return;
    this.state.live = null;
    this.state.walk = null;
    this.walkThen = null;
    this.push();
  }

  private async turn(c: TurnChanges) {
    this.stuck.attempted();
    const seq = ++this.turnSeq;
    // The turn is over: its explanation takes the live card's place.
    this.live.stop();
    this.state.live = null;
    const seen = this.live.shown();
    this.state.turnGuess = null;
    this.state.review = null;
    this.reviewing = null;
    this.guessFull = null;
    this.afterGuess = null;
    const ps = this.planAndStep();
    if (!ps) return this.push();
    // First Claude's parts, one at a time at the learner's speed (Claude often writes a whole file in seconds, too
    // fast to follow live). Then the review and the guess, as before; every part was read, so any can be guessed on.
    const parts: LiveCard[] = partsIn(c.diff).map((x) => ({ ...x.part, file: x.file, ...(x.line ? { line: x.line } : {}), ...(x.words ? { words: x.words } : {}), text: liveSentence(x.part, x.value, x.code) }));
    const after = (read: LiveCard[]) => {
      if (seq !== this.turnSeq) return;
      // A problem in a line Claude added comes first (plain code, no AI): then the turn's explanation, with no guess.
      if (this.startReview(c, () => void this.turnRest(c, ps, [], seq))) return this.push();
      void this.turnRest(c, ps, read, seq);
    };
    if (parts.length) {
      this.walkThen = () => after(parts);
      this.state.walk = { at: 0, parts: parts.map((x) => ({ part: x.id, what: x.what, text: x.text, file: x.file, ...(x.line ? { line: x.line } : {}), ...(x.words ? { words: x.words.text } : {}) })) };
      this.walkShow(parts);
      return this.push();
    }
    after(seen);
  }

  /** The parts of the walk, with their columns (the view keeps only the words). */
  private walkParts: LiveCard[] = [];
  private walkThen: (() => void) | null = null;

  /** The part on screen in the walk: VS Code boxes its words (with Follow Along). */
  private walkShow(parts?: LiveCard[]) {
    if (parts) this.walkParts = parts;
    const w = this.state.walk;
    const c = w && this.walkParts[w.at];
    if (!c) return;
    this.followTo(c, "walk");
  }

  /**
   * Follow along: the helper in VS Code opens Claude's file beside the terminal (the keyboard stays where it is),
   * marks the line and boxes the words the card names. Then Gaide reads where that line is on screen, so the card can
   * stand right under it: once VS Code has scrolled there, and again a little later (Claude may add lines above it).
   */
  private followTo(c: LiveCard, kind: "live" | "walk") {
    const path = this.follow() ? this.guide.projectFile(c.file) : undefined;
    if (!path) return;
    this.editor?.follow?.(path, c.line, c.words && { from: c.words.from, to: c.words.to });
    if (!c.line) return;
    const ax = this.ax();
    if (!ax) return;
    const mine = () => (kind === "live" ? this.state.live : this.state.walk && this.walkParts[this.state.walk.at] === c ? this.state.walk : null);
    const start = mine();
    for (const [i, ms] of SPOT_READS_MS.entries()) {
      const timer = setTimeout(() => {
        this.spotTimers.delete(timer);
        const now = mine();
        if (!now || now !== start || (kind === "live" && this.state.live?.part !== c.id)) return;
        void lineSpot(ax, path)
          .catch(() => null)
          .then((spot) => {
          if (mine() !== now) return;
          // Not on screen after the last look: VS Code shows something else there (a terminal pulled up over the
          // code). The card says so, instead of explaining a line the learner can't see (tester, 2026-12-04).
          const hidden = !spot && i === SPOT_READS_MS.length - 1;
          if (JSON.stringify(spot ?? undefined) === JSON.stringify(now.spot) && hidden === !!now.hidden) return;
          if (spot) now.spot = spot;
          else delete now.spot;
          if (hidden) now.hidden = true;
          else if (spot) delete now.hidden;
          this.push();
        });
      }, ms);
      this.spotTimers.add(timer);
    }
  }
  private spotTimers = new Set<ReturnType<typeof setTimeout>>();

  /** Next or Back in the walk. Past the last part: the walk is over, on to the review and the guess. */
  private walkStep(by: 1 | -1) {
    const w = this.state.walk;
    if (!w) return;
    const at = w.at + by;
    if (at < 0) return;
    if (at >= w.parts.length) {
      this.state.walk = null;
      const then = this.walkThen;
      this.walkThen = null;
      then?.();
      return this.push();
    }
    w.at = at;
    // The card stays where it is (no jump to the screen's edge) until the next part's line is read: then it moves there.
    this.walkShow();
    this.push();
  }

  /**
   * The review of the lines Claude added this turn: the first problem found, at the learner's level for it (shown,
   * a guided question, or "which line?"). `then` follows once they're done with it. False: no problem found.
   */
  private startReview(c: TurnChanges, then: () => void): boolean {
    const added = new Map<string, Map<number, string>>();
    for (const l of addedCode(c.diff)) if (l.n) added.set(l.file, (added.get(l.file) ?? new Map()).set(l.n, l.code));
    const files: { file: string; text: string; added: Set<number> }[] = [];
    for (const [file, lines] of added) {
      const path = this.guide.projectFile(file);
      try {
        if (path && file.endsWith(".py")) files.push({ file, text: readFileSync(path, "utf8"), added: new Set(lines.keys()) });
      } catch {
        /* the file is gone again */
      }
    }
    const found = reviewTurn(files);
    const f = found[0];
    if (!f) return false;
    const idea = REVIEW_IDEAS[f.kind];
    let level = reviewLevel(readReviewRecord(this.db.getState(REVIEW)), f.kind);
    const bad = new Set(found.filter((x) => x.file === f.file).map((x) => x.n));
    const others = [...(added.get(f.file) ?? [])].filter(([n]) => !bad.has(n)).map(([n, code]) => ({ n, code }));
    const q = level === "show" ? null : reviewQuestion(f, level, others);
    if (!q) level = "show";
    this.reviewing = f;
    this.afterGuess = then;
    if (q) {
      this.guessFull = { part: "review", file: f.file, line: q.line, question: q.question, options: q.options, answer: q.answer, why: q.why };
      this.state.turnGuess = { part: "review", file: f.file, line: q.line, question: q.question, options: q.options, picked: null, label: "Check Claude’s Code" };
    } else {
      this.state.review = { kind: f.kind, title: idea.title, file: f.file, line: f.n, code: f.code, why: idea.why, fix: idea.fix };
    }
    // Follow along: VS Code marks the line, except when the question is which line it is.
    const path = this.follow() && level !== "spot" ? this.guide.projectFile(f.file) : undefined;
    if (path) this.editor?.follow?.(path, f.n);
    return true;
  }

  // ---------- Decide: the learner makes the request (step 5) ----------

  private needs: Needs | null = null;

  private decideCount(): number {
    const n = Number(this.db.getState(DECIDE) ?? 0);
    return Number.isFinite(n) ? n : 0;
  }

  /** A step where Claude Code writes a piece: the learner's request starts at their level, with its checklist. */
  private startDecide() {
    const ps = this.planAndStep();
    const step = ps?.step;
    const needs = step?.owner === "codingAi" ? needsOf(step) : null;
    this.needs = needs;
    if (!step || !needs) {
      this.state.decide = null;
      return;
    }
    // "Just ship it": always from choices, Gaide's picks already in.
    const level = this.dial() === "ship" ? "choices" : decideLevel(this.decideCount());
    const choices = needs.settings
      .map((x) => {
        const w = settingWords(x.name);
        const c = w && choiceFor(x, w);
        return c && { name: c.name, options: c.options, why: c.why, picked: c.plan };
      })
      .filter((c): c is NonNullable<typeof c> => !!c)
      .slice(0, 3);
    const request = step.copyText ?? "";
    const text = level === "choices" ? request : level === "gaps" ? withGaps(request, needs) : "";
    this.state.decide = { stepId: step.id, level, choices, text, checks: [], ok: false, gaide: false };
    this.decideChanged();
  }

  /** The checklist again, and the card's Copy: the request once it passes, nothing until then. */
  private decideChanged() {
    const d = this.state.decide;
    if (!d || !this.needs) return;
    d.checks = checklist(this.needs, d.text);
    d.ok = passes(this.needs, d.text);
    this.guide.setRequest(d.stepId, d.ok ? d.text : null);
    this.push();
  }

  decidePick(row: number, option: number) {
    const d = this.state.decide;
    const c = d?.choices[row];
    if (!d || !c || !Number.isInteger(option) || option < 0 || option >= c.options.length) return;
    c.picked = option;
    if (d.level === "choices") d.text = withSettings(this.planAndStep()?.step?.copyText ?? d.text, d.choices.map((x) => ({ name: x.name, value: x.options[x.picked]! })));
    this.decideChanged();
  }

  decideText(text: string) {
    const d = this.state.decide;
    if (!d || d.level === "choices") return;
    d.text = text;
    this.decideChanged();
  }

  /** "Show Gaide's version": the way out. Its request is Gaide's, so it doesn't count toward the next level. */
  decideGaide() {
    const d = this.state.decide;
    if (!d) return;
    d.text = this.planAndStep()?.step?.copyText ?? d.text;
    d.gaide = true;
    this.decideChanged();
  }

  /** Claude Code started a turn: the request was sent. One made by the learner counts toward the next level. */
  private decideSent() {
    const d = this.state.decide;
    if (!d || d.stepId !== this.stepId) return;
    const own = d.ok && !d.gaide;
    if (own) this.db.setState(DECIDE, String(this.decideCount() + 1));
    this.log("understanding", "request made", { kind: "decide", level: d.level, own, picks: d.choices.map((c) => `${c.name}=${c.options[c.picked]}`) });
    this.state.decide = null;
  }

  /** "Got It" on a problem the review showed: counted as seen, then the turn's explanation. */
  reviewOk() {
    const r = this.state.review;
    const f = this.reviewing;
    if (!r || !f) return;
    this.db.setState(REVIEW, JSON.stringify(afterReview(readReviewRecord(this.db.getState(REVIEW)), f.kind, false)));
    this.log("understanding", r.title, { kind: "code_review", level: "show", problem: f.kind, file: f.file, line: f.n });
    this.state.review = null;
    this.reviewing = null;
    const next = this.afterGuess;
    this.afterGuess = null;
    this.push();
    next?.();
  }

  /** The rest of a turn: the explanation (after a guess on one key line, when `seen` has live cards they read). */
  private async turnRest(c: TurnChanges, ps: { plan: Plan; step: Step | null }, seen: LiveCard[], seq: number) {
    if (seq !== this.turnSeq) return; // a newer turn
    const files = c.files.map((f) => ({ path: f.path, added: f.added, removed: f.removed }));
    const plain = plainExplanation(c.files);
    if (plain) {
      this.state.explanation = { at: c.at, files, text: plain, done: true };
      this.log("explanation_given", plain, { files: files.map((f) => f.path), plain: true });
      return this.push();
    }
    if (!this.aiReady()) {
      // Still show what changed; the explanation needs the AI.
      this.state.explanation = { at: c.at, files, text: "", done: true, error: "Connect the AI in Settings to have changes like this explained." };
      return this.push();
    }
    const explanation = { at: c.at, files, text: "", done: false };
    this.state.explanation = explanation;
    this.push();
    // They saw live cards in this turn: first a guess on one key line (the explanation would give it away).
    if (seen.length && this.dial() !== "ship" && this.guessRest.ask()) {
      const g = await askTurnGuess(this.ai, { plan: ps.plan, step: ps.step, cards: seen, diff: c.diff, truncated: c.truncated })
        .then((raw) => fairTurnGuess(raw, seen, c.diff, taughtBefore(ps.step)))
        .catch(() => null); // no guess is fine: the explanation comes now
      if (seq !== this.turnSeq || this.state.explanation !== explanation) return; // a newer turn, or dismissed
      if (g) {
        this.guessFull = g;
        this.state.turnGuess = { part: g.part, file: g.file, line: g.line, question: g.question, options: g.options, picked: null };
        this.afterGuess = () => void this.explainTurn(c, ps, explanation);
        return this.push();
      }
    }
    await this.explainTurn(c, ps, explanation);
  }

  /** They answered the turn's guess (or said "Not sure yet"): the answer, then the turn's explanation. */
  turnGuess(option: number | "not sure") {
    const v = this.state.turnGuess;
    const g = this.guessFull;
    if (!v || !g || v.picked !== null) return;
    if (option !== "not sure" && (!Number.isInteger(option) || option < 0 || option >= g.options.length)) return;
    this.state.turnGuess = { ...v, picked: option, answer: g.answer, why: g.why };
    const f = this.reviewing;
    if (f) {
      // A review question: its answer moves the learner on to the next level for this problem.
      this.reviewing = null;
      this.db.setState(REVIEW, JSON.stringify(afterReview(readReviewRecord(this.db.getState(REVIEW)), f.kind, option === g.answer)));
      this.log("understanding", g.question, { kind: "code_review", level: g.line ? "guided" : "spot", problem: f.kind, notSure: option === "not sure", correct: option === g.answer });
      const next = this.afterGuess;
      this.afterGuess = null;
      this.push();
      return next?.();
    }
    this.guessRest.picked(option === "not sure");
    this.log("understanding", g.question, {
      kind: "turn_guess",
      part: g.part,
      notSure: option === "not sure",
      correct: option === g.answer,
      picked: option === "not sure" ? null : g.options[option],
    });
    const next = this.afterGuess;
    this.afterGuess = null;
    this.push();
    next?.();
  }

  private async explainTurn(c: TurnChanges, ps: { plan: Plan; step: Step | null }, explanation: NonNullable<TeachView["explanation"]>) {
    let pointed = false;
    // The arrow goes to the learner's code that changed most (never a lockfile or an icon).
    const main = [...c.files].sort((a, b) => diffPriority(a.path) - diffPriority(b.path) || b.added + b.removed - (a.added + a.removed))[0];
    const files = explanation.files;
    try {
      await explainChange(this.ai, {
        plan: ps.plan,
        step: ps.step,
        files: c.files,
        diff: c.diff,
        truncated: c.truncated,
        dial: this.dial(),
        memory: memoryText(memoryFor(this.db, ps.plan.id)),
        onText: (piece) => {
          if (this.state.explanation !== explanation) return false; // a newer change replaced this one
          explanation.text += piece;
          const first = !pointed && firstSentence(explanation.text);
          if (first) {
            pointed = true;
            void this.pointAtFile(main?.path, first);
          }
          this.push(false);
        },
      });
      explanation.done = true;
      if (!pointed && explanation.text) void this.pointAtFile(main?.path, firstSentence(explanation.text + ".") ?? explanation.text.slice(0, 120));
      this.log("explanation_given", explanation.text, { files: files.map((f) => f.path) });
    } catch (e) {
      Object.assign(explanation, { done: true, error: (e as Error).message });
    }
    this.push();
  }

  /** Arrow on the file in VS Code's file list (or the closest folder that's showing), with the first sentence. */
  private async pointAtFile(path: string | undefined, text: string) {
    let tip: { x: number; y: number } | null = null;
    if (path) {
      const names = [basename(path)];
      for (let d = dirname(path); d !== "." && d !== "/"; d = dirname(d)) names.push(basename(d));
      for (const name of names) {
        const found = await this.guide.locate({ bundleId: VSCODE, query: { role: "AXRow", subrole: "AXOutlineRow", text: name, match: "exact" } });
        if ("tip" in found) {
          tip = found.tip;
          break;
        }
      }
    }
    await this.guide.lendArrow(tip, text, 7000);
  }

  // ---------- the hint ladder ----------

  async askHint(level: HintLevel, question?: string, auto?: { sameError: string }) {
    const ps = this.planAndStep();
    if (!ps?.step || !this.aiReady() || isWritingStep(ps.step)) return;
    const current: NonNullable<TeachView["hint"]> = { level, question: question?.trim() || undefined, text: "", done: false, auto: !!auto };
    this.state.hint = current;
    this.push();
    this.thinking(true);
    try {
      // What the tutor looks at: their files for this step, and the window in front (often the terminal's error).
      const { unsaved, ...looks } = await this.guide.tutorLooks(ps.step);
      if (this.state.hint !== current) return;
      // Lines typed but not saved: the AI would see an empty or old file. Plain code says to save first.
      // A step skipped earlier left out the lines this one needs: say which (plain code knows; an AI would guess).
      const missed = unsaved.length ? null : missedStep(ps.plan, ps.step, looks.code);
      if (unsaved.length || missed) {
        current.text = missed ?? saveFirst(unsaved);
        current.done = true;
        this.log("hint_shown", current.text, { level, question: current.question ?? null, auto: !!auto, plain: missed ? "missed-step" : "unsaved" });
        this.push();
        return;
      }
      await hint(this.ai, {
        ...looks,
        plan: ps.plan,
        step: ps.step,
        level,
        dial: this.dial(),
        waiting: this.guide.view().run?.current?.detail ?? "",
        minutesOnStep: this.stuck.minutesOnStep(),
        lastChangeFiles: this.state.explanation?.files.map((f) => f.path) ?? [],
        question: current.question,
        sameErrorTwice: auto?.sameError,
        memory: memoryText(memoryFor(this.db, ps.plan.id)),
        onText: (piece) => {
          if (this.state.hint !== current) return false;
          current.text += piece;
          this.push(false);
        },
      });
      current.done = true;
      this.log("hint_shown", current.text, { level, question: current.question ?? null, auto: !!auto });
    } catch (e) {
      Object.assign(current, { done: true, error: (e as Error).message });
    } finally {
      this.thinking(false);
    }
    this.push();
  }

  // ---------- stuck ----------

  private checked(detail: string) {
    const r = this.stuck.checked(detail);
    if (r?.kind !== "same-error" || this.onWritingStep()) return;
    // PRD: "the same error twice triggers an explanation first".
    this.state.stuck = `The same problem came back: ${detail}`;
    this.log("error_seen", detail, { twice: true });
    // With an AI, the card itself shows the explanation (its tutor block): nothing else to say first.
    if (!this.aiReady()) return void this.guide.lendArrow(null, "Same problem twice: Gaide's window shows what its check sees", 5000);
    void this.askHint("hint", undefined, { sameError: detail });
  }

  // ---------- an error in the terminal: the step stays, the bubble says what to do about the error first ----------

  /**
   * One look, only while a step is on screen. VS Code's terminal: the commands that ended there since the last look
   * (the helper gives each one's exit code, so a failed command is known for sure). Terminal and the like: the text
   * of the one in front, where plain code finds a new error line (core/observe/trouble.ts). The AI is asked only
   * after plain code found an error.
   */
  async look() {
    if (this.looking || !this.guide.guiding()) return;
    this.looking = true;
    try {
      for (const c of this.editor?.poll() ?? []) {
        const seen = this.commands.ended(c);
        const label = terminalLabel(c.app);
        if (seen?.kind === "moved-on") this.endTrouble();
        else if (seen) await this.trouble(seen, label, `in ${label}`);
      }
      const ax = this.ax();
      const s = ax ? await ax.focused({ textFrom: TERMINAL_APPS, maxChars: 6000 }).catch(() => null) : null;
      if (!s?.text || !TERMINAL_APPS.includes(s.bundleId)) return;
      const seen = this.watch.look(s.bundleId, s.text);
      if (seen?.kind === "moved-on") this.endTrouble();
      else if (seen) await this.trouble(seen, s.app, this.planAndStep()?.step && this.guide.pointsAtTerminal(this.planAndStep()!.step!) ? "here" : `in ${s.app}`);
    } finally {
      this.looking = false;
    }
  }

  /** The bubble goes back to the step's own words. */
  private endTrouble() {
    this.troubleSeq++;
    this.watch.drop();
    this.commands.drop();
    this.guide.setTrouble(null, null);
  }

  /** `app`: where the error is ("Terminal", "VS Code's terminal"). `place`: where a fix is pasted ("here", "in VS Code's terminal"). */
  private async trouble(seen: Extract<Seen, { kind: "error" }>, app: string, place: string) {
    const ps = this.planAndStep();
    if (!ps?.step) return;
    const { plan, step } = ps;
    const seq = ++this.troubleSeq;
    // Plain code first: no keys, tokens or passwords, and no account name, in what is kept or sent.
    const error = { ...seen, line: scrub(seen.line, homedir()), excerpt: scrub(seen.excerpt, homedir()) };
    this.log("error_seen", error.line, { app, times: error.times, from: "terminal" });
    let help: TroubleHelp | null = knownTrouble(error);
    const plain = !!help || !this.aiReady();
    if (!help && !this.aiReady()) help = plainTrouble(error);
    if (!help) {
      this.guide.setTrouble(step.id, { say: READING });
      this.thinking(true);
      try {
        help = await troubleHelp(this.ai, {
          plan,
          step,
          app,
          stepCommand: this.guide.view().run?.current?.copyText,
          error,
          memory: memoryText(memoryFor(this.db, plan.id)),
        });
      } catch {
        help = plainTrouble(error); // the AI is slow or down: the error is still named
      } finally {
        this.thinking(false);
      }
      if (seq !== this.troubleSeq || this.stepId !== step.id) return; // a newer error, or the step is done
      if (!help) return this.endTrouble(); // not an error after all (a warning)
    }
    const say = help.command ? `${help.say.replace(/[.\s]+$/, "")}. Paste this ${place} and press Return.` : help.say;
    this.guide.setTrouble(step.id, { say, copy: help.command });
    this.state.stuck = `Gaide saw an error in ${app}: ${error.line.slice(0, 160)}`;
    this.state.hint = { level: "show", text: help.command ? `${help.say}\n\n${help.command}` : help.say, done: true, auto: true };
    this.log("hint_shown", say, { level: "show", auto: true, from: "terminal", plain, command: help.command ?? null });
    this.push();
    // PRD: "the same error twice triggers an explanation first": the window explains it while the bubble gives the next thing to try.
    if (error.times === 2 && this.aiReady()) void this.askHint("hint", undefined, { sameError: error.line });
  }

  private tick() {
    const r = this.stuck.tick();
    if (r?.kind !== "slow" || !this.stepId || this.onWritingStep()) return;
    // Without an AI the nudge buttons are off (the starter needs none): point to what's there, the step in full and
    // what Gaide's check sees.
    const ai = this.aiReady();
    this.state.stuck = ai
      ? `Stuck for ${r.minutes} minutes? Gaide can look at your code and your screen and tell you what it sees.`
      : `No progress for ${r.minutes} minutes. Read the step again in full, and what "Gaide checked" says under it.`;
    this.log("stuck", "", { minutes: r.minutes });
    // With an AI, the offer is on the card (its tutor block), where they're looking.
    if (!ai) void this.guide.lendArrow(null, "Stuck? Gaide's window has the step in full, and what its check sees", 6000);
    this.push();
  }

  // ---------- explain it back ----------

  private async milestoneDone(milestoneId: string) {
    const plan = this.guide.activePlan();
    const m = plan?.milestones.find((x) => x.id === milestoneId);
    // Not in the starter: it makes no AI calls but the ones the learner asks for (PRD §10).
    if (!plan || !m || m.kind !== "build" || this.dial() === "ship" || isStarter(plan) || !this.aiReady()) return;
    this.state.explainBack = { milestoneId, milestone: m.title, loading: true };
    this.push();
    try {
      const question = this.db.getCached<string>("explain-back", m.id) ?? (await explainBackQuestion(this.ai, plan, m));
      this.db.setCached("explain-back", m.id, question);
      this.state.explainBack = { milestoneId, milestone: m.title, question, loading: false };
      void this.guide.lendArrow(null, `${m.title} is done! One quick question in Gaide`, 5000);
    } catch (e) {
      this.state.explainBack = { milestoneId, milestone: m.title, loading: false, error: (e as Error).message };
    }
    this.push();
  }

  async explainBack(answer: string) {
    const eb = this.state.explainBack;
    const plan = this.guide.activePlan();
    if (!eb?.question || !plan || !answer.trim()) return;
    this.state.explainBack = { ...eb, answer, loading: true };
    this.push();
    try {
      const v = await checkExplainBack(this.ai, plan, eb.question, answer);
      this.state.explainBack = { ...eb, answer, loading: false, ...v };
      this.log("understanding", eb.question, { kind: "explain_back", verdict: v.verdict, milestoneId: eb.milestoneId });
    } catch (e) {
      this.state.explainBack = { ...eb, answer, loading: false, error: (e as Error).message };
    }
    this.push();
  }

  dismiss(what: "explanation" | "hint" | "explainBack" | "stuck") {
    if (what === "hint" || what === "stuck") this.endTrouble(); // closing the help also gives the bubble its step back
    if (what === "explanation") this.state.turnGuess = null; // the turn's guess goes with it
    this.state[what] = null;
    this.push();
  }
}
