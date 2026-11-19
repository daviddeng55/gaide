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
import { dependencies } from "./wrapup.ts";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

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

test("wrap-up: dependencies come from package.json or requirements.txt", () => {
  const dir = mkdtempSync(join(tmpdir(), "gaide-deps-"));
  writeFileSync(join(dir, "requirements.txt"), "# data\npandas>=2.0\nmatplotlib==3.9.0\n\n-r other.txt\npygame-ce\n");
  assert.deepEqual(dependencies(dir), ["pandas", "matplotlib", "pygame-ce"]);
  // From pip freeze: every package, a to z. The ones the project is built with, not anyio, appnope, argon2-cffi…
  const frozen = ["anyio==4.16.0", "appnope==1.0.0", "argon2-cffi==25.1.0", "arrow==1.4.0", "babel==2.17.0", "beautifulsoup4==4.13.4", "bleach==6.2.0", "certifi==2025.8.3", "jupyter==1.1.1", "matplotlib==3.10.5", "numpy==2.3.2", "pandas==3.1.1", "scikit-learn==1.9.1", "scipy==1.16.1", "torch==2.15.0", "tornado==6.5.2"];
  writeFileSync(join(dir, "requirements.txt"), frozen.join("\n") + "\n");
  assert.deepEqual(dependencies(dir), ["torch", "scikit-learn", "pandas", "numpy", "matplotlib", "jupyter"]);
});

test("AI-written checks may only look, for the older programs too (node -e, git push, vercel deploy are refused)", async () => {
  const { checkProblem } = await import("./planner.ts");
  const bad = [["node", "-e", "x"], ["git", "push", "--force"], ["git", "config", "--global", "user.name", "Evil"], ["vercel", "--prod"], ["vercel"], ["npm", "install", "x"], ["gh", "repo", "delete"]];
  for (const argv of bad) assert.ok(checkProblem({ kind: "command", argv }), argv.join(" "));
  assert.ok(checkProblem({ kind: "all", checks: [{ kind: "git", is: "repo" }, { kind: "command", argv: ["git", "push"] }] }));
  const good = [["git", "config", "--global", "user.name"], ["git", "status"], ["git", "grep", "--untracked", "-q", "-e", "x", "--", "*.py"], ["npm", "run", "build"], ["claude", "auth", "status"], ["vercel", "ls"]];
  for (const argv of good) assert.equal(checkProblem({ kind: "command", argv }), null, argv.join(" "));
});

test("the scripted setup and tool steps follow the same look-only rules", async () => {
  const { checkProblem } = await import("./planner.ts");
  const { setupMilestone } = await import("./setup/milestone0.ts");
  const steps = [setupMilestone(), ...STACK_IDS.map(toolsMilestone)].flatMap((m) => m.steps);
  for (const s of steps) assert.equal(checkProblem(s.check), null, s.title);
});
