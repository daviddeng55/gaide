import assert from "node:assert/strict";
import { test } from "node:test";
import type { GuideEvent } from "../shared/plan.ts";
import { GuideDb } from "./db.ts";
import { samplePlan } from "./fixtures.ts";
import { memoryFor, memoryText, rememberFrom } from "./memory.ts";

let seq = 0;
const ev = (kind: GuideEvent["kind"], text: string, data: Record<string, unknown> = {}, stepId: string | null = null): GuideEvent => ({
  seq: ++seq,
  projectId: "p",
  stepId,
  at: "",
  kind,
  text,
  data,
});

test("memory: what went well, what was hard, where they needed the most help", () => {
  const m = rememberFrom(
    [
      ev("step_done", "Create app"),
      ev("understanding", "What will npm run dev do?", { kind: "predict", correct: true }),
      ev("understanding", "What does useState do?", { kind: "explain_back", verdict: "partly" }),
      ev("hint_shown", "Run npm run dev", { level: "show" }, "s1"),
      ev("hint_shown", "Look at the terminal", { level: "nudge" }, "s2"),
      ev("error_seen", "http://localhost:3000 answered 500", {}, "s3"),
      ev("understanding", "Where is data saved?", { kind: "predict", correct: false }),
    ],
    (id) => ({ s1: "Start the dev server", s2: "Open the page", s3: "Add the form" })[id ?? ""] ?? "",
  );
  assert.equal(m.stepsDone, 1);
  assert.deepEqual(m.predictions, { right: 1, total: 2 });
  assert.deepEqual(m.understood, ["What will npm run dev do?"]);
  assert.deepEqual(m.struggled, ["What does useState do?", "Where is data saved?"]);
  assert.deepEqual(m.hardSteps, ["Start the dev server", "Add the form"]); // nudges don't count as hard
  const text = memoryText(m);
  assert.match(text, /found these hard[\s\S]*useState/);
  assert.match(text, /already met: http:\/\/localhost:3000 answered 500/);
  assert.equal(memoryText(rememberFrom([], () => "")), "");
});

test("memory from the database names steps by their titles", () => {
  const db = new GuideDb(":memory:");
  const id = db.createPlan(samplePlan());
  const step = db.getPlan(id)!.milestones[1].steps[0];
  db.logEvent({ projectId: id, stepId: step.id, kind: "hint_shown", text: "x", data: { level: "show" } });
  db.setStepStatus(step.id, "done");
  const m = memoryFor(db, id);
  assert.deepEqual(m.hardSteps, ["Create app"]);
  assert.equal(m.stepsDone, 1);
});
