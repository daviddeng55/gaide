import assert from "node:assert/strict";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { AiClient } from "./ai/client.ts";
import { MockProvider, type ChatRequest } from "./ai/provider.ts";
import { GuideDb, SCHEMA_VERSION } from "./db.ts";
import { samplePlan, step } from "./fixtures.ts";
import { explainSystem, firstSentence, hintSystem, worthPredicting } from "./prompts/teach.ts";
import { checkExplainBack, explainBackQuestion, explainChange, hint, isCodingAiTurn, looksLikeError, plainExplanation, predictQuestion, promptHelp, stepFiles, StuckDetector, wantsPrompt } from "./teach.ts";
import { starterMilestones } from "./setup/starter.ts";

const setup = (reply: (r: ChatRequest) => string) => {
  const db = new GuideDb(":memory:");
  const id = db.createPlan(samplePlan());
  const plan = db.getPlan(id)!;
  const p = new MockProvider(reply);
  return { db, id, plan, step: plan.milestones[1].steps[0], p, ai: new AiClient({ provider: () => p, model: () => "m" }) };
};

test("explaining a change sends the files and the diff, and the bubble gets the first full sentence", async () => {
  const t = setup(() => "You added a form to page.tsx. It saves each climb in a list.");
  const pieces: string[] = [];
  const r = await explainChange(t.ai, {
    plan: t.plan,
    step: t.step,
    files: [{ path: "app/page.tsx", status: "modified", added: 12, removed: 1 }],
    diff: "+<form>",
    truncated: false,
    dial: "big",
    onText: (x) => void pieces.push(x),
  });
  assert.equal(firstSentence(r.text), "You added a form to page.tsx.");
  const sent = t.p.calls[0].messages;
  assert.match(sent[1].content, /modified app\/page\.tsx \(\+12 -1\)/);
  assert.match(sent[1].content, /CURRENT STEP: Create app/);
  assert.match(sent[0].content, /BIG PICTURE/);
  assert.match(explainSystem("line"), /LINE BY LINE/);
  assert.equal(firstSentence("Still typing"), null);
});

test("the Claude Code prompt and the predict question come back checked; a bad answer is retried", async () => {
  const answers = [
    JSON.stringify({ prompt: "Add a form to my page with route and grade fields. Keep it simple and tell me in two sentences what you changed.", tip: "Naming the fields keeps Claude focused." }),
    JSON.stringify({ question: "What will you see?", options: ["A page", "An error"], answer: 0, why: "x" }), // only 2 options
    JSON.stringify({ question: "What will npm run dev show?", options: ["A local address", "Your live site", "Nothing"], answer: 0, why: "It starts a server on your Mac." }),
  ];
  const t = setup(() => answers.shift()!);
  assert.match((await promptHelp(t.ai, t.plan, t.step)).prompt, /^Add a form/);
  const q = await predictQuestion(t.ai, t.plan, t.step);
  assert.equal(q.options.length, 3);
  assert.match(t.p.calls[2].messages[1].content, /rejected because options/);
});

test("the hint ladder: each level has its own rule; the app's view of the step goes in", async () => {
  const t = setup(() => "Look at the terminal: is the server running?");
  await hint(t.ai, { plan: t.plan, step: t.step, level: "nudge", dial: "big", waiting: "http://localhost:3000 didn't answer", minutesOnStep: 6, lastChangeFiles: ["app/page.tsx"], onText: () => {} });
  const [sys, user] = t.p.calls[0].messages;
  assert.match(sys.content, /Level NUDGE/);
  assert.match(user.content, /didn't answer/);
  assert.match(user.content, /6 minutes/);
  assert.match(hintSystem("show", "ship"), /Level SHOW[\s\S]*as short as possible/);
  // The step's own lines or command go in, so a shown answer matches what Gaide checks for (placeholders in words).
  await hint(t.ai, { plan: t.plan, step: { ...t.step, copyText: "cd {project} && npm run dev" }, level: "show", dial: "big", waiting: "", minutesOnStep: 1, lastChangeFiles: [], onText: () => {} });
  assert.match(t.p.calls[1].messages[1].content, /WHAT THE STEP GIVES TO TYPE OR PASTE \(Gaide checks for this\)\ncd <their project folder> && npm run dev/);
});

test("the tutor: where the learner types the code, the hint sees their file (numbered) and screen, and won't hand over the fix", async () => {
  const t = setup(() => "Line 5 puts digits.data in the label column.");
  // No coding AI steps: the learner types the code (like the starter).
  const typed = { ...t.plan, milestones: t.plan.milestones.map((m) => ({ ...m, steps: m.steps.filter((s) => s.check.kind !== "codingAi") })) };
  await hint(t.ai, {
    plan: typed,
    step: t.step,
    level: "hint",
    dial: "big",
    waiting: "The label column holds the right answer",
    minutesOnStep: 2,
    lastChangeFiles: [],
    code: [{ file: "look.py", text: 'import pandas as pd\ndf["label"] = digits.data' }],
    screen: "Visual Studio Code:\nTraceback (most recent call last):\nValueError: Length of values",
    onText: () => {},
  });
  const [sys, user] = t.p.calls[0].messages;
  assert.match(sys.content, /types the code themselves/);
  assert.match(sys.content, /Don't write the fixed line/);
  assert.match(sys.content, /under 70 words/);
  assert.doesNotMatch(sys.content, /Claude Code writes the code/);
  assert.match(user.content, /THEIR FILE look\.py NOW\n {2}1 \| import pandas as pd\n {2}2 \| df\["label"\] = digits\.data/);
  assert.match(user.content, /TEXT ON THEIR SCREEN NOW[\s\S]*ValueError/);
  // With a coding AI, the voice is the one for projects Claude Code writes.
  assert.match(hintSystem("hint", "big", false), /Claude Code writes the code/);
});

test("the tutor reads the learner's text files the step's check looks at, never data, pictures or paths outside the project", () => {
  assert.deepEqual(stepFiles({ kind: "file", path: "{project}/look.py", contains: "x" }), ["look.py"]);
  assert.deepEqual(stepFiles({ kind: "file", path: "{project}/digit.png", newerThan: "{project}/digit.py" }), ["digit.py"]);
  assert.deepEqual(stepFiles({ kind: "all", checks: [{ kind: "file", path: "{project}/metrics.json", newerThan: "{project}/net.py" }, { kind: "file", path: "{project}/loss.png", newerThan: "{project}/metrics.json" }] }), ["metrics.json", "net.py"]);
  assert.deepEqual(stepFiles({ kind: "file", path: "{project}/digits.csv" }), []);
  assert.deepEqual(stepFiles({ kind: "file", path: "{project}/../secret.py" }), []);
  assert.deepEqual(stepFiles({ kind: "file", path: "{home}/.zshrc" }), []);
  assert.deepEqual(stepFiles({ kind: "file", path: "{project}/loss.png", newerThan: "{project}/metrics.json" }, ".venv/bin/python net.py && .venv/bin/python plot.py"), ["net.py", "plot.py", "metrics.json"]);
  // Every step of the starter where the learner writes or runs a file gives the tutor that file.
  const steps = starterMilestones().flatMap((m) => m.steps);
  for (const title of ["Write look.py", "Write the training loop", "Train your neural network", "See the loss curve"]) {
    const s = steps.find((x) => x.title === title)!;
    assert.ok(stepFiles(s.check, s.copyText).some((f) => f.endsWith(".py")), `${title}: ${JSON.stringify(stepFiles(s.check, s.copyText))}`);
  }
});

test("explain it back: a question, then a verdict", async () => {
  const answers = [JSON.stringify({ question: "What does useState do in your form?" }), JSON.stringify({ verdict: "partly", reply: "Close: it also re-draws the page." })];
  const t = setup(() => answers.shift()!);
  assert.equal(await explainBackQuestion(t.ai, t.plan, t.plan.milestones[1]), "What does useState do in your form?");
  const v = await checkExplainBack(t.ai, t.plan, "What does useState do?", "it stores stuff");
  assert.equal(v.verdict, "partly");
});

test("predictions only for steps where something runs or shows up", () => {
  const t = setup(() => "");
  assert.ok(!worthPredicting(t.step)); // a file check
  assert.ok(worthPredicting({ ...t.step, check: { kind: "http", url: "http://localhost:3000" } }));
  assert.ok(worthPredicting({ ...t.step, instructions: "Run `npm run dev` in Terminal" }));
  // py_compile only reads a file the learner typed: nothing runs, nothing to predict.
  assert.ok(!worthPredicting({ ...t.step, check: { kind: "all", checks: [{ kind: "file", path: "x", contains: "y" }, { kind: "any", checks: [{ kind: "command", argv: [".venv/bin/python", "-m", "py_compile", "look.py"], cwd: "project" }, { kind: "file", path: "z", exists: false }] }] } }));
});

test("stuck: 5 quiet minutes, once per step; progress resets the clock", () => {
  let now = 0;
  const s = new StuckDetector({ now: () => now, slowMs: 5 * 60_000 });
  s.step("a");
  now = 4 * 60_000;
  assert.equal(s.tick(), null);
  s.progress();
  now = 8 * 60_000;
  assert.equal(s.tick(), null); // only 4 quiet minutes
  now = 9.5 * 60_000;
  assert.deepEqual(s.tick(), { kind: "slow", minutes: 6 });
  assert.equal(s.tick(), null); // said once
  s.step("b");
  now = 20 * 60_000;
  assert.equal(s.tick()?.kind, "slow");
});

test("stuck: the same error after a new attempt counts as twice; polling the same failure doesn't", () => {
  const s = new StuckDetector({ now: () => 0 });
  s.step("a");
  const err = "http://localhost:3000 answered 500";
  assert.equal(s.checked(err), null);
  assert.equal(s.checked(err), null); // the same failure, polled again
  assert.equal(s.checked("http://localhost:3000 didn't answer"), null); // a different error
  s.attempted();
  assert.deepEqual(s.checked(err), { kind: "same-error", detail: err });
  s.attempted();
  assert.equal(s.checked(err), null); // reported once
  assert.equal(s.checked("app/page.tsx doesn't exist yet"), null); // not an error, just not done
  assert.ok(looksLikeError("npm run build failed (exit 1)") && !looksLikeError("no commits yet"));
});

test("the AI cache: stored per step, cleared when the step is edited", () => {
  const t = setup(() => "");
  t.db.setCached("prompt", t.step.id, { prompt: "p", tip: "t" });
  assert.deepEqual(t.db.getCached("prompt", t.step.id), { prompt: "p", tip: "t" });
  t.db.updateStep(t.step.id, { title: "Create the Next.js app" });
  assert.equal(t.db.getCached("prompt", t.step.id), null);
});

test("upgrading an older database makes a backup first, then adds the new tables", () => {
  const dir = mkdtempSync(join(tmpdir(), "gaide-mig-"));
  const path = join(dir, "guide.db");
  const a = new GuideDb(path);
  const id = a.createPlan(samplePlan());
  a.close();
  // Turn it back into a version-2 database.
  const raw = new DatabaseSync(path);
  raw.exec("DROP TABLE ai_cache; ALTER TABLE projects DROP COLUMN coding_ai; ALTER TABLE steps DROP COLUMN expect; ALTER TABLE steps DROP COLUMN solution; ALTER TABLE steps DROP COLUMN think; ALTER TABLE steps DROP COLUMN look; ALTER TABLE steps DROP COLUMN explain; ALTER TABLE steps DROP COLUMN notes; ALTER TABLE steps DROP COLUMN owner; ALTER TABLE steps DROP COLUMN recall; ALTER TABLE steps DROP COLUMN tutor; PRAGMA user_version = 2;");
  raw.close();
  const b = new GuideDb(path);
  assert.equal(b.version, SCHEMA_VERSION);
  assert.ok(existsSync(join(dir, "guide.backup-v2.db")));
  assert.equal(b.getPlan(id)!.idea.title, "Climbing log");
  b.setCached("x", "y", 1);
  b.close();
});

test("only build steps that ask Claude Code get a prompt to copy", () => {
  const s = (id: string, title: string, instructions = "Do it.") => ({ ...step(title, { instructions }), id, status: "todo" as const });
  const plan = {
    milestones: [
      { id: "m0", title: "Setup", goal: "", kind: "setup" as const, steps: [s("a", "Sign in to Claude Code", "Type `claude`.")] },
      { id: "m1", title: "Build", goal: "", kind: "build" as const, steps: [s("b", "Add the form", "Ask Claude Code to add a form."), s("c", "Start it", "Run `npm run dev`.")] },
    ],
  };
  const [setup, ask, run] = plan.milestones.flatMap((m) => m.steps);
  assert.equal(wantsPrompt(plan, setup), false);
  assert.equal(wantsPrompt(plan, ask), true);
  assert.equal(wantsPrompt(plan, run), false);
});

test("a step whose bubble says to ask Claude Code gets a prompt, even when its instructions don't say so", () => {
  const ask = { ...step("Create the Next.js project", { instructions: "Run `npx create-next-app@latest x`.", bubble: "Ask Claude Code to create the Next.js project." }), id: "b", status: "todo" as const };
  const plan = { milestones: [{ id: "m1", title: "Build", goal: "", kind: "build" as const, steps: [ask] }] };
  assert.equal(wantsPrompt(plan, ask), true);
});

test("plain code before the AI: only lockfiles or images changed means fixed words, no AI call", () => {
  assert.match(plainExplanation([{ path: "package-lock.json" }])!, /machine-written files changed \(package-lock\.json\)/);
  assert.match(plainExplanation([{ path: "public/logo.png" }, { path: "yarn.lock" }])!, /images, fonts or generated files/);
  assert.equal(plainExplanation([{ path: "package-lock.json" }, { path: "app/page.tsx" }]), null, "real code changed: the AI explains");
  assert.equal(plainExplanation([{ path: "package.json" }]), null, "package.json is read by people");
  assert.equal(plainExplanation([]), null);
});

test("a change counts as the coding AI's turn only with a coding AI, and without hooks only on a step that asks it", async () => {
  const { starterMilestones, STARTER_IDEA } = await import("./setup/starter.ts");
  const { setupMilestone } = await import("./setup/milestone0.ts");
  const typed = { ...step("Write your model", { instructions: "In VS Code, type the six lines under YOUR MODEL HERE." }), id: "typed", status: "todo" as const };
  const asks = { ...step("Ask Codex for a plot", { instructions: "In Terminal, where Codex is open, paste the prompt." }), id: "asks", status: "todo" as const };
  const build = { title: "Train", goal: "", kind: "build" as const, steps: [typed, asks] };
  const withAi = (codingAi: "claude" | "codex") => ({ codingAi, milestones: [{ ...setupMilestone(codingAi), steps: setupMilestone(codingAi).steps.map((s, i) => ({ ...s, id: `s${i}`, status: "todo" as const })) }, build] });
  // The starter has no coding AI: every change there is the learner's.
  const starter = { codingAi: "claude" as const, idea: STARTER_IDEA, milestones: starterMilestones().map((m) => ({ ...m, steps: m.steps.map((s, i) => ({ ...s, id: `${m.title}${i}`, status: "todo" as const })) })) };
  assert.equal(isCodingAiTurn(starter as never, null), false);
  // Claude Code tells the guide when a turn ends (hooks): any step.
  assert.equal(isCodingAiTurn(withAi("claude") as never, typed), true);
  // Codex has no hooks: on a step where the learner types, a quiet moment after their own typing isn't Codex's turn.
  assert.equal(isCodingAiTurn(withAi("codex") as never, typed), false);
  assert.equal(isCodingAiTurn(withAi("codex") as never, asks), true);
});

test("files typed but not saved: empty on disk, or marked changed in VS Code's title; plain code says to save first", async () => {
  const { unsavedFiles, saveFirst } = await import("./teach.ts");
  const code = [
    { file: "look.py", text: "" },
    { file: "tree.py", text: "import json\n" },
  ];
  assert.deepEqual(unsavedFiles(code), ["look.py"]);
  assert.deepEqual(unsavedFiles(code, "● tree.py — digits"), ["look.py", "tree.py"]);
  assert.deepEqual(unsavedFiles([code[1]!], "tree.py — digits"), [], "saved: no dot");
  assert.deepEqual(unsavedFiles([code[1]!], "● other.py — digits"), [], "another file changed");
  assert.match(saveFirst(["look.py"]), /look\.py isn't saved yet\. In VS Code, press ⌘S/);
});

test("a run step whose script was never given the lines that save its file: the skipped step that has them is named", async () => {
  const { missedStep } = await import("./teach.ts");
  const st = (id: string, title: string, status: "todo" | "done" | "skipped", check: object, copyText?: string) =>
    ({ id, title, status, check, copyText, instructions: "", whyItMatters: "", doneWhen: "", estimatedMinutes: 1, searchTerms: [], bubble: "b" }) as never;
  const write = st("w", "Compute match outcomes and save CSV", "skipped", { kind: "file", path: "{project}/data_builder.py", contains: "x" }, 'df.to_csv("matches.csv", index=False)');
  const run = st("r", "Create matches.csv", "todo", { kind: "file", path: "{project}/matches.csv", newerThan: "{project}/data_builder.py" }, ".venv/bin/python data_builder.py");
  const plan = { milestones: [{ steps: [st("s", "Setup", "done", { kind: "app", names: ["X"] }), write, run] }] } as never;
  const said = missedStep(plan, run, [{ file: "data_builder.py", text: "import numpy as np\n" }]);
  assert.match(said!, /^data_builder\.py doesn't save matches\.csv yet.*step 2, "Compute match outcomes and save CSV", which was skipped/);
  assert.equal(missedStep(plan, run, [{ file: "data_builder.py", text: 'df.to_csv("matches.csv")' }]), null, "it saves it: the AI is asked");
});
