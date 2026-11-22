import assert from "node:assert/strict";
import { test } from "node:test";
import type { Plan } from "../shared/plan.ts";
import { afterAnswer, pickReview, planReview, readReviewRecord, REVIEW, reviewReply } from "./review.ts";
import { starterMilestones } from "./setup/starter.ts";

const titles = new Set(starterMilestones().flatMap((m) => m.steps.map((s) => s.title)));

test("each review question follows a starter step that exists, and has its answer among its options", () => {
  for (const q of REVIEW) {
    assert.ok(titles.has(q.after), q.after);
    assert.ok(q.answer >= 0 && q.answer < q.options.length, q.question);
  }
});

test("a review asks only about steps done: a wrong answer first, then the newest idea never asked; known ones never", () => {
  const done = new Set(["Look at the data", "See one digit", "Compare train and test", "Write your network"]);
  assert.deepEqual(pickReview(new Set(), {}), [], "nothing done: nothing to ask");
  const first = pickReview(done, {});
  assert.deepEqual(first.map((q) => q.after), ["Write your network", "Compare train and test"]);
  let rec = afterAnswer({}, first[0], first[0].answer, "2026-11-19T10:00:00Z"); // right
  rec = afterAnswer(rec, first[1], (first[1].answer + 1) % 3, "2026-11-19T10:01:00Z"); // wrong
  const next = pickReview(done, rec);
  assert.equal(next[0].after, "Compare train and test", "the one answered wrong comes back first");
  assert.equal(next[1].after, "See one digit", "then the newest one never asked");
  rec = afterAnswer(rec, first[0], first[0].answer, "2026-11-19T12:00:00Z"); // right twice: known
  assert.ok(!pickReview(done, rec, 9).some((q) => q.after === "Write your network"));
  assert.deepEqual(readReviewRecord("nope"), {});
});

test("the reply says whether the answer was right, and why", () => {
  const q = REVIEW[0];
  assert.match(reviewReply(q, q.answer).text, /^Right\. Each row is one picture/);
  const wrong = reviewReply(q, 0);
  assert.equal(wrong.right, false);
  assert.match(wrong.text, /^Not quite: the answer is "64 pixels and 1 label for each picture"\./);
});

test("an AI-made plan's review uses the questions on its steps, after the step is done", () => {
  const recall = { question: "Why score on test flowers?", options: ["Easier", "New flowers", "Used up"], answer: 1, explain: "New ones show if it learned." };
  const plan = { milestones: [{ steps: [{ title: "Train the tree", recall }, { title: "Write tree.py" }] }] } as unknown as Plan;
  const pool = planReview(plan);
  assert.deepEqual(pool, [{ after: "Train the tree", ...recall }]);
  assert.equal(pickReview(new Set(), {}, 2, pool).length, 0);
  assert.deepEqual(pickReview(new Set(["Train the tree"]), {}, 2, pool).map((q) => q.question), [recall.question]);
});
