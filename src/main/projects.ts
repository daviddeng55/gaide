// Projects (PRD §5.1–5.2, §5.7) in the main process: the home page's list, the new-project picker, the active
// project's plan editor and finish line. Tells the guide whenever the active project or its plan changes.
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { ZodError } from "zod";
import type { AiClient } from "../core/ai/client.ts";
import { runCheck } from "../core/checks/run.ts";
import type { GuideDb, NewMilestone, NewStep } from "../core/db.ts";
import { COURSES, courseById, importsOf, type Course } from "../core/courses/index.ts";
import { memoryFor } from "../core/memory.ts";
import { Pictures } from "../core/pictures.ts";
import { testReport } from "../core/report.ts";
import { skillsFrom, type SkillView } from "../core/skills.ts";
import { generateIdeas, generatePlan, isTutorStack, replan, writeOutline, writePart } from "../core/planner.ts";
import { OutlineSchema, toTutorMilestones, type Outline, type TutorMilestone, type TutorStep } from "../core/tutorPlan.ts";
import { codingAiStepRole, codingAiSteps, type CodingAiRole } from "../core/setup/milestone0.ts";
import { readScores, scoresKey } from "../core/scores.ts";
import { isMode, type Mode } from "../shared/mode.ts";
import { generatePreview } from "../core/preview.ts";
import { setupMilestone, slugify } from "../core/setup/milestone0.ts";
import { practiceMilestone, startMilestone } from "../core/setup/start.ts";
import { isStarter, STARTER_IDEA, STARTER_PROFILE, mlToolsMilestone, packagesStep, starterMilestones, starterSetup } from "../core/setup/starter.ts";
import { toolsMilestone } from "../core/setup/tools.ts";
import { cleanLiveUrl } from "../core/wrapup.ts";
import type { ChapterView, HomeView, ProjectSummary, IdeaPreview, PlanEdit, PlanView } from "../shared/ipc.ts";
import { CODING_AI_IDS, DEFAULT_CODING_AI, nameCodingAi, type CodingAiId } from "../shared/codingAi.ts";
import { currentStep, isWritingStep, ProfileSchema, WRITING_PATH, SETUP_ONLY_PITCH, type Plan, type Profile, type ProjectIdea } from "../shared/plan.ts";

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


/** A step's fields that a mode switch makes again (src/main/projects.ts setMode). */
const STEP_FIELDS = ["title", "instructions", "whyItMatters", "doneWhen", "estimatedMinutes", "searchTerms", "check", "target", "bubble", "copyText", "expect", "solution", "think", "look", "explain", "notes", "owner", "recall", "tutor"] as const satisfies readonly (keyof NewStep)[];

/** The finish line's state for one project (kept while the app runs). */
type Finish = { liveOk: boolean | null; liveNote: string };
const noFinish = (): Finish => ({ liveOk: null, liveNote: "" });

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
  /** The course being written part by part while the learner works (one at a time). */
  private writing: { projectId: string; done: number; total: number; error: string } | null = null;
  /** Settles when the writing started last is done or stopped (tests and checks wait on it). */
  private written: Promise<void> = Promise.resolve();
  /** Ideas whose preview was asked for once already (a failed one isn't asked again). */
  private previewAsked = new Set<string>();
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

  /** Your skills, across every project (core/skills.ts). */
  skills(): SkillView[] {
    return skillsFrom(this.db.listProjects().flatMap((p) => this.db.getPlan(p.id) ?? []));
  }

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
        chapter: plan ? this.chapterAt(plan) : null,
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
      writing: id ? this.writingView(id) : null,
      plan,
      mode: plan ? this.modeOf(plan) : null,
      chapters: plan ? this.chaptersView(plan) : null,
      picked: !!plan?.milestones.some((m) => m.kind === "build"),
      aiReady: this.aiReady(),
      courses: COURSES.map((c) => {
        // A course in chapters: the counts and the plan are chapter 1's (what a new project starts with); the hours are all of it.
        const first = c.chapters.length ? c.chapters[0]!.milestones : c.milestones;
        const steps = first.reduce((n, m) => n + m.steps.length, 0);
        return {
          id: c.id,
          title: c.idea.title,
          pitch: c.idea.pitch,
          whyItFits: c.idea.whyItFits,
          finished: c.idea.finishedLooksLike,
          skills: c.idea.skillsTaught,
          parts: first.length,
          steps,
          hours: c.chapters.length ? c.chapters.reduce((h, ch) => h + ch.hours, 0) : Math.max(1, Math.round(steps / 9)),
          outline: first.map((m) => ({ title: m.title, goal: m.goal, steps: m.steps.map((st) => st.title) })),
          chapters: c.chapters.length ? c.chapters.map((ch) => ({ title: ch.title, goal: ch.goal, hours: ch.hours, written: ch.milestones.length > 0 })) : null,
        };
      }),
      memory: plan ? memoryFor(this.db, plan.id) : null,
      pictures: plan && this.pictures ? this.pictures.forPlan(plan) : [],
      scores: plan ? readScores(this.db.getState(scoresKey(plan.id))).map(({ step, label, value, lowerIsBetter, unit }) => ({ step, label, value, lowerIsBetter, ...(unit ? { unit } : {}) })) : [],
      wrapup: {
        liveUrl: plan ? this.db.getState(`liveUrl:${plan.id}`) : null,
        liveOk: f.liveOk,
        liveNote: f.liveNote,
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
      // A shape error is Gaide's own bug, not something the learner can act on: plain words, the detail to the log.
      if (e instanceof ZodError) {
        console.error(`plan ${kind}: a part didn't fit`, e.issues);
        this.error = "Gaide wrote a part of the plan it couldn't save (a bug on our side). Please try again.";
      } else this.error = (e as Error).message;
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

  /**
   * Who writes the project's code, or null for a plan that can't switch (the starter, a plan from before tutor plans
   * kept their AI steps). Saved at the pick; else read from the steps.
   */
  modeOf(plan: Plan): Mode | null {
    const build = plan.milestones.filter((m) => m.kind === "build").flatMap((m) => m.steps);
    if (!build.some((s) => s.tutor)) return null;
    const saved = this.db.getState(`mode:${plan.id}`);
    if (isMode(saved)) return saved;
    return build.some((s) => s.owner === "codingAi") ? "claude" : "hand";
  }

  /**
   * Who writes the active project's code from now on. The steps still to do are made again from the AI's own steps
   * (done and skipped ones stay as they are); setup gets the coding AI's steps, or loses the ones not done yet.
   */
  setMode(raw: unknown) {
    const id = this.activeId();
    const plan = id ? this.db.getPlan(id) : null;
    if (!id || !plan || !isMode(raw) || this.modeOf(plan) === null || this.modeOf(plan) === raw) return;
    const build = plan.milestones.filter((m) => m.kind === "build");
    const ms: TutorMilestone[] = build.map((m) => ({ title: m.title, goal: m.goal, steps: m.steps.filter((s) => s.tutor).map((s) => JSON.parse(s.tutor!) as TutorStep) }));
    // A course in chapters: the packages its added chapters installed, which a request to the coding AI may use.
    const cs = this.chapterState(id);
    const made = toTutorMilestones(ms, new Map(), raw, plan.codingAi, cs ? importsOf(cs.course, cs.state.ids.length) : []).flatMap((m) => m.steps);
    build
      .flatMap((m) => m.steps.filter((s) => s.tutor))
      .forEach((s, i) => {
        const next = made[i];
        // Every field, so one the other mode has and this one hasn't (a solution, a step's notes) goes.
        if (s.status === "todo" && next) this.db.updateStep(s.id, Object.fromEntries(STEP_FIELDS.map((k) => [k, next[k]])));
      });
    const setup = plan.milestones.find((m) => m.kind === "setup");
    if (setup && raw === "claude") {
      const steps = codingAiSteps(plan.codingAi);
      for (const role of ["install", "signIn", "leave", "start"] as CodingAiRole[]) if (!setup.steps.some((s) => codingAiStepRole(s) === role)) this.db.addStep(setup.id, steps[role]);
    } else if (setup) for (const s of setup.steps) if (codingAiStepRole(s) && s.status === "todo") this.db.deleteStep(s.id);
    this.db.setState(`mode:${id}`, raw);
    this.changed(id);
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
   * Previews are drawn only for a card the learner clicks: one AI call each, not three for every suggestion. A free
   * Gemini key allows only a few calls a day, and the plan needs them. Until then the cards keep the sketch.
   */
  private startPreviews() {
    this.previewRound++;
    this.previews = this.ideas.map(() => ({ state: "none" }));
  }

  previewFor(i: number) {
    const idea = this.ideas[i];
    if (!idea || !this.ai.providerName() || this.busy || this.previews[i]?.state !== "none" || this.previewAsked.has(idea.title)) return;
    this.previewAsked.add(idea.title);
    const round = this.previewRound;
    this.previews[i] = { state: "loading" };
    this.push();
    void generatePreview(this.ai, idea).then((html) => {
      if (round !== this.previewRound) return;
      this.previews[i] = html ? { state: "ready", html } : { state: "none" };
      this.push();
    });
  }

  private dropPreviews() {
    this.previewRound++;
    this.previews = [];
  }

  /**
   * A tutor plan's project. Setup is the starter's (steps already done on this Mac tick off), with the coding AI in
   * "claude" mode. After a setup done first (`waiting`), only Python and the ML tools are still to come. Returns its id.
   */
  private startTutor(idea: ProjectIdea, profile: Profile, milestones: NewMilestone[], mode: Mode, ai: CodingAiId, waiting: string | null): string {
    const withAi = mode === "claude" ? ai : undefined;
    let id: string;
    if (waiting) {
      const setup = this.db.getPlan(waiting)!.milestones.find((m) => m.kind === "setup")!;
      this.db.setIdea(waiting, idea, profile);
      this.db.replaceMilestonesAfter(waiting, setup.id, [mlToolsMilestone(withAi), ...milestones]);
      id = waiting;
    } else {
      id = this.db.createPlan({ idea, profile, projectDir: this.freeFolder(idea.title), codingAi: ai, milestones: [starterSetup(withAi), ...milestones] });
      this.db.setState(ACTIVE, id);
    }
    this.db.setState(`mode:${id}`, mode);
    this.ideas = [];
    this.dropPreviews();
    this.previousTitles = [];
    this.changed(id);
    return id;
  }

  /** Starts tested course `courseId` (src/core/courses): its fixed plan, no AI needed. Returns the project's id. */
  async pickCourse(courseId: string, mode: Mode = "hand"): Promise<string | null> {
    const course = courseById(courseId);
    if (!course) return null;
    // A course needs no "About you": the saved profile if there is one, or a blank one.
    const profile = savedProfile(this.db.getState(PROFILE)) ?? { interests: ["machine learning"], dailyApps: [], skills: [], hoursPerWeek: 3 };
    let id: string | null = null;
    await this.job("plan", async () => {
      const waiting = this.activeSetupOnly();
      const ai = waiting ? (this.db.codingAi(waiting) ?? this.lastCodingAi()) : this.lastCodingAi();
      // A course in chapters starts with chapter 1 only: the next one is added when the learner starts it.
      const first = course.chapters.length ? course.chapters[0]!.milestones : course.milestones;
      const made = toTutorMilestones(first, new Map(), mode, ai, importsOf(course, 1));
      // Chapter 1 may need packages too: its install step first, as for any later chapter (startChapter).
      const packages = course.chapters[0]?.packages;
      if (packages?.length) made[0] = { ...made[0]!, steps: [packagesStep(packages), ...made[0]!.steps] };
      id = this.startTutor(course.idea, profile, made, mode, ai, waiting);
      if (course.chapters.length) {
        const ids = this.db.getPlan(id)!.milestones.filter((m) => m.kind === "build").map((m) => m.id);
        this.db.setState(`${CHAPTERS}${id}`, JSON.stringify({ course: course.id, ids: [ids.slice(-first.length)] } satisfies ChapterState));
      }
    });
    return id;
  }

  /** The project's course in chapters, and which parts each added chapter has; null for any other project. */
  private chapterState(id: string): { course: Course; state: ChapterState } | null {
    const raw = this.db.getState(`${CHAPTERS}${id}`);
    if (!raw) return null;
    try {
      const state = JSON.parse(raw) as ChapterState;
      const course = courseById(state.course);
      return course?.chapters.length ? { course, state } : null;
    } catch {
      return null;
    }
  }

  /** Where a project from a course in chapters is: the last chapter added (1 = the first), of how many. */
  private chapterAt(plan: Plan): ProjectSummary["chapter"] {
    const cs = this.chapterState(plan.id);
    if (!cs) return null;
    const at = cs.state.ids.length;
    // Setup's steps belong to chapter 1: they come before its first part.
    const ids = new Set(cs.state.ids[at - 1] ?? []);
    const steps = plan.milestones.filter((m) => ids.has(m.id) || (at === 1 && m.kind === "setup")).flatMap((m) => m.steps);
    const share = steps.length ? steps.filter((s) => s.status === "done").length / steps.length : 0;
    return { at, of: cs.course.chapters.length, title: cs.course.chapters[at - 1]?.title ?? "", share };
  }

  /** The active project's chapters for the plan page: each added one with its parts, then the ones still to come. */
  private chaptersView(plan: Plan): ChapterView[] | null {
    const cs = this.chapterState(plan.id);
    if (!cs) return null;
    const have = new Set(plan.milestones.map((m) => m.id));
    return cs.course.chapters.map((ch, i) => ({
      title: ch.title,
      goal: ch.goal,
      hours: ch.hours,
      // A part the learner deleted is gone from its chapter.
      milestoneIds: (cs.state.ids[i] ?? []).filter((m) => have.has(m)),
      added: i < cs.state.ids.length,
      written: ch.milestones.length > 0,
    }));
  }

  /**
   * Adds the active project's next chapter: its parts after the last one, made with the files the plan already has
   * (so a step that changes a file from an earlier chapter knows its lines). Only when every step before is done.
   */
  startChapter() {
    const id = this.activeId();
    const plan = id ? this.db.getPlan(id) : null;
    const cs = id ? this.chapterState(id) : null;
    if (!id || !plan || !cs) return;
    const next = cs.course.chapters[cs.state.ids.length];
    if (!next?.milestones.length || currentStep(plan)) return;
    const build = plan.milestones.filter((m) => m.kind === "build");
    const before: TutorMilestone[] = build.map((m) => ({ title: m.title, goal: m.goal, steps: m.steps.filter((s) => s.tutor).map((s) => JSON.parse(s.tutor!) as TutorStep) }));
    const made = toTutorMilestones([...before, ...next.milestones], new Map(), this.modeOf(plan) ?? "hand", plan.codingAi, importsOf(cs.course, cs.state.ids.length + 1)).slice(-next.milestones.length);
    // A chapter that needs more packages starts by installing them.
    if (next.packages?.length) made[0] = { ...made[0]!, steps: [packagesStep(next.packages), ...made[0]!.steps] };
    const ids = made.map((m) => this.db.addMilestone(id, m));
    this.db.setState(`${CHAPTERS}${id}`, JSON.stringify({ ...cs.state, ids: [...cs.state.ids, ids] } satisfies ChapterState));
    this.changed(id);
    this.push();
  }

  /**
   * Picks idea `index`: a new project (setup first, then its plan), now the active one. Returns its id. `mode`: who
   * writes the code, the learner or the coding AI (core/tutorPlan.ts Mode).
   */
  async pick(index: number, mode: Mode = "hand"): Promise<string | null> {
    const idea = this.ideas[index];
    const profile = savedProfile(this.db.getState(PROFILE));
    if (!idea || !profile) return null;
    // One course written at a time: they would share the key's few calls a minute.
    if (this.writing && !this.writing.error) {
      this.error = "Gaide is still writing your other course. Make this one when that is done, or start a tested course now.";
      this.push();
      return null;
    }
    let id: string | null = null;
    let dropped: string[] = [];
    const ok = await this.job("plan", async () => {
      const waiting = this.activeSetupOnly();
      // The plan was written while another project was open, maybe for another coding AI: name this one's.
      const ai = waiting ? (this.db.codingAi(waiting) ?? this.lastCodingAi()) : this.lastCodingAi();
      if (isTutorStack(idea.stack)) {
        // Only the outline now (about half a minute): the project opens with every part named, and the parts are
        // written one by one while the learner does setup (writeRest). Writing them all first took 5 to 10 minutes.
        const outline = await writeOutline(this.ai, idea, profile);
        const total = outline.milestones.length;
        const parts: NewMilestone[] = outline.milestones.map((m, i) => ({ title: m.title, goal: m.goal, kind: "build", steps: [writingStep(i + 1, total)] }));
        id = this.startTutor(idea, profile, parts, mode, ai, waiting);
        const ids = this.db.getPlan(id)!.milestones.filter((m) => m.kind === "build").slice(-total).map((m) => m.id);
        this.db.setState(`${WRITING}${id}`, JSON.stringify({ idea, outline, ids } satisfies Writing));
        return;
      }
      const plan = await generatePlan(this.ai, idea, profile, mode, ai);
      dropped = plan.dropped;
      const withAi = mode === "claude" ? ai : undefined;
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
    if (ok && id && this.db.getState(`${WRITING}${id}`)) this.written = this.writeRest(id);
    return ok ? id : null;
  }

  /** How the course's writing goes, for the project page: running, stopped with an error, or paused (Gaide quit). */
  private writingView(id: string): PlanView["writing"] {
    if (this.writing?.projectId === id) return this.writing;
    const saved = this.writingState(id);
    if (!saved) return null;
    const plan = this.db.getPlan(id);
    const done = saved.ids.filter((m) => plan?.milestones.some((x) => x.id === m && !x.steps.some(isWritingStep))).length;
    return { projectId: id, done, total: saved.ids.length, error: "Gaide stopped writing the rest of this course." };
  }

  private writingState(id: string): Writing | null {
    try {
      const raw = JSON.parse(this.db.getState(`${WRITING}${id}`) ?? "null") as Writing | null;
      return raw && OutlineSchema.safeParse(raw.outline).success && Array.isArray(raw.ids) ? raw : null;
    } catch {
      return null;
    }
  }

  /** Writes the active project's parts still to write: after "Try Again", or when Gaide starts again. */
  resumeWriting() {
    const id = this.activeId();
    if (!id || !this.writingState(id)) return;
    if (this.aiReady()) this.written = this.writeRest(id);
    else this.sayOnWaiting(id, "Gaide's AI isn't set up. Add your key in Settings → AI first");
  }

  /** Settles when the course being written is done, or stopped with an error. */
  whenWritten(): Promise<void> {
    return this.written;
  }

  /**
   * Writes the course's parts one by one, each after the ones before (it sees their files), and puts each in its
   * place in the project as soon as it's done: the learner can start before the whole course is written. A part
   * already written (Gaide quit halfway) is kept. A failure stops here: "Try Again" goes on from this part.
   */
  private async writeRest(id: string) {
    const saved = this.writingState(id);
    if (!saved || (this.writing && !this.writing.error)) return;
    const w = (this.writing = { projectId: id, done: 0, total: saved.ids.length, error: "" });
    this.sayOnWaiting(id, null);
    this.push();
    const lost: string[] = [];
    try {
      const kept: TutorMilestone[] = [];
      for (let i = 0; i < saved.ids.length; i++) {
        const plan = this.db.getPlan(id);
        if (!plan) {
          this.writing = null;
          return;
        }
        const m = plan.milestones.find((x) => x.id === saved.ids[i]);
        if (m && !m.steps.some(isWritingStep)) {
          kept.push({ title: m.title, goal: m.goal, steps: m.steps.filter((s) => s.tutor).map((s) => JSON.parse(s.tutor!) as TutorStep) });
          w.done = i + 1;
          continue;
        }
        const s = await writePart(this.ai, saved.idea, saved.outline, i, kept);
        if (!s.kept.length) throw new Error(`Gaide couldn't write part ${i + 1} (${saved.outline.milestones[i]!.title}) so that every step can be checked.`);
        const mode = this.db.getState(`mode:${id}`);
        const all = toTutorMilestones([...kept, ...s.kept], new Map(), isMode(mode) ? mode : "hand", plan.codingAi);
        const made = all.slice(kept.length);
        // With Claude, a request says which lines to keep and which files to save for the steps after it. The parts
        // written before this one couldn't see its steps: make their requests not done yet again, with them.
        if (mode === "claude") this.refreshRequests(id, saved.ids.slice(0, kept.length), all.slice(0, kept.length));
        kept.push(...s.kept);
        lost.push(...s.lost.map((x) => x.title));
        // Put the steps in the part's place (it may have been deleted meanwhile: then it's only kept for the next ones).
        const target = this.db.getPlan(id)?.milestones.find((x) => x.id === saved.ids[i]);
        if (target) {
          for (const step of made.flatMap((x) => x.steps)) this.db.addStep(target.id, step);
          for (const step of target.steps) if (isWritingStep(step)) this.db.deleteStep(step.id);
        }
        w.done = i + 1;
        this.db.logEvent({ projectId: id, kind: "gaide_did", text: `Wrote part ${i + 1} of ${saved.ids.length}: ${saved.outline.milestones[i]!.title}` });
        this.changed(id);
      }
      this.db.setState(`${WRITING}${id}`, null);
      this.writing = null;
      this.droppedNote(lost);
    } catch (e) {
      w.error = e instanceof ZodError ? "Gaide wrote a part it couldn't save (a bug on our side)." : (e as Error).message;
      if (e instanceof ZodError) console.error("writing a part", e.issues);
      this.sayOnWaiting(id, w.error);
    }
    this.push();
  }

  /**
   * The coding AI's requests (steps not done yet) in the parts `ids`, made again as `made` says (the same parts, built
   * with the steps after them in view). A part deleted meanwhile is left out. Returns how many steps changed.
   */
  private refreshRequests(projectId: string, ids: string[], made: NewMilestone[]): number {
    let changed = 0;
    const plan = this.db.getPlan(projectId);
    ids.forEach((mid, j) => {
      const m = plan?.milestones.find((x) => x.id === mid);
      const next = made[j]?.steps ?? [];
      m?.steps
        .filter((s) => s.tutor)
        .forEach((s, i) => {
          const n = next[i];
          if (s.status !== "todo" || s.owner !== "codingAi" || n?.owner !== "codingAi") return;
          if (n.copyText === s.copyText && JSON.stringify(n.check) === JSON.stringify(s.check)) return;
          this.db.updateStep(s.id, Object.fromEntries(STEP_FIELDS.map((k) => [k, n[k]])));
          changed++;
        });
    });
    return changed;
  }

  /**
   * The card of a part still to write says what goes on: it's being written, or Gaide stopped (`error`) and Try Again
   * is in Gaide's window. The learner looks at the card, not at the project page.
   */
  private sayOnWaiting(id: string, error: string | null) {
    const plan = this.db.getPlan(id);
    const bubble = error ? STOPPED_BUBBLE : WAITING_BUBBLE;
    const hint = (error ? `Gaide stopped writing this part: ${error.replace(/[.\s]+$/, "")}. Try Again is on this project's page.` : WAITING_HINT).slice(0, 200);
    const waiting = plan?.milestones.flatMap((m) => m.steps).filter((s) => isWritingStep(s) && (s.bubble !== bubble || (s.check as { hint?: string }).hint !== hint)) ?? [];
    for (const step of waiting) this.db.updateStep(step.id, { bubble, check: { ...step.check, hint } as typeof step.check });
    if (waiting.length) this.changed(id);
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
}

/** Milestones' words for coding AI `id` ("Ask Claude Code …" → "Ask Codex …"). */
function named(ms: NewMilestone[], id: CodingAiId): NewMilestone[] {
  const n = (t: string) => nameCodingAi(t, id);
  return ms.map((m) => ({
    ...m,
    steps: m.steps.map((s) => ({ ...s, title: n(s.title), instructions: n(s.instructions), whyItMatters: n(s.whyItMatters), doneWhen: n(s.doneWhen), bubble: n(s.bubble), copyText: s.copyText && n(s.copyText), expect: s.expect && n(s.expect) })),
  }));
}

/** app_state key prefix: the course still being written (its outline and the ids of its parts). */
const WRITING = "writing:";
/** A project from a course in chapters: the course, and the part ids of each chapter added so far, in order. */
const CHAPTERS = "chapters:";
type ChapterState = { course: string; ids: string[][] };
type Writing = { idea: ProjectIdea; outline: Outline; ids: string[] };


const WAITING_HINT = "This part is still being written. Its steps show up here when they're ready.";
const WAITING_BUBBLE = "Gaide is still writing this part. Its steps show up here soon.";
const STOPPED_BUBBLE = "Gaide stopped writing this part. In Gaide's window, open this project and click Try Again.";

function writingStep(n: number, total: number): NewStep {
  return {
    title: "Wait while Gaide writes this part",
    instructions: `Gaide is still writing part ${n} of ${total}: its steps, code and checks. This takes a minute or two. The steps show up here by themselves when they're ready.`,
    whyItMatters: "Gaide writes each part after the ones before, so the code of every part fits together.",
    doneWhen: "The steps of this part are here.",
    estimatedMinutes: 2,
    searchTerms: [],
    check: { kind: "file", path: WRITING_PATH, hint: WAITING_HINT },
    bubble: WAITING_BUBBLE,
  };
}
