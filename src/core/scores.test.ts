import assert from "node:assert/strict";
import { test } from "node:test";
import { newScores, scoresIn, unitIn } from "./scores.ts";

test("scoresIn: the error and accuracy numbers a course's scripts save, by file and name", () => {
  const s = scoresIn([
    { name: "baseline.json", text: '{"baseline_mae": 5.88}' },
    { name: "wine.json", text: '{"baseline_mae": 0.69, "net_mae": 0.52}' },
    { name: "metrics.json", text: '{"accuracy": 0.962, "epochs": 3}' },
    { name: "notes.json", text: "[1, 2]" },
    { name: "broken.json", text: "{nope" },
  ]);
  assert.deepEqual([...s.keys()], ["baseline.json baseline_mae", "wine.json baseline_mae", "wine.json net_mae", "metrics.json accuracy"]);
  assert.deepEqual(s.get("baseline.json baseline_mae"), { label: "baseline error", value: 5.88, lowerIsBetter: true });
  assert.deepEqual(s.get("metrics.json accuracy"), { label: "metrics accuracy", value: 0.962, lowerIsBetter: false });
});

test("newScores: only what this run changed, so an overwritten file keeps its whole story in the record", () => {
  const before = scoresIn([{ name: "net.json", text: '{"net_mae": 1.91}' }, { name: "linear.json", text: '{"linear_mae": 2.5}' }]);
  const now = scoresIn([{ name: "net.json", text: '{"net_mae": 22.1}' }, { name: "linear.json", text: '{"linear_mae": 2.5}' }]);
  assert.deepEqual(newScores("Train with tiny steps", before, now), [{ step: "Train with tiny steps", key: "net.json net_mae", label: "net error", value: 22.1, lowerIsBetter: true }]);
  assert.deepEqual(newScores("Draw the chart", now, now), []);
});

test("a score's unit comes from the step's own text, so mpg and taste points are never compared", () => {
  assert.equal(unitIn("Train cars: 313. Baseline error: 5.88 mpg. baseline.json shows.", 5.88), "mpg");
  assert.equal(unitIn("Baseline error: 0.69 points. Network error: 0.52 points: better.", 0.52), "points");
  assert.equal(unitIn("Linear model error: 2.50 mpg, less than half", 2.5), "mpg");
  assert.equal(unitIn("Network error: 22.10 mpg", 22.1), "mpg");
  assert.equal(unitIn("Accuracy 0.962", 0.962), undefined);
  assert.equal(unitIn("an error of 12.50 mpg", 2.5), undefined); // not part of another number
  const now = scoresIn([{ name: "wine.json", text: '{"baseline_mae": 0.69, "net_mae": 0.52}' }]);
  assert.deepEqual(newScores("Run the whole wine model", new Map(), now, "Baseline error: 0.69 points. Network error: 0.52 points").map((x) => x.unit), ["points", "points"]);
});
