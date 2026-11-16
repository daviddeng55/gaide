// Connects the step runner (core) to the real world: the overlay draws, the accessibility helper finds
// targets, the database keeps progress, and the project page shows the current step.
import { screen } from "electron";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { AxHelper } from "../core/ax.ts";
import { runCheck } from "../core/checks/run.ts";
import { knownDirs, mergePaths, userPath } from "../core/checks/shellPath.ts";
import type { GuideDb } from "../core/db.ts";
import { aiRunsElsewhere, aiWhere, appLabel, type AiSeen } from "../core/observe/aiOpen.ts";
import { CODING_AIS, DEFAULT_CODING_AI } from "../shared/codingAi.ts";
import { StepRunner, type First, type Located, type Locator, type Opener, type Pointer } from "../core/runner.ts";
import { githubIdentity, macFullName, type GithubIdentity } from "../core/setup/gitIdentity.ts";
import { OPEN_APP_HINT } from "../core/setup/milestone0.ts";
import { APPS, appWindow, dockIcon, isTargetName, OPENED_BY_CODE, openerText, SPOTLIGHT, TARGETS, targetFor, type Target } from "../core/targets.ts";
import type { GuideView } from "../shared/ipc.ts";
import { fillText, type Step, type TargetRef } from "../shared/plan.ts";
import { wantsPrompt } from "../core/teach.ts";
import { anchorPoint } from "../shared/pointing.ts";
import type { Overlay } from "./overlay.ts";
import { ProjectObserver, type TurnChanges } from "./observer.ts";

const ACTIVE = "activeProject";

/** What the teaching layer (main/teach.ts) hears from the guide. */
export type GuideListener = {
  stepShown?: (projectId: string, stepId: string | null) => void;
  milestoneDone?: (projectId: string, milestoneId: string) => void;
  checked?: (detail: string) => void;
  activity?: () => void;
  turn?: (c: TurnChanges) => void;
};
const GITHUB_USER = "githubUser";
/** How often to look whether the coding AI is open in the project, at most (the guide asks every couple of seconds). */
const AI_LOOK_MS = 1500;
/** "1" while the learner is being guided: if the app quits, it picks up at the same step next time (PRD §5.6). */
const GUIDING = "guiding";
/** GitHub usernames: letters, digits and single hyphens, up to 39 characters. */
export const GITHUB_NAME = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;

/** Finds targets with the accessibility helper. Never switches apps: if it can't see the app, it says so. */
export class AxLocator implements Locator {
  private ax: () => AxHelper | null;
  constructor(ax: () => AxHelper | null) {
    this.ax = ax;
  }

  private resolve(ref: TargetRef): Target | null {
    if ("name" in ref) return isTargetName(ref.name) ? TARGETS[ref.name] : null;
    if ("app" in ref) return appWindow(ref.app);
    const appName = Object.entries(APPS).find(([, a]) => a.bundleId === ref.bundleId)?.[0];
    const names: Record<string, string> = { vscode: "VS Code", terminal: "Terminal", chrome: "Chrome" };
    return { app: { bundleId: ref.bundleId }, appName: appName ? (names[appName] ?? appName) : ref.bundleId, query: ref.query, anchor: ref.anchor };
  }

  async locate(ref: TargetRef, depth = 0): Promise<Located> {
    const t = this.resolve(ref);
    if (!t) return { missing: "element", appName: "" };
    const helper = this.ax();
    if (!helper) return { missing: "element", appName: t.appName };
    if (!t.alts?.length) return this.locateIn(helper, t, depth);
    // The same job in other apps (iTerm, Safari, Cursor…): the app in front first, so the guide follows the learner's choice.
    const front = (await helper.frontmost().catch(() => null))?.bundleId;
    const all = [t, ...t.alts];
    const order = [...all.filter((c) => c.app.bundleId === front), ...all.filter((c) => c.app.bundleId !== front)];
    let open: Located | null = null;
    for (const c of order) {
      const r = await this.locateIn(helper, c, depth);
      if ("tip" in r) return r;
      if (r.missing !== "app") open ??= r; // running, but covered or without the element: say so for that app
    }
    return open ?? { missing: "app", appName: t.appName };
  }

  private async locateIn(helper: AxHelper, t: Target, depth: number): Promise<Located> {
    try {
      const el = (await helper.find(t.app, t.query, { limit: 1 })).elements[0];
      if (el?.frame) {
        const tip = anchorPoint(el.frame, t.anchor);
        if (await this.covered(helper, t, tip, el.ref)) return { missing: "covered", appName: t.appName };
        const area = { x: el.frame.x, y: el.frame.y, w: el.frame.w, h: el.frame.h };
        return t.query.caret ? { tip, typing: true, area } : { tip, area };
      }
      // Not showing (a closed panel): point at what brings it up, if we know.
      if (t.reveal && depth < 2) {
        const r = await this.locate({ name: t.reveal.name }, depth + 1);
        if ("tip" in r) return { tip: r.tip, say: t.reveal.say, area: r.area };
        if (r.missing === "covered") return r;
      }
      return { missing: "element", appName: t.appName };
    } catch (e) {
      // Not running, or no window on this desktop (macOS hides other desktops' windows).
      const app = /not running|no windows|no menu bar/.test((e as Error).message);
      return { missing: app ? "app" : "element", appName: t.appName };
    }
  }

  /**
   * Whether another app's window covers `tip` (the element is found, but you couldn't see or click it). Gaide's own
   * windows don't count: the overlay sits over everything and lets clicks through.
   */
  private async covered(helper: AxHelper, t: Target, tip: { x: number; y: number }, ref: number): Promise<boolean> {
    const hit = await helper.elementAt(tip.x, tip.y, ref).catch(() => null);
    if (!hit || hit.same || hit.inside || hit.pid === process.pid) return false;
    if (t.app.bundleId) return !!hit.bundleId && hit.bundleId !== t.app.bundleId;
    return false;
  }

  /** The app's Dock icon if it's in the Dock, else the Spotlight icon in the menu bar. */
  async opener(appName: string, why: "open" | "switch" = "open"): Promise<Opener | null> {
    const helper = this.ax();
    // A Python or Simulator window opens when their code runs: there's nothing to click to open it.
    if (!helper || !appName || OPENED_BY_CODE.has(appName)) return null;
    for (const [t, via] of [
      [dockIcon(appName), "dock"],
      [SPOTLIGHT, "spotlight"],
    ] as const) {
      const el = await helper
        .find(t.app, t.query, { limit: 1 })
        .then((r) => r.elements[0])
        .catch(() => undefined);
      if (el?.frame) return { tip: anchorPoint(el.frame), text: openerText(appName, via, why), area: { x: el.frame.x, y: el.frame.y, w: el.frame.w, h: el.frame.h } };
    }
    return null;
  }
}

export class GuideService {
  private db: GuideDb;
  private overlay: Overlay;
  private ax: () => AxHelper | null;
  private send: (view: GuideView) => void;
  private runner: StepRunner | null = null;
  private path = mergePaths(knownDirs().join(":"), process.env.PATH);
  private pathTimer: NodeJS.Timeout | undefined;
  private permissionTimer: NodeJS.Timeout | undefined;
  private accessibility = false;
  /** Where new project folders go (GAIDE_PROJECTS_DIR for development checks). */
  private projectsDir = process.env.GAIDE_PROJECTS_DIR ?? join(homedir(), "Projects");

  private observer: ProjectObserver;
  private lastChange: GuideView["lastChange"] = null;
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
    void macFullName().then((n) => (this.macName = n));
    void this.warmAx();
    this.observer = new ProjectObserver({
      eventsFile,
      onActivity: () => {
        this.runner?.recheck();
        this.listener.activity?.();
      },
      onTurn: (c) => this.aiTurn(c),
    });
    // Pick up the active project (paused) so Home can offer "Continue".
    const active = db.getState(ACTIVE);
    if (active && db.getPlan(active)) this.runner = this.makeRunner(active);
    else if (active) db.setState(ACTIVE, null);
  }

  private pointer: Pointer = {
    point: async (tip, text, opts) => {
      if (tip) return this.overlay.point(tip, text, { typing: opts?.typing, area: opts?.area, copy: opts?.copy });
      // Nothing to point at: the bubble alone, just below-right of the cursor.
      const c = screen.getCursorScreenPoint();
      return this.overlay.point({ x: c.x + 14, y: c.y + 18 }, text, { arrow: false, copy: opts?.copy });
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
    };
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

  private makeRunner(projectId: string): StepRunner {
    return new StepRunner({
      db: this.db,
      projectId,
      pointer: this.pointer,
      locator: new AxLocator(this.ax),
      checker: (check, vars) => runCheck(check, { vars, path: this.path, home: homedir() }),
      vars: () => this.vars(),
      onChange: () => this.push(),
      openAppHint: OPEN_APP_HINT,
      promptFor: (stepId) => this.prompts.get(stepId),
      before: (step) => this.aiFirst(step),
    });
  }

  /** Where the coding AI was last seen open (looked up at most this often: a few small programs run each time). */
  private aiSeen: { dir: string; ai: string; at: number; seen: AiSeen } | null = null;

  /**
   * On a step where they ask the coding AI for something, it has to be open in the project folder. Until it is, the
   * bubble says to start it there (with the command to copy) instead of the step. When it is open, but in another app
   * than the one the arrow points at (VS Code's terminal, not Terminal), the bubble says where to paste the prompt.
   */
  private async aiFirst(step: Step): Promise<First | null> {
    const plan = this.activePlan();
    const dir = this.vars().project;
    if (!plan || !dir || !existsSync(dir) || !wantsPrompt(plan, step)) return null;
    const now = Date.now();
    const id = plan.codingAi;
    if (this.aiSeen?.dir !== dir || this.aiSeen.ai !== id || now - this.aiSeen.at > AI_LOOK_MS) this.aiSeen = { dir, ai: id, at: now, seen: await aiWhere(dir, id) };
    const { where, apps } = this.aiSeen.seen;
    const a = CODING_AIS[id];
    if (where === "here") {
      const t = targetFor(step);
      const app = aiRunsElsewhere(t && "name" in t ? t.name : undefined, apps);
      if (!app) return null;
      const place = appLabel(app);
      return { say: `Not here: ${a.name} is open in ${place}${place === "VS Code" ? "'s terminal" : ""}. Paste the prompt there and press Return`, copy: this.prompts.get(step.id) };
    }
    const copy = fillText(`cd {project} && ${a.command}`, this.vars());
    return where === "elsewhere"
      ? { say: `${a.name} is open in another folder. Type ${a.exit} there, then paste this here and press Return`, copy }
      : { say: `First start ${a.name} in your project: paste this here and press Return`, copy };
  }

  /** Coding AI prompts written for steps (by the teaching layer), for the bubble's Copy button. */
  private prompts = new Map<string, string>();

  /** The prompt for a step is ready: the bubble offers it to copy (shown again now if it's the step on screen). */
  setStepPrompt(stepId: string, prompt: string) {
    if (this.prompts.get(stepId) === prompt) return;
    this.prompts.set(stepId, prompt);
    if (this.runner?.view().current?.id === stepId) void this.runner.reshow();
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
      this.push();
    }
    return now;
  }

  /** Notices when the learner grants Accessibility in System Settings (no restart needed). */
  private async refreshAccessibility() {
    if (this.accessibility) return;
    const now = !!(await this.ax()?.hasPermission().catch(() => false));
    if (now) {
      this.accessibility = true;
      await this.warmAx();
      void this.runner?.reshow(); // the arrow can point now, instead of the bubble alone
      this.push();
    }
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
    };
  }

  /** The coding AI finished a turn that changed files: record it (names and counts only). Explaining it is step 8. */
  private aiTurn(c: TurnChanges) {
    void this.runner?.sweep();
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
    return new AxLocator(this.ax).locate(ref);
  }

  /** Tells the teaching layer what changed since the last update. */
  private notify(view: GuideView) {
    const run = view.run;
    if (!run || !view.started) return;
    const stepId = run.current?.id ?? null;
    if (stepId !== this.lastStepId) {
      this.lastStepId = stepId;
      this.listener.stepShown?.(run.projectId, stepId);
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
      const active = this.db.getState(ACTIVE);
      const ai = (active && this.db.codingAi(active)) || DEFAULT_CODING_AI;
      void this.observer.ensure(this.vars().project, CODING_AIS[ai].hooks).then(() => this.send(this.view()));
    }
    const view = this.view();
    this.notify(view);
    this.send(view);
  }

  private async begin() {
    this.started = true;
    this.db.setState(GUIDING, "1");
    void this.learnGithub(this.db.getState(GITHUB_USER));
    await Promise.all([this.refreshPath(), this.ensureAccessibility()]);
    clearInterval(this.pathTimer);
    this.pathTimer = setInterval(() => {
      void this.refreshPath();
      void this.runner?.sweep(); // things done while the guide was looking elsewhere
    }, 20_000);
    clearInterval(this.permissionTimer);
    this.permissionTimer = setInterval(() => void this.refreshAccessibility(), 3000);
    await this.runner!.start();
    this.push();
  }

  async resume() {
    if (!this.runner) return;
    if (!this.started) return this.begin();
    this.db.setState(GUIDING, "1");
    await this.runner.resume();
  }

  pause() {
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

  recheck() {
    this.runner?.recheck();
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
    this.runner?.stop();
    this.observer.stop();
    this.lastChange = null;
    this.runner = null;
    this.started = false;
    clearInterval(this.pathTimer);
    clearInterval(this.permissionTimer);
    this.db.setState(ACTIVE, null);
    this.db.setState(GUIDING, null);
    this.push();
  }

  stop() {
    this.runner?.stop();
    this.observer.stop();
    clearInterval(this.pathTimer);
    clearInterval(this.permissionTimer);
    clearTimeout(this.lendTimer);
  }
}
