// The local SQLite database (Node's built-in node:sqlite, which Electron includes): the plan, progress and
// the event log. Lives in the app's data folder (~/Library/Application Support/Gaide/guide.db).
// Migration pattern from Gloss: numbered, never edited once released, a backup before each upgrade, and a
// failed upgrade rolls back.
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import {
  CheckSchema,
  MilestoneSchema,
  PlanSchema,
  ProfileSchema,
  ProjectIdeaSchema,
  StepSchema,
  TargetRefSchema,
  type EventKind,
  type GuideEvent,
  type Milestone,
  type Plan,
  type Step,
  type StepStatus,
} from "../shared/plan.ts";
import { CODING_AI_IDS, CODING_AIS, DEFAULT_CODING_AI, nameCodingAi, type CodingAiId } from "../shared/codingAi.ts";
import { toFtsQuery } from "../shared/search.ts";
import { codingAiStepRole, codingAiSteps, GIT_IDENTITY } from "./setup/milestone0.ts";

type Row = Record<string, any>;

/** A step's words for another coding AI ("Ask Claude Code to …" → "Ask Codex to …"); its check and status stay. */
function renamedStep(s: Step, id: CodingAiId): Step {
  const n = (t: string) => nameCodingAi(t, id);
  return { ...s, title: n(s.title), instructions: n(s.instructions), whyItMatters: n(s.whyItMatters), doneWhen: n(s.doneWhen), bubble: n(s.bubble), copyText: s.copyText && n(s.copyText), expect: s.expect && n(s.expect) };
}

/** A text as an SQL string literal (' doubled). */
const sqlText = (s: string) => `'${s.replaceAll("'", "''")}'`;

// Each entry upgrades the database by one version. Never edit a released entry; add a new one.
const MIGRATIONS = [
  `CREATE TABLE projects (
     id          TEXT PRIMARY KEY,
     title       TEXT NOT NULL,
     idea        TEXT NOT NULL,            -- JSON ProjectIdea
     profile     TEXT NOT NULL,            -- JSON Profile
     project_dir TEXT,
     created_at  TEXT NOT NULL,
     updated_at  TEXT NOT NULL
   );
   CREATE TABLE milestones (
     id         TEXT PRIMARY KEY,
     project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
     position   INTEGER NOT NULL,
     title      TEXT NOT NULL,
     goal       TEXT NOT NULL DEFAULT '',
     kind       TEXT NOT NULL              -- setup | build
   );
   CREATE INDEX milestones_project ON milestones(project_id, position);
   CREATE TABLE steps (
     id            TEXT PRIMARY KEY,
     milestone_id  TEXT NOT NULL REFERENCES milestones(id) ON DELETE CASCADE,
     project_id    TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
     position      INTEGER NOT NULL,
     title         TEXT NOT NULL,
     instructions  TEXT NOT NULL,
     why           TEXT NOT NULL DEFAULT '',
     done_when     TEXT NOT NULL,
     minutes       REAL NOT NULL,
     search_terms  TEXT NOT NULL DEFAULT '[]', -- JSON string[]
     check_spec    TEXT NOT NULL,             -- JSON Check (plain-code test that it's done)
     target        TEXT,                      -- JSON TargetRef (where the arrow points)
     bubble        TEXT NOT NULL,
     status        TEXT NOT NULL DEFAULT 'todo', -- todo | done | skipped
     completed_at  TEXT
   );
   CREATE INDEX steps_milestone ON steps(milestone_id, position);
   CREATE INDEX steps_project ON steps(project_id);
   -- The session record: append-only. Memory, stuck detection and the wrap-up read it.
   CREATE TABLE events (
     seq        INTEGER PRIMARY KEY,
     project_id TEXT REFERENCES projects(id) ON DELETE CASCADE,
     step_id    TEXT,
     at         TEXT NOT NULL,
     kind       TEXT NOT NULL,
     text       TEXT NOT NULL DEFAULT '',
     data       TEXT NOT NULL DEFAULT '{}'
   );
   CREATE INDEX events_project ON events(project_id, seq);
   CREATE INDEX events_step ON events(step_id, seq);
   CREATE VIRTUAL TABLE events_fts USING fts5(text, tokenize = 'unicode61 remove_diacritics 2');
   CREATE TRIGGER events_fts_insert AFTER INSERT ON events WHEN new.text != '' BEGIN
     INSERT INTO events_fts (rowid, text) VALUES (new.seq, new.text);
   END;
   CREATE TRIGGER events_fts_delete AFTER DELETE ON events BEGIN
     DELETE FROM events_fts WHERE rowid = old.seq;
   END;
   -- Small app-wide values (the active project, …).
   CREATE TABLE app_state (key TEXT PRIMARY KEY, value TEXT NOT NULL);`,
  // 2: a command or prompt to copy with one click.
  `ALTER TABLE steps ADD COLUMN copy_text TEXT;`,
  // 3: things the AI wrote once and the app reuses (a step's Claude Code prompt, its predict question, …).
  // Keyed "<kind>:<owner id>"; a step's entries are cleared when the step is edited or deleted.
  `CREATE TABLE ai_cache (
     key        TEXT PRIMARY KEY,
     owner_id   TEXT NOT NULL,
     value      TEXT NOT NULL,
     created_at TEXT NOT NULL
   );
   CREATE INDEX ai_cache_owner ON ai_cache(owner_id);`,
  // 4: "Tell Git your name and email" in saved plans, if not done yet and still as first written: the new version
  // (one line to paste, filled in with the learner's own name and email, and a check that refuses the examples; the
  // first one passed with "Your Name"). A step someone edited is left as it is.
  `UPDATE steps SET
     instructions = ${sqlText(GIT_IDENTITY.instructions)},
     done_when = ${sqlText(GIT_IDENTITY.doneWhen)},
     check_spec = ${sqlText(JSON.stringify(GIT_IDENTITY.check))},
     bubble = ${sqlText(GIT_IDENTITY.bubble)},
     copy_text = ${sqlText(GIT_IDENTITY.copyText!)}
   WHERE title = 'Tell Git your name and email' AND status = 'todo'
     AND bubble = 'Tell Git your name and email: copy the commands from Gaide';`,
  // 5: the AI tool each project builds with (Claude Code or Codex). Saved projects used Claude Code.
  `ALTER TABLE projects ADD COLUMN coding_ai TEXT NOT NULL DEFAULT 'claude';`,
  // 6: what the learner should see right after a step's action ("You should see …"). Older steps have none.
  `ALTER TABLE steps ADD COLUMN expect TEXT;`,
  // 7: the full answer of a step with blanks to fill in (shown after "Show me"). Older steps have none.
  `ALTER TABLE steps ADD COLUMN solution TEXT;`,
  // 8: what to work out to fill in a step's blanks (on the card). Older steps have none.
  `ALTER TABLE steps ADD COLUMN think TEXT;`,
  // 9: what to look for in the picture a step makes (shown under it in Gaide). Older steps have none.
  `ALTER TABLE steps ADD COLUMN look TEXT;`,
  // 10: what the lines a step has the learner type do (on the card, with the code). Older steps have none.
  `ALTER TABLE steps ADD COLUMN explain TEXT;`,
  // 11: a short note for each line a step has the learner type (JSON string[], on the card under each line).
  `ALTER TABLE steps ADD COLUMN notes TEXT;`,
  // 12: who writes a step's lines: 'ai' (the learner pastes them), or NULL (the learner types them).
  `ALTER TABLE steps ADD COLUMN owner TEXT;`,
  // 13: a review question about a step's idea (JSON Recall), asked after a break. Older steps have none.
  `ALTER TABLE steps ADD COLUMN recall TEXT;`,
  // 14: the AI's own step a tutor plan's step was made from (JSON TutorStep), to make it again for the other mode.
  `ALTER TABLE steps ADD COLUMN tutor TEXT;`,
];

export const SCHEMA_VERSION = MIGRATIONS.length;

const now = () => new Date().toISOString();

/** A step as written by the plan writer or the setup script: ids and status are filled in here. */
export type NewStep = Omit<Step, "id" | "status" | "completedAt"> & { id?: string; status?: StepStatus };
export type NewMilestone = Omit<Milestone, "id" | "steps"> & { id?: string; steps: NewStep[] };
export type NewPlan = Omit<Plan, "id" | "createdAt" | "milestones" | "codingAi"> & { id?: string; milestones: NewMilestone[]; codingAi?: CodingAiId };

export class GuideDb {
  readonly db: DatabaseSync;

  constructor(path: string) {
    this.db = new DatabaseSync(path);
    this.db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
    this.migrate(path);
  }

  private migrate(path: string) {
    const version = (this.db.prepare("PRAGMA user_version").get() as Row).user_version as number;
    if (version > MIGRATIONS.length) throw new Error(`Database is from a newer version of the app (v${version}).`);
    // Before upgrading an existing database, save a full copy next to it (e.g. guide.backup-v1.db).
    if (version > 0 && version < MIGRATIONS.length && path !== ":memory:") {
      const backup = path.replace(/(\.db)?$/, `.backup-v${version}.db`);
      if (!existsSync(backup)) this.db.exec(`VACUUM INTO '${backup.replaceAll("'", "''")}'`);
    }
    for (let v = version; v < MIGRATIONS.length; v++) {
      this.db.exec("BEGIN");
      try {
        this.db.exec(MIGRATIONS[v]);
        this.db.exec(`PRAGMA user_version = ${v + 1}`);
        this.db.exec("COMMIT");
      } catch (e) {
        this.db.exec("ROLLBACK"); // leave the database exactly as it was
        throw e;
      }
    }
  }

  get version(): number {
    return (this.db.prepare("PRAGMA user_version").get() as Row).user_version as number;
  }

  close() {
    this.db.close();
  }

  private tx<T>(fn: () => T): T {
    this.db.exec("BEGIN");
    try {
      const out = fn();
      this.db.exec("COMMIT");
      return out;
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }

  // ---------- plans ----------

  /** Saves a whole plan (validated first). Returns its id. */
  createPlan(p: NewPlan): string {
    const id = p.id ?? randomUUID();
    const idea = ProjectIdeaSchema.parse(p.idea);
    const profile = ProfileSchema.parse(p.profile);
    const at = now();
    this.tx(() => {
      this.db
        .prepare("INSERT INTO projects (id, title, idea, profile, project_dir, coding_ai, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
        .run(id, idea.title, JSON.stringify(idea), JSON.stringify(profile), p.projectDir ?? null, p.codingAi ?? DEFAULT_CODING_AI, at, at);
      p.milestones.forEach((m, i) => this.insertMilestoneRow(id, i, m));
    });
    this.logEvent({ projectId: id, kind: "plan_created", text: idea.title });
    return id;
  }

  private insertMilestoneRow(projectId: string, position: number, m: NewMilestone): string {
    const id = m.id ?? randomUUID();
    const valid = MilestoneSchema.omit({ id: true, steps: true }).parse(m);
    this.db
      .prepare("INSERT INTO milestones (id, project_id, position, title, goal, kind) VALUES (?, ?, ?, ?, ?, ?)")
      .run(id, projectId, position, valid.title, valid.goal, valid.kind);
    m.steps.forEach((s, j) => this.insertStepRow(projectId, id, j, s));
    return id;
  }

  private insertStepRow(projectId: string, milestoneId: string, position: number, s: NewStep): string {
    const id = s.id ?? randomUUID();
    const v = StepSchema.parse({ ...s, id, status: s.status ?? "todo" });
    this.db
      .prepare(
        `INSERT INTO steps (id, milestone_id, project_id, position, title, instructions, why, done_when, minutes,
           search_terms, check_spec, target, bubble, copy_text, expect, solution, think, look, explain, notes, owner, recall, tutor, status, completed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        milestoneId,
        projectId,
        position,
        v.title,
        v.instructions,
        v.whyItMatters,
        v.doneWhen,
        v.estimatedMinutes,
        JSON.stringify(v.searchTerms),
        JSON.stringify(v.check),
        v.target ? JSON.stringify(v.target) : null,
        v.bubble,
        v.copyText ?? null,
        v.expect ?? null,
        v.solution ?? null,
        v.think ?? null,
        v.look ?? null,
        v.explain ?? null,
        v.notes ? JSON.stringify(v.notes) : null,
        v.owner ?? null,
        v.recall ? JSON.stringify(v.recall) : null,
        v.tutor ?? null,
        v.status,
        v.completedAt ?? null,
      );
    return id;
  }

  /** The whole plan, validated. Null if there's no such project. */
  getPlan(projectId: string): Plan | null {
    const p = this.db.prepare("SELECT * FROM projects WHERE id = ?").get(projectId) as Row | undefined;
    if (!p) return null;
    const ms = this.db.prepare("SELECT * FROM milestones WHERE project_id = ? ORDER BY position").all(projectId) as Row[];
    const steps = this.db.prepare("SELECT * FROM steps WHERE project_id = ? ORDER BY position").all(projectId) as Row[];
    return PlanSchema.parse({
      id: p.id,
      idea: JSON.parse(p.idea),
      profile: JSON.parse(p.profile),
      projectDir: p.project_dir ?? undefined,
      codingAi: p.coding_ai,
      createdAt: p.created_at,
      milestones: ms.map((m) => ({
        id: m.id,
        title: m.title,
        goal: m.goal,
        kind: m.kind,
        steps: steps.filter((s) => s.milestone_id === m.id).map(rowToStep),
      })),
    });
  }

  listProjects(): { id: string; title: string; updatedAt: string; done: number; total: number }[] {
    return (
      this.db
        .prepare(
          `SELECT p.id, p.title, p.updated_at,
             (SELECT COUNT(*) FROM steps s WHERE s.project_id = p.id AND s.status != 'todo') AS done,
             (SELECT COUNT(*) FROM steps s WHERE s.project_id = p.id) AS total
           FROM projects p ORDER BY p.updated_at DESC`,
        )
        .all() as Row[]
    ).map((r) => ({ id: r.id, title: r.title, updatedAt: r.updated_at, done: r.done, total: r.total }));
  }

  /** The project picked after setup replaces the placeholder (title, idea, profile). */
  setIdea(projectId: string, idea: Plan["idea"], profile: Plan["profile"]) {
    const i = ProjectIdeaSchema.parse(idea);
    const p = ProfileSchema.parse(profile);
    this.db
      .prepare("UPDATE projects SET title = ?, idea = ?, profile = ?, updated_at = ? WHERE id = ?")
      .run(i.title, JSON.stringify(i), JSON.stringify(p), now(), projectId);
    this.logEvent({ projectId, kind: "plan_edited", text: `Picked: ${i.title}` });
  }

  /** The AI tool a project builds with (cheap: for every call to the guide's AI). Null if there's no such project. */
  codingAi(projectId: string): CodingAiId | null {
    const r = this.db.prepare("SELECT coding_ai FROM projects WHERE id = ?").get(projectId) as Row | undefined;
    return r ? ((CODING_AI_IDS as readonly string[]).includes(r.coding_ai) ? r.coding_ai : DEFAULT_CODING_AI) : null;
  }

  /**
   * Switches the tool a project builds with, in one go: the setup steps that install it and sign in are swapped
   * for the new tool's (and are to do again: the check passes at once if it's already there), and every step's
   * words that name the old tool name the new one. Cached prompts were written for the old tool, so they go.
   */
  setCodingAi(projectId: string, id: CodingAiId) {
    const plan = this.getPlan(projectId);
    if (!plan || plan.codingAi === id) return;
    const fresh = codingAiSteps(id);
    this.tx(() => {
      this.db.prepare("UPDATE projects SET coding_ai = ?, updated_at = ? WHERE id = ?").run(id, now(), projectId);
      for (const m of plan.milestones) {
        for (const s of m.steps) {
          const role = m.kind === "setup" ? codingAiStepRole(s) : null;
          const next = role ? { ...s, ...fresh[role], status: "todo" as const, completedAt: undefined } : renamedStep(s, id);
          this.db
            .prepare(
              `UPDATE steps SET title = ?, instructions = ?, why = ?, done_when = ?, search_terms = ?, check_spec = ?, bubble = ?,
                 copy_text = ?, expect = ?, status = ?, completed_at = ? WHERE id = ?`,
            )
            .run(next.title, next.instructions, next.whyItMatters, next.doneWhen, JSON.stringify(next.searchTerms), JSON.stringify(next.check), next.bubble,
              next.copyText ?? null, next.expect ?? null, next.status, next.completedAt ?? null, s.id);
          this.clearCached(s.id);
        }
      }
    });
    this.logEvent({ projectId, kind: "plan_edited", text: `Builds with ${CODING_AIS[id].name}` });
  }

  setProjectDir(projectId: string, dir: string) {
    this.db.prepare("UPDATE projects SET project_dir = ?, updated_at = ? WHERE id = ?").run(dir, now(), projectId);
  }

  deleteProject(projectId: string) {
    this.db.prepare("DELETE FROM projects WHERE id = ?").run(projectId);
  }

  private touch(projectId: string) {
    this.db.prepare("UPDATE projects SET updated_at = ? WHERE id = ?").run(now(), projectId);
  }

  // ---------- progress ----------

  /** Marks a step done / skipped / back to todo, and records it in the event log. */
  setStepStatus(stepId: string, status: StepStatus, data: Record<string, unknown> = {}) {
    const s = this.stepRow(stepId);
    this.db
      .prepare("UPDATE steps SET status = ?, completed_at = ? WHERE id = ?")
      .run(status, status === "todo" ? null : now(), stepId);
    this.touch(s.project_id);
    if (status !== "todo") {
      this.logEvent({ projectId: s.project_id, stepId, kind: status === "done" ? "step_done" : "step_skipped", text: s.title, data });
    }
  }

  // ---------- editing (PRD §5.2: reorder, edit, add, delete, at any time) ----------

  private stepRow(stepId: string): Row {
    const s = this.db.prepare("SELECT * FROM steps WHERE id = ?").get(stepId) as Row | undefined;
    if (!s) throw new Error(`No step ${stepId}`);
    return s;
  }

  private milestoneRow(milestoneId: string): Row {
    const m = this.db.prepare("SELECT * FROM milestones WHERE id = ?").get(milestoneId) as Row | undefined;
    if (!m) throw new Error(`No milestone ${milestoneId}`);
    return m;
  }

  /** Rewrites positions 0..n-1 in the given order. */
  private renumber(table: "steps" | "milestones", ids: string[]) {
    const up = this.db.prepare(`UPDATE ${table} SET position = ? WHERE id = ?`);
    ids.forEach((id, i) => up.run(i, id));
  }

  private stepIds(milestoneId: string): string[] {
    return (this.db.prepare("SELECT id FROM steps WHERE milestone_id = ? ORDER BY position").all(milestoneId) as Row[]).map((r) => r.id);
  }

  private milestoneIds(projectId: string): string[] {
    return (this.db.prepare("SELECT id FROM milestones WHERE project_id = ? ORDER BY position").all(projectId) as Row[]).map((r) => r.id);
  }

  private edited(projectId: string, what: string, data: Record<string, unknown>) {
    this.touch(projectId);
    this.logEvent({ projectId, kind: "plan_edited", text: what, data });
  }

  updateStep(stepId: string, patch: Partial<Omit<Step, "id" | "status" | "completedAt">>) {
    const s = this.stepRow(stepId);
    const merged = StepSchema.parse({ ...rowToStep(s), ...patch });
    this.db
      .prepare(
        `UPDATE steps SET title = ?, instructions = ?, why = ?, done_when = ?, minutes = ?, search_terms = ?,
           check_spec = ?, target = ?, bubble = ?, copy_text = ?, expect = ?, solution = ?, think = ?, look = ?, explain = ?, notes = ?, owner = ?, recall = ?, tutor = ? WHERE id = ?`,
      )
      .run(
        merged.title,
        merged.instructions,
        merged.whyItMatters,
        merged.doneWhen,
        merged.estimatedMinutes,
        JSON.stringify(merged.searchTerms),
        JSON.stringify(merged.check),
        merged.target ? JSON.stringify(merged.target) : null,
        merged.bubble,
        merged.copyText ?? null,
        merged.expect ?? null,
        merged.solution ?? null,
        merged.think ?? null,
        merged.look ?? null,
        merged.explain ?? null,
        merged.notes ? JSON.stringify(merged.notes) : null,
        merged.owner ?? null,
        merged.recall ? JSON.stringify(merged.recall) : null,
        merged.tutor ?? null,
        stepId,
      );
    this.clearCached(stepId); // its prompt and question were written for the old text
    this.edited(s.project_id, `Edited step: ${merged.title}`, { stepId, fields: Object.keys(patch) });
  }

  /** Inserts at `position` (default: the end). Returns the new step's id. */
  addStep(milestoneId: string, step: NewStep, position?: number): string {
    const m = this.milestoneRow(milestoneId);
    return this.tx(() => {
      const ids = this.stepIds(milestoneId);
      const id = this.insertStepRow(m.project_id, milestoneId, ids.length, step);
      const at = Math.max(0, Math.min(position ?? ids.length, ids.length));
      this.renumber("steps", [...ids.slice(0, at), id, ...ids.slice(at)]);
      this.edited(m.project_id, `Added step: ${step.title}`, { stepId: id, milestoneId, position: at });
      return id;
    });
  }

  deleteStep(stepId: string) {
    const s = this.stepRow(stepId);
    this.tx(() => {
      this.db.prepare("DELETE FROM steps WHERE id = ?").run(stepId);
      this.clearCached(stepId);
      this.renumber("steps", this.stepIds(s.milestone_id));
      this.edited(s.project_id, `Deleted step: ${s.title}`, { stepId });
    });
  }

  /** Moves a step to `position` in `milestoneId` (the same or another milestone of the project). */
  moveStep(stepId: string, milestoneId: string, position: number) {
    const s = this.stepRow(stepId);
    const m = this.milestoneRow(milestoneId);
    if (m.project_id !== s.project_id) throw new Error("Can't move a step to another project");
    this.tx(() => {
      const from = this.stepIds(s.milestone_id).filter((id) => id !== stepId);
      if (s.milestone_id !== milestoneId) this.renumber("steps", from);
      const to = s.milestone_id === milestoneId ? from : this.stepIds(milestoneId);
      const at = Math.max(0, Math.min(position, to.length));
      this.db.prepare("UPDATE steps SET milestone_id = ? WHERE id = ?").run(milestoneId, stepId);
      this.renumber("steps", [...to.slice(0, at), stepId, ...to.slice(at)]);
      this.edited(s.project_id, `Moved step: ${s.title}`, { stepId, milestoneId, position: at });
    });
  }

  updateMilestone(milestoneId: string, patch: { title?: string; goal?: string }) {
    const m = this.milestoneRow(milestoneId);
    const title = patch.title ?? m.title;
    const goal = patch.goal ?? m.goal;
    MilestoneSchema.pick({ title: true, goal: true }).parse({ title, goal });
    this.db.prepare("UPDATE milestones SET title = ?, goal = ? WHERE id = ?").run(title, goal, milestoneId);
    this.edited(m.project_id, `Edited milestone: ${title}`, { milestoneId });
  }

  addMilestone(projectId: string, m: NewMilestone, position?: number): string {
    return this.tx(() => {
      const ids = this.milestoneIds(projectId);
      const id = this.insertMilestoneRow(projectId, ids.length, m);
      const at = Math.max(0, Math.min(position ?? ids.length, ids.length));
      this.renumber("milestones", [...ids.slice(0, at), id, ...ids.slice(at)]);
      this.edited(projectId, `Added milestone: ${m.title}`, { milestoneId: id, position: at });
      return id;
    });
  }

  deleteMilestone(milestoneId: string) {
    const m = this.milestoneRow(milestoneId);
    this.tx(() => {
      this.db.prepare("DELETE FROM milestones WHERE id = ?").run(milestoneId);
      this.renumber("milestones", this.milestoneIds(m.project_id));
      this.edited(m.project_id, `Deleted milestone: ${m.title}`, { milestoneId });
    });
  }

  moveMilestone(milestoneId: string, position: number) {
    const m = this.milestoneRow(milestoneId);
    this.tx(() => {
      const ids = this.milestoneIds(m.project_id).filter((id) => id !== milestoneId);
      const at = Math.max(0, Math.min(position, ids.length));
      this.renumber("milestones", [...ids.slice(0, at), milestoneId, ...ids.slice(at)]);
      this.edited(m.project_id, `Moved milestone: ${m.title}`, { milestoneId, position: at });
    });
  }

  /**
   * Replaces every milestone after `afterMilestoneId` (PRD §5.2: editing re-plans everything after that point).
   * Done steps are never thrown away: a milestone with finished work is kept.
   */
  replaceMilestonesAfter(projectId: string, afterMilestoneId: string | null, next: NewMilestone[]) {
    this.tx(() => {
      const ids = this.milestoneIds(projectId);
      const keepUntil = afterMilestoneId ? ids.indexOf(afterMilestoneId) + 1 : 0;
      if (afterMilestoneId && keepUntil === 0) throw new Error(`No milestone ${afterMilestoneId} in this project`);
      const later = ids.slice(keepUntil);
      const hasWork = this.db.prepare("SELECT COUNT(*) AS n FROM steps WHERE milestone_id = ? AND status != 'todo'");
      const kept = later.filter((id) => ((hasWork.get(id) as Row).n as number) > 0);
      for (const id of later) if (!kept.includes(id)) this.db.prepare("DELETE FROM milestones WHERE id = ?").run(id);
      const added = next.map((m, i) => this.insertMilestoneRow(projectId, 1000 + i, m));
      this.renumber("milestones", [...ids.slice(0, keepUntil), ...kept, ...added]);
      this.edited(projectId, "Re-planned", { after: afterMilestoneId, replaced: later.length - kept.length, added: added.length });
    });
  }

  // ---------- events ----------

  logEvent(e: { projectId?: string | null; stepId?: string | null; kind: EventKind; text?: string; data?: Record<string, unknown> }): number {
    const r = this.db
      .prepare("INSERT INTO events (project_id, step_id, at, kind, text, data) VALUES (?, ?, ?, ?, ?, ?)")
      .run(e.projectId ?? null, e.stepId ?? null, now(), e.kind, e.text ?? "", JSON.stringify(e.data ?? {}));
    return Number(r.lastInsertRowid);
  }

  /** Newest first. */
  events(opts: { projectId?: string; stepId?: string; kinds?: EventKind[]; limit?: number } = {}): GuideEvent[] {
    const where: string[] = [];
    const args: (string | number)[] = [];
    if (opts.projectId) (where.push("project_id = ?"), args.push(opts.projectId));
    if (opts.stepId) (where.push("step_id = ?"), args.push(opts.stepId));
    if (opts.kinds?.length) (where.push(`kind IN (${opts.kinds.map(() => "?").join(",")})`), args.push(...opts.kinds));
    const sql = `SELECT * FROM events ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY seq DESC LIMIT ?`;
    return (this.db.prepare(sql).all(...args, opts.limit ?? 200) as Row[]).map(rowToEvent);
  }

  /** Full-text search over the event log (errors, questions, steps), best matches first. */
  searchEvents(query: string, opts: { projectId?: string; limit?: number } = {}): GuideEvent[] {
    const q = toFtsQuery(query);
    if (!q) return [];
    const rows = this.db
      .prepare(
        `SELECT e.* FROM events_fts f JOIN events e ON e.seq = f.rowid
         WHERE events_fts MATCH ? ${opts.projectId ? "AND e.project_id = ?" : ""}
         ORDER BY bm25(events_fts) LIMIT ?`,
      )
      .all(...(opts.projectId ? [q, opts.projectId, opts.limit ?? 20] : [q, opts.limit ?? 20])) as Row[];
    return rows.map(rowToEvent);
  }

  // ---------- AI cache ----------

  getCached<T>(kind: string, ownerId: string): T | null {
    const r = this.db.prepare("SELECT value FROM ai_cache WHERE key = ?").get(`${kind}:${ownerId}`) as Row | undefined;
    return r ? (JSON.parse(r.value) as T) : null;
  }

  setCached(kind: string, ownerId: string, value: unknown) {
    this.db
      .prepare("INSERT INTO ai_cache (key, owner_id, value, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, created_at = excluded.created_at")
      .run(`${kind}:${ownerId}`, ownerId, JSON.stringify(value), now());
  }

  clearCached(ownerId: string) {
    this.db.prepare("DELETE FROM ai_cache WHERE owner_id = ?").run(ownerId);
  }

  // ---------- app state ----------

  getState(key: string): string | null {
    return ((this.db.prepare("SELECT value FROM app_state WHERE key = ?").get(key) as Row | undefined)?.value as string) ?? null;
  }

  setState(key: string, value: string | null) {
    if (value === null) this.db.prepare("DELETE FROM app_state WHERE key = ?").run(key);
    else this.db.prepare("INSERT INTO app_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, value);
  }
}

function rowToStep(s: Row): Step {
  return StepSchema.parse({
    id: s.id,
    title: s.title,
    instructions: s.instructions,
    whyItMatters: s.why,
    doneWhen: s.done_when,
    estimatedMinutes: s.minutes,
    searchTerms: JSON.parse(s.search_terms),
    check: CheckSchema.parse(JSON.parse(s.check_spec)),
    target: s.target ? TargetRefSchema.parse(JSON.parse(s.target)) : undefined,
    bubble: s.bubble,
    copyText: s.copy_text ?? undefined,
    expect: s.expect ?? undefined,
    solution: s.solution ?? undefined,
    think: s.think ?? undefined,
    look: s.look ?? undefined,
    explain: s.explain ?? undefined,
    notes: s.notes ? JSON.parse(s.notes) : undefined,
    owner: s.owner ?? undefined,
    recall: s.recall ? JSON.parse(s.recall) : undefined,
    tutor: s.tutor ?? undefined,
    status: s.status,
    completedAt: s.completed_at ?? undefined,
  });
}

function rowToEvent(r: Row): GuideEvent {
  return {
    seq: r.seq,
    projectId: r.project_id,
    stepId: r.step_id,
    at: r.at,
    kind: r.kind,
    text: r.text,
    data: JSON.parse(r.data),
  };
}
