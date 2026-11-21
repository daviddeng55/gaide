// Projects (PRD §5.1–5.2, §5.7) in the main process: the home page's list, the new-project picker, the active
// project's plan editor and finish line. Tells the guide whenever the active project or its plan changes.
import { ML_ONLY } from "../shared/focus.ts";
import { existsSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { ZodError } from "zod";
import type { AiClient } from "../core/ai/client.ts";
import { runCheck } from "../core/checks/run.ts";
import type { GuideDb, NewMilestone, NewStep } from "../core/db.ts";
import { memoryFor } from "../core/memory.ts";
import { Pictures } from "../core/pictures.ts";
import { testReport } from "../core/report.ts";
import { generateIdeas, generatePlan, isTutorStack, replan } from "../core/planner.ts";
import { drawsPreviews, generatePreview } from "../core/preview.ts";
import { setupMilestone, slugify } from "../core/setup/milestone0.ts";
import { practiceMilestone, startMilestone } from "../core/setup/start.ts";
import { isStarter, STARTER_IDEA, STARTER_PROFILE, mlToolsMilestone, starterMilestones, starterSetup } from "../core/setup/starter.ts";
import { toolsMilestone } from "../core/setup/tools.ts";
import { cleanLiveUrl, draftWrapUp, sessionRecord, type WrapUp } from "../core/wrapup.ts";
import type { HomeView, IdeaPreview, PlanEdit, PlanView } from "../shared/ipc.ts";
import { CODING_AI_IDS, DEFAULT_CODING_AI, nameCodingAi, type CodingAiId } from "../shared/codingAi.ts";
import { currentStep, ProfileSchema, SETUP_ONLY_PITCH, type Profile, type ProjectIdea } from "../shared/plan.ts";

const ACTIVE = "activeProject";
const PROFILE = "picker.profile";
/** The coding AI picked last: new projects build with it too. */
const LAST_CODING_AI = "codingAi.last";

/** Last time's answers, read through the schema so answers saved before a new field (like `skills`) get its default. */
function savedProfile(saved: string | null | undefined): Profile | null {
  if (!saved) return null;
  try {
    return ProfileSchema.safeParse(JSON.parse(saved)).data ?? null;
  } catch {
    return null;
  }
}


/** The finish line's state for one project (kept while the app runs). */
type Finish = { liveOk: boolean | null; liveNote: string; draft: WrapUp | null; saved: boolean };
const noFinish = (): Finish => ({ liveOk: null, liveNote: "", draft: null, saved: false });

export class ProjectService {
  private db: GuideDb;
  private ai: AiClient;
  private aiReady: () => boolean;
  private sendPlan: (v: PlanView) => void;
  private sendHome: (v: HomeView) => void;
  /** The active project changed, or its plan did: the guide re-reads it. */
  private changed: (projectId: string) => void;
  /** A project was removed: if it was the active one, the guide lets go of it. */
  private removed: (projectId: string) => void;
  private setGuideLiveUrl: (url: string) => void;
  private ideas: ProjectIdea[] = [];
  private previews: IdeaPreview[] = [];
  /** Goes up each time the ideas change, so a preview that arrives late for old ideas is dropped. */
  private previewRound = 0;
  private previousTitles: string[] = [];
  private busy: PlanView["busy"] = null;
  private error = "";
  private finish = new Map<string, Finish>();
  private projectsDir = process.env.GAIDE_PROJECTS_DIR ?? join(homedir(), "Projects");
  /** Copies of the pictures the learner's code drew. None without a folder for them (tests). */
  private pictures: Pictures | null;

  constructor(o: {
    db: GuideDb;
    ai: AiClient;
    aiReady: () => boolean;
    sendPlan: (v: PlanView) => void;
    sendHome: (v: HomeView) => void;
    changed: (projectId: string) => void;
    removed: (projectId: string) => void;
    setLiveUrl: (url: string) => void;
    picturesDir?: string;
  }) {
    this.db = o.db;
    this.ai = o.ai;
    this.aiReady = o.aiReady;
    this.sendPlan = o.sendPlan;
    this.sendHome = o.sendHome;
    this.changed = o.changed;
    this.removed = o.removed;
    this.setGuideLiveUrl = o.setLiveUrl;
    this.pictures = o.picturesDir ? new Pictures(o.picturesDir) : null;
  }

  /** The test report of the open project (src/core/report.ts), or null if none is open. */
  testReport(version: string): { title: string; text: string } | null {
    const id = this.activeId();
    const plan = id ? this.db.getPlan(id) : null;
    if (!plan) return null;
    const events = [...this.db.events({ projectId: plan.id, limit: 100_000 }), ...this.db.events({ kinds: ["ai_call", "ai_error"], limit: 100_000 })];
    return { title: plan.idea.title, text: testReport({ plan, events, version, home: homedir(), now: new Date() }) };
  }

  private activeId() {
    return this.db.getState(ACTIVE);
  }

  private finishFor(id: string): Finish {
    if (!this.finish.has(id)) this.finish.set(id, noFinish());
    return this.finish.get(id)!;
  }

  // ---------- views ----------

  home(): HomeView {
    const active = this.activeId();
    const projects = this.db.listProjects().map((p) => {
      const plan = this.db.getPlan(p.id);
      const cur = plan ? currentStep(plan) : null;
      return {
        id: p.id,
        title: p.title,
        pitch: plan?.idea.pitch ?? "",
        done: p.done,
        skipped: plan ? plan.milestones.reduce((n, m) => n + m.steps.filter((s) => s.status === "skipped").length, 0) : 0,
        total: p.total,
        currentStep: cur?.step.title ?? null,
        currentMilestone: cur?.milestone.title ?? null,
        steps: plan ? plan.milestones.flatMap((m) => m.steps.map((s) => ({ title: s.title, status: s.status, milestone: m.title }))) : [],
        updatedAt: p.updatedAt,
        active: p.id === active,
        folder: plan?.projectDir ? plan.projectDir.replace(homedir(), "~") : null,
      };
    });
    return { projects, aiReady: this.aiReady() };
  }

  view(): PlanView {
    const id = this.activeId();
    const plan = id ? this.db.getPlan(id) : null;
    const saved = this.db.getState(PROFILE);
    const f = id ? this.finishFor(id) : noFinish();
    return {
      profile: savedProfile(saved),
      ideas: this.ideas,
      previews: this.previews,
      busy: this.busy,
      error: this.error,
      plan,
      picked: !!plan?.milestones.some((m) => m.kind === "build"),
      aiReady: this.aiReady(),
      memory: plan ? memoryFor(this.db, plan.id) : null,
      pictures: plan && this.pictures ? this.pictures.forPlan(plan) : [],
      wrapup: {
        liveUrl: plan ? this.db.getState(`liveUrl:${plan.id}`) : null,
        liveOk: f.liveOk,
        liveNote: f.liveNote,
        draft: f.draft,
        readmeExists: !!plan?.projectDir && existsSync(join(plan.projectDir, "README.md")),
        saved: f.saved,
      },
    };
  }

  /** Sends both views (the home list shows progress, so it changes with the plan). */
  push() {
    this.sendPlan(this.view());
    this.sendHome(this.home());
  }

  /** Runs one AI job at a time and turns failures into a message. */
  private async job(kind: NonNullable<PlanView["busy"]>, fn: () => Promise<void>): Promise<boolean> {
    if (this.busy) return false;
    this.busy = kind;
    this.error = "";
    this.push();
    try {
      await fn();
      return true;
    } catch (e) {
      this.error = (e as Error).message;
      return false;
    } finally {
      this.busy = null;
      this.push();
    }
  }

  // ---------- projects ----------

  /** Makes `id` the active project: the one the guide follows and the project page shows. */
  open(id: string) {
    if (!this.db.getPlan(id)) return;
    if (this.activeId() !== id) {
      this.db.setState(ACTIVE, id);
      this.changed(id);
    }
    this.error = "";
    this.push();
  }

  /** Removes a project from Gaide. Its folder (the learner's code) is never touched. */
  remove(id: string) {
    if (this.activeId() === id) {
      this.db.setState(ACTIVE, null);
      this.removed(id);
    }
    this.db.deleteProject(id);
    this.finish.delete(id);
    this.pictures?.remove(id);
    this.push();
  }

  /** ~/Projects/<slug>, or <slug>-2, -3… if that folder exists or another project already uses it. */
  private freeFolder(title: string): string {
    const used = new Set(this.db.listProjects().map((p) => this.db.getPlan(p.id)?.projectDir));
    const base = slugify(title);
    for (let n = 1; ; n++) {
      const dir = join(this.projectsDir, n === 1 ? base : `${base}-${n}`);
      if (!used.has(dir) && !existsSync(dir)) return dir;
    }
  }

  /** Setup first, no AI needed: a project with only milestone 0, which a picked idea fills in later. */
  startSetupOnly(): string {
    const existing = this.activeSetupOnly();
    if (existing) return existing;
    const id = this.db.createPlan({
      idea: { title: "Your first project", pitch: SETUP_ONLY_PITCH, whyItFits: "", skillsTaught: [], estimatedHours: 1, finishedLooksLike: "", stack: "web" },
      profile: { interests: ["(not chosen yet)"], dailyApps: [], skills: [], hoursPerWeek: 3 },
      projectDir: this.freeFolder("my-first-project"),
      codingAi: this.lastCodingAi(),
      milestones: [setupMilestone(this.lastCodingAi())],
    });
    this.db.setState(ACTIVE, id);
    this.changed(id);
    this.push();
    return id;
  }

  /**
   * The starter project (PRD §5.1): fully scripted, no AI. A starter that isn't finished yet is opened again rather
   * than made twice.
   */
  startStarter(): string {
    const open = this.db.listProjects().find((p) => {
      const plan = this.db.getPlan(p.id);
      return plan && isStarter(plan) && currentStep(plan);
    });
    const id =
      open?.id ??
      this.db.createPlan({
        idea: STARTER_IDEA,
        profile: STARTER_PROFILE,
        projectDir: this.freeFolder("digits-starter"),
        codingAi: this.lastCodingAi(),
        milestones: starterMilestones(),
      });
    if (this.activeId() !== id) {
      this.db.setState(ACTIVE, id);
      this.changed(id);
    }
    this.push();
    return id;
  }

  private lastCodingAi(): CodingAiId {
    const v = this.db.getState(LAST_CODING_AI);
    return (CODING_AI_IDS as readonly string[]).includes(v ?? "") ? (v as CodingAiId) : DEFAULT_CODING_AI;
  }

  /** The active project builds with another coding AI (its setup steps and words change), and so do new ones. */
  setCodingAi(raw: string) {
    if (!(CODING_AI_IDS as readonly string[]).includes(raw)) return;
    const ai = raw as CodingAiId;
    this.db.setState(LAST_CODING_AI, ai);
    const id = this.activeId();
    if (id) {
      this.db.setCodingAi(id, ai);
      this.changed(id);
    }
    this.push();
  }

  /** The active project, if it's a setup-only one still waiting for its idea. */
  private activeSetupOnly(): string | null {
    const id = this.activeId();
    const plan = id ? this.db.getPlan(id) : null;
    return plan && plan.idea.pitch === SETUP_ONLY_PITCH && !plan.milestones.some((m) => m.kind === "build") ? plan.id : null;
  }

  // ---------- the picker ----------

  async ideasFor(profile: Profile, tweak?: string) {
    const parsed = ProfileSchema.safeParse(profile);
    if (!parsed.success) {
      this.error = "Add at least one interest (and hours between 1 and 40).";
      return this.push();
    }
    const p = parsed.data;
    this.db.setState(PROFILE, JSON.stringify(p));
    await this.job("ideas", async () => {
      this.ideas = await generateIdeas(this.ai, p, { previousTitles: this.previousTitles, tweak: tweak?.trim() || undefined });
      this.previousTitles.push(...this.ideas.map((i) => i.title));
      this.startPreviews();
    });
  }

  /**
   * One preview call per idea, all at the same time, after the cards are shown: nobody waits for them. Each card
   * gets its picture when its call is done. With a slow (local) AI there are no previews: the cards keep the sketch.
   */
  private startPreviews() {
    const round = ++this.previewRound;
    const ideas = this.ideas;
    if (ML_ONLY || !drawsPreviews(this.ai.providerName())) {
      this.previews = ideas.map(() => ({ state: "none" }));
      return;
    }
    this.previews = ideas.map(() => ({ state: "loading" }));
    ideas.forEach((idea, i) => {
      void generatePreview(this.ai, idea).then((html) => {
        if (round !== this.previewRound) return;
        this.previews[i] = html ? { state: "ready", html } : { state: "none" };
        this.push();
      });
    });
  }

  private dropPreviews() {
    this.previewRound++;
    this.previews = [];
  }

  /** Picks idea `index`: a new project (setup first, then its plan), now the active one. Returns its id. */
  async pick(index: number): Promise<string | null> {
    const idea = this.ideas[index];
    const profile = savedProfile(this.db.getState(PROFILE));
    if (!idea || !profile) return null;
    let id: string | null = null;
    let dropped: string[] = [];
    const ok = await this.job("plan", async () => {
      const plan = await generatePlan(this.ai, idea, profile);
      dropped = plan.dropped;
      const waiting = this.activeSetupOnly();
      if (isTutorStack(idea.stack)) {
        // A tutor plan: the learner types the code. Setup is the starter's (no coding AI; steps already done on this
        // Mac tick off). After a setup done first, only Python and the ML tools are still to come.
        if (waiting) {
          const setup = this.db.getPlan(waiting)!.milestones.find((m) => m.kind === "setup")!;
          this.db.setIdea(waiting, idea, profile);
          this.db.replaceMilestonesAfter(waiting, setup.id, [mlToolsMilestone(), ...plan.milestones]);
          id = waiting;
        } else {
          id = this.db.createPlan({ idea, profile, projectDir: this.freeFolder(idea.title), codingAi: this.lastCodingAi(), milestones: [starterSetup(), ...plan.milestones] });
          this.db.setState(ACTIVE, id);
        }
        this.ideas = [];
        this.dropPreviews();
        this.previousTitles = [];
        this.changed(id);
        return;
      }
      // The plan was written while another project was open, maybe for another coding AI: name this one's.
      const ai = waiting ? (this.db.codingAi(waiting) ?? this.lastCodingAi()) : this.lastCodingAi();
      // Pre-written: the tools this kind of project needs, then the project's start. After them, the AI's plan.
      const practice = practiceMilestone(idea.stack);
      // No optional Docker milestone any more (PRD v2: no Docker).
      const after = [toolsMilestone(idea.stack), startMilestone(idea.stack, idea.title, ai), ...(practice ? [practice] : []), ...named(plan.milestones, ai)];
      if (waiting) {
        // Setup was done first: the idea and its plan go into that same project (and its folder, if already made).
        const setup = this.db.getPlan(waiting)!.milestones.find((m) => m.kind === "setup")!;
        this.db.setIdea(waiting, idea, profile);
        this.db.replaceMilestonesAfter(waiting, setup.id, after);
        id = waiting;
      } else {
        id = this.db.createPlan({ idea, profile, projectDir: this.freeFolder(idea.title), codingAi: ai, milestones: [setupMilestone(ai), ...after] });
        this.db.setState(ACTIVE, id);
      }
      this.ideas = [];
      this.dropPreviews();
      this.previousTitles = [];
      this.changed(id);
    });
    if (ok) this.droppedNote(dropped);
    this.push();
    return ok ? id : null;
  }

  /** Steps the AI couldn't give a valid check, named so the learner can add them back by hand. */
  private droppedNote(dropped: string[]) {
    if (dropped.length) this.error = `Left out ${dropped.length === 1 ? "a step" : `${dropped.length} steps`} Gaide couldn't check: ${dropped.join("; ")}. You can add them back with "Add step".`;
  }

  /** A fresh picker (the saved answers stay filled in). */
  newIdeas() {
    this.ideas = [];
    this.dropPreviews();
    this.previousTitles = [];
    this.error = "";
    this.push();
  }

  // ---------- the plan editor ----------

  async replanAfter(milestoneId: string, note: string) {
    const id = this.activeId();
    if (!id) return;
    let dropped: string[] = [];
    const ok = await this.job("replan", async () => {
      const plan = this.db.getPlan(id)!;
      const index = plan.milestones.findIndex((m) => m.id === milestoneId);
      if (index < 0) throw new Error("That milestone isn't in the plan anymore.");
      const r = await replan(this.ai, plan, index, note);
      dropped = r.dropped;
      this.db.replaceMilestonesAfter(id, milestoneId, r.milestones);
      this.changed(id);
    });
    if (ok) {
      this.droppedNote(dropped);
      this.push();
    }
  }

  /** One edit from the editor. Invalid edits (e.g. a step without a valid check) are refused with a message. */
  edit(e: PlanEdit) {
    const id = this.activeId();
    if (!id) return;
    this.error = "";
    try {
      switch (e.op) {
        case "updateStep":
          this.db.updateStep(e.stepId, e.patch);
          break;
        case "addStep":
          this.db.addStep(e.milestoneId, e.step as NewStep, e.position);
          break;
        case "deleteStep":
          this.db.deleteStep(e.stepId);
          break;
        case "reopenStep":
          this.db.setStepStatus(e.stepId, "todo");
          break;
        case "moveStep":
          this.db.moveStep(e.stepId, e.milestoneId, e.position);
          break;
        case "updateMilestone":
          this.db.updateMilestone(e.milestoneId, e.patch);
          break;
        case "addMilestone":
          this.db.addMilestone(id, { title: e.title, goal: "", kind: "build", steps: [] }, e.position);
          break;
        case "deleteMilestone":
          this.db.deleteMilestone(e.milestoneId);
          break;
        case "moveMilestone":
          this.db.moveMilestone(e.milestoneId, e.position);
          break;
      }
      this.changed(id);
    } catch (err) {
      const why = err instanceof ZodError ? err.issues[0]?.message : (err as Error).message;
      this.error = `That change wasn't saved: ${(why ?? "it isn't valid").slice(0, 200)}.`;
    }
    this.push();
  }

  // ---------- the finish line (PRD §5.7) ----------

  /** Saves the live link and checks that it answers. */
  async setLiveUrl(raw: string): Promise<boolean> {
    const id = this.activeId();
    if (!id) return false;
    const f = this.finishFor(id);
    const url = cleanLiveUrl(raw);
    if (!url) {
      Object.assign(f, { liveOk: false, liveNote: "That isn't a web address. It starts with https://" });
      this.push();
      return false;
    }
    this.setGuideLiveUrl(url);
    const r = await runCheck({ kind: "http", url }, { vars: {}, path: process.env.PATH ?? "", timeoutMs: 8000 });
    Object.assign(f, { liveOk: r.ok, liveNote: r.ok ? "It's live: anyone can open it." : `Saved, but it didn't load yet (${r.detail}). A new deploy can take a minute.` });
    this.push();
    return r.ok;
  }

  async draftWrapUp() {
    const id = this.activeId();
    if (!id) return;
    await this.job("wrapup", async () => {
      const plan = this.db.getPlan(id)!;
      const record = await sessionRecord(this.db, plan, this.db.getState(`liveUrl:${id}`));
      Object.assign(this.finishFor(id), { draft: await draftWrapUp(this.ai, record), saved: false });
    });
  }

  /** Writes the drafted README into the project. Never replaces an existing one unless asked. */
  saveReadme(overwrite: boolean) {
    const id = this.activeId();
    const plan = id ? this.db.getPlan(id) : null;
    const f = id ? this.finishFor(id) : null;
    if (!plan?.projectDir || !f?.draft || !existsSync(plan.projectDir)) return;
    const path = join(plan.projectDir, "README.md");
    if (existsSync(path) && !overwrite) {
      this.error = "There's already a README.md in your project. Choose Replace to overwrite it.";
      return this.push();
    }
    writeFileSync(path, f.draft.readme.endsWith("\n") ? f.draft.readme : f.draft.readme + "\n");
    f.saved = true;
    this.error = "";
    this.push();
  }
}

/** Milestones' words for coding AI `id` ("Ask Claude Code …" → "Ask Codex …"). */
function named(ms: NewMilestone[], id: CodingAiId): NewMilestone[] {
  const n = (t: string) => nameCodingAi(t, id);
  return ms.map((m) => ({
    ...m,
    steps: m.steps.map((s) => ({ ...s, title: n(s.title), instructions: n(s.instructions), whyItMatters: n(s.whyItMatters), doneWhen: n(s.doneWhen), bubble: n(s.bubble), copyText: s.copyText && n(s.copyText), expect: s.expect && n(s.expect) })),
  }));
}
