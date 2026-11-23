import assert from "node:assert/strict";
import { test } from "node:test";
import { DATASET_URLS, urlsIn } from "../datasets.ts";
import { courseProblems, planProblems, toTutorMilestones } from "../tutorPlan.ts";
import { COURSES, missingNumbers } from "./index.ts";

test("every tested course passes the plan checks, is a full course, and loads only listed data", () => {
  assert.ok(COURSES.length > 0);
  for (const c of COURSES) {
    const steps = c.milestones.flatMap((m) => m.steps);
    assert.deepEqual(planProblems(c.milestones).flatMap((p, i) => (p ? [`${i + 1} ${steps[i]!.title}: ${p}`] : [])), [], c.id);
    assert.deepEqual(courseProblems(c.milestones), [], c.id);
    for (const s of steps) for (const u of urlsIn(s.code ?? "")) assert.ok(DATASET_URLS.has(u), `${c.id}: ${u}`);
    // Both ways of writing the code make the same number of steps.
    for (const mode of ["hand", "claude"] as const) assert.equal(toTutorMilestones(c.milestones, new Map(), mode).flatMap((m) => m.steps).length, steps.length, `${c.id} ${mode}`);
  }
});

test("missingNumbers: a run's text may promise only the decimals and percents the run printed", () => {
  const out = "epoch 2950: train 1.3, test 9.6\nNetwork error: 2.14 mpg";
  assert.deepEqual(missingNumbers("Near the end: train 1.3, test 10.2. Network error: 2.25 mpg.", out), ["10.2", "2.25"]);
  assert.deepEqual(missingNumbers("train 1.3, test 9.6, 2.14 mpg, epoch 2,950", out), []);
  // An earlier run's score may be named; whole numbers aren't checked.
  assert.deepEqual(missingNumbers("2.14: worse than the line (2.23), 313 cars", out, ["Line error: 2.23 mpg"]), []);
  // A percent printed as a share, or rounded from a longer number.
  assert.deepEqual(missingNumbers("82.6% right, shirts 56%", "accuracy 0.826\nshirt 0.56"), []);
  assert.deepEqual(missingNumbers("1.9 mpg", "error 1.91"), []);
  assert.deepEqual(missingNumbers("about 44.7%, then 85%, energy 0.66 to 0.91", "44.67%\n85.35%\n0.657 0.907"), []);
  assert.deepEqual(missingNumbers("90%", "accuracy 0.826"), ["90%"]);
  assert.deepEqual(missingNumbers("2.25 mpg", "2.14 mpg"), ["2.25"]);
});
