import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync, existsSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { diagnose, DOCTOR_OK_WAIT_MS, DOCTOR_WAIT_MS, explainRun, fileRun, lossStory, readMetrics, readTraceback, RunDoctor, tryRun } from "./runs.ts";

// Real outputs of the starter's net.py on this Mac (torch 2.8; the losses of each run every 10 rounds are enough here).
const SMOOTH = [2.325, 1.6, 0.643, 0.4, 0.186, 0.14, 0.104, 0.09, 0.072, 0.06, 0.054];
const TOO_BIG = [2.325, 120.956, 30, 9, 14, 3.1, 2.6, 2.9, 2.4, 2.31, 2.302];
const TOO_SHORT = [2.325, 2.25, 2.17, 2.08, 2.0, 1.93, 1.86, 1.79, 1.72, 1.66];

test("metrics.json is read with care: numbers only, nothing else", () => {
  assert.deepEqual(readMetrics('{"model": "neural network", "accuracy": 0.961, "losses": [2.3, 0.05]}'), { model: "neural network", accuracy: 0.961, losses: [2.3, 0.05] });
  assert.deepEqual(readMetrics('{"accuracy": 7, "losses": ["a"]}'), {});
  assert.equal(readMetrics("not json"), null);
  assert.equal(readMetrics(null), null);
});

test("the loss is told as it moved: smoothly down, jumping around, or still falling", () => {
  assert.match(lossStory(SMOOTH)!, /^The loss fell from 2\.33 to 0\.05 in 11 rounds/);
  assert.match(lossStory(TOO_BIG)!, /jumped around: .*as high as 121.*too big/);
  assert.match(lossStory(TOO_SHORT)!, /from 2\.33 to 1\.66 and was still falling.*more rounds/);
  assert.equal(lossStory([1]), null);
  assert.match(lossStory(Array(100).fill(2.3246))!, /^The loss stayed at 2\.32 for all 100 rounds: the weights never changed\. Python found nothing wrong/);
});

test("a good run is said in the learner's own numbers, against the run before", () => {
  const first = { model: "logistic regression", accuracy: 0.964 };
  const net = { model: "neural network", accuracy: 0.961, losses: SMOOTH };
  const text = explainRun(net, first)!;
  assert.match(text, /^Test accuracy 96\.1%: about 346 of the 360 test pictures read right\. About the same as your logistic regression \(96\.4%\)\. The loss fell/);
  const bad = explainRun({ model: "neural network", accuracy: 0.081, losses: TOO_BIG }, net)!;
  assert.match(bad, /8\.1%.*random guessing.*Down from 96\.1% for the run before\. The loss jumped around/);
  assert.equal(explainRun({ model: "x" }, null), null);
});

// Python 3.9's output for the usual slips (3.12 adds "Did you mean" and ^~~ marks: tested below).
const shapes = `Traceback (most recent call last):
  File "/x/net.py", line 19, in <module>
    loss = loss_fn(model(X_train), y_train)
  File "/x/venv/lib/python3.9/site-packages/torch/nn/modules/linear.py", line 125, in forward
    return F.linear(input, self.weight, self.bias)
RuntimeError: mat1 and mat2 shapes cannot be multiplied (1437x64 and 32x32)`;
const target = `Traceback (most recent call last):
  File "/x/net.py", line 19, in <module>
    loss = loss_fn(model(X_train), y_train)
  File "/x/torch/nn/functional.py", line 3462, in cross_entropy
    return torch._C._nn.cross_entropy_loss(
IndexError: Target 9 is out of bounds.`;
const name312 = `Traceback (most recent call last):
  File "/Users/me/digits/net.py", line 19, in <module>
    loss = loss_fn(model(X_train), y_trian)
                                   ^^^^^^^
NameError: name 'y_trian' is not defined. Did you mean: 'y_train'?`;
const attr = `Traceback (most recent call last):
  File "/x/net.py", line 14, in <module>
    model = nn.Sequential(nn.linear(64, 32), nn.ReLU(), nn.Linear(32, 10))
AttributeError: module 'torch.nn' has no attribute 'linear'`;

test("Python's error is read at the learner's own line, not deep in PyTorch", () => {
  assert.deepEqual(readTraceback(shapes, "net.py"), { line: 19, code: "loss = loss_fn(model(X_train), y_train)", kind: "RuntimeError", message: "mat1 and mat2 shapes cannot be multiplied (1437x64 and 32x32)" });
  assert.deepEqual(readTraceback(name312, "net.py")?.code, "loss = loss_fn(model(X_train), y_trian)", "the ^^^ line isn't the code");
  assert.equal(readTraceback("all good\nTest accuracy: 0.961", "net.py"), null);
});

test("each usual slip gets what it means and what to look at", () => {
  const say = (out: string) => diagnose({ code: 1, output: out }, "net.py")!.text;
  assert.match(say(shapes), /^Gaide ran net\.py to see: Line 19 of net\.py .* feeds 64 numbers into a layer that takes 32\. .*64 pixels/);
  assert.match(say(target), /fewer scores than there are answers.*10 scores/);
  assert.match(say(name312), /uses `y_trian`, but Python doesn't know that name\. Python thinks you meant `y_train`\./);
  assert.match(say(attr), /Line 14 .* asks for `linear`.*`nn\.Linear`, not `nn\.linear`/);
  assert.match(say("Traceback (most recent call last):\n  File \"/x/net.py\", line 1, in <module>\n    import torch\nModuleNotFoundError: No module named 'torch'"), /\.venv\/bin\/python/);
  assert.match(say("Traceback (most recent call last):\n  File \"/x/plot.py\", line 4, in <module>\n    losses = json.load(f)[\"losses\"]\nKeyError: 'losses'"), /run net\.py again/);
  assert.equal(diagnose({ code: 1, output: "Killed" }, "net.py"), null, "nothing to read: say nothing");
  assert.equal(diagnose({ code: 0, output: "" }, "net.py")!.ok, true);
});

test("the files a run step runs, in order", () => {
  assert.deepEqual(fileRun(".venv/bin/python net.py"), ["net.py"]);
  assert.deepEqual(fileRun(".venv/bin/python net.py && .venv/bin/python plot.py"), ["net.py", "plot.py"]);
  assert.deepEqual(fileRun("git add ."), []);
});

test("Gaide's own try runs in a copy: the project folder doesn't change", async () => {
  const p = mkdtempSync(join(tmpdir(), "gaide-runs-"));
  mkdirSync(join(p, ".venv", "bin"), { recursive: true });
  // A stand-in for the project's Python: node runs the file (it's JavaScript here), in the copy's folder.
  symlinkSync(process.execPath, join(p, ".venv", "bin", "python"));
  writeFileSync(join(p, "net.js"), "require('fs').writeFileSync('metrics.json', '{}'); console.log('ok')");
  const r = await tryRun({ projectDir: p, file: "net.js" });
  assert.equal(r.code, 0);
  assert.match(r.output, /ok/);
  assert.ok(!existsSync(join(p, "metrics.json")), "written in the copy, not in the project");
  writeFileSync(join(p, "bad.js"), "process.exit(3)");
  assert.equal((await tryRun({ projectDir: p, file: "bad.js" })).code, 3);
});

test("the doctor: a failing try is said after a wait, or at once while the learner fixes it; a working one much later", async () => {
  let t = 0;
  let stamp = "a";
  let out: { code: number; output: string } = { code: 1, output: attr };
  let changes = 0;
  const tries: string[] = [];
  const d = new RunDoctor({
    tryRun: async (f) => (tries.push(f), out),
    stamp: () => stamp,
    changed: () => void changes++,
    now: () => t,
  });
  assert.equal(d.hintFor("s", ["net.py"]), undefined);
  await new Promise((r) => setImmediate(r));
  assert.equal(changes, 1, "asks for the card again once the try is done");
  assert.equal(d.hintFor("s", ["net.py"]), undefined, "too soon: the learner reads Python's words first");
  t = DOCTOR_WAIT_MS;
  assert.match(d.hintFor("s", ["net.py"])!, /asks for `linear`/);
  assert.equal(tries.length, 1, "files unchanged: not tried again");
  // They fix it (the file changes), and it works: said only much later.
  stamp = "b";
  out = { code: 0, output: "Test accuracy: 0.961" };
  d.hintFor("s", ["net.py", "plot.py"]);
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(tries, ["net.py", "net.py", "plot.py"]);
  assert.equal(d.hintFor("s", ["net.py", "plot.py"]), undefined);
  t = DOCTOR_OK_WAIT_MS;
  assert.match(d.hintFor("s", ["net.py", "plot.py"])!, /your net\.py and plot\.py, and they work/);
  // A new step starts fresh; a fix while on it is said at once.
  stamp = "c";
  out = { code: 1, output: attr };
  d.hintFor("s2", ["net.py"]);
  await new Promise((r) => setImmediate(r));
  assert.equal(d.hintFor("s2", ["net.py"]), undefined);
  stamp = "d";
  d.hintFor("s2", ["net.py"]);
  await new Promise((r) => setImmediate(r));
  assert.match(d.hintFor("s2", ["net.py"])!, /asks for `linear`/, "they changed the file on this step: said at once");
  d.reset();
});

test("in an AI-made project, Python's errors are explained in general words (no digits, no 64 pixels)", () => {
  const out = `Traceback (most recent call last):
  File "/x/data_builder.py", line 10, in <module>
    df = pd.Dataframe({
AttributeError: module 'pandas' has no attribute 'Dataframe'. Did you mean: 'DataFrame'?`;
  const general = diagnose({ code: 1, output: out }, "data_builder.py", true)!.text;
  assert.match(general, /Line 10 of data_builder\.py .*`pd\.DataFrame`, not `pd\.Dataframe`.*Python thinks you meant `DataFrame`/);
  const shapes = `Traceback (most recent call last):
  File "/x/net.py", line 5, in <module>
RuntimeError: mat1 and mat2 shapes cannot be multiplied (8x13 and 64x32)`;
  assert.doesNotMatch(diagnose({ code: 1, output: shapes }, "net.py", true)!.text, /64 pixels/);
  assert.match(diagnose({ code: 1, output: shapes }, "net.py")!.text, /64 pixels/, "the starter keeps its own words");
});

test("the file works when Gaide runs it: the usual slips in running it are said (inside Python, plain python)", () => {
  const ok = diagnose({ code: 0, output: "Random Forest Accuracy: 0.9" }, "train_rf.py")!;
  assert.ok(ok.ok);
  assert.match(ok.text, /your code is fine/);
  assert.match(ok.text, /`>>>`.*`exit\(\)`/);
});
