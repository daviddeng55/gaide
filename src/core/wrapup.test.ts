import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { AiClient } from "./ai/client.ts";
import { MockProvider } from "./ai/provider.ts";
import { GuideDb } from "./db.ts";
import { samplePlan } from "./fixtures.ts";
import { setupMilestone } from "./setup/milestone0.ts";
import { STARTER_IDEA, STARTER_PROFILE, starterMilestones } from "./setup/starter.ts";
import { cleanLiveUrl, draftWrapUp, sessionRecord, webRepoUrl, WRAPUP_SYSTEM, wrapUpPrompt } from "./wrapup.ts";

test("the session record holds only what happened: done vs skipped steps, Claude's files, deps, the repo", async () => {
  const dir = mkdtempSync(join(tmpdir(), "gaide-wrap-"));
  execFileSync("git", ["init", "-q", dir]);
  execFileSync("git", ["remote", "add", "origin", "git@github.com:someone/climbing-log.git"], { cwd: dir });
  writeFileSync(join(dir, "package.json"), JSON.stringify({ dependencies: { next: "16", react: "19", recharts: "3" } }));
  const db = new GuideDb(":memory:");
  const id = db.createPlan({ ...samplePlan(), projectDir: dir });
  const plan = db.getPlan(id)!;
  const [create, edit, run] = plan.milestones[1].steps;
  db.setStepStatus(create.id, "done");
  db.setStepStatus(edit.id, "done");
  db.setStepStatus(run.id, "skipped");
  db.logEvent({ projectId: id, kind: "claude_changed", text: "app/page.tsx", data: { files: [{ path: "app/page.tsx" }, { path: "components/Form.tsx" }] } });
  db.logEvent({ projectId: id, kind: "hint_shown", text: "x", data: { level: "nudge" } });
  const r = await sessionRecord(db, db.getPlan(id)!, "https://climbing-log.vercel.app");
  assert.deepEqual(r.stepsDone.map((s) => s.step), ["Create app", "Edit page"]);
  assert.deepEqual(r.stepsSkipped, ["Run dev server"]);
  assert.equal(r.claudeTurns, 1);
  assert.deepEqual(r.filesChanged, ["app/page.tsx", "components/Form.tsx"]);
  assert.deepEqual(r.dependencies, ["next", "react", "recharts"]);
  assert.equal(r.repoUrl, "https://github.com/someone/climbing-log");
  assert.equal(r.hintsAsked, 1);
  const prompt = wrapUpPrompt(r);
  assert.match(prompt, /SKIPPED \(not done\)\n- Run dev server/);
  assert.match(prompt, /LIVE LINK: https:\/\/climbing-log\.vercel\.app/);
  assert.equal(r.codingAi, "Claude Code", "it changed files");
  assert.match(prompt, /CODING AI: Claude Code\nFILES IT CHANGED \(1 turns\): app\/page\.tsx/);
});

test("the starter: no coding AI, so the record says they typed every line, and the rules say never to name one", async () => {
  const db = new GuideDb(":memory:");
  const id = db.createPlan({ idea: STARTER_IDEA, profile: STARTER_PROFILE, milestones: starterMilestones() });
  const r = await sessionRecord(db, db.getPlan(id)!, null);
  assert.equal(r.codingAi, null);
  assert.match(wrapUpPrompt(r), /CODING AI: none\. They typed every line themselves/);
  assert.doesNotMatch(wrapUpPrompt(r), /FILES IT CHANGED/);
  assert.match(WRAPUP_SYSTEM, /If it says none, they typed every line themselves: never mention an AI tool/);
  assert.doesNotMatch(WRAPUP_SYSTEM, /They built it with Claude Code/);
  // A project with the coding AI's steps names the one it uses, even before any change was seen.
  const codex = db.createPlan({ ...samplePlan(), codingAi: "codex", milestones: [setupMilestone("codex"), ...samplePlan().milestones] });
  assert.equal((await sessionRecord(db, db.getPlan(codex)!, null)).codingAi, "Codex");
});

test("the README and bullet come back checked", async () => {
  const p = new MockProvider(() =>
    JSON.stringify({
      readme: "# Climbing log\n\nTrack every route you send.\n\nBuilt with Claude Code as an AI pair programmer.",
      bullet: "Built and deployed a climbing log web app with Next.js and Claude Code, from plan to live site.",
      note: "Add a screenshot.",
    }),
  );
  const db = new GuideDb(":memory:");
  const plan = db.getPlan(db.createPlan(samplePlan()))!;
  const w = await draftWrapUp(new AiClient({ provider: () => p, model: () => "m" }), await sessionRecord(db, plan, null));
  assert.match(w.bullet, /^Built and deployed/);
  assert.match(p.calls[0].messages[0].content, /Use ONLY what the record shows/);
});

test("live links and repo links are cleaned up", () => {
  assert.equal(cleanLiveUrl("climbing-log.vercel.app/"), "https://climbing-log.vercel.app");
  assert.equal(cleanLiveUrl(" https://x.vercel.app/about/ "), "https://x.vercel.app/about");
  assert.equal(cleanLiveUrl("localhost:3000"), null);
  assert.equal(cleanLiveUrl("not a url"), null);
  assert.equal(webRepoUrl("https://github.com/a/b.git"), "https://github.com/a/b");
  assert.equal(webRepoUrl("git@github.com:a/b"), "https://github.com/a/b");
  assert.equal(webRepoUrl("https://gitlab.com/a/b"), null);
});
