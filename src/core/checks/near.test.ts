import assert from "node:assert/strict";
import { test } from "node:test";
import { hintedLine, nearLine } from "./near.ts";

// A learner's real file (2026-11-20): three slips, and Gaide said "isn't there yet" for lines that were there.
const FILE = `import numpy as np
import pandas as pd

np.random.seed(42)
matches = 1000
possesion = np.random.uniform(30, 70, matches)
shots = possesion * 0.25 + np.random.normal(0, 3, matches)
df = pd.Dataframe({
    "possesion": possession,
})`;

test("a line typed with a slip: the line number and the word that differs", () => {
  assert.equal(nearLine(FILE, "possession = np.random.uniform(30, 70, matches)"), "Line 6 is almost right: you typed `possesion`, and it should be `possession`.");
  assert.equal(nearLine(FILE, "df = pd.DataFrame({"), "Line 8 is almost right: you typed `Dataframe`, and it should be `DataFrame`. Capital letters matter in Python.");
  assert.equal(nearLine(FILE, '"possession": possession,'), 'Line 9 is almost right: you typed `"possesion"`, and it should be `"possession"`.');
});

test("a missing or extra word is said too; a line that isn't there at all gets nothing", () => {
  assert.equal(nearLine("print(df.shape", "print(df.shape)"), "Line 1 is almost right: it's missing `)` after `shape`.");
  assert.equal(nearLine("x = = 1", "x = 1"), "Line 1 is almost right: it has an extra `=`.");
  assert.equal(nearLine("y = 2", "x = 1"), null, "two of three words differ: another line, not a slip");
  assert.equal(nearLine("model.fit(X_train, y_train))", "model.fit(X_train, y_train)"), "Line 1 is almost right: it has an extra `)`.");
  assert.equal(nearLine(FILE, "accuracy = model.score(X_test, y_test)"), null);
  assert.equal(nearLine("print('hi')", 'print("hi")'), null, "either kind of quote is the same");
});

test("the line a hint is about", () => {
  assert.equal(hintedLine("The line df = pd.DataFrame({ isn't there yet."), "df = pd.DataFrame({");
  assert.equal(hintedLine("Look again at what you put in place of the ___ in: x"), null);
});
