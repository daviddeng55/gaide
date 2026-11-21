import assert from "node:assert/strict";
import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { currentStep } from "../shared/plan.ts";
import { GuideDb, SCHEMA_VERSION } from "./db.ts";
import { milestone, samplePlan, step } from "./fixtures.ts";

const fresh = () => new GuideDb(":memory:");
const titles = (db: GuideDb, id: string) => db.getPlan(id)!.milestones.map((m) => `${m.title}: ${m.steps.map((s) => s.title).join(", ")}`);

test("a plan round-trips: ids filled in, every step starts as todo, order kept", () => {
  const db = fresh();
  const id = db.createPlan(samplePlan());
  const plan = db.getPlan(id)!;
  assert.equal(plan.idea.title, "Climbing log");
  assert.deepEqual(titles(db, id), ["Setup: Install Node, Install Git", "First page: Create app, Edit page, Run dev server", "Deploy: Push, Vercel"]);
  assert.ok(plan.milestones.flatMap((m) => m.steps).every((s) => s.status === "todo" && s.id));
  assert.deepEqual(plan.milestones[0].steps[0].check, { kind: "file", path: "{project}/Install-Node" });
  assert.equal(db.getPlan("nope"), null);
  assert.deepEqual(db.listProjects().map((p) => [p.title, p.done, p.total]), [["Climbing log", 0, 7]]);
});

test("an invalid plan is refused whole (nothing half-saved)", () => {
  const db = fresh();
  const bad = samplePlan();
  bad.milestones[2].steps[1].check = { kind: "command", argv: ["rm", "-rf", "/"] } as never;
  assert.throws(() => db.createPlan(bad));
  assert.deepEqual(db.listProjects(), []);
});

test("finishing steps moves the current step on and records it in the log", () => {
  const db = fresh();
  const id = db.createPlan(samplePlan());
  const first = currentStep(db.getPlan(id)!)!.step;
  db.setStepStatus(first.id, "done", { ms: 120 });
  const plan = db.getPlan(id)!;
  assert.equal(currentStep(plan)!.step.title, "Install Git");
  assert.ok(plan.milestones[0].steps[0].completedAt);
  const [e] = db.events({ projectId: id, kinds: ["step_done"] });
  assert.equal(e.stepId, first.id);
  assert.deepEqual(e.data, { ms: 120 });
  db.setStepStatus(first.id, "todo");
  assert.equal(currentStep(db.getPlan(id)!)!.step.id, first.id);
});

test("steps can be added, moved within and across milestones, edited and deleted", () => {
  const db = fresh();
  const id = db.createPlan(samplePlan());
  let plan = db.getPlan(id)!;
  const [setup, page, deploy] = plan.milestones;
  db.addStep(page.id, step("Add a form"), 1);
  db.addStep(deploy.id, step("Celebrate")); // end
  assert.deepEqual(titles(db, id).slice(1), ["First page: Create app, Add a form, Edit page, Run dev server", "Deploy: Push, Vercel, Celebrate"]);
  const runDev = page.steps[2];
  db.moveStep(runDev.id, page.id, 0);
  assert.equal(titles(db, id)[1], "First page: Run dev server, Create app, Add a form, Edit page");
  db.moveStep(runDev.id, setup.id, 99);
  assert.deepEqual(titles(db, id).slice(0, 2), ["Setup: Install Node, Install Git, Run dev server", "First page: Create app, Add a form, Edit page"]);
  db.updateStep(runDev.id, { title: "Start the dev server", check: { kind: "http", url: "http://localhost:3000" } });
  plan = db.getPlan(id)!;
  assert.equal(plan.milestones[0].steps[2].title, "Start the dev server");
  assert.equal(plan.milestones[0].steps[2].check.kind, "http");
  assert.throws(() => db.updateStep(runDev.id, { check: { kind: "command", argv: ["sh"] } as never }));
  assert.equal(db.getPlan(id)!.milestones[0].steps[2].check.kind, "http"); // unchanged
  db.deleteStep(plan.milestones[1].steps[0].id);
  assert.equal(titles(db, id)[1], "First page: Add a form, Edit page");
  assert.ok(db.events({ projectId: id, kinds: ["plan_edited"] }).length >= 6);
});

test("milestones can be added, moved, renamed and deleted (deleting removes their steps)", () => {
  const db = fresh();
  const id = db.createPlan(samplePlan());
  const [setup, page, deploy] = db.getPlan(id)!.milestones;
  db.addMilestone(id, milestone("Styling", ["Add CSS"]), 2);
  assert.deepEqual(db.getPlan(id)!.milestones.map((m) => m.title), ["Setup", "First page", "Styling", "Deploy"]);
  db.moveMilestone(deploy.id, 1);
  db.updateMilestone(page.id, { title: "Home page" });
  assert.deepEqual(db.getPlan(id)!.milestones.map((m) => m.title), ["Setup", "Deploy", "Home page", "Styling"]);
  db.deleteMilestone(setup.id);
  assert.deepEqual(db.getPlan(id)!.milestones.map((m) => m.title), ["Deploy", "Home page", "Styling"]);
  assert.equal((db.db.prepare("SELECT COUNT(*) AS n FROM steps WHERE milestone_id = ?").get(setup.id) as { n: number }).n, 0);
});

test("re-planning replaces later milestones but never throws away finished work", () => {
  const db = fresh();
  const id = db.createPlan(samplePlan());
  const [setup, page, deploy] = db.getPlan(id)!.milestones;
  db.setStepStatus(deploy.steps[0].id, "done"); // finished early
  db.replaceMilestonesAfter(id, setup.id, [milestone("New page", ["Sketch"]), milestone("Ship", ["Push it"])]);
  assert.deepEqual(db.getPlan(id)!.milestones.map((m) => m.title), ["Setup", "Deploy", "New page", "Ship"]);
  assert.ok(!db.getPlan(id)!.milestones.some((m) => m.id === page.id));
  assert.throws(() => db.replaceMilestonesAfter(id, "missing", []));
});

test("the event log is searchable by words and filtered by kind; deleting a project removes its events", () => {
  const db = fresh();
  const id = db.createPlan(samplePlan());
  db.logEvent({ projectId: id, kind: "error_seen", text: "npm ERR! code ENOENT could not find package.json" });
  db.logEvent({ projectId: id, kind: "question_asked", text: "What does useState do?" });
  db.logEvent({ kind: "app_started" });
  assert.deepEqual(db.searchEvents("enoent package").map((e) => e.kind), ["error_seen"]);
  assert.deepEqual(db.searchEvents("usesta", { projectId: id }).map((e) => e.kind), ["question_asked"]);
  assert.deepEqual(db.searchEvents("!!!"), []);
  assert.equal(db.events({ kinds: ["app_started"] }).length, 1);
  assert.equal(db.events({ projectId: id }).at(0)!.kind, "question_asked"); // newest first
  db.deleteProject(id);
  assert.deepEqual(db.events({ projectId: id }), []);
  assert.deepEqual(db.searchEvents("enoent"), []);
  assert.equal(db.events().length, 1); // the app-wide event stays
});

test("app state stores, replaces and clears values", () => {
  const db = fresh();
  db.setState("activeProject", "a");
  db.setState("activeProject", "b");
  assert.equal(db.getState("activeProject"), "b");
  db.setState("activeProject", null);
  assert.equal(db.getState("activeProject"), null);
});

test("a database file keeps its data when reopened, and a newer one is refused", () => {
  const dir = mkdtempSync(join(tmpdir(), "gaide-db-"));
  const path = join(dir, "guide.db");
  const a = new GuideDb(path);
  const id = a.createPlan(samplePlan());
  assert.equal(a.version, SCHEMA_VERSION);
  a.close();
  const b = new GuideDb(path);
  assert.equal(b.getPlan(id)!.idea.title, "Climbing log");
  b.close();
  assert.deepEqual(readdirSync(dir).filter((f) => f.includes("backup")), []); // nothing to upgrade, no backup
  const raw = new DatabaseSync(path);
  raw.exec("PRAGMA user_version = 99");
  raw.close();
  assert.throws(() => new GuideDb(path), /newer version/);
});

test("upgrading to 4: a saved Git name and email step not done yet gets the new version; done or edited ones stay", () => {
  const dir = mkdtempSync(join(tmpdir(), "gaide-db-"));
  const path = join(dir, "guide.db");
  // The step as milestone 0 first wrote it.
  const old = step("Tell Git your name and email", {
    check: { kind: "command", argv: ["git", "config", "--global", "user.name"], cwd: "home", output: "\\S" },
    bubble: "Tell Git your name and email: copy the commands from Gaide",
    copyText: 'git config --global user.name "Your Name"\ngit config --global user.email "you@example.com"',
  });
  const edited = { ...old, bubble: "My own words" };
  const a = new GuideDb(path);
  const plan = (s: typeof old) => a.createPlan({ ...samplePlan(), milestones: [{ title: "Setup", goal: "", kind: "setup", steps: [s] }] });
  const [todo, done, mine] = [plan(old), plan(old), plan(edited)];
  a.setStepStatus(a.getPlan(done)!.milestones[0].steps[0].id, "done");
  a.close();
  const raw = new DatabaseSync(path);
  raw.exec("ALTER TABLE projects DROP COLUMN coding_ai; ALTER TABLE steps DROP COLUMN expect; ALTER TABLE steps DROP COLUMN solution; ALTER TABLE steps DROP COLUMN think; ALTER TABLE steps DROP COLUMN look; ALTER TABLE steps DROP COLUMN explain; ALTER TABLE steps DROP COLUMN notes; ALTER TABLE steps DROP COLUMN owner; ALTER TABLE steps DROP COLUMN recall; ALTER TABLE steps DROP COLUMN tutor; PRAGMA user_version = 3");
  raw.close();
  const b = new GuideDb(path);
  assert.equal(b.version, SCHEMA_VERSION);
  const git = (id: string) => b.getPlan(id)!.milestones[0].steps[0];
  assert.equal(git(todo).bubble, "Tell Git who you are: paste this here and press Return");
  assert.equal(git(todo).copyText, 'git config --global user.name "{gitName}" && git config --global user.email "{gitEmail}"');
  assert.match(JSON.stringify(git(todo).check), /Your Name/); // the check that refuses the example
  assert.equal(git(done).bubble, old.bubble);
  assert.equal(git(mine).bubble, "My own words");
  b.close();
  assert.equal(readdirSync(dir).filter((f) => f.includes("backup-v3")).length, 1); // a copy was saved first
});
