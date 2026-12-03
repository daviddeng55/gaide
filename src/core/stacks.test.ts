import assert from "node:assert/strict";
import { test } from "node:test";
import { CheckSchema, fillText, ProjectIdeaSchema, StepSchema } from "../shared/plan.ts";
import { ML_STACKS, STACK_IDS } from "../shared/stacks.ts";
import { cheap } from "./runner.ts";
import { diffPriority } from "./observe/snapshot.ts";
import { ideasPrompt, IDEAS_SYSTEM } from "./prompts/ideas.ts";
import { planSystem } from "./prompts/plan.ts";
import { TARGET_NAMES } from "./prompts/shared.ts";
import { OPEN_APP_HINT } from "./setup/milestone0.ts";
import { toolsMilestone } from "./setup/tools.ts";
import { STACKS } from "./stacks.ts";
import { appWindow, isTargetName, TARGETS } from "./targets.ts";

test("every kind of project has its tools milestone, with valid, checkable steps and known targets", () => {
  for (const id of STACK_IDS) {
    const m = toolsMilestone(id);
    assert.equal(m.kind, "setup");
    assert.ok(m.steps.length > 0, id);
    for (const s of m.steps) {
      StepSchema.parse({ ...s, id: "x", status: "todo" });
      assert.ok(s.target, `${id}: ${s.title}`);
      if (s.target && "name" in s.target) assert.ok(isTargetName(s.target.name), `${id}: ${s.title}`);
      assert.ok(fillText(s.bubble, {}).length <= 140, s.title);
    }
  }
});

test("every kind's arrow targets exist, and the plan prompt names them", () => {
  for (const id of STACK_IDS) {
    for (const t of STACKS[id].targets) assert.ok(isTargetName(t) && TARGET_NAMES.includes(t), `${id}: ${t}`);
    const sys = planSystem(id);
    for (const t of STACKS[id].targets) assert.ok(sys.includes(`"${t}"`), `${id}: ${t}`);
    assert.match(sys, /"app:<App Name>"/);
    assert.ok(sys.includes(STACKS[id].last), id);
  }
});

test("every target's app has a hint for when it isn't open", () => {
  for (const [name, t] of Object.entries(TARGETS)) assert.ok(OPEN_APP_HINT[t.appName], `${name}: ${t.appName}`);
});

test("the idea writer offers only the ML kinds (PRD v2); old ideas without one read as a website", () => {
  for (const id of STACK_IDS) assert.equal(IDEAS_SYSTEM.includes(`"${id}"`), (ML_STACKS as readonly string[]).includes(id), id);
  assert.match(ideasPrompt({ interests: ["x"], dailyApps: [], skills: ["Python"], hoursPerWeek: 3 }), /Python/);
  const old = ProjectIdeaSchema.parse({ title: "T", pitch: "p", whyItFits: "", skillsTaught: [], estimatedHours: 1, finishedLooksLike: "" });
  assert.equal(old.stack, "web");
});

test("checks: the new programs may only look, never install, delete or run any code", () => {
  const ok = (argv: string[]) => CheckSchema.safeParse({ kind: "command", argv }).success;
  assert.ok(ok(["python3", "--version"]));
  assert.ok(ok([".venv/bin/python", "-m", "pip", "show", "pandas"]));
  assert.ok(ok([".venv/bin/python", "-m", "pytest"]));
  assert.ok(ok(["docker", "info"]));
  assert.ok(ok(["docker", "compose", "ps"]));
  assert.ok(ok(["xcodebuild", "-version"]));
  assert.ok(!ok(["python3", "-c", "import os; os.remove('x')"]));
  assert.ok(!ok(["python3", "main.py"]));
  assert.ok(!ok([".venv/bin/python", "-m", "pip", "install", "x"]));
  assert.ok(!ok(["docker", "run", "alpine"]));
  assert.ok(!ok(["docker", "compose", "down"]));
  assert.ok(!ok(["docker", "rm", "-f", "x"]));
  assert.ok(!ok(["xcodebuild", "build"]));
  assert.ok(!ok(["swift", "run"]));
  assert.ok(!ok(["pip", "show", "x"]));
});

test("checks: Docker, tests and Xcode builds run only for the current step", () => {
  assert.ok(cheap({ kind: "command", argv: ["python3", "--version"] }));
  assert.ok(cheap({ kind: "command", argv: [".venv/bin/python", "-m", "pip", "show", "x"] }));
  assert.ok(!cheap({ kind: "command", argv: [".venv/bin/python", "-m", "pytest"] }));
  assert.ok(!cheap({ kind: "command", argv: ["docker", "info"] }));
  assert.ok(cheap({ kind: "command", argv: ["xcodebuild", "-version"] }));
  assert.ok(!cheap({ kind: "command", argv: ["xcodebuild", "-list"] }));
});

test("any app: its front window; browsers, terminals and VS Code have stand-ins", () => {
  const w = appWindow("Postman");
  assert.deepEqual(w.app, { app: "Postman" });
  assert.equal(w.query.role, "AXWindow");
  const names = (n: keyof typeof TARGETS) => (TARGETS[n].alts ?? []).map((t) => t.appName);
  assert.ok(names("chrome.address").includes("Safari"));
  assert.ok(names("terminal.input").includes("iTerm"));
  assert.ok(names("vscode.explorer").includes("Cursor"));
});

test("the change explainer reads Python, Swift and Docker files as code, and skips their lockfiles", () => {
  assert.equal(diffPriority("main.py"), 0);
  assert.equal(diffPriority("App/ContentView.swift"), 0);
  assert.equal(diffPriority("Dockerfile"), 0);
  assert.equal(diffPriority("analysis.ipynb"), 0);
  assert.equal(diffPriority("uv.lock"), 3);
  assert.equal(diffPriority("App.xcodeproj/project.pbxproj"), 3);
  assert.equal(diffPriority("data/scores.csv"), 2);
});

test("AI-written checks may only look, for the older programs too (node -e, git push, vercel deploy are refused)", async () => {
  const { checkProblem } = await import("./planner.ts");
  const bad = [["node", "-e", "x"], ["git", "push", "--force"], ["git", "config", "--global", "user.name", "Evil"], ["vercel", "--prod"], ["vercel"], ["npm", "install", "x"], ["gh", "repo", "delete"]];
  for (const argv of bad) assert.ok(checkProblem({ kind: "command", argv }), argv.join(" "));
  assert.ok(checkProblem({ kind: "all", checks: [{ kind: "git", is: "repo" }, { kind: "command", argv: ["git", "push"] }] }));
  const good = [["git", "config", "--global", "user.name"], ["git", "status"], ["git", "grep", "--untracked", "-q", "-e", "x", "--", "*.py"], ["npm", "run", "build"], ["claude", "auth", "status"], ["vercel", "ls"]];
  for (const argv of good) assert.equal(checkProblem({ kind: "command", argv }), null, argv.join(" "));
});

test("AI-written checks never pass an option that runs a program or writes a file, nor name a place outside the project", async () => {
  const { checkProblem } = await import("./planner.ts");
  const bad = [
    ["git", "ls-remote", "--upload-pack=touch x", "."], // runs the program
    ["git", "ls-remote", "-u", "touch x", "."],
    ["git", "ls-remote", "--upl=touch x", "."], // Git takes the start of a long option
    ["git", "ls-remote", "ext::sh -c touch% x"],
    ["git", "grep", "-Otouch x", "y"],
    ["git", "grep", "--open-files-in-pager=touch x", "y"],
    ["git", "log", "--output=README.md"], // writes over the file
    ["git", "diff", "--no-index", "{home}/.ssh/id_ed25519", "/dev/null"],
    ["git", "config", "-e"],
    ["npm", "test", "--node-options=--require=/tmp/x.js"],
    ["npm", "run", "build", "--script-shell=/tmp/x"],
    ["gh", "auth", "status", "--show-token"],
    ["code", "--list-extensions", "--install-extension", "x.y"],
    ["claude", "--version", "--dangerously-skip-permissions"],
    ["python3", "-m", "pytest", "-p", "evil"],
    [".venv/bin/python", "-m", "pytest", "/Users/someone/Downloads/evil.py"],
    [".venv/bin/python", "-m", "py_compile", "../../elsewhere.py"],
    ["python3", "-m", "py_compile", "~/x.py"],
    ["docker", "compose", "config", "-f", "/tmp/x.yml"],
    ["xcodebuild", "-list", "-exportArchive"],
  ];
  for (const argv of bad) assert.ok(checkProblem({ kind: "command", argv }), argv.join(" "));
  const good = [
    ["git", "rev-list", "--count", "HEAD"],
    ["git", "ls-files", "--cached", "--others", "--exclude-standard"],
    ["git", "log", "--oneline", "-5", "--format=%s"],
    ["git", "diff", "--stat", "HEAD~1..HEAD"],
    ["git", "grep", "--untracked", "-q", "-E", "-e", "--output=x", "--", "*.py"], // a pattern after -e may look like an option
    ["git", "remote", "get-url", "origin"],
    ["python3", "-m", "py_compile", "{project}/main.py"],
    [".venv/bin/python", "-m", "pytest", "-q", "tests"],
    [".venv/bin/python", "-m", "pip", "show", "pandas"],
    ["docker", "image", "inspect", "digits"],
    ["gh", "repo", "view", "{githubUser}/x"],
    ["xcodebuild", "-list", "-project", "App.xcodeproj"],
  ];
  for (const argv of good) assert.equal(checkProblem({ kind: "command", argv }), null, argv.join(" "));
});

test("the scripted setup and tool steps follow the same look-only rules", async () => {
  const { checkProblem } = await import("./planner.ts");
  const { setupMilestone } = await import("./setup/milestone0.ts");
  const steps = [setupMilestone(), ...STACK_IDS.map(toolsMilestone)].flatMap((m) => m.steps);
  for (const s of steps) assert.equal(checkProblem(s.check), null, s.title);
});
