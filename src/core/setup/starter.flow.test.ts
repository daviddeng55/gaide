// The starter project's build milestones, played start to finish through the real runner and the real checks (no
// Electron, no AI, no Python): each file is typed one line at a time and saved, the runs leave the files real runs
// leave, then a commit. Each step must tick off only with its last line, and quickly. (src/main/starter-smoke.ts plays
// the same in the real app, with pictures.)
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { runCheck } from "../checks/run.ts";
import { GuideDb } from "../db.ts";
import { StepRunner } from "../runner.ts";
import { LOOK_PY, MODEL_PY, NET_DATA, NET_LOOP, NET_MODEL, NET_SCORE, STARTER_IDEA, STARTER_PROFILE, starterMilestones } from "./starter.ts";

/** The real Python 3 (macOS's /usr/bin/python3 is a launcher that finds it by its own name, so a link to it fails). */
const realPython3 = () => execFileSync("python3", ["-c", "import sys; print(sys.executable)"]).toString().trim();
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

test("the starter, typed line by line: each step ticks off with its last line, within half a second", async (t) => {
  const project = mkdtempSync(join(tmpdir(), "gaide-starter-flow-"));
  t.after(() => rmSync(project, { recursive: true, force: true }));
  execFileSync("git", ["init", "-q", project]);
  // The project's own Python, as the install step leaves it (any Python 3 reads the starter's code).
  mkdirSync(join(project, ".venv/bin"), { recursive: true });
  symlinkSync(realPython3(), join(project, ".venv/bin/python"));
  writeFileSync(join(project, ".gitignore"), ".venv/\n__pycache__/\n");
  const db = new GuideDb(":memory:");
  const projectId = db.createPlan({ idea: STARTER_IDEA, profile: STARTER_PROFILE, projectDir: project, milestones: starterMilestones().filter((m) => m.kind === "build") });
  const runner = new StepRunner({
    db,
    projectId,
    pointer: { point: async () => {}, hide: () => {} },
    locator: { locate: async () => ({ tip: { x: 10, y: 10 } }) },
    checker: (c, vars) => runCheck(c, { vars, path: process.env.PATH ?? "", home: project }),
    vars: () => ({ project }),
  });
  t.after(() => runner.stop());
  await runner.start();
  const current = () => runner.view().current?.title ?? "(finished)";
  /** A save: the app's watcher checks again at once (here: recheck). */
  const save = (file: string, text: string) => {
    writeFileSync(join(project, file), text);
    runner.recheck();
  };
  /** Waits until the step on screen is another one; the time it took, or null. */
  const movedFrom = async (step: string, ms = 500) => {
    const t0 = performance.now();
    while (performance.now() - t0 < ms) {
      if (current() !== step) return performance.now() - t0;
      await wait(5);
    }
    return null;
  };

  const typed: [step: string, file: string, before: string, code: string][] = [
    ["Write look.py", "look.py", "", LOOK_PY],
    ["Write model.py", "model.py", "", MODEL_PY],
    ["Get the data ready for PyTorch", "net.py", "", NET_DATA],
    ["Write your network", "net.py", `${NET_DATA}\n\n`, NET_MODEL],
    ["Write the training loop", "net.py", `${NET_DATA}\n\n${NET_MODEL}\n\n`, NET_LOOP],
    ["Score your network", "net.py", `${NET_DATA}\n\n${NET_MODEL}\n\n${NET_LOOP}\n\n`, NET_SCORE],
  ];
  const runs: Record<string, () => void> = {
    "Look at the data": () => save("digits.csv", "0,1,2,63,label\n0.0,0.0,5.0,0.0,0\n"),
    "Train your first model": () => save("metrics.json", '{"model": "logistic regression", "accuracy": 0.9638888888888889}'),
    "Train your neural network": () => save("metrics.json", '{"model": "neural network", "accuracy": 0.9611111283302307}'),
    "Save your project in Git": () => {
      execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", "add", "."], { cwd: project });
      execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", "commit", "-qm", "My first ML project"], { cwd: project });
      runner.recheck();
    },
  };
  const order = ["Write look.py", "Look at the data", "Write model.py", "Train your first model", "Get the data ready for PyTorch", "Write your network", "Write the training loop", "Score your network", "Train your neural network", "Save your project in Git"];
  for (const step of order) {
    assert.equal(current(), step);
    const t = typed.find(([s]) => s === step);
    if (t) {
      const [, file, before, code] = t;
      const lines = code.split("\n");
      for (let n = 1; n < lines.length; n++) {
        save(file, `${before}${lines.slice(0, n).join("\n")}\n`);
        await wait(15);
        assert.equal(current(), step, `${step}: ticked off after ${n} of ${lines.length} lines`);
      }
      save(file, `${before}${code}\n`);
    } else runs[step]();
    const ms = await movedFrom(step);
    assert.ok(ms !== null, `${step}: still on it half a second after it was done (${runner.view().current?.detail})`);
  }
  assert.equal(runner.view().finished, true);
});
