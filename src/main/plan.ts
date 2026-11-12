// The project picker and plan editor (PRD §5.1–5.2) in the main process: asks the AI for ideas and plans, applies
// the user's edits to the database, and tells the guide when the plan changed under it.
import { homedir } from "node:os";
import { join } from "node:path";
import type { AiClient } from "../core/ai/client.ts";
import type { GuideDb, NewStep } from "../core/db.ts";
import { existsSync, writeFileSync } from "node:fs";
import { runCheck } from "../core/checks/run.ts";
import { memoryFor } from "../core/memory.ts";
import { cleanLiveUrl, draftWrapUp, sessionRecord, type WrapUp } from "../core/wrapup.ts";
import { generateIdeas, generatePlan, replan } from "../core/planner.ts";
import { setupMilestone, slugify } from "../core/setup/milestone0.ts";
import type { PlanEdit, PlanView } from "../shared/ipc.ts";
import { ZodError } from "zod";
import { ProfileSchema, type Profile, type ProjectIdea } from "../shared/plan.ts";

const ACTIVE = "activeProject";
const PROFILE = "picker.profile";

export class PlanService {
  private db: GuideDb;
  private ai: AiClient;
  private aiReady: () => boolean;
  private send: (v: PlanView) => void;
  /** The guide re-reads the plan (the current step may have moved). */
  private changed: (projectId: string) => void;
  private ideas: ProjectIdea[] = [];
  private previousTitles: string[] = [];
  private busy: PlanView["busy"] = null;
  private error = "";
  private projectsDir = process.env.GAIDE_PROJECTS_DIR ?? join(homedir(), "Projects");

  private liveOk: boolean | null = null;
  private liveNote = "";
  private draft: WrapUp | null = null;
  private saved = false;
  private setGuideLiveUrl: (url: string) => void;

  constructor(o: {
    db: GuideDb;
    ai: AiClient;
    aiReady: () => boolean;
    send: (v: PlanView) => void;
    changed: (projectId: string) => void;
    setLiveUrl: (url: string) => void;
  }) {
    this.setGuideLiveUrl = o.setLiveUrl;
    this.db = o.db;
    this.ai = o.ai;
    this.aiReady = o.aiReady;
    this.send = o.send;
    this.changed = o.changed;
  }

  private activeId() {
    return this.db.getState(ACTIVE);
  }

  view(): PlanView {
    const id = this.activeId();
    const plan = id ? this.db.getPlan(id) : null;
    const saved = this.db.getState(PROFILE);
    return {
      profile: saved ? (JSON.parse(saved) as Profile) : null,
      ideas: this.ideas,
      busy: this.busy,
      error: this.error,
      plan,
      picked: !!plan?.milestones.some((m) => m.kind === "build"),
      aiReady: this.aiReady(),
      memory: plan ? memoryFor(this.db, plan.id) : null,
      wrapup: {
        liveUrl: plan ? this.db.getState(`liveUrl:${plan.id}`) : null,
        liveOk: this.liveOk,
        liveNote: this.liveNote,
        draft: this.draft,
        readmeExists: !!plan?.projectDir && existsSync(join(plan.projectDir, "README.md")),
        saved: this.saved,
      },
    };
  }

  private push() {
    this.send(this.view());
  }

  /** Runs one AI job at a time and turns failures into a message. */
  private async job(kind: NonNullable<PlanView["busy"]>, fn: () => Promise<void>) {
    if (this.busy) return;
    this.busy = kind;
    this.error = "";
    this.push();
    try {
      await fn();
    } catch (e) {
      this.error = (e as Error).message;
    } finally {
      this.busy = null;
      this.push();
    }
  }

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
    });
  }

  /** Picks idea `index`: it becomes the project, and its plan follows setup. */
  async pick(index: number) {
    const idea = this.ideas[index];
    const saved = this.db.getState(PROFILE);
    if (!idea || !saved) return;
    const profile = JSON.parse(saved) as Profile;
    await this.job("plan", async () => {
      const { milestones, dropped } = await generatePlan(this.ai, idea, profile);
      let id = this.activeId();
      if (!id || !this.db.getPlan(id)) {
        // Picked before setup: make the project with setup first.
        id = this.db.createPlan({ idea, profile, projectDir: join(this.projectsDir, slugify(idea.title)), milestones: [setupMilestone()] });
        this.db.setState(ACTIVE, id);
      }
      const plan = this.db.getPlan(id)!;
      const setup = plan.milestones.find((m) => m.kind === "setup");
      this.db.setIdea(id, idea, profile);
      this.db.replaceMilestonesAfter(id, setup?.id ?? null, milestones);
      this.ideas = [];
      this.changed(id);
      this.droppedNote(dropped);
    });
  }

  /** Steps the AI couldn't give a valid check, named so the learner can add them back by hand. */
  private droppedNote(dropped: string[]) {
    if (dropped.length) this.error = `Left out ${dropped.length === 1 ? "a step" : `${dropped.length} steps`} the guide couldn't check: ${dropped.join("; ")}. You can add them back with "+ Add step".`;
  }

  /** Back to the picker (the current plan stays until a new idea is picked). */
  newIdeas() {
    this.ideas = [];
    this.push();
  }

  async replanAfter(milestoneId: string, note: string) {
    const id = this.activeId();
    if (!id) return;
    await this.job("replan", async () => {
      const plan = this.db.getPlan(id)!;
      const index = plan.milestones.findIndex((m) => m.id === milestoneId);
      if (index < 0) throw new Error("That milestone isn't in the plan anymore.");
      const { milestones, dropped } = await replan(this.ai, plan, index, note);
      this.db.replaceMilestonesAfter(id, milestoneId, milestones);
      this.changed(id);
      this.droppedNote(dropped);
    });
  }

  // ---------- wrap-up (PRD §5.7) ----------

  /** Saves the live link and checks that it answers. */
  async setLiveUrl(raw: string): Promise<boolean> {
    const url = cleanLiveUrl(raw);
    if (!url) {
      this.liveOk = false;
      this.liveNote = "That isn't a web address. It looks like https://your-project.vercel.app";
      this.push();
      return false;
    }
    this.setGuideLiveUrl(url);
    const r = await runCheck({ kind: "http", url }, { vars: {}, path: process.env.PATH ?? "", timeoutMs: 8000 });
    this.liveOk = r.ok;
    this.liveNote = r.ok ? "It's live: anyone can open it." : `Saved, but it didn't load yet (${r.detail}). Vercel can take a minute.`;
    this.push();
    return r.ok;
  }

  async draftWrapUp() {
    const id = this.activeId();
    if (!id) return;
    await this.job("wrapup", async () => {
      const plan = this.db.getPlan(id)!;
      const record = await sessionRecord(this.db, plan, this.db.getState(`liveUrl:${id}`));
      this.draft = await draftWrapUp(this.ai, record);
      this.saved = false;
    });
  }

  /** Writes the drafted README into the project. Never replaces an existing one unless asked. */
  saveReadme(overwrite: boolean) {
    const plan = this.activeId() ? this.db.getPlan(this.activeId()!) : null;
    if (!plan?.projectDir || !this.draft || !existsSync(plan.projectDir)) return;
    const path = join(plan.projectDir, "README.md");
    if (existsSync(path) && !overwrite) {
      this.error = "There's already a README.md in your project. Choose “Replace it” to overwrite it.";
      return this.push();
    }
    writeFileSync(path, this.draft.readme.endsWith("\n") ? this.draft.readme : this.draft.readme + "\n");
    this.saved = true;
    this.error = "";
    this.push();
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
}
