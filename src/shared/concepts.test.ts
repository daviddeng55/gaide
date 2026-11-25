import assert from "node:assert/strict";
import { test } from "node:test";
import { COURSES } from "../core/courses/index.ts";
import { conceptIn } from "./concepts.ts";

test("a step's hard idea is found in its words or code; at most one, in order", () => {
  assert.equal(conceptIn("Plot heatmap", "from sklearn.metrics import confusion_matrix")?.id, "confusion");
  assert.equal(conceptIn("Make the trees very shallow", "model = RandomForestClassifier(max_depth=1)")?.id, "overfit");
  assert.equal(conceptIn("Overfitting: the train score next to the test score")?.id, "overfit");
  assert.equal(conceptIn("optimizer = torch.optim.SGD(net.parameters(), lr=0.1)")?.id, "learning-rate");
  assert.equal(conceptIn("Load the data", "df = pd.read_csv('a.csv')"), null);
  assert.equal(conceptIn(undefined, ""), null);
  assert.equal(conceptIn("confusion matrix at depth", "max_depth=3")?.id, "confusion", "the first in CONCEPTS order wins");
});

test("the Spotify course gets the overfitting and confusion pictures where they teach", () => {
  const steps = COURSES.find((c) => c.id === "spotify-genres")!.milestones.flatMap((m) => m.steps);
  const ids = new Set(steps.map((s) => conceptIn(s.title, s.why, s.code, s.expect)?.id).filter(Boolean));
  assert.ok(ids.has("confusion") && ids.has("overfit"), [...ids].join(", "));
});

test("fitting a line: the car course's baseline and straight-line steps, and no other course", () => {

  const hits = COURSES.flatMap((c) => c.milestones.flatMap((m) => m.steps).filter((s) => conceptIn(s.title, s.why, s.explain, s.expect)?.id === "fit-line").map((s) => `${c.id}: ${s.title}`));
  assert.ok(hits.includes("car-mpg: Guess the average for every car"));
  assert.ok(hits.includes("car-mpg: Train the line"));
  assert.ok(hits.every((h) => h.startsWith("car-mpg: ")), hits.join(", "));
  // A step that also names another idea gets that idea's picture.
  assert.equal(conceptIn("A linear model with a small learning rate")?.id, "learning-rate");
});
