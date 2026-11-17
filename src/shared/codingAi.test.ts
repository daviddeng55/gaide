import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { z } from "zod";
import { AiClient } from "../core/ai/client.ts";
import { GuideDb } from "../core/db.ts";
import { milestone, samplePlan, step } from "../core/fixtures.ts";
import { pidsNotMatching } from "../core/observe/aiOpen.ts";
import { codingAiStepRole, setupMilestone } from "../core/setup/milestone0.ts";
import { wantsPrompt } from "../core/teach.ts";
import { targetFor } from "../core/targets.ts";
import { ProjectObserver, type TurnChanges } from "../main/observer.ts";
import { commandToCopy } from "./bubble.ts";
import { CODING_AIS, nameCodingAi } from "./codingAi.ts";
import { aiArgvProblem, CommandCheckSchema } from "./plan.ts";

test("names: Claude Code's words for Codex and back; commands, links and other words stay", () => {
  assert.equal(nameCodingAi("Ask Claude Code to add the form", "codex"), "Ask Codex to add the form");
  assert.equal(nameCodingAi("FILES CLAUDE CODE CHANGED", "codex"), "FILES CODEX CHANGED");
  assert.equal(nameCodingAi("Ask Codex to add the form", "claude"), "Ask Claude Code to add the form");
  assert.equal(nameCodingAi("Run `claude --version`, see claude.ai", "codex"), "Run `claude --version`, see claude.ai");
  assert.equal(nameCodingAi("Ask Claude Code to add the form", "claude"), "Ask Claude Code to add the form");
});

test("setup installs and signs in to the chosen tool, with checks that only look", () => {
  for (const id of ["claude", "codex"] as const) {
    const steps = setupMilestone(id).steps;
    const install = steps.find((s) => codingAiStepRole(s) === "install")!;
    const signIn = steps.find((s) => codingAiStepRole(s) === "signIn")!;
    assert.equal(install.title, `Install ${CODING_AIS[id].name}`);
    assert.ok(install.copyText!.startsWith(CODING_AIS[id].install));
    assert.equal(signIn.title, `Sign in to ${CODING_AIS[id].name}`);
    for (const c of [install.check, signIn.check]) {
      assert.ok(CommandCheckSchema.safeParse(c).success);
      assert.equal(c.kind === "command" && aiArgvProblem(c.argv), null);
    }
    assert.deepEqual(steps.map((s) => codingAiStepRole(s)).filter(Boolean), ["install", "signIn", "leave"]);
  }
  assert.ok(aiArgvProblem(["codex", "exec", "rm -rf ~"]));
});

test("switching a project to Codex: setup steps swapped (to do again), build words renamed, checks kept; new projects default to Claude Code", () => {
  const db = new GuideDb(":memory:");
  const p = samplePlan();
  p.milestones = [
    setupMilestone(),
    {
      ...milestone("Build", []),
      steps: [
        step("Ask Claude Code for the form", {
          check: { kind: "file", path: "{project}/app/page.tsx", contains: "grade" },
          target: { name: "terminal.input" },
          bubble: "Ask Claude Code to add the climb form",
        }),
      ],
    },
  ];
  const id = db.createPlan(p);
  assert.equal(db.getPlan(id)!.codingAi, "claude");
  const install = db.getPlan(id)!.milestones[0].steps.find((s) => codingAiStepRole(s) === "install")!;
  db.setStepStatus(install.id, "done");

  db.setCodingAi(id, "codex");
  const plan = db.getPlan(id)!;
  assert.equal(plan.codingAi, "codex");
  assert.equal(db.codingAi(id), "codex");
  const setup = plan.milestones[0].steps;
  const swapped = setup.find((s) => s.id === install.id)!;
  assert.equal(swapped.title, "Install Codex");
  assert.equal(swapped.status, "todo");
  assert.deepEqual(swapped.check, { kind: "command", argv: ["codex", "--version"], cwd: "home", output: "codex" });
  assert.ok(setup.some((s) => s.title === "Sign in to Codex"));
  const build = plan.milestones[1].steps[0];
  assert.equal(build.title, "Ask Codex for the form");
  assert.equal(build.bubble, "Ask Codex to add the climb form");
  assert.deepEqual(build.check, { kind: "file", path: "{project}/app/page.tsx", contains: "grade" });
  // The rules that spot "ask the coding AI" steps see Codex too.
  assert.ok(wantsPrompt(plan, build));
  assert.equal(commandToCopy({ ...build, instructions: "Ask Codex to run `npm test`" }), undefined);
  assert.deepEqual(targetFor({ ...build, target: { name: "vscode.explorer" } }), { name: "terminal.input" });
});

test("finding Codex running: the desktop app's own helper doesn't count", () => {
  const ps = "  101 /Users/a/.local/bin/codex\n  102 /Applications/Codex.app/Contents/Resources/codex app-server\n  103 node /opt/lib/node_modules/@openai/codex/bin/codex.js\n";
  assert.deepEqual(pidsNotMatching(ps, new RegExp(CODING_AIS.codex.process.ignore!)), ["101", "103"]);
});

test("without hooks, a turn ends once the files go quiet, with what changed in it", async () => {
  const dir = mkdtempSync(join(tmpdir(), "gaide-quiet-"));
  execFileSync("git", ["init", "-q", dir]);
  const turns: TurnChanges[] = [];
  const events = join(mkdtempSync(join(tmpdir(), "gaide-ev-")), "events.jsonl");
  const o = new ProjectObserver({ eventsFile: events, onActivity: () => {}, onTurn: (c) => turns.push(c), quietMs: 300 });
  try {
    await o.ensure(dir, false);
    assert.ok(o.connected);
    assert.ok(!existsSync(join(dir, ".claude")), "no Claude Code hooks for a tool without them");
    writeFileSync(join(dir, "game.py"), "print('hi')\n");
    await new Promise((r) => setTimeout(r, 150));
    writeFileSync(join(dir, "README.md"), "# Game\n");
    await new Promise((r) => setTimeout(r, 150));
    assert.equal(turns.length, 0, "still writing: the turn isn't over");
    for (let i = 0; i < 40 && !turns.length; i++) await new Promise((r) => setTimeout(r, 50));
    assert.equal(turns.length, 1);
    assert.deepEqual(turns[0].files.map((f) => f.path).sort(), ["README.md", "game.py"]);
  } finally {
    o.stop();
  }
});

test("the guide's AI hears the project's own coding AI: prompts written for Claude Code say Codex", async () => {
  const seen: string[] = [];
  const provider = {
    name: "fake",
    chat: async (r: { messages: { content: string }[] }) => (seen.push(...r.messages.map((m) => m.content)), '{"ok":true}'),
    stream: async (r: { messages: { content: string }[] }) => (seen.push(...r.messages.map((m) => m.content)), "fine"),
    models: async () => [],
  };
  const ai = new AiClient({ provider: () => provider as never, model: () => "m", codingAi: () => "codex" });
  await ai.json({ label: "t", system: "You help a learner who builds with Claude Code.", prompt: "FILES CLAUDE CODE CHANGED: a.py", schema: z.object({ ok: z.boolean() }) });
  await ai.stream({ label: "t", system: "Ask Claude Code.", messages: [{ role: "user", content: "What did Claude Code do?" }] });
  assert.deepEqual(seen, ["You help a learner who builds with Codex.", "FILES CODEX CHANGED: a.py", "Ask Codex.", "What did Codex do?"]);
});
