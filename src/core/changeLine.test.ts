import assert from "node:assert/strict";
import { test } from "node:test";
import { changeOf, lineOf, missedLine, whatChanges } from "./changeLine.ts";

// A learner's step 16 (2026-11-20): an experiment on a line that a skipped step should have added.
const STEP = {
  id: "s16",
  title: "Increase tree estimators",
  status: "todo" as const,
  doneWhen: "train_rf.py has the change, saved.",
  instructions: "In VS Code, click **train_rf.py** in the file list. Find the line `model = RandomForestClassifier(n_estimators=50, random_state=42)` and change it to `model = RandomForestClassifier(n_estimators=150, random_state=42)`. Then press ⌘S.",
};

test("a one-line change: the file, the old line and the new one, and what changes on it", () => {
  const c = changeOf(STEP)!;
  assert.deepEqual(c, { file: "train_rf.py", from: "model = RandomForestClassifier(n_estimators=50, random_state=42)", to: "model = RandomForestClassifier(n_estimators=150, random_state=42)" });
  assert.equal(whatChanges(c.from, c.to), "change `50` to `150`");
  assert.equal(whatChanges("x = 1", "y = [1, 2]"), "make it `y = [1, 2]`", "more than one word: the whole new line");
  assert.equal(changeOf({ doneWhen: "x.csv is in your project.", instructions: "Run it." }), null);
});

test("the line's number in the learner's file, whatever their spacing", () => {
  const text = "import json\n\nmodel=RandomForestClassifier( n_estimators = 50, random_state=42 )\nmodel.fit(X, y)";
  assert.equal(lineOf(text, "model = RandomForestClassifier(n_estimators=50, random_state=42)"), 3);
  assert.equal(lineOf(text, "model = RandomForestClassifier(n_estimators=150, random_state=42)"), null);
});

test("the line isn't there because the step that adds it was skipped: that step is named", () => {
  const add = { id: "s14", title: "Fit Random Forest and evaluate accuracy", status: "skipped", solution: "model = RandomForestClassifier(n_estimators=50, random_state=42)\nmodel.fit(X_train, y_train)" };
  const plan = { milestones: [{ steps: [{ id: "s1", title: "Setup", status: "done" }, add, STEP] }] } as never;
  assert.match(missedLine(plan, STEP as never, changeOf(STEP)!)!, /comes from step 2, "Fit Random Forest and evaluate accuracy", which was skipped/);
  const done = { milestones: [{ steps: [{ ...add, status: "done" }, STEP] }] } as never;
  assert.equal(missedLine(done, STEP as never, changeOf(STEP)!), null);
});
