import assert from "node:assert/strict";
import { test } from "node:test";
import { CheckSchema, fillText, ProjectIdeaSchema, StepSchema } from "../shared/plan.ts";
import { STACK_IDS } from "../shared/stacks.ts";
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

test("the idea writer offers every kind; old ideas without one read as a website", () => {
  for (const id of STACK_IDS) assert.ok(IDEAS_SYSTEM.includes(`"${id}"`), id);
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
});
