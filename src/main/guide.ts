// Connects the step runner (core) to the real world: the overlay draws, the accessibility helper finds
// targets, the database keeps progress, and the project page shows the current step.
import { isTutorStack } from "../core/planner.ts";
import { screen, shell } from "electron";
import { changeOf, lineOf, missedLine, whatChanges } from "../core/changeLine.ts";
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import type { AxHelper } from "../core/ax.ts";
import { runCheck, type CodingAiOpen } from "../core/checks/run.ts";
import { ScreenReader } from "../core/checks/screen.ts";
import { knownDirs, mergePaths, pathFilesStamp, userPath } from "../core/checks/shellPath.ts";
import type { GuideDb } from "../core/db.ts";
import { AiLookout, aiRunsElsewhere, aiWhere, appLabel } from "../core/observe/aiOpen.ts";
import { CODING_AIS, DEFAULT_CODING_AI, plansCodingAi } from "../shared/codingAi.ts";
import { AxLocator } from "../core/locator.ts";
import { DOUBLE_CLICK_MS, StepRunner, type First, type Pointer, type StepHelp } from "../core/runner.ts";
import { after, coachFor, doable, levelOf, lowerFirst, readSkills, skillOf, type Coaching, type Doable, type SkillBook } from "../core/coach.ts";
import { accuracyIn, judge, predictionFor, type Prediction } from "../core/predict.ts";
import { guessFrom, ownNumbers, TutorStepSchema } from "../core/tutorPlan.ts";
import { SetupAgent } from "../core/setupAgent.ts";
import { explainRun, fileRun, lossStory, readMetrics, RunDoctor, tryRun } from "../core/runs.ts";
import { newScores, readScores, scoresIn, scoresKey, seenKey } from "../core/scores.ts";
import { isStarter, nextAhead, PLANT_BUG } from "../core/setup/starter.ts";
import { checkedExpect } from "../core/courses/index.ts";
import { afterAnswer, pickReview, planReview, readReviewRecord, REVIEW, REVIEW_GAP_MS, REVIEW_SIZE, reviewReply, type ReviewQuestion } from "../core/review.ts";
import { commandToCopy } from "../shared/bubble.ts";
import { githubIdentity, macFullName, type GithubIdentity } from "../core/setup/gitIdentity.ts";
import { OPEN_APP_HINT } from "../core/setup/milestone0.ts";
import { APPS, dockIcon, SPOTLIGHT, targetFor } from "../core/targets.ts";
import { DEFAULT_GUIDE_LOOK, GUIDE_LOOKS, type CardClaude, type CardTutor, type CoachView, type GuideLook, type GuideView } from "../shared/ipc.ts";
import { DEFAULT_EDITOR, fillText, type Step, type TargetRef } from "../shared/plan.ts";
import { isCodingAiTurn, missedStep, stepFiles, unsavedFiles, wantsPrompt } from "../core/teach.ts";
import { READABLE_APPS } from "./ask.ts";
import type { Overlay } from "./overlay.ts";
import type { Changes } from "../core/observe/snapshot.ts";
import { ProjectObserver, type TurnChanges } from "./observer.ts";

const ACTIVE = "activeProject";

/** What the teaching layer (main/teach.ts) hears from the guide. */
export type GuideListener = {
  stepShown?: (projectId: string, stepId: string | null) => void;
  milestoneDone?: (projectId: string, milestoneId: string) => void;
  checked?: (detail: string) => void;
  activity?: () => void;
  turn?: (c: TurnChanges) => void;
  /** A coding AI with hooks just made an edit, in a turn that is its own (not the learner's typing): the live cards. */
  edit?: (c: Changes) => void;
  /** The coding AI started a new turn. */
  turnStart?: () => void;
  /** The guide forgot the active project: nothing live stays on screen. */
  reset?: () => void;
};
const GITHUB_USER = "githubUser";
/** The learner's record, for every project: each skill, and how often they did it alone or with help (core/coach.ts). */
const SKILLS = "coach.skills";
/** "1": the learner said yes to every setup step Gaide can do itself. */
const AUTO_SETUP = "coach.autoSetup";
/** The understanding dial (main/teach.ts). "ship" = Just ship it: the help never fades. */
const DIAL = "teach.dial";
/** Settings → Guide: "cursor" (the default) or "character". */
const LOOK = "guide.look";
/** "1" while the learner is being guided: if the app quits, it picks up at the same step next time (PRD §5.6). */
const GUIDING = "guiding";
/** How often the guide asks which app is in front (one cheap call, about 1 ms): a switch makes it look at once. */
const FRONT_MS = 250;
/** GitHub usernames: letters, digits and single hyphens, up to 39 characters. */
export const GITHUB_NAME = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;

export class GuideService {
  private db: GuideDb;
  private overlay: Overlay;
  private ax: () => AxHelper | null;
  private send: (view: GuideView) => void;
  private runner: StepRunner | null = null;
  private path = mergePaths(knownDirs().join(":"), process.env.PATH);
  private pathTimer: NodeJS.Timeout | undefined;
  private permissionTimer: NodeJS.Timeout | undefined;
  /** Watches which app is in front, so the arrow follows an app switch at once (see FRONT_MS). */
  private frontTimer: NodeJS.Timeout | undefined;
  private front = "";
  private frontAsking = false;
  private accessibility = false;
  /** Where new project folders go (GAIDE_PROJECTS_DIR for development checks). */
  private projectsDir = process.env.GAIDE_PROJECTS_DIR ?? join(homedir(), "Projects");

  private observer: ProjectObserver;
  private lastChange: GuideView["lastChange"] = null;
  private alreadyDone: GuideView["alreadyDone"] = null;
  private listener: GuideListener = {};
  private lastStepId: string | null | undefined = undefined;
  private lastDetail = "";
  private lastStatuses = new Map<string, string>();
  private lendTimer: NodeJS.Timeout | undefined;
  /** For Git's name and email step: the Mac account's full name, and what GitHub said about the account. */
  private macName: string | undefined;
  private github: { login: string; id: GithubIdentity } | null = null;
  private askingGithub: string | null = null;

  constructor(db: GuideDb, overlay: Overlay, ax: () => AxHelper | null, send: (view: GuideView) => void, eventsFile: string) {
    this.db = db;
    this.overlay = overlay;
    this.ax = ax;
    this.send = send;
    this.overlay.look = this.look();
    void macFullName().then((n) => (this.macName = n));
    void this.warmAx();
    this.observer = new ProjectObserver({
      eventsFile,
      onActivity: () => {
        this.runner?.recheck();
        this.listener.activity?.();
      },
      onTurn: (c) => this.aiTurn(c),
      onEdit: (c) => this.aiEdit(c),
      onTurnStart: () => this.listener.turnStart?.(),
    });
    // Pick up the active project (paused) so Home can offer "Continue".
    const active = db.getState(ACTIVE);
    if (active && db.getPlan(active)) this.runner = this.makeRunner(active);
    else if (active) db.setState(ACTIVE, null);
  }

  private pointer: Pointer = {
    point: async (tip, text, opts) => {
      if (tip) return this.overlay.point(tip, text, { typing: opts?.typing, area: opts?.area, copy: opts?.copy, card: opts?.card });
      // Nothing to point at. The cursor guide's card docks in the screen's bottom right corner, like a notification:
      // by the cursor it covered what the learner was looking at (often Gaide's own window, which says the same).
      const c = screen.getCursorScreenPoint();
      if (this.overlay.look === "cursor") {
        const wa = screen.getDisplayNearestPoint(c).workArea;
        return this.overlay.point({ x: wa.x + wa.width - 12, y: wa.y + wa.height - 12 }, text, { arrow: false, copy: opts?.copy, card: opts?.card });
      }
      // The character: the bubble alone, just below-right of the cursor.
      return this.overlay.point({ x: c.x + 14, y: c.y + 18 }, text, { arrow: false, copy: opts?.copy, card: opts?.card });
    },
    hide: () => this.overlay.hide(),
    celebrate: () => this.overlay.celebrate(),
  };

  /** A project's folder never changes once it's made: looked up once, not on every check (several a second). */
  private dirCache: { projectId: string; dir: string | undefined } | null = null;

  private projectDir(projectId: string | null): string | undefined {
    if (!projectId) return undefined;
    if (this.dirCache?.projectId !== projectId) this.dirCache = { projectId, dir: this.db.getPlan(projectId)?.projectDir };
    return this.dirCache.dir;
  }

  private vars() {
    const projectId = this.db.getState(ACTIVE);
    const login = this.db.getState(GITHUB_USER) ?? undefined;
    const gh = login ? this.githubFor(login) : undefined;
    return {
      project: this.projectDir(projectId),
      githubUser: login,
      liveUrl: (projectId && this.db.getState(`liveUrl:${projectId}`)) || undefined,
      home: homedir(),
      gitName: this.macName ?? gh?.name,
      gitEmail: gh?.email,
      editor: this.editor(),
      chip: process.arch === "arm64" ? "Apple silicon" : "Intel chip",
    };
  }

  private editorSeen: { at: number; name: string } | null = null;

  /** The code editor on this Mac, by app name: VS Code, or Cursor when only that one is installed. Looked up at most every 10 s. */
  private editor(): string {
    if (this.editorSeen && Date.now() - this.editorSeen.at < 10_000) return this.editorSeen.name;
    const has = (name: string) => ["/Applications", join(homedir(), "Applications")].some((d) => existsSync(join(d, `${name}.app`)));
    const name = !has(DEFAULT_EDITOR) && has("Cursor") ? "Cursor" : DEFAULT_EDITOR;
    this.editorSeen = { at: Date.now(), name };
    return name;
  }

  /** Reads window titles and the browser's address for `window` checks (plain code, through Accessibility). */
  private screenReader = new ScreenReader(() => this.ax());

  /**
   * Where the project's coding AI is open, for `codingAi` checks: in the project folder, or in the home folder itself
   * (where a new Terminal window starts: the session the learner opened to sign in). A session in any other folder is
   * someone's other work (a second project, a developer's own): it doesn't keep "Leave Claude Code" waiting.
   */
  private async codingAiOpen(): Promise<CodingAiOpen> {
    const id = this.activePlan()?.codingAi ?? DEFAULT_CODING_AI;
    const dir = this.vars().project;
    const seen = await this.aiSeen.now(dir && existsSync(dir) ? dir : homedir(), id);
    if (dir && existsSync(dir) && seen.where === "here") return "project";
    let home = homedir();
    try {
      home = realpathSync(home);
    } catch {
      /* as it is */
    }
    return (seen.folders ?? []).includes(home) ? "elsewhere" : "none";
  }

  /** What GitHub said about `login` (saved, so it's asked once). */
  private githubFor(login: string): GithubIdentity | undefined {
    if (this.github?.login !== login) {
      try {
        const saved = JSON.parse(this.db.getState(`github:${login}`) ?? "null") as GithubIdentity | null;
        this.github = saved?.email ? { login, id: saved } : null;
      } catch {
        this.github = null;
      }
    }
    return this.github?.id;
  }

  /**
   * Asks GitHub once for the account's private commit email, so Git's name and email step can fill it in. Only the
   * username is sent (to GitHub's public API, as the account check does).
   */
  private async learnGithub(login: string | null) {
    if (!login || this.githubFor(login) || this.askingGithub === login) return;
    this.askingGithub = login;
    const id = await githubIdentity(login);
    this.askingGithub = null;
    if (!id || this.db.getState(GITHUB_USER) !== login) return;
    this.db.setState(`github:${login}`, JSON.stringify(id));
    this.github = { login, id };
    this.push();
    void this.runner?.reshow(); // the bubble's Copy button gets the filled-in command
  }

  /** The deployed site's address for the active project ({liveUrl} in checks). Already cleaned up by the caller. */
  setLiveUrl(url: string) {
    const projectId = this.db.getState(ACTIVE);
    if (!projectId) return;
    this.db.setState(`liveUrl:${projectId}`, url);
    this.runner?.recheck();
    this.push();
  }

  /** Finds targets on screen. It knows the displays, so a window that hangs off the screen's edge is pointed at where it shows. */
  private locator() {
    return new AxLocator(this.ax, { displays: () => screen.getAllDisplays().map((d) => ({ x: d.bounds.x, y: d.bounds.y, w: d.bounds.width, h: d.bounds.height })) });
  }

  private makeRunner(projectId: string): StepRunner {
    return new StepRunner({
      db: this.db,
      projectId,
      pointer: this.pointer,
      locator: this.locator(),
      checker: (check, vars) =>
        runCheck(check, { vars, path: this.path, home: homedir(), windows: (app) => this.screenReader.windows(app), codingAi: () => this.codingAiOpen(), aiTurning: () => this.observer.turning() }),
      vars: () => this.vars(),
      onChange: () => this.push(),
      openAppHint: OPEN_APP_HINT,
      promptFor: (stepId) => this.prompts.get(stepId),
      requestFor: (stepId) => (this.requests.has(stepId) ? this.requests.get(stepId)! : undefined),
      before: async (step) => (this.trouble?.stepId === step.id ? this.trouble.first : this.aiFirst(step)),
      aim: (step) => this.aim(step),
      help: (step, revealed) => this.withResult(step, this.stepHelp(step, revealed)),
      onPassed: (step, o) => {
        this.judgeGuess(step);
        this.noteRun(step);
        this.noteScores(step);
        this.learnerDid(step, o.revealed);
      },
      // Where the learner clicks, so the arrow moves on to the next spot after they clicked the one it points at.
      clicks: (onClick) => this.ax()?.onClick(onClick) ?? (() => {}),
    });
  }

  // ---------- the coach: Gaide does the boring setup (after a yes); the learner does the rest, with help that fades ----------

  private skills: SkillBook | null = null;
  private agent = new SetupAgent();
  /**
   * Setup steps done ahead, while the learner is on an earlier one (Apple's command line tools take 5 to 15 minutes,
   * and VS Code and Python's tools need nothing from them). Only with "Always Do Setup for Me". Each is tried once.
   */
  private ahead = new SetupAgent();
  private aheadTried = new Set<string>();
  /** A setup step the learner said yes to while Gaide was still doing another: it starts when that one ends. */
  private wanted: string | null = null;
  private lastWin: CoachView["lastWin"] = null;
  /** How many steps have come up since `lastWin` was set. */
  private winAge = 0;

  // ---------- predict, then check: one question before a key step; after it, what really happened ----------

  private lastGuess: CoachView["lastGuess"] = null;
  /** How many steps have come up since `lastGuess` was set (its own count: a step done later mustn't keep it up). */
  private guessAge = 0;
  /**
   * The step whose card shows the last guess's and run's results: the first card drawn after them. Without it, the
   * results showed on that card and on the next one too, then went away while it was read (the card got shorter under
   * the learner's click).
   */
  private resultsOn: string | null = null;

  /** The pre-written questions are about the starter's own steps: an AI plan's step with the same title is another step. */
  private prediction(step: Step): Prediction | null {
    const plan = this.activePlan();
    if (plan && isStarter(plan)) return predictionFor(plan.idea.stack, step.title);
    // A course's own guess before a run (tutorPlan.ts guessFrom), kept in the step's course data.
    if (!step.tutor) return null;
    try {
      const t = TutorStepSchema.safeParse(JSON.parse(step.tutor));
      const p = t.success ? guessFrom(t.data) : null;
      // Claude's own code may print other numbers than the course's: the answer says whose they are.
      return p && plan && this.db.getState(`mode:${plan.id}`) === "claude" ? { ...p, explain: ownNumbers(p.explain, CODING_AIS[plan.codingAi].name, Infinity) } : p;
    } catch {
      return null;
    }
  }

  /** The test accuracy in the project's metrics.json now (the ML project writes it on every run). */
  private accuracyNow(): number | undefined {
    const dir = this.vars().project;
    if (!dir) return undefined;
    try {
      return accuracyIn(readFileSync(join(dir, "metrics.json"), "utf8"));
    } catch {
      return undefined;
    }
  }

  private savedGuess(stepId: string): { choice: number; before?: number } | null {
    try {
      const g = JSON.parse(this.db.getState(`guess:${stepId}`) ?? "null") as { choice?: unknown; before?: unknown } | null;
      return g && Number.isInteger(g.choice) ? { choice: g.choice as number, before: typeof g.before === "number" ? g.before : undefined } : null;
    } catch {
      return null;
    }
  }

  /** The learner's guess for the step on screen. The score now is kept, to compare with the one after the step. */
  guess(choice: number): boolean {
    if (this.review) return this.answerReview(choice);
    const step = this.currentStep();
    const p = step && this.prediction(step);
    if (!step || !p || !Number.isInteger(choice) || choice < 0 || choice >= p.options.length || this.savedGuess(step.id)) return false;
    const before = this.accuracyNow();
    this.db.setState(`guess:${step.id}`, JSON.stringify({ choice, ...(before === undefined ? {} : { before }) }));
    this.db.logEvent({ projectId: this.db.getState(ACTIVE), stepId: step.id, kind: "understanding", text: p.question.slice(0, 120), data: { kind: "guess", choice } });
    this.push();
    void this.runner?.reshow(); // the bubble stops asking for a guess
    return true;
  }

  /** The step is done: say how the guess went (shown with the next step). No guess: nothing to say. */
  private judgeGuess(step: Step) {
    const p = this.prediction(step);
    const g = p && this.savedGuess(step.id);
    if (!p || !g) return;
    const r = judge(p, g.choice, { before: g.before, after: this.accuracyNow() });
    this.lastGuess = { title: step.title, text: r.text, right: r.right };
    this.guessAge = 0;
    this.resultsOn = null;
    this.db.logEvent({ projectId: this.db.getState(ACTIVE), stepId: step.id, kind: "understanding", text: r.text.slice(0, 200), data: { kind: "guess_result", right: r.right } });
  }

  private book(): SkillBook {
    return (this.skills ??= readSkills(this.db.getState(SKILLS)));
  }

  /** "Just ship it": they want the result, not the practice. The help stays as written. */
  private ships(): boolean {
    return this.db.getState(DIAL) === "ship";
  }

  /** A pre-written step (setup, tools, the project's start): only those can be Gaide's own work. */
  private prewritten(step: Step): boolean {
    return this.activePlan()?.milestones.find((m) => m.steps.some((x) => x.id === step.id))?.kind === "setup";
  }

  /** What Gaide would run to do this step itself (null: the step is the learner's). */
  private setupFor(step: Step): Doable | null {
    return doable(step, this.vars(), this.prewritten(step));
  }

  /** The help the learner's record gives this step (null: nothing to get better at, or "Just ship it"). */
  private coaching(step: Step, revealed: boolean): Coaching | null {
    const skill = skillOf(step);
    if (!skill || this.ships()) return null;
    const command = skill.kind === "command" ? step.copyText ?? commandToCopy(step) : undefined;
    return coachFor(step, skill, this.book()[skill.id], { command: command && fillText(command, this.vars()), revealed });
  }

  /** For the runner: how the step on screen is shown (see StepHelp). */
  private stepHelp(step: Step, revealed: boolean): StepHelp | null {
    const title = step.title.replace(/[.\s]+$/, "");
    const job = this.jobFor(step.id);
    if (job?.state === "running")
      return { say: `Gaide is doing this step for you (${title}). ${step.estimatedMinutes > 1 ? `It takes about ${step.estimatedMinutes} minutes` : "One moment"}`, button: "none", gaide: true, runningSince: job.since };
    if (job?.state === "ran") return { say: `Gaide ran the command for you. It ticks off when Gaide's check sees it worked`, button: "none", gaide: true };
    // It failed: the learner does it, with the command to copy (the window shows what went wrong).
    if (job?.state === "failed") return { say: `Gaide's run didn't work: its window says why. Paste the command here and press Return to try it yourself`, button: "copy" };
    const setup = this.setupFor(step);
    const busy = this.agent.running();
    if (setup && busy) {
      const before = this.activePlan()?.milestones.flatMap((m) => m.steps).find((x) => x.id === busy.stepId)?.title.replace(/[.\s]+$/, "") ?? "the last step";
      const waits = this.wanted === step.id || this.db.getState(AUTO_SETUP) === "1";
      return { say: `Gaide is still finishing ${before}. ${waits ? "This step starts right after" : "Then it can do this one"}`, button: waits ? "none" : "do", command: setup.command, gaide: true };
    }
    if (setup && step.copyText === PLANT_BUG) return { say: "Gaide hides one bug in a copy of your network. Click Do it for me", button: "do", command: setup.command, gaide: true };
    if (setup) return { say: `${title}. This is one-time setup: Gaide can do it for you`, button: "do", command: setup.command, gaide: true };
    const c = this.coaching(step, revealed);
    if (!c) {
      // No skill to coach ("Just Ship It", or nothing to practise): a course's guess before a run is still asked.
      const p = this.prediction(step);
      if (!p) return null;
      const picked = this.savedGuess(step.id)?.choice ?? null;
      return { button: "copy", ...(picked === null ? { why: "Before you start: make a guess in Gaide's window" } : {}), guess: { about: p.about, question: p.question, options: p.options, picked } };
    }
    // From memory, or a request in their own words: the cursor guide's card doesn't show the answer either.
    const hideType = !revealed && (c.level === "recall" || (c.skill.kind === "prompt" && c.level !== "show"));
    // A question before the step: on the cursor guide's card, with what's about to happen and the choices to click.
    // The character's bubble can't hold choices: it says the question waits in Gaide's window, in place of the reason.
    const p = this.prediction(step);
    const picked = p ? (this.savedGuess(step.id)?.choice ?? null) : null;
    const guess = p ? { guess: { about: p.about, question: p.question, options: p.options, picked } } : {};
    const words = { say: c.say, ...(c.stepWordsOnCard ? { stepWordsOnCard: true } : {}) };
    if (p && picked === null) return { ...words, why: "Before you start: make a guess in Gaide's window", button: c.button, hideType, ...guess };
    // The first time a skill comes up, the bubble also says why (the first sentence; the window has all of it).
    const why = c.times === 0 && !revealed ? /^\s*(.{10,140}?[.!?])(?:\s|$)/.exec(step.whyItMatters)?.[1] : undefined;
    return { ...words, why, button: c.button, hideType, ...guess };
  }

  /**
   * How the last guess went, on the card of the step that comes right after it (the card said "Gaide tells you how it
   * went after this step"; the window says it too). Help as it is otherwise: a step with none gets just the result.
   */
  private withResult(step: Step, help: StepHelp | null): StepHelp | null {
    let h = help;
    // A review question from last time comes before the step's own guess.
    this.partReview(step);
    const q = this.reviewQuestion();
    if (q) h = { ...(h ?? { button: "copy" }), guess: { label: q.label, about: q.about, question: q.q.question, options: q.q.options, picked: null } };
    // Only on one card: the first drawn after the results (see resultsOn).
    const about = step.title === this.lastGuess?.title || step.title === this.lastRun?.title; // the run they are about
    if ((this.lastGuess || this.lastRun) && this.resultsOn === null && !about) this.resultsOn = step.id;
    const mine = this.resultsOn === step.id;
    const r = mine ? this.lastGuess : null;
    if (r && r.title !== step.title) h = { ...(h ?? { button: "copy" }), result: r };
    // The guess's result already gives the score: with one, the run adds only how the loss moved.
    const ran = mine ? this.lastRun : null;
    const sameRun = !!r && !!ran && r.title === ran.title;
    // (Its first sentence: what the loss did. The guess's result already says why.)
    const ranText = ran && (sameRun ? (ran.story && (/^(.*?\.)\s+[A-Z]/.exec(ran.story)?.[1] ?? ran.story)) : ran.text);
    if (ran && ranText && ran.title !== step.title) h = { ...(h ?? { button: "copy" }), ran: { title: ran.title, text: ranText } };
    const hint = this.runHint(step);
    if (hint) h = { ...(h ?? { button: "copy" }), hint };
    // A one-line change: which line of their file, and what changes on it (or which skipped step should add it).
    const line = this.changeLine(step);
    if (line && "n" in line) h = { ...(h ?? { button: "copy" }), line };
    else if (line) h = { ...(h ?? { button: "copy" }), hint: line.missing };
    // The AI tutor's block, or (with an AI) a way to ask it about the hint on the card.
    const t = this.tutor?.stepId === step.id ? this.tutor : null;
    if (t?.card) h = { ...(h ?? { button: "copy" }), tutor: t.card };
    else if (t?.ai) h = { ...(h ?? { button: "copy" }), canAsk: true };
    // Claude's turn (With Claude): on the card, where the learner looks.
    if (t?.claude) h = { ...(h ?? { button: "copy" }), claude: t.claude };
    // No Accessibility (never given, or lost after an update): the card says so, with a way to fix it.
    if (!this.accessibility) h = { ...(h ?? { button: "copy" }), noPermission: true };
    return h;
  }

  // ---------- the AI tutor on the card (its answers come from the teaching layer) ----------

  /** The tutor block for a step, and whether an AI is there to ask. */
  private tutor: { stepId: string; card: CardTutor | null; ai: boolean; claude?: CardClaude | null } | null = null;

  /** The teaching layer's tutor state for the step on screen: the card shows it (shown again only when it changed). */
  setTutor(stepId: string | null, card: CardTutor | null, ai: boolean, claude: CardClaude | null = null) {
    const next = stepId ? { stepId, card, ai, claude } : null;
    if (JSON.stringify(next) === JSON.stringify(this.tutor)) return;
    this.tutor = next;
    // Only the card's words change (an answer streaming in): no new lookup, so each piece shows at once.
    if (stepId && this.runner?.view().current?.id === stepId) void this.runner.rewrite();
  }

  /**
   * What the tutor looks at for a step: the learner's files it is about (as they are now, up to 3, each cut at 6000
   * characters) and the text of the window in front (often the terminal with an error). Redacted later, before sending.
   */
  async tutorLooks(step: Step): Promise<{ code: { file: string; text: string }[]; screen?: string; unsaved: string[] }> {
    const dir = this.vars().project;
    const code: { file: string; text: string }[] = [];
    for (const file of dir ? stepFiles(step.check, step.copyText).slice(0, 3) : []) {
      try {
        const path = join(dir!, file);
        if (statSync(path).size > 200_000) continue;
        const text = readFileSync(path, "utf8");
        code.push({ file, text: text.length > 6000 ? `${text.slice(0, 6000)}\n… (cut short)` : text });
      } catch {
        code.push({ file, text: "(this file isn't there yet)" });
      }
    }
    const seen = await this.ax()
      ?.focused({ textFrom: READABLE_APPS, maxChars: 2500 })
      .catch(() => null);
    const screen = seen?.text?.trim() ? `${seen.app}${seen.window ? ` (${seen.window})` : ""}:\n${seen.text.trim()}` : undefined;
    // A file that's missing is said as such ("isn't there yet"); one that's there but not saved, by plain code.
    const unsaved = unsavedFiles(code.filter((c) => c.text !== "(this file isn't there yet)"), seen?.bundleId === "com.microsoft.VSCode" ? seen.window : undefined);
    return { code, ...(screen ? { screen } : {}), unsaved };
  }

  // ---------- a review when the learner comes back: one or two questions about what they did before ----------

  /** `back`: after a long time away ("From last time"); else at a new part's start ("From earlier"). */
  private review: { qs: ReviewQuestion[]; i: number; back: boolean } | null = null;

  private reviewQuestion(): { q: ReviewQuestion; about: string; label: string } | null {
    const r = this.review;
    if (!r) return null;
    const n = r.qs.length;
    if (!r.back) return { q: r.qs[r.i], about: "A new part. First, one question about something you did earlier: remembering it is what makes it stick.", label: "From earlier" };
    return { q: r.qs[r.i], about: `Welcome back. ${n > 1 ? `Question ${r.i + 1} of ${n}` : "One question"} about what you did last time, then you go on.`, label: "From last time" };
  }

  /**
   * At the first step of each part after the first: one question about an earlier step (wrong before first, then the
   * newest not yet known: review.ts pickReview). Recall a little later, while still at work, is what makes an idea
   * stay; the review after 4 hours away came too seldom for a learner who does a chapter in one sitting. Once a part.
   */
  private partReview(step: Step) {
    const id = this.db.getState(ACTIVE);
    const plan = this.activePlan();
    if (!id || !plan || this.ships()) return;
    const at = plan.milestones.findIndex((m) => m.steps[0]?.id === step.id);
    if (at <= 0 || step.status === "done") return;
    const key = `partReview:${id}:${at}`;
    if (this.db.getState(key)) return;
    this.db.setState(key, "1");
    // The review after a long time away is on now: it is this part's recall too (not a third question after its two).
    if (this.review) return;
    const done = new Set(plan.milestones.flatMap((m) => m.steps).filter((s) => s.status === "done").map((s) => s.title));
    const qs = pickReview(done, readReviewRecord(this.db.getState(`review:${id}`)), 1, isStarter(plan) ? REVIEW : planReview(plan));
    if (qs.length) this.review = { qs, i: 0, back: false };
  }

  /** Now is when the learner was last here (a review starts only after a long time away). */
  private touchActive() {
    const id = this.db.getState(ACTIVE);
    if (id) this.db.setState(`lastActive:${id}`, String(Date.now()));
  }

  /** Guiding starts again: after a long time away, a short review of what they did (the starter's questions, or the ones on an AI plan's steps). */
  private startReview() {
    const id = this.db.getState(ACTIVE);
    const plan = this.activePlan();
    const last = id ? Number(this.db.getState(`lastActive:${id}`)) : 0;
    this.touchActive();
    if (!id || !plan || !last || Date.now() - last < REVIEW_GAP_MS) return;
    const done = new Set(plan.milestones.flatMap((m) => m.steps).filter((s) => s.status === "done").map((s) => s.title));
    const qs = pickReview(done, readReviewRecord(this.db.getState(`review:${id}`)), REVIEW_SIZE, isStarter(plan) ? REVIEW : planReview(plan));
    this.review = qs.length ? { qs, i: 0, back: true } : null;
  }

  private answerReview(choice: number): boolean {
    const r = this.review;
    const id = this.db.getState(ACTIVE);
    const q = r?.qs[r.i];
    if (!r || !q || !id || !Number.isInteger(choice) || choice < 0 || choice >= q.options.length) return false;
    const key = `review:${id}`;
    this.db.setState(key, JSON.stringify(afterAnswer(readReviewRecord(this.db.getState(key)), q, choice, new Date().toISOString())));
    const reply = reviewReply(q, choice);
    // Said on the card at once (the step on screen), and gone with the next step.
    this.lastGuess = { title: r.back ? "From last time" : "From earlier", text: reply.text, right: reply.right };
    this.guessAge = 1;
    this.review = r.i + 1 < r.qs.length ? { qs: r.qs, i: r.i + 1, back: r.back } : null;
    this.db.logEvent({ projectId: id, stepId: this.currentStep()?.id, kind: "understanding", text: q.question.slice(0, 120), data: { kind: "review", right: reply.right } });
    this.push();
    void this.runner?.reshow();
    return true;
  }

  // ---------- the learner's runs: their own numbers after a run; what went wrong when it doesn't get to the end ----------

  /** What the last run showed (the starter's metrics.json), on the card of the step after it. */
  private lastRun: { title: string; text: string; story: string | null } | null = null;
  private runAge = 0;

  private doctor = new RunDoctor({
    tryRun: (file) => tryRun({ projectDir: this.vars().project!, file }),
    general: () => {
      const plan = this.activePlan();
      return !!plan && !isStarter(plan);
    },
    stamp: (files) => {
      const dir = this.vars().project ?? "";
      return [...files, "metrics.json"].map((f) => {
        try {
          return statSync(join(dir, f)).mtimeMs;
        } catch {
          return 0;
        }
      }).join(" ");
    },
    changed: () => void this.runner?.reshow(),
  });

  /**
   * The files a step runs with the project's Python, in the starter or a tutor plan (an AI-made ML project, where the
   * learner types the code). None: it isn't such a step, or there's no .venv yet.
   */
  private runsOf(step: Step): string[] {
    const plan = this.activePlan();
    const dir = this.vars().project;
    if (!plan || !(isStarter(plan) || isTutorStack(plan.idea.stack)) || !dir || !existsSync(join(dir, ".venv", "bin", "python"))) return [];
    return fileRun(step.copyText);
  }

  /** For a step that changes one line: where that line is in the learner's file now, or why it isn't there. */
  private changeLine(step: Step): { n: number; change: string } | { missing: string } | null {
    const c = changeOf(step);
    const dir = this.vars().project;
    const plan = this.activePlan();
    if (!c || !dir || !plan || step.status !== "todo") return null;
    let text: string;
    try {
      text = readFileSync(join(dir, c.file), "utf8");
    } catch {
      return null;
    }
    const n = lineOf(text, c.from);
    if (n) return { n, change: whatChanges(c.from, c.to) };
    if (lineOf(text, c.to)) return null; // changed already: the check ticks it off
    const missing = missedLine(plan, step, c);
    return missing ? { missing } : null;
  }

  /** "Show Me the Line": VS Code opens the step's file at the line to change (its own link, vscode://file/…:line). */
  async showLine(): Promise<void> {
    const step = this.currentStep();
    const c = step && changeOf(step);
    const dir = this.vars().project;
    if (!c || !dir) return;
    const at = this.changeLine(step!);
    await this.openFile(c.file, at && "n" in at ? at.n : undefined);
  }

  /** A file of the project (its path in the project), as a full path; undefined with no project, or one outside it. */
  projectFile(file: string): string | undefined {
    const dir = this.vars().project;
    if (!dir || isAbsolute(file) || file.split(/[\\/]/).includes("..")) return undefined;
    return join(dir, file);
  }

  /** VS Code opens a file of the project, at a line when one is given (its own link, vscode://file/…:line). */
  async openFile(file: string, line?: number): Promise<void> {
    const path = this.projectFile(file);
    if (!path) return;
    await shell.openExternal(`vscode://file${encodeURI(path)}${line ? `:${line}` : ""}`).catch(() => {});
  }

  /** While a run step waits: what Gaide's own try of the learner's files showed (RunDoctor says when). */
  private runHint(step: Step): string | undefined {
    const files = this.runsOf(step);
    if (!files.length || step.status !== "todo") {
      this.doctor.reset();
      return undefined;
    }
    // The script runs, but a skipped step left out the lines that save what this step waits for: say that first
    // (a try would only say "it works").
    const plan = this.activePlan();
    const dir = this.vars().project;
    if (plan && dir) {
      const code = files.flatMap((file) => {
        try {
          return [{ file, text: readFileSync(join(dir, file), "utf8") }];
        } catch {
          return [];
        }
      });
      const missed = missedStep(plan, step, code);
      if (missed) return missed;
    }
    return this.doctor.hintFor(step.id, files);
  }

  /**
   * A run step just passed: the scores it saved (baseline.json, net.json…) go into the project's record with the step's
   * name, so the story stays when a later run overwrites the file (core/scores.ts).
   */
  private noteScores(step: Step) {
    const dir = this.vars().project;
    const projectId = this.db.getState(ACTIVE);
    if (!dir || !projectId || !this.runsOf(step).length) return;
    let names: string[] = [];
    try {
      names = readdirSync(dir).filter((n) => n.endsWith(".json")).slice(0, 40);
    } catch {
      return;
    }
    const files = names.flatMap((name) => {
      try {
        const path = join(dir, name);
        return statSync(path).size < 50_000 ? [{ name, text: readFileSync(path, "utf8") }] : [];
      } catch {
        return [];
      }
    });
    const now = scoresIn(files);
    let before = new Map<string, { value: number }>();
    try {
      before = new Map(Object.entries(JSON.parse(this.db.getState(seenKey(projectId)) ?? "{}") as Record<string, { value: number }>));
    } catch {
      /* none seen yet */
    }
    const added = newScores(step.title, before, now, step.expect ?? "");
    this.db.setState(seenKey(projectId), JSON.stringify(Object.fromEntries(now)));
    if (added.length) this.db.setState(scoresKey(projectId), JSON.stringify([...readScores(this.db.getState(scoresKey(projectId))), ...added].slice(-100)));
  }

  /** A run step just passed: what it showed, in the learner's numbers, against the run before (kept per project). */
  private noteRun(step: Step) {
    const dir = this.vars().project;
    const projectId = this.db.getState(ACTIVE);
    if (!dir || !projectId || !this.runsOf(step).length) return;
    let text: string | null = null;
    try {
      text = readFileSync(join(dir, "metrics.json"), "utf8");
    } catch {
      return this.noteExpect(step);
    }
    const key = `runMetrics:${projectId}`;
    const before = this.db.getState(key);
    if (text === before) return this.noteExpect(step); // this run didn't train (it drew the chart): what it showed
    this.db.setState(key, text);
    const now = readMetrics(text);
    const said = explainRun(now, readMetrics(before));
    if (!said) return this.noteExpect(step);
    this.lastRun = { title: step.title, text: said, story: now?.losses ? lossStory(now.losses) : null };
    this.runAge = 0;
    this.resultsOn = null;
    this.db.logEvent({ projectId, stepId: step.id, kind: "understanding", text: said.slice(0, 200), data: { kind: "run" } });
  }

  /**
   * A run that didn't train, with no guess about it: what its output says, from the step's own "what you'll see" (a
   * tested course's is checked against a real run: npm run check:courses). Shown first on the next card, so the wall
   * of output in the terminal gets read, not skipped. A guess's answer already says it: then nothing.
   */
  private noteExpect(step: Step) {
    const expect = step.expect?.trim();
    const plan = this.activePlan();
    // Only a text known to match a real run: a tested course's (checked), or the hand-written starter's. An AI plan's
    // could name numbers the learner's run didn't print.
    if (!expect || !plan || !(checkedExpect(expect) || isStarter(plan)) || this.prediction(step)) return;
    this.lastRun = { title: step.title, text: expect, story: null };
    this.runAge = 0;
    this.resultsOn = null;
  }

  /** The step on screen, as saved (the view only has its words). */
  private currentStep(): Step | null {
    const id = this.runner?.view().current?.id;
    return (id && this.activePlan()?.milestones.flatMap((m) => m.steps).find((x) => x.id === id)) || null;
  }

  /** The learner did a step (its check passed while they were on it): their record moves, and so does the help next time. */
  private learnerDid(step: Step, revealed: boolean) {
    if (this.jobFor(step.id) || this.setupFor(step)) return; // Gaide did this one, or it is one-time setup: nothing to practise
    const skill = skillOf(step);
    if (!skill || this.ships()) return;
    const book = this.book();
    const level = levelOf(book[skill.id], { typeFirst: skill.typeFirst, kind: skill.kind });
    const helped = level === "show" || revealed;
    book[skill.id] = after(book[skill.id], { helped, level });
    this.db.setState(SKILLS, JSON.stringify(book));
    const next = levelOf(book[skill.id], { typeFirst: skill.typeFirst, kind: skill.kind });
    const then = next === "recall" ? "Next time: from memory." : next === "type" && skill.kind === "prompt" ? "Next time you write the request yourself." : "";
    this.winAge = 0;
    this.lastWin = {
      title: step.title,
      text: helped
        ? level === "show"
          ? `First time: ${lowerFirst(skill.label)}. ${then}`
          : `Done, with the steps shown. ${then}`
        : `You did that yourself, without the answer. ${then}`,
    };
    this.db.logEvent({ projectId: this.db.getState(ACTIVE), stepId: step.id, kind: "understanding", text: skill.label, data: { kind: "skill", skill: skill.id, level, helped, next } });
  }

  /** "Show me": the full help for the step on screen. */
  async reveal() {
    await this.runner?.reveal();
    this.push();
  }

  /**
   * The learner's yes: Gaide does the setup step on screen itself. `always`: and each one like it from now on (they
   * still see what runs, in the bubble and in the window). The step's check decides whether it worked.
   */
  async doSetup(always = false): Promise<boolean> {
    if (always) this.db.setState(AUTO_SETUP, "1");
    const step = this.currentStep();
    const setup = step && this.setupFor(step);
    if (!step || !setup || !this.started || this.runner?.view().paused) {
      if (always) this.push();
      return false;
    }
    // Still doing an earlier step (it can run on after its check passed): this one waits, and the card says so.
    if (this.agent.busy) {
      this.wanted = step.id;
      this.push();
      void this.runner?.reshow();
      return false;
    }
    // Already being done ahead (or done, waiting for its check): not twice.
    const early = this.ahead.for(step.id);
    if (early && early.state !== "failed") {
      if (always) this.push();
      return early.state === "ran";
    }
    if (this.db.getState(AUTO_SETUP) === "1") this.runAhead();
    const projectId = this.db.getState(ACTIVE);
    this.db.logEvent({ projectId, stepId: step.id, kind: "gaide_did", text: setup.command.slice(0, 300), data: { auto: this.db.getState(AUTO_SETUP) === "1" } });
    const dir = this.vars().project;
    this.wanted = null;
    const job = await this.agent.do(step.id, setup, {
      dirs: { home: homedir(), project: dir && existsSync(dir) ? dir : undefined },
      env: { ...process.env, PATH: this.path },
      changed: () => {
        this.push();
        void this.runner?.reshow();
      },
    });
    await this.refreshPath(); // a tool it installed is found by the next check
    this.runner?.recheck();
    // The step on screen moved on while this ran: do the new one if the learner asked for it, or said yes to all.
    const now = this.currentStep();
    if (now && now.id !== step.id && (this.wanted === now.id || this.db.getState(AUTO_SETUP) === "1")) queueMicrotask(() => void this.doSetup());
    else this.push();
    return job?.state === "ran";
  }

  /** What Gaide is doing or did for this step: the step on screen, or one done ahead (a failed one ahead is done again). */
  private jobFor(stepId: string | undefined) {
    const early = this.ahead.for(stepId);
    return this.agent.for(stepId) ?? (early && early.state !== "failed" ? early : null);
  }

  /**
   * With "Always Do Setup for Me": the next setup step that needs nothing before it (VS Code, Python and the ML tools)
   * is done now, beside the step on screen. Its own check ticks it off (the sweep), as if the learner had been there.
   */
  private runAhead() {
    if (this.db.getState(AUTO_SETUP) !== "1" || !this.started || this.runner?.view().paused || this.ahead.busy) return;
    const plan = this.activePlan();
    const next = plan && nextAhead(plan, this.currentStep()?.id, this.aheadTried);
    const what = next && this.setupFor(next);
    const dir = this.vars().project;
    if (!next || !what || !dir) return;
    this.aheadTried.add(next.id);
    // Python's tools go in the project folder: made first (its own step then ticks off too).
    const runs = what.runs.some((r) => r.cwd === "project") ? [{ argv: ["mkdir", "-p", dir], cwd: "home" as const }, ...what.runs] : what.runs;
    this.db.logEvent({ projectId: this.db.getState(ACTIVE), stepId: next.id, kind: "gaide_did", text: what.command.slice(0, 300), data: { auto: true, ahead: true } });
    void this.ahead
      .do(next.id, { ...what, runs }, { dirs: { home: homedir(), project: dir }, env: { ...process.env, PATH: this.path }, changed: () => this.push() })
      .then(async () => {
        await this.refreshPath();
        await this.runner?.sweep();
        this.runner?.recheck(); // it may be the step on screen by now
        this.push();
        this.runAhead();
      });
  }

  /** Settings → Guide. Both looks show the same step, from the same runner: only the drawing changes. */
  look(): GuideLook {
    const v = this.db.getState(LOOK);
    return (GUIDE_LOOKS as readonly string[]).includes(v ?? "") ? (v as GuideLook) : DEFAULT_GUIDE_LOOK;
  }

  async setLook(raw: unknown) {
    if (typeof raw !== "string" || !(GUIDE_LOOKS as readonly string[]).includes(raw)) return;
    this.db.setState(LOOK, raw);
    this.overlay.look = raw as GuideLook;
    this.push();
    await this.runner?.reshow(); // the step on screen, in the new look
  }

  /** Draws the step on screen again (the look of the whole app changed). */
  async reshow() {
    await this.runner?.reshow();
  }

  stopAutoSetup() {
    this.db.setState(AUTO_SETUP, null);
    this.push();
  }

  private coachView(): CoachView {
    const step = this.started ? this.currentStep() : null;
    const job = this.jobFor(step?.id);
    const setup = step && (job ?? this.setupFor(step));
    const c = step && !setup ? this.coaching(step, this.runner?.shownInFull ?? false) : null;
    const book = this.book();
    const known = new Map((this.activePlan()?.milestones ?? []).flatMap((m) => m.steps).flatMap((x) => (skillOf(x) ? [[skillOf(x)!.id, skillOf(x)!] as const] : [])));
    const revealed = this.runner?.shownInFull ?? false;
    // They type it themselves: the window shows what to type, with no Copy button (a request to the coding AI they write on their own).
    const typed = step && c?.level === "type" && !revealed && c.skill.kind !== "prompt" && step.copyText ? fillText(step.copyText, this.vars()) : undefined;
    return {
      setup: setup ? { command: setup.command, state: job?.state ?? "offer", output: job?.state === "failed" ? job.output : "" } : null,
      autoSetup: this.db.getState(AUTO_SETUP) === "1",
      help: c ? { skill: c.skill.label, level: c.level, note: c.note, revealed, ...(typed ? { typed } : {}) } : null,
      lastWin: this.lastWin,
      lastGuess: this.lastGuess,
      predict: (() => {
        const rq = this.reviewQuestion();
        if (rq) return { about: rq.about, question: rq.q.question, options: rq.q.options, guess: null };
        const p = step && this.prediction(step);
        return p && step ? { about: p.about, question: p.question, options: p.options, guess: this.savedGuess(step.id)?.choice ?? null } : null;
      })(),
      skills: Object.entries(book)
        .filter(([id]) => known.has(id))
        .map(([id, r]) => ({ label: known.get(id)!.label, level: levelOf(r, { ship: this.ships(), typeFirst: known.get(id)!.typeFirst, kind: known.get(id)!.kind }), solo: r.solo, helped: r.helped })),
    };
  }

  /** Help with an error in the terminal: said instead of the step's words until the learner is past it (main/teach.ts). */
  private trouble: { stepId: string; first: First } | null = null;

  /**
   * The guide adapts: the step stays the current one (its check goes on), but the bubble says `first` (what went
   * wrong and what to do now, with a command to copy if there is one). Null: back to the step's own words.
   */
  setTrouble(stepId: string | null, first: First | null) {
    const next = stepId && first ? { stepId, first } : null;
    if (JSON.stringify(next) === JSON.stringify(this.trouble)) return;
    this.trouble = next;
    void this.runner?.reshow();
  }

  /** True while a step is on screen (started, not paused, not finished): the only time the terminal is read. */
  guiding(): boolean {
    const run = this.runner?.view();
    return this.started && !!run && !run.paused && !!run.current;
  }

  /** Whether the current step's arrow is where commands are typed in Terminal (so "paste this here" is true there). */
  pointsAtTerminal(step: Step): boolean {
    const t = targetFor(step);
    return !!t && "name" in t && t.name === "terminal.input";
  }

  /** Where the coding AI is open (a few small programs run for each look, so answers are kept a moment). */
  private aiSeen = new AiLookout(aiWhere, () => void this.runner?.reshow());

  /**
   * Where the arrow points. A step that says to paste the prompt in Terminal, while the coding AI runs only in VS
   * Code's terminal (in the project): VS Code's Terminal tab (or the way to open its panel), not Terminal, which may
   * have no window at all. Otherwise the step's own target.
   */
  private async aim(step: Step): Promise<TargetRef | undefined> {
    const t = targetFor(step);
    const app = await this.aiInEditor(step, t);
    return app ? { name: "vscode.panel.terminal" } : t;
  }

  /** The editor the coding AI runs in (VS Code), when the step points at a terminal app and the AI isn't in one. */
  private async aiInEditor(step: Step, t = targetFor(step)): Promise<string | null> {
    if (!t || !("name" in t) || !t.name.startsWith("terminal.")) return null;
    const plan = this.activePlan();
    const dir = this.vars().project;
    if (!plan || !dir || !existsSync(dir) || !wantsPrompt(plan, step)) return null;
    const { where, apps } = await this.aiSeen.now(dir, plan.codingAi);
    return where === "here" ? aiRunsElsewhere(t.name, apps) : null;
  }

  /**
   * On a step where they ask the coding AI for something, it has to be open in the project folder. Until it is, the
   * bubble says to start it there (with the command to copy) instead of the step. When it is open, but in another app
   * than the one the arrow points at (VS Code's terminal, not Terminal), the bubble says where to paste the prompt.
   */
  private async aiFirst(step: Step): Promise<First | null> {
    const plan = this.activePlan();
    const dir = this.vars().project;
    if (!plan || !dir || !existsSync(dir) || !wantsPrompt(plan, step)) return null;
    const id = plan.codingAi;
    const { where, apps } = await this.aiSeen.now(dir, id);
    const a = CODING_AIS[id];
    if (where === "here") {
      const t = targetFor(step);
      const app = aiRunsElsewhere(t && "name" in t ? t.name : undefined, apps);
      if (!app) return null;
      const place = appLabel(app);
      // The arrow points at VS Code's terminal then (see aim): say what to do there.
      if (t && "name" in t && t.name.startsWith("terminal.")) return { say: `${a.name} is open in ${place}'s terminal: click the line you type on there, paste the prompt (⌘V) and press Return`, copy: this.prompts.get(step.id) };
      return { say: `Not here: ${a.name} is open in ${place}${place === "VS Code" ? "'s terminal" : ""}. Paste the prompt there and press Return`, copy: this.prompts.get(step.id) };
    }
    const copy = fillText(`cd {project} && ${a.command}`, this.vars());
    return where === "elsewhere"
      ? { say: `${a.name} is open in another folder. Type ${a.exit} there, then paste this here and press Return`, copy }
      : { say: `First start ${a.name} in your project: paste this here and press Return`, copy };
  }

  /** The learner's own requests (Decide): the text to copy, or null while its checklist doesn't pass. */
  private requests = new Map<string, string | null>();

  /** Decide changed the learner's request for a step (undefined: back to the step's own). Shown again if on screen. */
  setRequest(stepId: string, text: string | null | undefined) {
    if (text === undefined ? !this.requests.has(stepId) : this.requests.get(stepId) === text) return;
    if (text === undefined) this.requests.delete(stepId);
    else this.requests.set(stepId, text);
    if (this.runner?.view().current?.id === stepId) void this.runner.reshow();
  }

  /** Coding AI prompts written for steps (by the teaching layer), for the bubble's Copy button. */
  private prompts = new Map<string, string>();

  /** The prompt for a step is ready: the bubble offers it to copy (shown again now if it's the step on screen). */
  setStepPrompt(stepId: string, prompt: string) {
    if (this.prompts.get(stepId) === prompt) return;
    this.prompts.set(stepId, prompt);
    if (this.runner?.view().current?.id === stepId) void this.runner.reshow();
  }

  private pathStamp = "";
  private pathAt = 0;

  /**
   * Asks the login shell again only when its start-up files changed (an installer added its folder), or every 10
   * minutes. Starting a shell that reads them can take a second with a big setup (oh-my-zsh, nvm). `force`: now.
   */
  private async refreshPathIfChanged(force = false) {
    const stamp = pathFilesStamp();
    if (!force && stamp === this.pathStamp && Date.now() - this.pathAt < 10 * 60_000) return;
    this.pathStamp = stamp;
    this.pathAt = Date.now();
    await this.refreshPath();
  }

  /** The user's shell PATH changes as they install things (Node, Claude Code): refresh it while guiding. */
  private async refreshPath() {
    this.path = mergePaths(await userPath(), this.path);
  }

  private async ensureAccessibility() {
    const helper = this.ax();
    this.accessibility = !!helper && (await helper.hasPermission().catch(() => false));
    if (helper && !this.accessibility) await helper.requestPermission().catch(() => false);
  }

  private warmed = false;
  /** Connects the helper to the Dock, Spotlight and the apps steps point at, once, so the first arrow isn't slow. */
  private async warmAx() {
    const helper = this.ax();
    if (this.warmed || !helper || !(await helper.hasPermission().catch(() => false))) return;
    this.warmed = true;
    // The apps most steps use first; the rest cost nothing unless they're running.
    const first = [dockIcon("Terminal").app, APPS.terminal, APPS.vscode, APPS.chrome, SPOTLIGHT.app];
    const rest = Object.values(APPS).filter((a) => !first.includes(a));
    await helper.warm([...first, ...rest]);
  }

  /** Asks macOS now (no prompt): for Settings, which shows the status before guiding ever starts. */
  async checkAccessibility(): Promise<boolean> {
    const now = !!(await this.ax()?.hasPermission().catch(() => false));
    if (now !== this.accessibility) {
      this.accessibility = now;
      if (this.started) void this.runner?.reshow(); // the card's permission line comes or goes
      this.push();
    }
    return now;
  }

  /**
   * Notices when the learner grants Accessibility in System Settings (no restart needed), and when macOS takes it away
   * while Gaide runs (the switch turned off, or an update that left an old switch behind): the card says so at once.
   */
  private async refreshAccessibility() {
    const now = !!(await this.ax()?.hasPermission().catch(() => false));
    if (now === this.accessibility) return;
    this.accessibility = now;
    if (now) await this.warmAx();
    else console.log("[guide] Accessibility permission lost");
    void this.runner?.reshow(); // the arrow can point now, or the card says why it can't
    this.push();
  }

  view(): GuideView {
    return {
      run: this.runner ? this.runner.view() : null,
      started: !!this.runner && this.started,
      githubUser: this.db.getState(GITHUB_USER),
      liveUrl: this.vars().liveUrl ?? null,
      projectDir: this.vars().project ?? null,
      projectsDir: this.projectsDir,
      accessibility: this.accessibility,
      aiConnected: this.observer.connected,
      lastChange: this.lastChange,
      alreadyDone: this.alreadyDone,
      coach: this.coachView(),
      look: this.look(),
    };
  }

  /** The coding AI finished a turn that changed files: record it (names and counts only). Explaining it is step 8. */
  private aiTurn(c: TurnChanges) {
    void this.runner?.sweep();
    // The learner's own typing (core/teach.ts isCodingAiTurn): nothing to record or explain. Explaining it cost an AI
    // call each, and said the coding AI made the learner's own change.
    const plan = this.activePlan();
    if (plan && !isCodingAiTurn(plan, this.currentStep())) return;
    const files = c.files.map((f) => ({ path: f.path, status: f.status, added: f.added, removed: f.removed }));
    this.lastChange = { at: c.at, files };
    const projectId = this.db.getState(ACTIVE);
    this.db.logEvent({
      projectId,
      stepId: this.runner?.view().current?.id ?? null,
      kind: "claude_changed",
      text: files.map((f) => f.path).join(" "),
      data: { files, diffChars: c.diff.length, truncated: c.truncated },
    });
    this.push();
    this.listener.turn?.(c);
  }

  /** One edit inside the coding AI's turn: only for a plan whose coding AI has hooks, and not the learner's own typing. */
  private aiEdit(c: Changes) {
    const plan = this.activePlan();
    if (!plan || !CODING_AIS[plan.codingAi]?.hooks || !isCodingAiTurn(plan, this.currentStep())) return;
    this.listener.edit?.(c);
  }

  private started = false;

  setListener(l: GuideListener) {
    this.listener = l;
  }

  /** The active project's plan (for the teaching layer). */
  activePlan() {
    const id = this.db.getState(ACTIVE);
    return id ? this.db.getPlan(id) : null;
  }

  /**
   * Lends the arrow to the teaching layer for `ms` (e.g. pointing at the file Claude changed), then points at the
   * current step again. `tip` null = the bubble alone, by the cursor.
   */
  async lendArrow(tip: { x: number; y: number } | null, text: string, ms: number) {
    // Only while actively guiding: a paused guide shows nothing on screen.
    const run = this.runner?.view();
    if (!this.started || !run || run.paused) return;
    clearTimeout(this.lendTimer);
    await this.pointer.point(tip, text);
    this.lendTimer = setTimeout(() => {
      const now = this.runner?.view();
      // Back to the step; or, if there's no step to show (paused, finished), away.
      if (now?.current && !now.paused) void this.runner!.reshow();
      else this.pointer.hide();
    }, ms);
  }

  /** Finds a target without switching apps (the teaching layer points at files with it). */
  locate(ref: TargetRef) {
    return this.locator().locate(ref);
  }

  /** Tells the teaching layer what changed since the last update. */
  private notify(view: GuideView) {
    const run = view.run;
    if (!run || !view.started) return;
    const stepId = run.current?.id ?? null;
    if (stepId !== this.lastStepId) {
      this.lastStepId = stepId;
      this.listener.stepShown?.(run.projectId, stepId);
      this.agent.clear(); // the step Gaide did is behind us
      this.touchActive();
      if (this.winAge++ >= 1) this.lastWin = null; // said once, with the step that came next
      if (this.guessAge++ >= 1) this.lastGuess = null;
      if (this.runAge++ >= 1) this.lastRun = null;
      // They said yes to all setup steps of this kind: Gaide does this one too (what it runs shows in the bubble and the window).
      if (this.db.getState(AUTO_SETUP) === "1" && !run.paused) queueMicrotask(() => void this.doSetup());
    }
    const detail = run.current?.detail ?? "";
    if (detail && detail !== this.lastDetail) this.listener.checked?.(detail);
    this.lastDetail = detail;
    // A milestone is done when its last open step was just finished.
    const plan = this.db.getPlan(run.projectId);
    if (plan && this.lastStatuses.size) {
      for (const m of plan.milestones) {
        const justFinished = m.steps.some((s) => s.status !== "todo" && this.lastStatuses.get(s.id) === "todo");
        if (justFinished && m.steps.every((s) => s.status !== "todo")) this.listener.milestoneDone?.(run.projectId, m.id);
      }
    }
    this.lastStatuses = new Map(run.steps.map((s) => [s.id, s.status]));
  }

  private push() {
    // Start watching as soon as the project folder (and then its Git repo) exists.
    if (this.started) {
      const plan = this.activePlan();
      const ai = plan?.codingAi ?? DEFAULT_CODING_AI;
      // No coding AI in the plan (the starter): no hooks written into the learner's project.
      const hooks = plan ? plansCodingAi(plan) && CODING_AIS[ai].hooks : CODING_AIS[ai].hooks;
      void this.observer.ensure(this.vars().project, hooks).then(() => this.send(this.view()));
    }
    const view = this.view();
    this.notify(view);
    this.send(view);
  }

  private async begin() {
    this.startReview();
    this.started = true;
    this.db.setState(GUIDING, "1");
    void this.learnGithub(this.db.getState(GITHUB_USER));
    await Promise.all([this.refreshPathIfChanged(true), this.ensureAccessibility()]);
    clearInterval(this.pathTimer);
    this.pathTimer = setInterval(() => {
      void this.refreshPathIfChanged();
      void this.runner?.sweep(); // things done while the guide was looking elsewhere
    }, 20_000);
    clearInterval(this.permissionTimer);
    this.permissionTimer = setInterval(() => void this.refreshAccessibility(), 3000);
    clearInterval(this.frontTimer);
    this.front = "";
    this.frontTimer = setInterval(() => void this.watchFront(), FRONT_MS);
    // Steps whose checks pass at the start tick off at once: count them, so the page can say why it isn't step 1.
    const doneCount = () => this.runner?.view().steps.filter((s) => s.status === "done").length ?? 0;
    const before = doneCount();
    await this.runner!.start();
    const after = this.runner?.view();
    const count = doneCount() - before;
    this.alreadyDone = after?.current && count > 0 ? { projectId: after.projectId, stepId: after.current.id, count } : null;
    this.push();
  }

  /** One cheap call: which app is in front. A change makes the runner look for the target at once. */
  private async watchFront() {
    // The helper answers one request at a time: behind a slow lookup, don't pile up more of these.
    if (this.frontAsking) return;
    this.frontAsking = true;
    const f = await this.ax()?.frontmost().catch(() => null);
    this.frontAsking = false;
    if (!f) return;
    const now = `${f.bundleId} ${f.pid}`;
    if (now === this.front) return;
    const first = !this.front;
    this.front = now;
    if (!first) this.runner?.look();
  }

  async resume() {
    if (!this.runner) return;
    if (!this.started) return this.begin();
    this.startReview();
    this.db.setState(GUIDING, "1");
    await this.runner.resume();
  }

  pause() {
    this.touchActive();
    this.runner?.pause();
    this.db.setState(GUIDING, null);
  }

  /** The plan editor changed the active project (or picked one before setup). */
  async planChanged(projectId: string) {
    if (!this.runner || this.runner.view().projectId !== projectId) {
      this.runner?.stop();
      this.runner = this.makeRunner(projectId);
      this.started = false;
    }
    await this.runner.refresh();
    this.push();
  }

  async skip() {
    await this.runner?.skip();
  }

  /** A click that came too soon after the step changed: the second half of a double click meant for the step before. */
  private tooSoon(): boolean {
    return (this.runner?.currentForMs ?? Infinity) < DOUBLE_CLICK_MS;
  }

  /** Skip or Done clicked in the window: as skip() and confirm(), but a double click doesn't also act on the next step. */
  async skipClicked() {
    if (!this.tooSoon()) await this.skip();
  }

  async confirmClicked(): Promise<boolean> {
    return this.tooSoon() ? false : this.confirm();
  }

  /** The learner says the current step is done (only for a step Gaide can't check by itself). */
  async confirm(): Promise<boolean> {
    return (await this.runner?.confirm()) ?? false;
  }

  recheck() {
    this.runner?.recheck();
  }

  /**
   * The card's Done button: a step Gaide can't check moves on (as Done in the window does); any other is checked
   * now, and moves on if it's done, or says at once what is still missing.
   */
  async doneClicked() {
    if (this.tooSoon()) return;
    if (this.runner?.view().current?.ask) await this.confirm();
    else this.runner?.checkNow();
  }

  setGithubUser(name: string): boolean {
    const v = name.trim().replace(/^@/, "");
    if (!GITHUB_NAME.test(v)) return false;
    this.db.setState(GITHUB_USER, v);
    this.runner?.recheck();
    this.push();
    void this.learnGithub(v);
    return true;
  }

  /** Forgets the active project (its data stays in the database). */
  reset() {
    this.trouble = null;
    this.runner?.stop();
    this.observer.stop();
    this.lastChange = null;
    this.runner = null;
    this.started = false;
    clearInterval(this.pathTimer);
    clearInterval(this.permissionTimer);
    clearInterval(this.frontTimer);
    this.db.setState(ACTIVE, null);
    this.db.setState(GUIDING, null);
    this.listener.reset?.();
    this.push();
  }

  stop() {
    this.runner?.stop();
    this.observer.stop();
    clearInterval(this.pathTimer);
    clearInterval(this.permissionTimer);
    clearInterval(this.frontTimer);
    clearTimeout(this.lendTimer);
  }
}
