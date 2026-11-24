import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fillText, StepSchema, type Check, type Step } from "../../shared/plan.ts";
import { runCheck, type CheckContext } from "../checks/run.ts";
import { doable, skillOf } from "../coach.ts";
import { checkProblem } from "../planner.ts";
import { judge, predictionFor } from "../predict.ts";
import { wordingProblem } from "../stepRules.ts";
import { isTargetName } from "../targets.ts";
import { DIGIT_PY, LOOK_PY, LOOK_PY_BLANKS, ML_TOOLS, ML_TOOLS_LINE, MODEL_PY, MODEL_PY_BLANKS, NET_DATA, NET_DATA_BLANKS, NET_LOOP, NET_MODEL, NET_MODEL_BLANKS, NET_SCORE, MISTAKES, PLANT_BUG_PY, PLOT_PY, README_MD, nextAhead, starterMilestones, starterSetup, TRAIN_SCORE, BUGGY_LOOP, FIXED_LOOP } from "./starter.ts";

/** The real Python 3 (macOS's /usr/bin/python3 is a launcher that finds it by its own name, so a link to it fails). */
const realPython3 = () => execFileSync("python3", ["-c", "import sys; print(sys.executable)"]).toString().trim();
const vars = { project: "/Users/a/Projects/digits-starter", home: "/Users/a" };
const all = () => starterMilestones().flatMap((m) => m.steps.map((s) => ({ ...s, milestone: m.title })));
const step = (title: string) => all().find((s) => s.title === title)!;

test("the starter: setup, then 4 milestones the learner types; every step valid, worded, checked and pointed", () => {
  const ms = starterMilestones();
  assert.deepEqual(
    ms.map((m) => m.title),
    ["Get your Mac ready", "Look at the data", "Train your first model", "Train a neural network", "Find the bug", "Explain it, then save it"],
  );
  assert.equal(ms[0].kind, "setup");
  assert.ok(ms.slice(1).every((m) => m.kind === "build"));
  // No coding AI and no GitHub account in the starter.
  assert.ok(!all().some((s) => /Claude Code|Codex|GitHub account/.test(s.title)));
  for (const s of all()) {
    StepSchema.parse({ ...s, id: "x", status: "todo" });
    assert.ok(s.target && "name" in s.target && isTargetName(s.target.name), s.title);
    assert.ok(fillText(s.bubble, vars).length <= 140, `${s.title} (${fillText(s.bubble, vars).length})`);
    assert.equal(checkProblem(s.check), null, s.title);
    assert.equal(wordingProblem(s), null, s.title);
    assert.ok(s.expect && s.whyItMatters, s.title);
  }
  // Every step the learner does says what to type.
  for (const s of all().filter((x) => x.milestone !== "Get your Mac ready")) assert.ok(s.copyText, s.title);
});

test("setup is one approval: Gaide runs one fixed line that installs Python, Jupyter, pandas, scikit-learn and PyTorch", () => {
  const d = doable(ML_TOOLS, vars, true)!;
  assert.ok(d, "Gaide can do it");
  assert.deepEqual(d.runs, [{ argv: ["/bin/zsh", "-lc", ML_TOOLS_LINE], cwd: "project" }]);
  for (const pkg of ["jupyter", "pandas", "scikit-learn", "torch"]) assert.match(ML_TOOLS_LINE, new RegExp(`\\b${pkg}\\b`));
  assert.match(ML_TOOLS_LINE, /--python 3\.12/);
  assert.doesNotMatch(ML_TOOLS_LINE, /\bsudo\b|\|\s*(ba|z)?sh\b/, "no password, and no script piped into a shell");
  // Not for a step the AI wrote, and not with a changed line.
  assert.equal(doable(ML_TOOLS, vars, false), null);
  assert.equal(doable({ ...ML_TOOLS, copyText: `${ML_TOOLS.copyText} && rm -rf ~` }, vars, true), null);
  // Python in .venv must be new enough, and the list the line writes after the install must have each package.
  const c = ML_TOOLS.check as Extract<Check, { kind: "all" }>;
  assert.deepEqual(
    c.checks.map((x) => (x.kind === "command" ? x.argv.slice(1).join(" ") : x.kind === "file" ? x.contains : "")),
    ["--version", "^torch==", "^scikit[-_]learn==", "^pandas==", "^jupyter=="],
  );
});

test("the install line keeps .venv out of Git: .gitignore gets it if missing, once, also in a .gitignore that's there", () => {
  const last = ML_TOOLS_LINE.split(" && ").at(-1)!;
  assert.match(last, /gitignore/);
  for (const [before, want] of [
    [null, "\n.venv/\n__pycache__/\n"],
    ["node_modules", "node_modules\n.venv/\n__pycache__/\n"],
    [".venv/\n", ".venv/\n"],
  ] as const) {
    const d = mkdtempSync(join(tmpdir(), "gaide-ignore-"));
    if (before !== null) writeFileSync(join(d, ".gitignore"), before);
    execFileSync("/bin/zsh", ["-c", last], { cwd: d });
    execFileSync("/bin/zsh", ["-c", last], { cwd: d }); // run again: nothing doubles
    assert.equal(readFileSync(join(d, ".gitignore"), "utf8"), want, String(before));
    rmSync(d, { recursive: true, force: true });
  }
});

test("the commit step: before the first commit, its hint names the usual reason (Git doesn't know the learner's name yet)", async (t) => {
  const d = mkdtempSync(join(tmpdir(), "gaide-commit-"));
  t.after(() => rmSync(d, { recursive: true, force: true }));
  execFileSync("git", ["init", "-q", d]);
  const r = await runCheck(step("Save your project in Git").check, { vars: { project: d }, path: process.env.PATH ?? "", home: d });
  assert.ok(!r.ok && r.hinted);
  assert.match(r.detail, /^No commit yet\. If Git said "Please tell me who you are", type git config --global user\.name "Your Name" and git config --global user\.email/);
});

test("once every line is there, Python must be able to read the file: a bracket left open or a stray indent is said now", async (t) => {
  const d = mkdtempSync(join(tmpdir(), "gaide-compile-"));
  t.after(() => rmSync(d, { recursive: true, force: true }));
  mkdirSync(join(d, ".venv/bin"), { recursive: true });
  symlinkSync(realPython3(), join(d, ".venv/bin/python")); // the starter's code is plain Python: any Python 3 reads it
  const c: CheckContext = { vars: { project: d }, path: process.env.PATH ?? "", home: d };
  const look = step("Write look.py").check;
  writeFileSync(join(d, "look.py"), LOOK_PY + "\n");
  assert.ok((await runCheck(look, c)).ok);
  writeFileSync(join(d, "look.py"), LOOK_PY.replace("sort_index())", "sort_index()") + "\n");
  const open = await runCheck(look, c);
  assert.ok(!open.ok && open.hinted);
  assert.match(open.detail, /^Python can't read look\.py yet: look for a \( \[ \{ or quote that isn't closed/);
  // Without .venv (the install was skipped), there's no Python to ask: the lines alone decide.
  rmSync(join(d, ".venv"), { recursive: true });
  assert.ok((await runCheck(look, c)).ok);
});

test("the ML tools check: done when .venv's Python runs and requirements.txt lists every package (no pip needed)", async (t) => {
  const d = mkdtempSync(join(tmpdir(), "gaide-tools-"));
  t.after(() => rmSync(d, { recursive: true, force: true }));
  const c: CheckContext = { vars: { project: d }, path: process.env.PATH ?? "", home: d };
  // A stand-in for .venv's Python: it only answers --version.
  mkdirSync(join(d, ".venv/bin"), { recursive: true });
  writeFileSync(join(d, ".venv/bin/python"), "#!/bin/sh\necho Python 3.12.7\n", { mode: 0o755 });
  const r0 = await runCheck(ML_TOOLS.check, c);
  assert.ok(!r0.ok && /PyTorch isn't in \.venv yet/.test(r0.detail), r0.detail);
  const list = ["jupyter==1.1.1", "pandas==2.2.3", "scikit-learn==1.5.2", "torch==2.5.1"];
  writeFileSync(join(d, "requirements.txt"), list.filter((l) => !l.startsWith("pandas")).join("\n") + "\n");
  assert.match((await runCheck(ML_TOOLS.check, c)).detail, /pandas isn't in \.venv yet/);
  writeFileSync(join(d, "requirements.txt"), list.join("\n") + "\n");
  const t0 = performance.now();
  assert.ok((await runCheck(ML_TOOLS.check, c)).ok);
  assert.ok(performance.now() - t0 < 200, "no pip: about as fast as Python's --version");
});

const dir = mkdtempSync(join(tmpdir(), "gaide-starter-"));
/** net.py with matplotlib imported at the top, ready for its mistakes. */
const WITH_PLT = `${NET_DATA.replace("from torch import nn\n", "from torch import nn\nimport matplotlib.pyplot as plt\n")}\n\n${NET_MODEL}\n\n${NET_LOOP}\n\n${NET_SCORE}\n\n`;
const ctx = (): CheckContext => ({ vars: { project: dir }, path: process.env.PATH ?? "", home: dir });
const put = (file: string, text: string) => writeFileSync(join(dir, file), text);

test("each code check passes on the exact lines, and before them says the first line that's missing", async (t) => {
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const cases: [title: string, file: string, before: string, after: string, firstHint: RegExp][] = [
    ["Write look.py", "look.py", "", LOOK_PY, /import pandas as pd/],
    ["Write model.py", "model.py", "", MODEL_PY, /import json/],
    ["Write digit.py", "digit.py", "", DIGIT_PY, /import matplotlib\.pyplot as plt/],
    ["Find its mistakes", "net.py", WITH_PLT, `${WITH_PLT}${MISTAKES}`, /guesses = model\(X_test\)/],
    ["Experiment: score it on its training pictures", "model.py", `${MODEL_PY}\n\n`, `${MODEL_PY}\n\n${TRAIN_SCORE}`, /train_accuracy = model\.score/],
    ["Get the data ready for PyTorch", "net.py", "", NET_DATA, /import json/],
    ["Write your network", "net.py", NET_DATA, `${NET_DATA}\n\n${NET_MODEL}`, /nn\.Sequential/],
    ["Write the training loop", "net.py", `${NET_DATA}\n\n${NET_MODEL}`, `${NET_DATA}\n\n${NET_MODEL}\n\n${NET_LOOP}`, /losses = \[\]/],
    ["Score your network", "net.py", `${NET_DATA}\n\n${NET_MODEL}\n\n${NET_LOOP}`, `${NET_DATA}\n\n${NET_MODEL}\n\n${NET_LOOP}\n\n${NET_SCORE}`, /accuracy = /],
  ];
  for (const [title, file, before, after, firstHint] of cases) {
    const s = step(title);
    assert.ok(s, title);
    put(file, before);
    const no = await runCheck(s.check, ctx());
    assert.ok(!no.ok && no.hinted, title);
    assert.match(no.detail, firstHint, title);
    put(file, after);
    assert.ok((await runCheck(s.check, ctx())).ok, title);
    // Typed one line at a time and saved: it ticks off only with the last line (not while the learner still types).
    const added = after.slice(before.length).split("\n");
    for (let n = 1; n < added.length; n++) {
      if (added.slice(n).every((l) => !l.trim())) break; // only empty lines left
      put(file, before + added.slice(0, n).join("\n") + "\n");
      assert.ok(!(await runCheck(s.check, ctx())).ok, `${title}: passed after ${n} of ${added.length} lines`);
    }
    // Any one line left out is noticed (each one is needed: without it Python stops, or the score isn't printed or saved).
    // (Not the loop's comments: they help the learner place each line; their own words are fine.)
    for (let n = 0; n < added.length; n++) {
      if (!added[n].trim() || added[n].trim().startsWith("#")) continue;
      put(file, before + added.filter((_, i) => i !== n).join("\n") + "\n");
      assert.ok(!(await runCheck(s.check, ctx())).ok, `${title}: passes without the line ${added[n].trim()}`);
    }
  }
  // No file in the project folder (saved somewhere else, or not made yet): said so, not "line 1 is missing".
  rmSync(join(dir, "model.py"));
  assert.match((await runCheck(step("Write model.py").check, ctx())).detail, /^model\.py isn't in your project folder yet/);
  // The first parts' blanks: the label column, the picture's number, what to score on.
  put("look.py", LOOK_PY.replace("digits.target", "digits.data"));
  assert.match((await runCheck(step("Write look.py").check, ctx())).detail, /right answer for each picture: digits\.target/);
  put("look.py", LOOK_PY_BLANKS);
  assert.match((await runCheck(step("Write look.py").check, ctx())).detail, /digits\.target/);
  for (const [n, ok] of [["0", true], ["1796", true], ["1797", false], ["5000", false], ["___", false]] as const) {
    put("digit.py", DIGIT_PY.replace("n = 0", `n = ${n}`));
    const r = await runCheck(step("Write digit.py").check, ctx());
    assert.equal(r.ok, ok, `n = ${n}`);
    if (!ok) assert.match(r.detail, /from 0 to 1796.*Python counts from 0/);
  }
  put("model.py", MODEL_PY.replace("model.score(X_test, y_test)", "model.score(X_train, y_train)"));
  assert.match((await runCheck(step("Write model.py").check, ctx())).detail, /testing a student on the exact questions they practised/);
  put("model.py", MODEL_PY_BLANKS);
  assert.match((await runCheck(step("Write model.py").check, ctx())).detail, /test_size=0\.2/);
  put("model.py", MODEL_PY);
  // A wrong answer in a blank gets a reason, not the answer: the last layer with 9 outputs; blanks left as they are;
  // layers that don't fit together.
  const net = (model: string) => put("net.py", `${NET_DATA}\n\n${model}`);
  net(NET_MODEL.replace("nn.Linear(32, 10)", "nn.Linear(32, 9)"));
  assert.match((await runCheck(step("Write your network").check, ctx())).detail, /one for each digit, 0 to 9\. How many digits/);
  net(NET_MODEL_BLANKS);
  assert.match((await runCheck(step("Write your network").check, ctx())).detail, /8 by 8 pixels: how many numbers/);
  net(NET_MODEL.replace("nn.Linear(32, 10)", "nn.Linear(16, 10)"));
  assert.match((await runCheck(step("Write your network").check, ctx())).detail, /takes in what the first one gives out/);
  net(NET_MODEL.replace(/32/g, "128"));
  assert.ok((await runCheck(step("Write your network").check, ctx())).ok, "any hidden size that fits is right");
  put("net.py", NET_DATA_BLANKS.replace("/ ___", "/ 16"));
  assert.match((await runCheck(step("Get the data ready for PyTorch").check, ctx())).detail, /test_size=0\.2/);
  // The mistakes: == finds the right ones; the import must be at the top.
  put("net.py", `${WITH_PLT}${MISTAKES.replace("guesses != y_test", "guesses == y_test")}`);
  assert.match((await runCheck(step("Find its mistakes").check, ctx())).detail, /"not equal" as !=/);
  put("net.py", `${WITH_PLT.replace("import matplotlib.pyplot as plt\n", "")}${MISTAKES}`);
  assert.match((await runCheck(step("Find its mistakes").check, ctx())).detail, /^At the top of net\.py/);
  // The loop's lines out of order: why the order matters.
  const loop = (body: string) => put("net.py", `${NET_DATA}\n\n${NET_MODEL}\n\n${body}`);
  loop(NET_LOOP.replace("    optimizer.step()", "    optimizer.stepX()").replace("    loss.backward()", "    optimizer.step()").replace("    optimizer.stepX()", "    loss.backward()"));
  assert.match((await runCheck(step("Write the training loop").check, ctx())).detail, /step comes after backward/);
  loop(NET_LOOP.replace("    optimizer.zero_grad()\n", "").replace("    loss.backward()", "    loss.backward()\n    optimizer.zero_grad()"));
  assert.match((await runCheck(step("Write the training loop").check, ctx())).detail, /zero_grad\(\) comes first/);
  put("net.py", `${NET_DATA}\n\n${NET_MODEL}\n\n${NET_LOOP}\n\n${NET_SCORE.replace("== y_test", "== y_train")}`);
  assert.match((await runCheck(step("Score your network").check, ctx())).detail, /their answers are y_test/);
  // The score lines typed inside the loop (VS Code keeps the indent after the loop's last line): said plainly.
  put("net.py", `${NET_DATA}\n\n${NET_MODEL}\n\n${NET_LOOP}\n        ${NET_SCORE.split("\n")[0]}\n`);
  assert.match((await runCheck(step("Score your network").check, ctx())).detail, /^The line accuracy = .* should start at the left edge/);
  // The training step not indented under `for`.
  put("net.py", `${NET_DATA}\n\n${NET_MODEL}\n\n${NET_LOOP.replace("    optimizer.zero_grad()", "optimizer.zero_grad()")}`);
  assert.match((await runCheck(step("Write the training loop").check, ctx())).detail, /zero_grad\(\) isn't there yet, indented/);

  // The runs: each is done when the file the code writes last is there (from the real runs).
  assert.ok(!(await runCheck(step("Look at the data").check, ctx())).ok);
  put("digits.csv", "0,1,2,63,label\n0.0,0.0,5.0,0.0,0\n");
  assert.ok((await runCheck(step("Look at the data").check, ctx())).ok);
  put("metrics.json", '{"model": "logistic regression", "accuracy": 0.9638888888888889}');
  assert.ok((await runCheck(step("Train your first model").check, ctx())).ok);
  assert.ok(!(await runCheck(step("Train your neural network").check, ctx())).ok, "the first model's score isn't the network's");
  put("metrics.json", '{"model": "neural network", "accuracy": 0.9611111283302307, "losses": [2.3, 0.05]}');
  assert.ok((await runCheck(step("Train your neural network").check, ctx())).ok);
  // The experiments: a run counts only after the change it tests (metrics.json newer than net.py, loss.png newer still).
  put("plot.py", PLOT_PY);
  assert.ok((await runCheck(step("Write plot.py").check, ctx())).ok);
  put("loss.png", "png");
  assert.ok((await runCheck(step("See the loss curve").check, ctx())).ok);
  const later = (file: string, s: number) => utimesSync(join(dir, file), s, s);
  put("net.py", `${NET_DATA}\n\n${NET_MODEL.replace("lr=0.01", "lr=1.0")}\n\n${NET_LOOP}\n\n${NET_SCORE}`);
  assert.ok((await runCheck(step("Experiment: a much bigger learning rate").check, ctx())).ok);
  later("metrics.json", 1000);
  later("loss.png", 1000);
  assert.ok(!(await runCheck(step("Train with the big learning rate").check, ctx())).ok, "ran before the change");
  later("metrics.json", Date.now() / 1000 + 5);
  assert.match((await runCheck(step("Train with the big learning rate").check, ctx())).detail, /run plot\.py too/);
  later("loss.png", Date.now() / 1000 + 6);
  assert.ok((await runCheck(step("Train with the big learning rate").check, ctx())).ok);
  put("net.py", `${NET_DATA}\n\n${NET_MODEL}\n\n${NET_LOOP.replace("range(100)", "range(10)")}\n\n${NET_SCORE}`);
  assert.ok((await runCheck(step("Experiment: fewer rounds").check, ctx())).ok);
  assert.match((await runCheck(step("Back to 100 rounds").check, ctx())).detail, /range\(10\) back to range\(100\)/);
});

test("find the bug: Gaide's script hides it (no comments, zero_grad between backward and step); the fix is checked by the order", async () => {
  const d = mkdtempSync(join(tmpdir(), "gaide-bug-"));
  try {
    const hide = step("Gaide hides a bug");
    const plan = doable(hide, { project: d }, false)!;
    assert.ok(plan, "Gaide can do it, in any plan: it only writes buggy.py from net.py");
    assert.deepEqual(plan.runs, [{ argv: [`${d}/.venv/bin/python`, "-c", PLANT_BUG_PY], cwd: "project" }]);
    assert.doesNotMatch(plan.command, /zero_grad|order|step\(\)/, "the card doesn't say what the bug is");
    assert.equal(skillOf(hide), null);
    const net = `${NET_DATA}\n\n${NET_MODEL}\n\n${NET_LOOP}\n\n${NET_SCORE}\n`;
    writeFileSync(join(d, "net.py"), net);
    execFileSync(realPython3(), ["-c", PLANT_BUG_PY], { cwd: d });
    const buggy = readFileSync(join(d, "buggy.py"), "utf8");
    assert.ok(buggy.includes(BUGGY_LOOP), "the loop as the card shows it");
    assert.doesNotMatch(buggy, /^\s*#/m, "no comments to give it away");
    const c: CheckContext = { vars: { project: d }, path: "", home: d };
    const fix = step("Find and fix the bug").check;
    assert.match((await runCheck(fix, c)).detail, /step\(\) applies what backward\(\) worked out\. Look at what runs between those two lines/);
    writeFileSync(join(d, "buggy.py"), buggy.replace("    optimizer.zero_grad()\n", ""));
    assert.match((await runCheck(fix, c)).detail, /move it, don't delete it/);
    writeFileSync(join(d, "buggy.py"), buggy.replace(BUGGY_LOOP, FIXED_LOOP));
    assert.ok((await runCheck(fix, c)).ok);
    // A net.py without its zero_grad line: the script says so, and writes nothing.
    rmSync(join(d, "buggy.py"));
    writeFileSync(join(d, "net.py"), net.replace("    optimizer.zero_grad()\n", ""));
    assert.throws(() => execFileSync(realPython3(), ["-c", PLANT_BUG_PY], { cwd: d, stdio: "pipe" }), /zero_grad\(\) line, once/);
    // The runs: after the fix, only a score of 90% or more counts.
    const fixed = step("Run the fixed copy").check;
    writeFileSync(join(d, "metrics.json"), '{"model": "neural network", "accuracy": 0.0527, "losses": [2.32]}');
    writeFileSync(join(d, "buggy.py"), "x");
    utimesSync(join(d, "buggy.py"), 1000, 1000);
    assert.match((await runCheck(fixed, c)).detail, /Still not learning/);
    writeFileSync(join(d, "metrics.json"), '{"model": "neural network", "accuracy": 0.961, "losses": [2.32, 0.05]}');
    assert.ok((await runCheck(fixed, c)).ok);
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

/** A README as a beginner might write it after the starter: plain words, no jargon needed. */
export const GOOD_README = `# Reading handwritten digits

## The data
There are 1797 pictures of handwritten digits from 0 to 9. Each one is only 8 by 8 pixels, and each comes with its right answer.

## Why I kept test pictures aside
I kept 20% of the pictures aside so the model never saw them while training. On its training pictures it got 98.7%, on the new ones 96.4%, so the test score is the honest one.

## What my network learned, and how
My network makes a guess for every picture and the loss measures how wrong it is. Then backward works out how to change each weight and the optimizer nudges them, 100 times.

## What my experiments showed
With a learning rate of 1.0 the loss jumped around and the score fell to 8%, because each step was too big. With only 10 rounds it got 82%, the loss was still falling.
`;

test("the README: the learner's own words pass; a part left blank, short or missing its idea gets a question", async () => {
  const d = mkdtempSync(join(tmpdir(), "gaide-readme-"));
  const c: CheckContext = { vars: { project: d }, path: "", home: d };
  const check = step("Explain your project in README.md").check;
  const say = async (text: string) => {
    writeFileSync(join(d, "README.md"), text);
    return runCheck(check, c);
  };
  try {
    assert.match((await runCheck(check, c)).detail, /README\.md isn't in your project folder yet/);
    assert.match((await say(README_MD)).detail, /Under "The data", write a few sentences of your own, in place of the ___/);
    assert.ok((await say(GOOD_README)).ok, (await say(GOOD_README)).detail);
    assert.ok((await say(GOOD_README.toUpperCase().replace(/^#+ .*$/gm, (h) => h))).ok, "any case");
    const without = (from: string, to: string) => say(GOOD_README.replace(from, to));
    assert.match((await say(GOOD_README.replace("1797 pictures", "many pictures").replace("8 by 8 pixels", "small"))).detail, /how many pictures, and how many pixels each/);
    assert.match((await without("I kept 20% of the pictures aside so the model never saw them while training. On its training pictures it got 98.7%, on the new ones 96.4%, so the test score is the honest one.", "I kept 20% of the pictures aside for later. Then I scored it on them and it got 96.4%, which is a good score.")).detail, /Which score tells you how it does on handwriting it never saw/);
    assert.match((await without("the loss measures how wrong it is", "then it checks itself")).detail, /how does the network know how wrong/);
    assert.match((await without("jumped around and the score fell to 8%, because each step was too big", "did something")).detail, /why 1\.0 failed/);
    assert.match((await without("With only 10 rounds it got 82%, the loss was still falling.", "That was fun to do and I learned a lot about this.")).detail, /only 10 rounds/);
    assert.match((await say(GOOD_README.replace("## The data", "## Data"))).detail, /no "## The data" heading/);
    // Other words for the same ideas pass too.
    const other = GOOD_README.replace("1797 pictures", "about 1800 pictures")
      .replace("8 by 8 pixels", "tiny")
      .replace("so the model never saw them while training", "to check it on fair data")
      .replace("jumped around and the score fell to 8%, because each step was too big", "was too high and it didn't learn");
    assert.ok((await say(other)).ok, (await say(other)).detail);
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test("right code in another style passes: single quotes, no spaces, tabs, Windows line ends, a layer list over several lines", async () => {
  const d = mkdtempSync(join(tmpdir(), "gaide-style-"));
  const c: CheckContext = { vars: { project: d }, path: "", home: d };
  const style = (s: string) => s.replace(/"/g, "'").replace(/ = /g, "=").replace(/, /g, ",").replace(/ {4}/g, "\t");
  const net = `${NET_DATA}\n\n${NET_MODEL}\n\n${NET_LOOP}`;
  const cases: [title: string, file: string, text: string][] = [
    ["Write look.py", "look.py", style(LOOK_PY)],
    ["Write look.py", "look.py", LOOK_PY.replace(/\n/g, "\r\n")],
    ["Write look.py", "look.py", LOOK_PY.replace("import pandas as pd", "import pandas as pd  # tables")],
    ["Get the data ready for PyTorch", "net.py", NET_DATA.replace("import torch\n", "import torch # neural networks\n")],
    ["Write model.py", "model.py", style(MODEL_PY)],
    ["Get the data ready for PyTorch", "net.py", style(NET_DATA)],
    ["Write your network", "net.py", `${NET_DATA}\n\n${NET_MODEL.replace("nn.Sequential(nn.Linear(64, 32), nn.ReLU(), nn.Linear(32, 10))", "nn.Sequential(\n    nn.Linear(64, 32),\n    nn.ReLU(),\n    nn.Linear(32, 10),\n)")}`],
    ["Write the training loop", "net.py", style(net).replace("epoch % 20 == 0", "epoch%20==0")],
    ["Write the training loop", "net.py", net.replace('f"epoch', 'f"Epoch')],
    ["Score your network", "net.py", style(`${net}\n\n${NET_SCORE}`)],
  ];
  try {
    for (const [title, file, text] of cases) {
      writeFileSync(join(d, file), text);
      const r = await runCheck(step(title).check, c);
      assert.ok(r.ok, `${title}: ${r.detail}`);
    }
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test("each kind of starter step is a skill the learner types, so the help fades with practice", () => {
  const skill = (title: string) => skillOf(step(title));
  assert.equal(skill("Write look.py")?.id, "pandas-look");
  assert.equal(skill("Write model.py")?.id, "sklearn-model");
  assert.equal(skill("Get the data ready for PyTorch")?.id, "torch-data");
  assert.equal(skill("Write your network")?.id, "pytorch-model", "the same skill as the MNIST project's model");
  assert.equal(skill("Write the training loop")?.id, "training-loop");
  assert.equal(skill("Score your network")?.id, "score-model");
  for (const t of ["Look at the data", "Train your first model", "Train your neural network"]) assert.deepEqual(skill(t), { id: "run-python", label: "Run a Python file", kind: "command", typeFirst: true }, t);
  assert.equal(skill("Save your project in Git")?.id, "git-commit");
  for (const t of ["Write look.py", "Write the training loop"]) assert.ok(skill(t)?.typeFirst, t);
});

test("the starter's guesses are judged by the real scores (0.964 for the first model, 0.961 for the network)", () => {
  const p = (t: string) => predictionFor("ml", t)!;
  assert.match(judge(p("Look at the data"), 0, {}).text, /^You were right\. .*About 180 of each digit, 1,797 in all/);
  assert.match(judge(p("Train your first model"), 1, { after: 0.9639 }).text, /^Not this time\. You guessed "About 50%"\. It got 96\.4%\./);
  const net = judge(p("Train your neural network"), 0, { before: 0.9639, after: 0.9611 });
  assert.equal(net.right, false);
  assert.match(net.text, /from 96\.4% to 96\.1%\. Less than half a point .* one or two pictures\./);
  assert.equal(judge(p("Write the training loop"), 1, {}).right, true);
  assert.equal(predictionFor("web", "Look at the data"), null);
});

test("while Apple's tools install, Gaide may do VS Code and then Python's tools ahead: later setup steps still to do, each tried once", () => {
  let n = 0;
  const setup = { ...starterSetup(), id: "m0", steps: starterSetup().steps.map((s): Step => ({ ...s, id: `s${n++}`, status: "todo" })) };
  const plan = { milestones: [setup] };
  const byTitle = (t: string) => setup.steps.find((s) => s.title === t)!;
  const tools = byTitle("Install Apple's command line tools");
  assert.equal(nextAhead(plan, tools.id, new Set())?.title, "Install VS Code");
  assert.equal(nextAhead(plan, tools.id, new Set([byTitle("Install VS Code").id]))?.title, "Install Python and the ML tools");
  // Done already, or tried: not again. Only steps after the one on screen, and only in setup.
  byTitle("Install VS Code").status = "done";
  assert.equal(nextAhead(plan, tools.id, new Set([byTitle("Install Python and the ML tools").id])), null);
  assert.equal(nextAhead(plan, byTitle("Install Python and the ML tools").id, new Set()), null);
  assert.equal(nextAhead(plan, "not-a-step", new Set()), null);
});
