import assert from "node:assert/strict";
import { mkdtempSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { Check, Plan, Step } from "../shared/plan.ts";
import { pictureFiles, Pictures } from "./pictures.ts";
import { starterMilestones } from "./setup/starter.ts";

const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
const png = (n: number) => Buffer.concat([PNG, Buffer.from([n])]);

const step = (id: string, check: Check, o: Partial<Step> = {}): Step => ({
  id,
  title: `Step ${id}`,
  instructions: "Run it.",
  whyItMatters: "",
  doneWhen: "It ran.",
  expect: "A curve.",
  estimatedMinutes: 1,
  searchTerms: [],
  check,
  bubble: "Run it",
  status: "todo",
  ...o,
});

const plan = (dir: string, steps: Step[]): Plan =>
  ({ id: "p1", projectDir: dir, milestones: [{ id: "m", title: "M", goal: "", kind: "build", steps }] }) as unknown as Plan;

const LOSS: Check = { kind: "file", path: "{project}/loss.png" };

test("pictures: a check waits for a picture when it waits for a .png in the project", () => {
  assert.deepEqual(pictureFiles(LOSS), ["loss.png"]);
  assert.deepEqual(pictureFiles({ kind: "all", checks: [{ kind: "file", path: "{project}/metrics.json" }, LOSS, LOSS] }), ["loss.png"]);
  assert.deepEqual(pictureFiles({ kind: "file", path: "{project}/digits.csv" }), []);
  assert.deepEqual(pictureFiles({ kind: "file", path: "{home}/loss.png" }), []);
  assert.deepEqual(pictureFiles({ kind: "file", path: "{project}/../secret.png" }), []);
});

test("pictures: each run's picture is kept when its step is done, so the next run can't overwrite it", () => {
  const project = mkdtempSync(join(tmpdir(), "gaide-pic-project-"));
  const pics = new Pictures(mkdtempSync(join(tmpdir(), "gaide-pic-kept-")));
  const t0 = Date.now() - 10 * 60_000;
  const at = (min: number) => new Date(t0 + min * 60_000).toISOString();

  writeFileSync(join(project, "loss.png"), png(1));
  utimesSync(join(project, "loss.png"), new Date(t0), new Date(t0));
  const first = step("a", LOSS, { status: "done", completedAt: at(0), look: "A steep drop." });
  const second = step("b", LOSS);
  let got = pics.forPlan(plan(project, [first, second]));
  assert.equal(got.length, 1);
  assert.equal(got[0]!.look, "A steep drop.");
  assert.equal(got[0]!.file, "loss.png");
  assert.ok(got[0]!.src.startsWith("data:image/png;base64,"));
  const firstSrc = got[0]!.src;

  // The next experiment draws a new loss.png: the first step keeps its own picture, the second gets the new one.
  writeFileSync(join(project, "loss.png"), png(2));
  utimesSync(join(project, "loss.png"), new Date(t0 + 5 * 60_000), new Date(t0 + 5 * 60_000));
  got = pics.forPlan(plan(project, [first, { ...second, status: "done", completedAt: at(5) }]));
  assert.deepEqual(
    got.map((p) => [p.stepId, p.look]),
    [
      ["a", "A steep drop."],
      ["b", "A curve."],
    ],
  );
  assert.equal(got[0]!.src, firstSrc);
  assert.notEqual(got[1]!.src, firstSrc);
});

test("pictures: a picture drawn well after its step was done isn't kept for that step", () => {
  const project = mkdtempSync(join(tmpdir(), "gaide-pic-project-"));
  const pics = new Pictures(mkdtempSync(join(tmpdir(), "gaide-pic-kept-")));
  writeFileSync(join(project, "loss.png"), png(3)); // modified now
  const old = step("a", LOSS, { status: "done", completedAt: new Date(Date.now() - 60 * 60_000).toISOString() });
  assert.deepEqual(pics.forPlan(plan(project, [old])), []);
});

test("pictures: a file that isn't a PNG is never shown", () => {
  const project = mkdtempSync(join(tmpdir(), "gaide-pic-project-"));
  const pics = new Pictures(mkdtempSync(join(tmpdir(), "gaide-pic-kept-")));
  writeFileSync(join(project, "loss.png"), "<script>not a picture</script>");
  const done = step("a", LOSS, { status: "done", completedAt: new Date().toISOString() });
  assert.deepEqual(pics.forPlan(plan(project, [done])), []);
});

test("pictures: the starter's picture steps each say what to look for", () => {
  const steps = starterMilestones().flatMap((m) => m.steps);
  const drawing = steps.filter((s) => pictureFiles(s.check).length > 0);
  assert.deepEqual(
    drawing.map((s) => s.title),
    ["See one digit", "See the loss curve", "Train with the big learning rate", "Train for 10 rounds", "Back to 100 rounds", "See its mistakes"],
  );
  for (const s of drawing) assert.ok(s.look && s.look.length > 40, `${s.title} has no look`);
});
