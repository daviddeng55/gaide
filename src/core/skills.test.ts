import assert from "node:assert/strict";
import { test } from "node:test";
import type { Plan } from "../shared/plan.ts";
import { COURSES } from "./courses/index.ts";
import { skillsFrom } from "./skills.ts";

/** A course as a plan with every step done (`doneUpTo`: only the first n steps), one minute apart from `start`. */
function played(id: string, start: number, doneUpTo = Infinity): Plan {
  const c = COURSES.find((x) => x.id === id)!;
  let n = 0;
  const milestones = c.milestones.map((m, i) => ({
    id: `${id}-m${i}`, title: m.title, goal: m.goal, kind: "build" as const,
    steps: m.steps.map((s) => {
      n++;
      return { id: `${id}-${n}`, title: s.title, copyText: s.code, solution: s.code, status: n <= doneUpTo ? "done" : "todo", completedAt: n <= doneUpTo ? new Date(start + n * 60_000).toISOString() : null };
    }),
  }));
  const setup = { id: `${id}-setup`, title: "Setup", goal: "", kind: "setup" as const, steps: [{ id: `${id}-s`, title: "Install pandas", copyText: "pd.read_csv(", status: "done", completedAt: new Date(0).toISOString() }] };
  return { id, idea: c.idea, milestones: [setup, ...milestones] } as unknown as Plan;
}

test("each tested course earns its skills, and says where each was first learned", () => {
  const car = skillsFrom([played("car-mpg", 0)]);
  const got = (id: string) => car.find((s) => s.id === id)!;
  assert.equal(got("load").first?.step, "Write the download script", "not the setup step that also has read_csv");
  assert.equal(got("network").first?.step, "Build the network");
  assert.equal(got("transfer").first?.step, "Load the wine data");
  assert.equal(got("filters").first, null, "the car course has no convolution");
  for (const id of ["clothes-images", "spotify-genres"]) {
    const have = skillsFrom([played(id, 0)]).filter((s) => s.first).map((s) => s.id);
    for (const k of ["load", "chart", "split", "baseline", "model", "score", "errors", "tune", "transfer"]) assert.ok(have.includes(k as never), `${id}: ${k}`);
  }
  assert.ok(skillsFrom([played("clothes-images", 0)]).find((s) => s.id === "filters")?.first);
});

test("only done steps count, and across projects the first in time wins", () => {
  const early = skillsFrom([played("car-mpg", 0, 5)]);
  assert.equal(early.find((s) => s.id === "network")?.first, null, "not done yet");
  // Spotify done a day before the car course: it is where splitting was first learned.
  const both = skillsFrom([played("car-mpg", 86_400_000), played("spotify-genres", 0)]);
  assert.equal(both.find((s) => s.id === "split")?.first?.projectId, "spotify-genres");
  assert.ok(both.find((s) => s.id === "split")!.times > skillsFrom([played("car-mpg", 0)]).find((s) => s.id === "split")!.times);
});

test("the newer courses earn their own skills: text, groups and time", () => {
  const first = (course: string, skill: string) => skillsFrom([played(course, 0)]).find((s) => s.id === skill)?.first?.step;
  assert.equal(first("spam-filter", "text"), "Count the words in three tiny texts");
  assert.equal(first("pokemon-groups", "groups"), "Find 3 groups with k-means");
  assert.equal(first("rain-tomorrow", "time"), "Turn the dates into dates");
  assert.equal(first("car-mpg", "groups"), undefined);
  assert.equal(first("watch-next", "alike"), "Measure how alike the texts are");
  assert.equal(first("plot-writer", "write"), "Let it write");
  // Every course ends with its transfer part, whatever the new data is.
  for (const c of ["spam-filter", "everest", "pokemon-groups", "rain-tomorrow"]) assert.ok(first(c, "transfer"), c);
});
