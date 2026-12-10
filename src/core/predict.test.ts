import assert from "node:assert/strict";
import { test } from "node:test";
import { STACK_IDS } from "../shared/stacks.ts";
import { accuracyIn, judge, predictionFor, rightOption } from "./predict.ts";
import { practiceMilestone, startMilestone } from "./setup/start.ts";

test("the questions come before steps of the ML project that exist, and only there", () => {
  const titles = [...startMilestone("ml", "Digits", "claude").steps, ...practiceMilestone("ml")!.steps].map((s) => s.title);
  const asked = titles.filter((t) => predictionFor("ml", t));
  assert.deepEqual(asked, ["Write your model", "Write the training step", "Train your model", "Train again and compare", "Train the deeper network"]);
  for (const id of STACK_IDS.filter((k) => k !== "ml")) assert.equal(predictionFor(id, "Train your model"), null, id);
  for (const t of asked) {
    const p = predictionFor("ml", t)!;
    assert.ok(p.options.length >= 2 && p.options.length <= 4, t);
    if (p.answer.kind === "fixed") assert.ok(p.answer.index < p.options.length, t);
    if (p.answer.kind === "accuracy") assert.equal(p.answer.upTo.length, p.options.length - 1, t);
  }
});

test("a score question is judged by the real score (the runs on this Mac: 92.4%, then 95.5%, then 94.7%)", () => {
  const first = predictionFor("ml", "Train your model")!;
  assert.equal(rightOption(first, { after: 0.924 }), 2);
  assert.equal(rightOption(first, { after: 0.11 }), 0, "a model that learned nothing scores like guessing");
  assert.equal(rightOption(first, { after: 0.5 }), 1);
  assert.match(judge(first, 1, { after: 0.924 }).text, /^Not this time\. You guessed "About 50%"\. It got 92\.4%\./);

  const longer = predictionFor("ml", "Train again and compare")!;
  assert.deepEqual(judge(longer, 0, { before: 0.924, after: 0.955 }).right, true);
  assert.match(judge(longer, 0, { before: 0.924, after: 0.955 }).text, /^You were right\. .*It went from 92\.4% to 95\.5%\./);
  const deeper = predictionFor("ml", "Train the deeper network")!;
  const surprise = judge(deeper, 0, { before: 0.955, after: 0.947 });
  assert.equal(surprise.right, false, "the deeper network did worse: the guess 'higher' was wrong");
  assert.match(surprise.text, /Deeper is not always better/);
  assert.equal(rightOption(deeper, { before: 0.955, after: 0.959 }), 1, "within half a point: about the same");
  assert.match(judge(deeper, 0, { before: 0.955, after: 0.959 }).text, /went from 95\.5% to 95\.9%\. Less than half a point counts as about the same/, "it went up a little: say why that isn't 'higher'");
  // No score before (no earlier run), or none after (the run failed): Gaide can't tell, and doesn't pretend.
  assert.equal(judge(deeper, 0, { after: 0.95 }).right, null);
  assert.doesNotMatch(judge(deeper, 0, { after: 0.95 }).text, /right|Not this time/);
});

test("a fixed question has its answer; metrics.json is read with plain code", () => {
  const model = predictionFor("ml", "Write your model")!;
  assert.equal(judge(model, 1, {}).right, true);
  assert.doesNotMatch(judge(model, 1, {}).text, /The answer/, "right: no need to say it twice");
  assert.match(judge(model, 0, {}).text, /The answer: 10: one score for each digit\./);
  assert.equal(accuracyIn('{"epochs": 1, "accuracy": 0.9263, "model": "x"}'), 0.9263);
  for (const bad of [null, "", "not json", '{"accuracy": "0.9"}', '{"accuracy": 92.6}', "[]"]) assert.equal(accuracyIn(bad), undefined, String(bad));
});

test("each question says first what's about to happen, in one or two short sentences", () => {
  const titles = [
    ...["Write your model", "Write the training step", "Train your model", "Train again and compare", "Train the deeper network"],
    ...["Look at the data", "Train your first model", "Write the training loop", "Train your neural network"],
  ];
  for (const t of titles) {
    const p = predictionFor("ml", t);
    assert.ok(p, t);
    assert.ok(p.about.length >= 40 && p.about.length <= 170, `${t}: ${p.about.length} characters`);
    assert.match(p.about, /\.$/, t);
    assert.ok(!p.about.includes(p.options[rightOption(p, {}) ?? -1] ?? "\u0000"), `${t}: the line doesn't give the answer away`);
  }
});

test("the question before the four lines doesn't give their order or what step() does", () => {
  for (const t of ["Write the training step", "Write the training loop"]) {
    const p = predictionFor("ml", t);
    assert.ok(p, t);
    assert.doesNotMatch(p.about, /zero_grad|backward|step\(\)|\bstep\b.*appl/i, t);
  }
});

test("a wrong guess: an explanation that starts with the answer is not said after it again", () => {
  const p = { about: "", question: "How many stars on average?", options: ["About 2", "About 3.7", "About 4.9"], answer: { kind: "fixed" as const, index: 1 }, explain: "About 3.7: the average is 3.69 stars." };
  assert.equal(judge(p, 0, {}).text, 'Not this time. You guessed "About 2". The answer: About 3.7: the average is 3.69 stars.');
  // An explanation that doesn't start with it keeps "The answer: …." ("About 3.70" is not "About 3.7").
  assert.equal(judge({ ...p, explain: "About 3.70 is close." }, 0, {}).text, 'Not this time. You guessed "About 2". The answer: About 3.7. About 3.70 is close.');
  assert.equal(judge({ ...p, explain: "The mean is 3.69." }, 0, {}).text, 'Not this time. You guessed "About 2". The answer: About 3.7. The mean is 3.69.');
});
