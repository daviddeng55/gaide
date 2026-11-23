import assert from "node:assert/strict";
import { test } from "node:test";
import { DATASET_URLS, urlsIn } from "../datasets.ts";
import { courseProblems, planProblems, toTutorMilestones } from "../tutorPlan.ts";
import { COURSES } from "./index.ts";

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
