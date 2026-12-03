import assert from "node:assert/strict";
import { test } from "node:test";
import { checklist, choiceFor, decideLevel, needsOf, passes, withGaps, withSettings } from "./decide.ts";
import { toTutorMilestones, type TutorStep } from "./tutorPlan.ts";
import { settingWords } from "./observe/liveValues.ts";

const CODE = [
  "import torch",
  "from sklearn.model_selection import train_test_split",
  "X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2)",
  "model = Net()",
  "optimizer = torch.optim.Adam(model.parameters(), lr=0.001)",
  "for epoch in range(10):",
  "    loss = step()",
].join("\n");
const write: TutorStep = { type: "write", title: "Write the training", file: "train.py", code: CODE, explain: "It trains the network.", why: "So it learns.", expect: "Saved." };
const run: TutorStep = { type: "run", title: "Run it", file: "train.py", makes: "loss.png", why: "See.", expect: "A picture." };
const [ask] = toTutorMilestones([{ title: "Train", kind: "build", steps: [write, run] } as never], new Map(), "claude")[0]!.steps;

test("Gaide's request has the settings from the code, and Decide reads what a request must have from it", () => {
  assert.match(ask!.copyText!, /^Settings: lr = 0\.001, epochs = 10, test_size = 0\.2\.$/m);
  const n = needsOf(ask as never)!;
  assert.equal(n.file, "train.py");
  assert.deepEqual(n.makes, ["loss.png"]);
  assert.equal(n.metrics, true);
  assert.equal(n.split, true);
  assert.deepEqual(n.settings.map((s) => s.name), ["lr", "epochs", "test_size"]);
  assert.ok(passes(n, ask!.copyText!), "Gaide's own request passes its checklist");
});

test("the checklist: each thing a later step needs; a gap left fails", () => {
  const n = needsOf(ask as never)!;
  const mine = "Write train.py: a small network, keep 20% as test data (X_train, X_test, y_train, y_test), then model and optimizer; save loss.png";
  const items = checklist(n, mine);
  assert.deepEqual(items.filter((c) => !c.ok).map((c) => c.label), ["the metrics.jsonl line each epoch"]);
  assert.ok(!passes(n, mine));
  assert.ok(passes(n, `${mine}. After each epoch add a line to metrics.jsonl.`));
  const gaps = withGaps(ask!.copyText!, n);
  assert.match(gaps, /save ___ in the project folder/);
  assert.match(gaps, /lr = ___/);
  assert.ok(!passes(n, gaps), "a gap left: Copy waits");
  assert.ok(!checklist(n, "Write xtrain.pyz").at(0)!.ok, "the file's name as a whole word");
});

test("choices: smaller, Gaide's, bigger, each with why; the request takes the picks", () => {
  const lr = choiceFor({ name: "lr", value: "0.001" }, settingWords("lr")!)!;
  assert.deepEqual(lr.options, ["0.0001", "0.001", "0.01"]);
  assert.match(lr.why[2]!, /^10× bigger: the steps are too big/);
  assert.deepEqual(choiceFor({ name: "epochs", value: "10" }, settingWords("epochs")!)!.options, ["5", "10", "20"]);
  assert.deepEqual(choiceFor({ name: "test_size", value: "0.2" }, settingWords("test_size")!)!.options, ["0.1", "0.2", "0.3"]);
  assert.match(withSettings(ask!.copyText!, [{ name: "lr", value: "0.01" }, { name: "epochs", value: "20" }]), /^Settings: lr = 0\.01, epochs = 20\.$/m);
});

test("the help fades: 2 requests from choices, 2 with gaps, then written alone", () => {
  assert.deepEqual([0, 1, 2, 3, 4, 9].map(decideLevel), ["choices", "choices", "gaps", "gaps", "write", "write"]);
});
