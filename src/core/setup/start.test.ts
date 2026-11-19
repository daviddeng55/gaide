import assert from "node:assert/strict";
import { test } from "node:test";
import { fillText, StepSchema } from "../../shared/plan.ts";
import { STACK_IDS } from "../../shared/stacks.ts";
import { GuideDb } from "../db.ts";
import { samplePlan } from "../fixtures.ts";
import { checkProblem } from "../planner.ts";
import { planSystem } from "../prompts/plan.ts";
import { wordingProblem } from "../stepRules.ts";
import { isTargetName } from "../targets.ts";
import { codingAiStepRole, setupMilestone } from "./milestone0.ts";
import { optionalMilestone, practiceMilestone, startedState, startMilestone } from "./start.ts";
import { starterMilestones } from "./starter.ts";
import { toolsMilestone } from "./tools.ts";

const vars = { project: "/Users/a/Projects/my-climbing-log", home: "/Users/a" };

test("every kind of project has a pre-written start: valid steps, known targets, bubbles that fit", () => {
  for (const id of STACK_IDS) {
    const m = startMilestone(id, "Climbing Log", "claude");
    assert.equal(m.kind, "setup", id);
    assert.equal(m.title, "Start your project");
    assert.match(m.goal, /^By the end of this milestone you'll have/, id);
    assert.ok(m.steps.length >= 4 && m.steps.length <= 9, id);
    for (const s of m.steps) {
      StepSchema.parse({ ...s, id: "x", status: "todo" });
      assert.ok(s.target && "name" in s.target && isTargetName(s.target.name), `${id}: ${s.title}`);
      assert.ok(fillText(s.bubble, vars).length <= 140, `${id}: ${s.title} (${fillText(s.bubble, vars).length})`);
      assert.equal(checkProblem(s.check), null, `${id}: ${s.title}`);
    }
  }
});

test("every start and tool step says in which app, what to do there and what shows after", () => {
  for (const id of STACK_IDS) {
    for (const s of [...toolsMilestone(id).steps, ...startMilestone(id, "Climbing Log", "claude").steps]) assert.equal(wordingProblem(s), null, `${id}: ${s.title}`);
  }
});

test("every start opens the project in VS Code, starts the coding AI in the project, and ends with a first commit", () => {
  for (const id of STACK_IDS) {
    const steps = startMilestone(id, "Climbing Log", "claude").steps;
    const titles = steps.map((s) => s.title);
    const open = steps.find((s) => s.title === "Open your project in VS Code")!;
    assert.deepEqual(open.check, { kind: "window", app: "editor", title: "{projectName}" }, id);
    assert.equal(fillText(open.copyText!, vars), 'open -a "Visual Studio Code" ~/Projects/my-climbing-log');
    assert.equal(fillText(open.copyText!, { ...vars, editor: "Cursor" }), 'open -a "Cursor" ~/Projects/my-climbing-log');
    const start = steps.filter((s) => codingAiStepRole(s) === "start");
    assert.equal(start.length, 1, id);
    assert.equal(fillText(start[0].copyText!, vars), "cd ~/Projects/my-climbing-log && claude");
    assert.equal(titles.at(-1), "Save your first version", id);
    assert.deepEqual(steps.at(-1)!.check, { kind: "all", checks: [{ kind: "command", argv: ["xcode-select", "-p"], cwd: "home" }, { kind: "git", is: "hasCommits" }] });
    // Requests to the coding AI come after it is started, and are ready to paste.
    const asks = steps.filter((s) => /^Paste this request/.test(s.bubble));
    assert.ok(asks.length >= 1 && asks.every((s) => s.copyText && titles.indexOf(s.title) > titles.indexOf(start[0].title)), id);
  }
});

test("the website's start: the app is made before anything else is in the folder, and each step has proof", () => {
  const steps = startMilestone("web", "Send Log", "claude").steps;
  assert.deepEqual(
    steps.map((s) => s.title),
    ["Create the Next.js app", "Open your project in VS Code", "Start your website", "Look at your website", "Start Claude Code in your project", "Save your first version"],
  );
  assert.equal(fillText(steps[0].copyText!, vars), "cd ~/Projects/my-climbing-log && npx --yes create-next-app@latest . --ts --app --tailwind --eslint --use-npm --yes");
  assert.equal(steps[2].target && "name" in steps[2].target && steps[2].target.name, "vscode.panel.terminal", "the server runs in VS Code's terminal: Terminal stays free for the coding AI");
  assert.deepEqual(steps[3].check, { kind: "all", checks: [{ kind: "http", url: "http://localhost:3000" }, { kind: "window", app: "browser", url: "localhost" }] });
});

test("the project's name goes into requests in plain form; another coding AI is named in its own steps", () => {
  const py = startMilestone("python", 'My "Quiz" $(rm -rf ~) `x`', "codex").steps;
  const first = py.find((s) => s.title === "Ask Codex for a first program")!;
  assert.match(first.copyText!, /prints "Hello from My Quiz \(rm -rf ~\) x!"/);
  assert.match(first.instructions, /where Codex is open/);
  assert.equal(py.find((s) => codingAiStepRole(s) === "start")!.copyText, "cd {project} && codex");
  assert.deepEqual(py.find((s) => s.title === "Run your program")!.check, { kind: "confirm" }, "a printed line leaves no trace: the learner says they saw it");
});

test("switching the coding AI swaps the start and leave steps too", () => {
  const db = new GuideDb(":memory:");
  const id = db.createPlan({ ...samplePlan(), milestones: [setupMilestone(), startMilestone("game", "Dodger", "claude")] });
  db.setCodingAi(id, "codex");
  const titles = db.getPlan(id)!.milestones.flatMap((m) => m.steps.map((s) => s.title));
  for (const t of ["Install Codex", "Sign in to Codex", "Leave Codex", "Start Codex in your project", "Ask Codex for a game window"]) assert.ok(titles.includes(t), t);
  assert.ok(!titles.some((t) => t.includes("Claude Code")));
});

test("the plan writer is told what the start left, so it goes on from there", () => {
  for (const id of STACK_IDS) {
    const sys = planSystem(id);
    assert.ok(sys.includes(startedState(id).split("\n")[0]), id);
    assert.match(sys, /Never repeat any of it/);
  }
  assert.match(startedState("web"), /npm run dev.*VS Code's terminal/s);
  assert.match(startedState("web"), /Claude Code is open in the Terminal app/);
});

test("every pre-written step's words close each `code` part they open (a stray backtick turns the rest into code)", () => {
  const milestones = [
    ...STACK_IDS.flatMap((id) => [setupMilestone("claude"), toolsMilestone(id), startMilestone(id, "Climbing Log", "claude"), practiceMilestone(id), optionalMilestone(id, "claude")]),
    ...starterMilestones(),
  ];
  for (const m of milestones) {
    if (!m) continue;
    for (const s of m.steps)
      for (const [field, text] of Object.entries({ instructions: s.instructions, bubble: s.bubble, expect: s.expect, whyItMatters: s.whyItMatters, doneWhen: s.doneWhen }))
        assert.equal(((text ?? "").match(/`/g) ?? []).length % 2, 0, `${s.title}: ${field} has an odd number of backticks`);
  }
});
