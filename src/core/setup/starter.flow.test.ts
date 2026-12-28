// The starter project's build milestones, played start to finish through the real runner and the real checks (no
// Electron, no AI, no Python): each file is typed one line at a time and saved, the runs leave the files real runs
// leave, then a commit. Each step must tick off only with its last line, and quickly. (src/main/dev/starter-smoke.ts plays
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
import { DIGIT_PY, LOOK_PY, MODEL_PY, NET_DATA, NET_LOOP, NET_MODEL, NET_SCORE, BUGGY_LOOP, FIXED_LOOP, MISTAKES, PLOT_PY, README_MD, STARTER_IDEA, TRAIN_SCORE, STARTER_PROFILE, starterMilestones } from "./starter.ts";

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
    ["Write digit.py", "digit.py", "", DIGIT_PY],
    ["Write model.py", "model.py", "", MODEL_PY],
    ["Experiment: score it on its training pictures", "model.py", `${MODEL_PY}\n\n`, TRAIN_SCORE],
    ["Get the data ready for PyTorch", "net.py", "", NET_DATA],
    ["Write your network", "net.py", `${NET_DATA}\n\n`, NET_MODEL],
    ["Write the training loop", "net.py", `${NET_DATA}\n\n${NET_MODEL}\n\n`, NET_LOOP],
    ["Score your network", "net.py", `${NET_DATA}\n\n${NET_MODEL}\n\n${NET_LOOP}\n\n`, NET_SCORE],
    ["Write plot.py", "plot.py", "", PLOT_PY],
  ];
  /** net.py as a whole, with one setting changed (the experiments). */
  const netPy = (lr = "0.01", rounds = "100") => `${NET_DATA}\n\n${NET_MODEL.replace("lr=0.01", `lr=${lr}`)}\n\n${NET_LOOP.replace("range(100)", `range(${rounds})`)}\n\n${NET_SCORE}\n`;
  /** A run of net.py and then plot.py: what they leave (a moment apart, so each is newer than what it read). */
  const runBoth = async () => {
    await wait(20);
    save("metrics.json", '{"model": "neural network", "accuracy": 0.08, "losses": [2.3, 120.9, 2.3]}');
    await wait(20);
    save("loss.png", "png");
  };
  const runs: Record<string, () => void> = {
    "Look at the data": () => save("digits.csv", "0,1,2,63,label\n0.0,0.0,5.0,0.0,0\n"),
    "See one digit": () => save("digit.png", "png"),
    "Train your first model": () => save("metrics.json", '{"model": "logistic regression", "accuracy": 0.9638888888888889}'),
    "Compare train and test": async () => {
      await wait(20); // the run comes after the change to model.py
      save("metrics.json", '{"model": "logistic regression", "accuracy": 0.9638888888888889}');
    },
    "Train your neural network": () => save("metrics.json", '{"model": "neural network", "accuracy": 0.9611111283302307, "losses": [2.3, 0.05]}'),
    "See the loss curve": () => save("loss.png", "png"),
    "Experiment: a much bigger learning rate": () => save("net.py", netPy("1.0")),
    "Train with the big learning rate": () => void runBoth(),
    "Experiment: fewer rounds": () => save("net.py", netPy("0.01", "10")),
    "Train for 10 rounds": () => void runBoth(),
    "Back to 100 rounds": () => {
      save("net.py", netPy());
      void runBoth();
    },
    "Find its mistakes": () => save("net.py", `${netPy().replace("from torch import nn\n", "from torch import nn\nimport matplotlib.pyplot as plt\n")}\n${MISTAKES}\n`),
    "See its mistakes": async () => {
      await wait(20);
      save("mistakes.png", "png");
    },
    "Gaide hides a bug": () => save("buggy.py", netPy().replace(/^\s*#.*\n/gm, "").replace(FIXED_LOOP, BUGGY_LOOP)),
    "Run buggy.py": () => void runBoth(),
    "Find and fix the bug": () => save("buggy.py", netPy().replace(/^\s*#.*\n/gm, "")),
    "Run the fixed copy": async () => {
      await wait(20);
      save("metrics.json", '{"model": "neural network", "accuracy": 0.961, "losses": [2.3, 0.05]}');
    },
    "Explain your project in README.md": () => {
      const own = [
        "There are 1797 pictures of handwritten digits, each 8 by 8 pixels, each with its right answer from 0 to 9.",
        "The model never saw the test pictures while training, so their score is the honest one: 96.4% against 98.7% on what it learned from.",
        "The network guesses each picture, the loss says how wrong it was, backward works out the corrections and step nudges every weight a little.",
        "A learning rate of 1.0 made the loss jump around and the score fell to 8%. With only 10 rounds the loss was still falling.",
      ];
      let i = 0;
      save("README.md", README_MD.replace(/___/g, () => own[i++]));
    },
    "Save your project in Git": () => {
      execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", "add", "."], { cwd: project });
      execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", "commit", "-qm", "My first ML project"], { cwd: project });
      runner.recheck();
    },
  };
  const order = ["Write look.py", "Look at the data", "Write digit.py", "See one digit", "Write model.py", "Train your first model", "Experiment: score it on its training pictures", "Compare train and test", "Get the data ready for PyTorch", "Write your network", "Write the training loop", "Score your network", "Train your neural network", "Write plot.py", "See the loss curve", "Experiment: a much bigger learning rate", "Train with the big learning rate", "Experiment: fewer rounds", "Train for 10 rounds", "Back to 100 rounds", "Find its mistakes", "See its mistakes", "Gaide hides a bug", "Run buggy.py", "Find and fix the bug", "Run the fixed copy", "Explain your project in README.md", "Save your project in Git"];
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
