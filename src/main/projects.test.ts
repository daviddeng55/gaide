import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { AiClient } from "../core/ai/client.ts";
import { AiError, MockProvider, type ChatRequest } from "../core/ai/provider.ts";
import { GuideDb } from "../core/db.ts";
import { plansCodingAi } from "../shared/codingAi.ts";
import type { HomeView, PlanView } from "../shared/ipc.ts";
import { TUTOR_OUTLINE, TUTOR_PLAN } from "./dev/mock-ai.ts";
import { ProjectService } from "./projects.ts";
import { COURSES, courseById } from "../core/courses/index.ts";
import { toTutorMilestones, type TutorMilestone } from "../core/tutorPlan.ts";

const idea = (title: string) => ({
  title,
  pitch: `${title}: a pitch.`,
  whyItFits: "You like it.",
  skillsTaught: ["React state"],
  estimatedHours: 8,
  finishedLooksLike: "A page.",
  stack: "data",
  mock: { blocks: [{ kind: "header", label: title }, { kind: "list", label: "Items" }] },
});
const step = (title: string) => ({
  title,
  instructions: `In Terminal, where Claude Code is open, paste the prompt for ${title} and press Return.`,
  expect: "Claude Code says in two sentences what it changed.",
  whyItMatters: "x",
  doneWhen: "x",
  estimatedMinutes: 10,
  searchTerms: [],
  check: { kind: "file", path: "{project}/x" },
  target: "none",
  bubble: title,
});
const milestone = (t: string) => ({ title: t, goal: "g", steps: [step(`${t} 1`), step(`${t} 2`), step(`${t} 3`)] });

/** Picks an idea and waits until the course's parts are written (they come after the project opens). */
async function pickWritten(t: { svc: ProjectService }, i: number, mode?: "hand" | "claude") {
  const id = await t.svc.pick(i, mode);
  await t.svc.whenWritten();
  return id;
}

function setup(preview: (title: string) => string = () => "no page", o: { partFails?: (n: number) => boolean; aiReady?: () => boolean } = {}) {
  const projectsDir = mkdtempSync(join(tmpdir(), "gaide-proj-"));
  process.env.GAIDE_PROJECTS_DIR = projectsDir;
  const db = new GuideDb(":memory:");
  const reply = (r: ChatRequest) =>
    /preview of a finished/.test(r.messages[0].content)
      ? preview(/Title: (.*)/.exec(r.messages.at(-1)!.content)![1])
      : /suggest beginner machine learning projects/.test(r.messages[0].content)
      ? JSON.stringify({ ideas: [idea("Send Log"), idea("Roll Counter"), idea("Crag Weather")] })
      : /You plan the course of a machine learning project/.test(r.messages[0].content)
      ? JSON.stringify(TUTOR_OUTLINE)
      : /tutors a beginner through a machine learning project/.test(r.messages[0].content) && /Write milestone (\d+) of/.test(r.messages.at(-1)!.content)
      ? o.partFails?.(Number(/Write milestone (\d+) of/.exec(r.messages.at(-1)!.content)![1]))
        ? (() => {
            throw new AiError("offline", "No internet.");
          })()
        : JSON.stringify({ milestone: TUTOR_PLAN.milestones[Number(/Write milestone (\d+) of/.exec(r.messages.at(-1)!.content)![1]) - 1] })
      : /tutors a beginner through a machine learning project/.test(r.messages[0].content)
      ? JSON.stringify(TUTOR_PLAN)
      : JSON.stringify({ milestones: [milestone("A"), milestone("B"), milestone("C")] });
  const ai = new AiClient({ provider: () => new MockProvider(reply), model: () => "m" });
  const changed: string[] = [];
  const removed: string[] = [];
  let lastHome: HomeView | null = null;
  let lastPlan: PlanView | null = null;
  const svc = new ProjectService({
    db,
    ai,
    aiReady: o.aiReady ?? (() => true),
    sendPlan: (v) => (lastPlan = v),
    sendHome: (v) => (lastHome = v),
    changed: (id) => changed.push(id),
    removed: (id) => removed.push(id),
    setLiveUrl: () => {},
  });
  return { db, svc, projectsDir, changed, removed, home: () => lastHome!, plan: () => lastPlan! };
}

const profile = { interests: ["climbing"], dailyApps: ["Strava"], skills: [], hoursPerWeek: 5 };

test("answers saved before the skills field read back with no skills (not missing, which crashed New Project)", () => {
  const t = setup();
  t.db.setState("picker.profile", JSON.stringify({ interests: ["climbing"], dailyApps: ["Strava"], hoursPerWeek: 5 }));
  assert.deepEqual(t.svc.view().profile?.skills, []);
  t.db.setState("picker.profile", "not json");
  assert.equal(t.svc.view().profile, null);
});

test("picking an idea makes a new project (setup first, then the plan) and makes it the active one", async () => {
  const t = setup();
  await t.svc.ideasFor(profile);
  assert.deepEqual(t.plan().ideas.map((i) => i.title), ["Send Log", "Roll Counter", "Crag Weather"]);
  const id = await pickWritten(t, 0);
  assert.ok(id);
  const plan = t.db.getPlan(id!)!;
  // An ML idea is a tutor plan: the starter's setup (Python and the ML tools in it), then the AI's milestones.
  assert.deepEqual(plan.milestones.map((m) => m.kind), ["setup", "build", "build"]);
  assert.ok(plan.milestones[0].steps.some((s) => s.title === "Install Python and the ML tools"));
  assert.equal(plan.milestones[1].steps[0].title, "Write look.py");
  assert.match(plan.milestones[1].steps[0].instructions, /New File/, "the learner types the code");
  assert.equal(plan.projectDir, join(t.projectsDir, "send-log"));
  assert.deepEqual(t.changed, [id, id, id], "when it opens, then as each of the 2 parts arrives");
  assert.equal(t.plan().ideas.length, 0, "the picker is cleared");
  assert.equal(t.home().projects[0].active, true);
  assert.equal(t.home().projects[0].currentStep, "Install Apple's command line tools");
  const steps = t.home().projects[0].steps;
  assert.equal(steps.length, t.home().projects[0].total, "Home gets every step, for the stack");
  assert.deepEqual([...new Set(steps.map((s) => s.milestone))], plan.milestones.map((m) => m.title), "one plate per milestone, in order");
});

test("the project opens after the outline, with every part named; the parts are written after, and Try Again goes on after a failure", async () => {
  let failing = true;
  const t = setup(undefined, { partFails: (n) => n === 2 && failing });
  await t.svc.ideasFor(profile);
  const id = (await t.svc.pick(0))!;
  // Open at once: setup, then every part of the outline, each waiting for its steps.
  let plan = t.db.getPlan(id)!;
  assert.deepEqual(plan.milestones.map((m) => m.title).slice(1), TUTOR_OUTLINE.milestones.map((m) => m.title));
  assert.equal(plan.milestones[2]!.steps[0]!.title, "Wait while Gaide writes this part");
  await t.svc.whenWritten();
  // Part 1 is in; part 2 failed (twice: it's tried once more), and says so.
  plan = t.db.getPlan(id)!;
  assert.equal(plan.milestones[1]!.steps[0]!.title, "Write look.py");
  assert.equal(plan.milestones[2]!.steps[0]!.title, "Wait while Gaide writes this part");
  assert.deepEqual(t.plan().writing, { projectId: id, done: 1, total: 2, error: "No internet." });
  // The card of that part says so too: the learner looks at the card, not at the project page.
  assert.equal(plan.milestones[2]!.steps[0]!.bubble, "Gaide stopped writing this part. In Gaide's window, open this project and click Try Again.");
  assert.equal((plan.milestones[2]!.steps[0]!.check as { hint?: string }).hint, "Gaide stopped writing this part: No internet. Try Again is on this project's page.");
  // Another AI course can't start while one is being written… but it can after a failure. Try Again goes on from part 2.
  failing = false;
  t.svc.resumeWriting();
  assert.equal(t.db.getPlan(id)!.milestones[2]!.steps[0]!.bubble, "Gaide is still writing this part. Its steps show up here soon.");
  await t.svc.whenWritten();
  plan = t.db.getPlan(id)!;
  assert.ok(!plan.milestones.some((m) => m.steps.some((s) => s.title === "Wait while Gaide writes this part")));
  assert.equal(plan.milestones[1]!.steps[0]!.title, "Write look.py", "part 1 is kept, not written twice");
  assert.equal(t.plan().writing, null);
  assert.equal(t.db.getState(`writing:${id}`), null);
});

test("a half-written course after a restart with no AI key: the card of each part still to write says what to do", async () => {
  let ready = true;
  const t = setup(undefined, { partFails: (n) => n === 2, aiReady: () => ready });
  await t.svc.ideasFor(profile);
  const id = (await t.svc.pick(0))!;
  await t.svc.whenWritten();
  ready = false;
  t.svc.resumeWriting();
  const step = t.db.getPlan(id)!.milestones[2]!.steps[0]!;
  assert.equal(step.bubble, "Gaide stopped writing this part. In Gaide's window, open this project and click Try Again.");
  assert.match((step.check as { hint?: string }).hint!, /Add your key in Settings → AI first/);
});

test("With Claude Code: the same plan, with Claude installed and started in setup, and its pieces for Claude to write", async () => {
  const t = setup();
  await t.svc.ideasFor(profile);
  const id = await pickWritten(t, 0, "claude");
  const plan = t.db.getPlan(id!)!;
  assert.ok(plansCodingAi(plan), "a plan with a coding AI: its turns are explained, with live cards");
  const setupTitles = plan.milestones[0].steps.map((s) => s.title);
  assert.ok(setupTitles.includes("Install Claude Code") && setupTitles.includes("Sign in to Claude Code"));
  assert.equal(setupTitles.at(-1), "Start Claude Code in your project", "started last, ready for the first request");
  const first = plan.milestones[1].steps[0];
  assert.equal(first.title, "Ask Claude Code: write look.py");
  assert.equal(first.owner, "codingAi");
  assert.ok(plan.milestones[1].steps.some((s) => !s.owner), "the learner still runs the code");
  // By hand: no coding AI anywhere.
  await t.svc.ideasFor(profile);
  assert.ok(!plansCodingAi(t.db.getPlan((await pickWritten(t, 0, "hand"))!)!));
});

test("With Claude Code, written part by part: each request sees the later parts' steps (the lines to keep, the files to save)", async () => {
  // Part 2 changes a line of look.py, which part 1 asks Claude for: part 1's request must say to keep that line.
  const part2 = TUTOR_PLAN.milestones[1].steps as unknown[];
  const was = part2.length;
  part2.push(
    { type: "change", title: "Show the first rows", file: "look.py", replaces: "print(df.shape)", line: "print(df.head())", why: "See real rows.", expect: "look.py shows df.head(), saved.", search: "head" },
    { type: "run", title: "Run look.py again", file: "look.py", command: "python look.py", why: "See the rows.", expect: "Five rows.", search: "head" },
  );
  const t = setup();
  let id: string;
  try {
    await t.svc.ideasFor(profile);
    id = (await pickWritten(t, 0, "claude"))!;
  } finally {
    part2.splice(was);
  }
  const plan = t.db.getPlan(id)!;
  // The same course built at once, from the AI's own steps that each step keeps.
  const build = plan.milestones.filter((m) => m.kind === "build");
  const ms: TutorMilestone[] = build.map((m) => ({ title: m.title, goal: m.goal, steps: m.steps.filter((s) => s.tutor).map((s) => JSON.parse(s.tutor!)) }));
  const whole = toTutorMilestones(ms, new Map(), "claude", plan.codingAi);
  assert.match(plan.milestones[1].steps[0].copyText ?? "", /print\(df\.shape\)/, "part 1's request keeps the line part 2 changes");
  const want = whole.flatMap((m) => m.steps).filter((s) => s.owner === "codingAi");
  const got = build.flatMap((m) => m.steps).filter((s) => s.owner === "codingAi");
  assert.equal(got.length, want.length);
  got.forEach((s, i) => {
    assert.equal(s.copyText, want[i].copyText, `request ${i + 1} (${s.title})`);
    assert.deepEqual(s.check, want[i].check, `check ${i + 1} (${s.title})`);
  });
});

test("switching who writes the code later: the steps still to do are made again, done ones stay", async () => {
  const t = setup();
  await t.svc.ideasFor(profile);
  const id = (await pickWritten(t, 0, "hand"))!;
  assert.equal(t.plan().mode, "hand");
  const first = t.db.getPlan(id)!.milestones[1].steps[0];
  t.db.setStepStatus(first.id, "done");
  t.svc.setMode("claude");
  let plan = t.db.getPlan(id)!;
  assert.equal(t.plan().mode, "claude");
  assert.equal(plan.milestones[1].steps[0].title, "Write look.py", "a done step stays as it was");
  const writes = plan.milestones.slice(1).flatMap((m) => m.steps).filter((s) => s.owner === "codingAi");
  assert.ok(writes.length > 0 && writes.every((s) => /^Ask Claude Code/.test(s.title)));
  assert.ok(writes.every((s) => !s.solution && !s.notes), "nothing of the typed version is left");
  assert.ok(plan.milestones[0].steps.some((s) => s.title === "Install Claude Code"));
  assert.ok(plan.milestones[0].steps.some((s) => s.title === "Start Claude Code in your project"));
  t.svc.setMode("hand");
  plan = t.db.getPlan(id)!;
  assert.equal(t.plan().mode, "hand");
  assert.ok(!plan.milestones.flatMap((m) => m.steps).some((s) => s.owner === "codingAi"));
  assert.ok(!plan.milestones[0].steps.some((s) => s.title === "Install Claude Code"), "Claude Code's steps not done yet go");
  t.svc.setMode("nonsense");
  assert.equal(t.plan().mode, "hand");
  // The starter can't switch: every line of it is the learner's.
  t.svc.open(t.svc.startStarter());
  assert.equal(t.plan().mode, null);
});

test("a second project with the same name gets its own folder, also when the folder already exists on disk", async () => {
  const t = setup();
  await t.svc.ideasFor(profile);
  await pickWritten(t, 0);
  mkdirSync(join(t.projectsDir, "send-log-2")); // someone else's folder
  await t.svc.ideasFor(profile);
  const id2 = await pickWritten(t, 0);
  assert.equal(t.db.getPlan(id2!)!.projectDir, join(t.projectsDir, "send-log-3"));
  assert.equal(t.home().projects.length, 2);
});

test("opening switches the active project; removing the active one lets the guide go; removing never touches folders", async () => {
  const t = setup();
  await t.svc.ideasFor(profile);
  const a = (await pickWritten(t, 0))!;
  await t.svc.ideasFor(profile);
  const b = (await pickWritten(t, 1))!;
  t.svc.open(a);
  assert.equal(t.home().projects.find((p) => p.active)?.id, a);
  t.svc.open("no-such-project");
  assert.equal(t.home().projects.find((p) => p.active)?.id, a, "an unknown id changes nothing");
  t.svc.remove(b); // not active
  assert.deepEqual(t.removed, []);
  t.svc.remove(a); // active
  assert.deepEqual(t.removed, [a]);
  assert.equal(t.home().projects.length, 0);
  assert.equal(t.plan().plan, null);
});

test("the finish line is kept per project (a README draft never shows up in another project)", async () => {
  const t = setup();
  await t.svc.ideasFor(profile);
  const a = (await pickWritten(t, 0))!;
  assert.equal(await t.svc.setLiveUrl("not a url"), false);
  assert.match(t.plan().wrapup.liveNote, /isn't a web address/);
  await t.svc.ideasFor(profile);
  await pickWritten(t, 1);
  assert.equal(t.plan().wrapup.liveNote, "", "the new project starts clean");
  t.svc.open(a);
  assert.match(t.plan().wrapup.liveNote, /isn't a web address/, "and the first one kept its own");
});

test("bad picker answers become a message, not an error", async () => {
  const t = setup();
  await t.svc.ideasFor({ interests: [], dailyApps: [], skills: [], hoursPerWeek: 5 });
  assert.match(t.plan().error, /at least one interest/);
  assert.equal(await pickWritten(t, 5), null);
});

test("a tested course starts with no AI: setup first, then its fixed plan, in the mode picked", async () => {
  const { svc, db } = setup();
  const view = svc.view();
  assert.ok(view.courses.length > 0);
  const c = view.courses[0]!;
  const id = await svc.pickCourse(c.id, "hand");
  assert.ok(id, svc.view().error);
  const plan = db.getPlan(id!)!;
  assert.equal(plan.idea.title, c.title);
  assert.equal(plan.milestones[0]!.kind, "setup");
  assert.equal(plan.milestones.filter((m) => m.kind === "build").flatMap((m) => m.steps).length, c.steps);
  assert.equal(svc.view().plan?.id, id, "the new project is the active one");
  assert.equal(await svc.pickCourse("no-such-course"), null);
});

test("setup first (no AI needed): the picked idea then fills in that same project", async () => {
  const t = setup();
  const id = t.svc.startSetupOnly();
  assert.equal(t.svc.startSetupOnly(), id, "asking twice doesn't make a second one");
  const plan = t.db.getPlan(id)!;
  assert.deepEqual(plan.milestones.map((m) => m.kind), ["setup"]);
  assert.equal(plan.projectDir, join(t.projectsDir, "my-first-project"));
  t.db.setStepStatus(plan.milestones[0].steps[0].id, "done"); // some setup done already
  await t.svc.ideasFor(profile);
  const picked = await pickWritten(t, 0);
  assert.equal(picked, id, "same project");
  const after = t.db.getPlan(id)!;
  assert.equal(after.idea.title, "Send Log");
  assert.deepEqual(after.milestones.map((m) => m.kind), ["setup", "setup", "build", "build"]);
  assert.equal(after.milestones[1].title, "Get Python and the ML tools");
  assert.equal(after.milestones[0].steps[0].status, "done", "setup progress kept");
  assert.equal(t.home().projects.length, 1);
  // The next pick is a new project as usual.
  await t.svc.ideasFor(profile);
  assert.notEqual(await pickWritten(t, 1), id);
});


test("only a clicked card gets a preview (one AI call, not three); a page that fails the checks leaves the sketch", async () => {
  const t = setup((title) => (title === "Roll Counter" ? "Sorry, I can't draw that." : `<div>${title}<script>alert(1)</script></div>`));
  await t.svc.ideasFor(profile);
  assert.deepEqual(
    t.plan().ideas.map((i) => i.title),
    ["Send Log", "Roll Counter", "Crag Weather"],
  );
  // No preview calls up front: a free Gemini key has only a few calls a day.
  assert.deepEqual(t.plan().previews, [{ state: "none" }, { state: "none" }, { state: "none" }]);
  t.svc.previewFor(0);
  t.svc.previewFor(1);
  assert.equal(t.plan().previews[0]!.state, "loading");
  await new Promise((r) => setTimeout(r, 0));
  const [a, b, c] = t.plan().previews;
  assert.ok(a!.state === "ready" && a!.html.includes("Send Log") && !a!.html.includes("<script"));
  assert.deepEqual(b, { state: "none" });
  assert.deepEqual(c, { state: "none" });
  // A failed one isn't asked again.
  t.svc.previewFor(1);
  assert.deepEqual(t.plan().previews[1], { state: "none" });
});

test("previews that arrive after the ideas were cleared are dropped", async () => {
  const t = setup((title) => `<div>${title}</div>`);
  await t.svc.ideasFor(profile);
  t.svc.previewFor(0);
  t.svc.newIdeas();
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(t.plan().previews, []);
});

test("a skipped step isn't counted as done, and Do This Step brings it back as the step to do", async () => {
  const t = setup();
  const id = t.svc.startStarter();
  const plan = t.db.getPlan(id)!;
  const [first, second] = plan.milestones.flatMap((m) => m.steps);
  t.db.setStepStatus(first.id, "skipped");
  t.db.setStepStatus(second.id, "done");
  t.svc.push();
  const p = t.home().projects[0];
  assert.equal(p.done, 2, "behind the learner: done or skipped");
  assert.equal(p.skipped, 1, "Home shows done and skipped apart");
  assert.equal(p.currentStep, plan.milestones.flatMap((m) => m.steps)[2].title);
  t.svc.edit({ op: "reopenStep", stepId: first.id });
  assert.equal(t.db.getPlan(id)!.milestones[0].steps[0].status, "todo");
  assert.equal(t.home().projects[0].currentStep, first.title, "the first open step again");
  assert.equal(t.home().projects[0].skipped, 0);
  assert.ok(t.changed.includes(id), "the guide hears of it");
});

test("a course in chapters starts with chapter 1; the next is added only when every step before it is done", async () => {
  const { svc, db } = setup();
  // Spam Catcher: 5 chapters, all written.
  const spam = courseById("spam-filter")!;
  const id = (await svc.pickCourse("spam-filter", "hand"))!;
  const ch1 = spam.chapters[0]!.milestones.length;
  assert.equal(db.getPlan(id)!.milestones.filter((m) => m.kind === "build").length, ch1);
  const view = svc.view().chapters!;
  assert.equal(view.length, 5);
  assert.deepEqual(view.map((c) => [c.added, c.written]), [[true, true], [false, true], [false, true], [false, true], [false, true]]);
  assert.equal(view[0]!.milestoneIds.length, ch1);
  assert.deepEqual(svc.home().projects.find((p) => p.id === id)!.chapter, { at: 1, of: 5, title: "A working filter", share: 0 });
  const card = svc.view().courses.find((c) => c.id === "spam-filter")!;
  assert.equal(card.chapters!.length, 5);
  assert.equal(card.hours, 15, "the hours of all 5 chapters");
  // Chapter 1 done: Start Chapter adds chapter 2's parts after it.
  for (const m of db.getPlan(id)!.milestones) for (const s of m.steps) db.setStepStatus(s.id, "done");
  svc.startChapter();
  const ch2 = spam.chapters[1]!.milestones;
  assert.deepEqual(db.getPlan(id)!.milestones.filter((m) => m.kind === "build").slice(ch1).map((m) => m.title), ch2.map((m) => m.title));
  assert.deepEqual(svc.home().projects.find((p) => p.id === id)!.chapter, { at: 2, of: 5, title: "A fair test", share: 0 }, "chapter 1's steps don't count for chapter 2");

  // A course whose chapter 2 is written: it is added after the last part, once chapter 1 is done.
  const parts = spam.chapters[0]!.milestones;
  COURSES.push({ id: "two-chapters", idea: { ...spam.idea, title: "Two Chapters" }, milestones: parts.slice(0, 3), chapters: [
    { title: "One", goal: "g1", hours: 1, milestones: parts.slice(0, 2) },
    { title: "Two", goal: "g2", hours: 1, milestones: parts.slice(2, 3) },
  ] });
  try {
    const two = (await svc.pickCourse("two-chapters", "hand"))!;
    const build = () => db.getPlan(two)!.milestones.filter((m) => m.kind === "build");
    assert.equal(build().length, 2);
    svc.startChapter();
    assert.equal(build().length, 2, "not while steps are still to do");
    for (const m of db.getPlan(two)!.milestones) for (const s of m.steps) db.setStepStatus(s.id, "done");
    svc.startChapter();
    assert.deepEqual(build().map((m) => m.title), parts.slice(0, 3).map((m) => m.title));
    const chapters = svc.view().chapters!;
    assert.deepEqual(chapters.map((c) => [c.added, c.milestoneIds.length]), [[true, 2], [true, 1]]);
    assert.equal(chapters[1]!.milestoneIds[0], build()[2]!.id);
    // Its steps are made the same way as in one course: a file chapter 1 made is not "new" again.
    const fresh = toTutorMilestones(parts.slice(0, 3), new Map(), "hand").at(-1)!.steps.map((s) => s.title);
    assert.deepEqual(build()[2]!.steps.map((s) => s.title), fresh);
    svc.startChapter();
    assert.equal(build().length, 3, "no chapter 3: nothing more");
  } finally {
    COURSES.pop();
  }
});

test("With Claude, a chapter's requests may use the packages it installs (Spam Catcher's transformers), and only from that chapter on", async () => {
  const { svc, db } = setup();
  const id = (await svc.pickCourse("spam-filter", "claude"))!;
  const asks = () => db.getPlan(id)!.milestones.flatMap((m) => m.steps).filter((s) => s.owner === "codingAi");
  assert.ok(asks().length > 0);
  for (const s of asks()) assert.doesNotMatch(s.copyText!, /transformers/, "chapter 1 has no transformers");
  // Chapters 2 to 5, each once the one before is done.
  for (let n = 2; n <= 5; n++) {
    for (const m of db.getPlan(id)!.milestones) for (const s of m.steps) db.setStepStatus(s.id, "done");
    svc.startChapter();
  }
  const ch5 = asks().filter((s) => s.status === "todo" && s.tutor && JSON.parse(s.tutor).code?.includes("transformers"));
  assert.ok(ch5.length > 0, "chapter 5 asks for code that uses transformers");
  for (const s of ch5) assert.match(s.copyText!, /Use only [^\n]*\btransformers\b/, s.title);
  // The chapter's install goes in VS Code's terminal: Terminal is where Claude Code runs, and would take it as a request.
  const install = db.getPlan(id)!.milestones.flatMap((m) => m.steps).find((s) => s.title === "Install transformers")!;
  assert.deepEqual(install.target, { name: "vscode.panel.terminal" });
  assert.match(install.instructions, /^In VS Code, click \*\*Terminal\*\*/);
  // Switching to By Hand and back keeps them.
  svc.setMode("hand");
  svc.setMode("claude");
  for (const s of asks().filter((x) => x.status === "todo" && x.tutor && JSON.parse(x.tutor).code?.includes("transformers"))) assert.match(s.copyText!, /Use only [^\n]*\btransformers\b/, s.title);
});

test("a deleted write step doesn't stop the next chapter or a mode switch, when a later change edits its file", async () => {
  const { svc, db } = setup();
  const id = (await svc.pickCourse("spam-filter", "hand"))!;
  const steps = () => db.getPlan(id)!.milestones.flatMap((m) => m.steps);
  const change = steps().find((s) => s.tutor && JSON.parse(s.tutor).type === "change")!;
  const file = JSON.parse(change.tutor!).file as string;
  // The learner deleted the piece that makes the changed file, in the plan editor.
  for (const s of steps().filter((x) => x.tutor && ["write", "given"].includes(JSON.parse(x.tutor).type) && JSON.parse(x.tutor).file === file)) svc.edit({ op: "deleteStep", stepId: s.id });
  svc.setMode("claude");
  svc.setMode("hand");
  for (const s of steps()) db.setStepStatus(s.id, "done");
  svc.startChapter();
  assert.deepEqual(svc.home().projects.find((p) => p.id === id)!.chapter, { at: 2, of: 5, title: "A fair test", share: 0 });
});

test("a course whose chapter 1 needs packages starts with their install step", async () => {
  const { svc, db } = setup();
  const spam = courseById("spam-filter")!;
  const parts = spam.chapters[0]!.milestones;
  COURSES.push({ id: "packages-first", idea: { ...spam.idea, title: "Packages First" }, milestones: parts.slice(0, 3), chapters: [
    { title: "One", goal: "g1", hours: 1, milestones: parts.slice(0, 2), packages: ["transformers==5.24.1"] },
    { title: "Two", goal: "g2", hours: 1, milestones: parts.slice(2, 3) },
  ] });
  try {
    const id = (await svc.pickCourse("packages-first", "hand"))!;
    const build = db.getPlan(id)!.milestones.filter((m) => m.kind === "build");
    assert.equal(build[0]!.steps[0]!.title, "Install transformers");
    assert.equal(build.flatMap((m) => m.steps).filter((s) => s.title === "Install transformers").length, 1);
  } finally {
    COURSES.pop();
  }
});
