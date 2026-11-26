import assert from "node:assert/strict";
import { test } from "node:test";
import { changeOf, lineOf, missedLine, neededLater, whatChanges } from "./changeLine.ts";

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

test("before a write step is skipped: the later step that needs its lines is named", () => {
  const code = "model = RandomForestClassifier(n_estimators=50, random_state=42)\nmodel.fit(X_train, y_train)";
  const write = { id: "s14", title: "Fit Random Forest", status: "todo", doneWhen: "train_rf.py has the lines, saved.", copyText: code, check: { kind: "all", checks: [] } };
  const run = { id: "s15", title: "Run it", status: "todo", doneWhen: "metrics.json is new.", instructions: "", check: { kind: "file", path: "{project}/metrics.json", newerThan: "{project}/train_rf.py" } };
  const change = { ...STEP, check: { kind: "all", checks: [] } };
  const plan = (...steps: object[]) => ({ milestones: [{ steps }] }) as never;
  assert.equal(neededLater(plan(write, change, run), write as never), 'Later steps need these lines: step 2, "Increase tree estimators", changes a line this step adds to train_rf.py.');
  assert.equal(neededLater(plan(write, run), write as never), 'Later steps need these lines: step 2, "Run it", runs train_rf.py.');
  assert.equal(neededLater(plan(write, { ...run, status: "done" }), write as never), null, "a later step already done needs nothing");
  assert.equal(neededLater(plan(run, write), write as never), null, "only later steps");
  assert.equal(neededLater(plan(run), run as never), null, "not a write step");
});

test("a short piece taken out of a line is named, not the whole new line", () => {
  const before = 'games["form"] = games.groupby("team")["points"].transform(lambda s: s.shift(1).rolling(5, min_periods=1).mean())';
  const after = 'games["form"] = games.groupby("team")["points"].transform(lambda s: s.rolling(5, min_periods=1).mean())';
  assert.equal(whatChanges(before, after), "take out `shift(1).`");
  // A piece put back in, or a whole new line, stays "make it".
  assert.equal(whatChanges(after, before), `make it \`${before}\``);
  assert.equal(whatChanges('inputs["APPEARANCES"] = df["APPEARANCES"].fillna(1)', 'inputs["APPEARANCES"] = 0'), 'make it `inputs["APPEARANCES"] = 0`');
});
