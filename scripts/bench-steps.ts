// Step-to-arrow latency (PRD §4: under 0.5 s from a step finishing to the next arrow appearing).
// Real runner, real checks (file and git), real database, and the app's watchers (the project's parent folder, then
// the project: a change checks again at once); the overlay is a stand-in that records when it's told to point. Each trial waits a random time, does the step the way a user would, and times until the next arrow.
// Run: node scripts/bench-steps.ts [trials]
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, watch } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runCheck } from "../src/core/checks/run.ts";
import { GuideDb } from "../src/core/db.ts";
import { ProjectWatcher } from "../src/core/observe/watch.ts";
import { step } from "../src/core/fixtures.ts";
import { StepRunner } from "../src/core/runner.ts";

const trials = Number(process.argv[2] ?? 30);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const root = mkdtempSync(join(tmpdir(), "gaide-bench-"));
const results: { kind: string; ms: number }[] = [];

for (let i = 0; i < trials; i++) {
  const project = join(root, `p${i}`);
  const db = new GuideDb(":memory:");
  const projectId = db.createPlan({
    idea: { title: "Bench", pitch: "p", whyItFits: "", skillsTaught: [], estimatedHours: 1, finishedLooksLike: "", stack: "web" },
    profile: { interests: ["x"], dailyApps: [], skills: [], hoursPerWeek: 1 },
    projectDir: project,
    milestones: [
      {
        title: "Setup",
        goal: "",
        kind: "setup",
        steps: [
          step("Make folder", { check: { kind: "file", path: "{project}" }, target: { name: "terminal.input" } }),
          step("Git init", { check: { kind: "git", is: "repo" }, target: { name: "terminal.input" } }),
          step("Last", { check: { kind: "file", path: "{project}/never" }, target: { name: "terminal.input" } }),
        ],
      },
    ],
  });
  let lastPoint = 0;
  let points = 0;
  const runner = new StepRunner({
    db,
    projectId,
    pointer: {
      point: async () => {
        lastPoint = performance.now();
        points++;
      },
      hide: () => {},
    },
    locator: { locate: async () => ({ tip: { x: 10, y: 10 } }) },
    checker: (c, vars) => runCheck(c, { vars, path: process.env.PATH ?? "" }),
    vars: () => ({ project }),
  });
  await runner.start();
  // As the app's observer: the parent folder until the project folder is there, then the project folder itself.
  const parent = watch(root, (_e, f) => String(f) === `p${i}` && runner.recheck());
  let watcher: ProjectWatcher | null = null;
  const act = async (kind: string, doIt: () => void) => {
    await wait(300 + Math.random() * 400); // the user takes a while; land at a random point between polls
    const before = points;
    const t0 = performance.now();
    doIt();
    while (points === before) await wait(2);
    results.push({ kind, ms: lastPoint - t0 });
  };
  await act("folder made", () => mkdirSync(project));
  watcher = new ProjectWatcher(project, () => runner.recheck());
  watcher.start();
  await act("git init", () => execFileSync("git", ["init", "-q", project]));
  watcher.stop();
  parent.close();
  runner.stop();
  db.close();
}

const stats = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const q = (p: number) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
  return `n=${s.length} min ${s[0].toFixed(0)} | median ${q(0.5).toFixed(0)} | p90 ${q(0.9).toFixed(0)} | max ${s.at(-1)!.toFixed(0)} ms | over 500 ms: ${s.filter((x) => x > 500).length}`;
};
for (const kind of ["folder made", "git init"]) console.log(kind.padEnd(12), stats(results.filter((r) => r.kind === kind).map((r) => r.ms)));
console.log("all".padEnd(12), stats(results.map((r) => r.ms)));
