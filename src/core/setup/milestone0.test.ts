import assert from "node:assert/strict";
import { test } from "node:test";
import { fillText, StepSchema, type Check } from "../../shared/plan.ts";
import { GuideDb } from "../db.ts";
import { isTargetName } from "../targets.ts";
import { OPEN_APP_HINT, setupMilestone, slugify } from "./milestone0.ts";
import { TARGETS } from "../targets.ts";

const m = setupMilestone();

test("milestone 0 covers the PRD's setup list, in order", () => {
  assert.equal(m.kind, "setup");
  assert.deepEqual(
    m.steps.map((s) => s.title),
    [
      "Install Apple's command line tools",
      "Install Node.js",
      "Install VS Code",
      "Create a GitHub account",
      "Tell Git your name and email",
      "Install Claude Code",
      "Sign in to Claude Code",
      "Make your project folder",
      "Make it a Git repository",
    ],
  );
});

test("every step is valid, has a check, a known target with an app hint, and a bubble that fits", () => {
  for (const s of m.steps) {
    StepSchema.parse({ ...s, id: "x", status: "todo" });
    assert.ok(s.target && "name" in s.target && isTargetName(s.target.name), s.title);
    assert.ok(OPEN_APP_HINT[TARGETS[(s.target as { name: keyof typeof TARGETS }).name].appName], s.title);
    assert.ok(fillText(s.bubble, { project: "/Users/a/Projects/my-climbing-log", home: "/Users/a" }).length <= 140, s.title);
  }
});

const runsGit = (c: Check): boolean =>
  (c.kind === "command" && c.argv[0] === "git") || c.kind === "git" || ((c.kind === "all" || c.kind === "any") && c.checks.some(runsGit));

test("every check that runs git confirms Apple's command line tools first (no surprise install dialog)", () => {
  for (const s of m.steps.filter((s) => runsGit(s.check))) {
    assert.equal(s.check.kind, "all", s.title);
    const first = (s.check as { checks: Check[] }).checks[0];
    assert.deepEqual(first.kind === "command" && first.argv, ["xcode-select", "-p"], s.title);
  }
});

test("project folder commands are filled in with a ~ path", () => {
  const folder = m.steps.find((s) => s.title === "Make it a Git repository")!;
  assert.equal(fillText(folder.copyText!, { project: "/Users/a/Projects/climb", home: "/Users/a" }), "cd ~/Projects/climb && git init");
  assert.equal(fillText("{project}", {}), "{project}"); // unknown stays visible
});

test("folder names are safe in a shell command", () => {
  assert.equal(slugify("My Climbing Log!"), "my-climbing-log");
  assert.equal(slugify("Café · Tracker"), "cafe-tracker");
  assert.equal(slugify("$(rm -rf ~)"), "rm-rf");
  assert.equal(slugify("!!!"), "my-first-project");
});

test("milestone 0 saves to the database and reads back with its copy text", () => {
  const db = new GuideDb(":memory:");
  const id = db.createPlan({
    idea: { title: "My first project", pitch: "x", whyItFits: "", skillsTaught: [], estimatedHours: 1, finishedLooksLike: "" },
    profile: { interests: ["x"], dailyApps: [], skills: [], hoursPerWeek: 3 },
    milestones: [setupMilestone()],
  });
  const steps = db.getPlan(id)!.milestones[0].steps;
  assert.equal(steps.length, 9);
  assert.equal(steps[0].copyText, "xcode-select --install");
});
