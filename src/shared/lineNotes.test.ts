import { test } from "node:test";
import assert from "node:assert/strict";
import { notesFromExplain, sentences } from "./lineNotes.ts";
import { COURSES } from "../core/courses/index.ts";

test("sentences are never cut inside `code`", () => {
  assert.deepEqual(sentences("`.str.len()` is the length. Then `x.y` is used! Done"), ["`.str.len()` is the length.", "Then `x.y` is used!", "Done"]);
});

test("each sentence goes under the line with its first code word", () => {
  const code = ["import pandas as pd", "", "df = pd.read_csv(\"a.csv\")", "print(df.shape)", "print(df.duplicated().sum())"].join("\n");
  const notes = notesFromExplain(code, "`shape` is (rows, columns). `duplicated()` marks repeats, and `.sum()` counts them. It reads the file.", undefined)!;
  assert.equal(notes.length, 5);
  assert.equal(notes[3], "`shape` is (rows, columns).");
  assert.equal(notes[4], "`duplicated()` marks repeats, and `.sum()` counts them.");
  // No code word: left to the paragraph.
  assert.equal(notes.filter(Boolean).length, 2);
});

test("a call written short in the text is found (`dropna(subset=[...])` → dropna()", () => {
  const notes = notesFromExplain('df = df.dropna(subset=["mpg"])\ndf.to_csv("x.csv")', "`dropna(subset=[...])` removes rows. `to_csv` saves it.")!;
  assert.deepEqual(notes, ["`dropna(subset=[...])` removes rows.", "`to_csv` saves it."]);
});

test("a name is matched whole, and an import line only when no other line has it", () => {
  const code = 'from sklearn.feature_extraction.text import CountVectorizer\nwords = CountVectorizer().fit_transform(df["text"])';
  const notes = notesFromExplain(code, "It reads the `text` column. `CountVectorizer` counts words.")!;
  assert.equal(notes[0], "");
  assert.equal(notes[1], "It reads the `text` column. `CountVectorizer` counts words.");
});

test("no note goes under a line with a ___, and no note names a blank's answer", () => {
  const full = 'df["tomorrow"] = df["rain"].shift(-1)\ndf["yesterday"] = df["rain"].shift(1)\ndf = df.dropna()\nprint(df["x"].value_counts())\nprint(df.lower)';
  const shown = 'df["tomorrow"] = df["rain"].shift(___)\ndf["yesterday"] = df["rain"].shift(___)\ndf = df.dropna()\nprint(df["x"].___())\nprint(df.lower)';
  const notes = notesFromExplain(shown, "`shift(-1)` moves it up. `shift(1)` moves it down. `dropna()` drops the empty rows. `value_counts()` counts each value. `lower` is here.", full)!;
  assert.deepEqual(notes, ["", "", "`dropna()` drops the empty rows.", "", "`lower` is here."]);
});

test("nothing to place: null", () => {
  assert.equal(notesFromExplain("x = 1", "The training loop from part 5."), null);
  assert.equal(notesFromExplain("x = 1", undefined), null);
});

test("every course: notes line up with the lines shown, and never give a blank away", () => {
  let placed = 0;
  for (const c of COURSES)
    for (const m of c.milestones)
      for (const s of m.steps) {
        if (s.type !== "write" || !s.explain) continue;
        const shown = s.blanks ?? s.code!;
        const notes = notesFromExplain(shown, s.explain, s.code);
        if (!notes) continue;
        const lines = shown.split("\n");
        assert.equal(notes.length, lines.length, `${c.id}: ${s.title}`);
        notes.forEach((n, i) => n && assert.ok(!lines[i]!.includes("___"), `${c.id}: ${s.title}: a note under a blank`));
        placed += notes.filter(Boolean).length;
      }
  // Most write steps get notes (177 of 261 when this was written).
  assert.ok(placed > 250, `only ${placed} notes placed`);
});
