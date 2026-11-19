import assert from "node:assert/strict";
import { test } from "node:test";
import type { GuideEvent } from "../shared/plan.ts";
import { GuideDb } from "./db.ts";
import { samplePlan } from "./fixtures.ts";
import { clean, duration, testReport } from "./report.ts";

const T0 = Date.parse("2026-11-14T15:00:00Z");
const at = (min: number) => new Date(T0 + min * 60_000).toISOString();

function setup() {
  const db = new GuideDb(":memory:");
  const id = db.createPlan(samplePlan());
  const plan = db.getPlan(id)!;
  const [s1, s2] = plan.milestones[1].steps;
  plan.milestones[1].steps[0].status = "done";
  plan.milestones[1].steps[1].status = "done";
  plan.milestones[2].steps[1].status = "skipped";
  let seq = 0;
  const ev = (min: number, kind: GuideEvent["kind"], o: Partial<GuideEvent> = {}): GuideEvent => ({
    seq: ++seq,
    projectId: id,
    stepId: null,
    at: at(min),
    kind,
    text: "",
    data: {},
    ...o,
  });
  const events = [
    ev(0, "plan_created"),
    ev(1, "step_started", { stepId: s1.id }),
    ev(3, "hint_shown", { stepId: s1.id, data: { level: "nudge", question: "what is npm, my password is hunter2" } }),
    ev(6, "question_asked", { stepId: s1.id, text: "why does /Users/sam/climb fail | here" }),
    ev(9, "stuck", { stepId: s1.id, data: { minutes: 5 } }),
    ev(12, "step_done", { stepId: s1.id }),
    ev(12, "step_done", { stepId: s2.id }),
    ev(13, "ai_call", { projectId: null, data: { label: "hint", provider: "gemini", firstPieceMs: 800, totalMs: 2000 } }),
    ev(14, "ai_error", { projectId: null, text: "No internet", data: { label: "explain", provider: "gemini", code: "offline" } }),
    // A long break, then one more event: the break isn't counted as work.
    ev(200, "plan_edited"),
    ev(500, "ai_call", { projectId: null, data: { label: "late", provider: "gemini", totalMs: 1 } }),
  ];
  return { plan, events };
}

test("the test report: counts, step times without breaks, problems, questions, AI speed", () => {
  const { plan, events } = setup();
  const r = testReport({ plan, events, version: "0.1.0", home: "/Users/sam", now: new Date(T0) });
  assert.match(r, /^# Gaide test report: Climbing log/);
  assert.match(r, /\*\*Steps:\*\* 2 done, 1 skipped, 4 left \(of 7\)/);
  assert.match(r, /\*\*Time:\*\* 12 min of work/);
  assert.match(r, /1 hint \(nudge 1, hint 0, show me 0\), 1 ⌥G question, stuck 1 time, the same error twice 0 times/);
  assert.match(r, /\| Create app \| 11 min \| 10 min \| 1 hint, 1 ⌥G, stuck \|/);
  assert.match(r, /\| 2 \| Edit page \| done \| done ahead \|/);
  assert.match(r, /AI failed \(explain, offline\): No internet/);
  assert.match(r, /skipped: "Vercel"/);
  assert.match(r, /why does ~\/climb fail \\\| here/, "home folder hidden, table pipe escaped");
  assert.match(r, /password \[redacted\]/);
  assert.doesNotMatch(r, /hunter2/);
  assert.match(r, /\| hint \| 1 \| 2\.0 s \| 2\.0 s \| 0\.8 s \|/);
  assert.doesNotMatch(r, /\| late \|/, "AI calls long after the project are someone else's");
});

test("the test report: judged guesses count as predictions; a plan with no coding AI says so", () => {
  const { plan, events } = setup();
  const [s1, s2] = plan.milestones[1].steps;
  const more = [
    { ...events[0], seq: 100, kind: "understanding" as const, stepId: s1.id, text: "How many?", data: { kind: "guess", choice: 1 } },
    { ...events[0], seq: 101, kind: "understanding" as const, stepId: s1.id, text: "You were right.", data: { kind: "guess_result", right: true } },
    { ...events[0], seq: 102, kind: "understanding" as const, stepId: s2.id, text: "Not this time.", data: { kind: "guess_result", right: false } },
    { ...events[0], seq: 103, kind: "understanding" as const, stepId: s2.id, text: "…", data: { kind: "guess_result", right: null } },
    { ...events[0], seq: 104, kind: "gaide_did" as const, stepId: s2.id, text: "mkdir -p ~/Projects/x", data: {} },
  ];
  const r = testReport({ plan, events: [...events, ...more], version: "0.1.0", home: "/Users/sam", now: new Date(T0) });
  assert.match(r, /\*\*Understanding:\*\* predictions 1 of 2 right\n/, "no explain-back part when there was none");
  assert.match(r, /no coding AI \(the learner types every line\)/, "the sample plan has no coding AI steps");
  assert.match(r, /\| 2 \| Edit page \| done \| done ahead \| \d+ min \| Gaide did it \|/);
});

test("report helpers", () => {
  assert.equal(duration(20_000), "under 1 min");
  assert.equal(duration(65 * 60_000), "1 h 05 min");
  assert.equal(clean("a\n  b", ""), "a b");
  assert.equal(clean("x".repeat(300), "", 10), "xxxxxxxxx…");
});
