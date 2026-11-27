import assert from "node:assert/strict";
import { test } from "node:test";
import { afterReview, readReviewRecord, reviewFile, reviewLevel, reviewQuestion, reviewTurn, REVIEW_IDEAS } from "./codeReview.ts";

const kinds = (text: string) => reviewFile("main.py", text).map((f) => [f.kind, f.n]);

test("each problem at the first line that shows it; clean code has none", () => {
  assert.deepEqual(kinds("X = StandardScaler().fit_transform(X)\nX_tr, X_te, y_tr, y_te = train_test_split(X, y, random_state=0)"), [["scale-before-split", 1]]);
  assert.deepEqual(kinds("X_tr, X_te, y_tr, y_te = train_test_split(X, y, random_state=0)\nsc = StandardScaler().fit(X_tr)"), []);
  assert.deepEqual(kinds("m = Ridge(random_state=0)\nm.fit(X_test, y_test)\nprint(m.score(X_test, y_test))"), [["train-on-test", 2]]);
  assert.deepEqual(kinds("m = Ridge(random_state=0)\nm.fit(X_train, y_train)\nprint(r2_score(y_train, m.predict(X_train)))"), [["score-on-train", 3]]);
  assert.deepEqual(kinds('"""Uses a train/test split and the test data."""\nx = 1'), [], "a docstring is not code");
});

test("PyTorch: no seed, no eval mode, a loop with a missing piece", () => {
  const loop = ["import torch", "model = nn.Linear(2, 1)", "for x, y in loader:", "    loss = f(model(x), y)", "    loss.backward()", "    optimizer.step()"];
  assert.deepEqual(kinds(loop.join("\n")), [["no-seed", 2], ["no-zero-grad", 5]]);
  const test = [...loop, "def evaluate(model, loader):", "    return sum(model(x) for x, y in loader)"];
  assert.deepEqual(kinds(["torch.manual_seed(0)", "    optimizer.zero_grad()", ...test].join("\n")), [["no-eval", 9]]);
});

test("only lines Claude added this turn; not a Python file: nothing", () => {
  const text = "X = StandardScaler().fit_transform(X)\nX_tr, X_te, y_tr, y_te = train_test_split(X, y, random_state=0)";
  assert.equal(reviewTurn([{ file: "a.py", text, added: new Set([2]) }]).length, 0);
  assert.equal(reviewTurn([{ file: "a.py", text, added: new Set([1]) }]).length, 1);
  assert.equal(reviewFile("a.ipynb", text).length, 0);
});

test("the help fades: shown, then guided with a hint, then which line (after a right answer)", () => {
  let r = readReviewRecord("not json");
  assert.equal(reviewLevel(r, "no-seed"), "show");
  r = afterReview(r, "no-seed", false);
  assert.equal(reviewLevel(r, "no-seed"), "guided");
  r = afterReview(r, "no-seed", false);
  assert.equal(reviewLevel(r, "no-seed"), "guided", "a wrong answer: guided again");
  r = afterReview(r, "no-seed", true);
  assert.equal(reviewLevel(readReviewRecord(JSON.stringify(r)), "no-seed"), "spot");
  assert.equal(reviewLevel(r, "no-eval"), "show", "each problem has its own level");
});

test("the questions: the right answer among others; which line needs two other lines", () => {
  const f = { kind: "no-seed" as const, file: "a.py", n: 7, code: "loader = DataLoader(ds, shuffle=True)" };
  const g = reviewQuestion(f, "guided", [])!;
  assert.equal(g.options[g.answer], REVIEW_IDEAS["no-seed"].title);
  assert.equal(new Set(g.options).size, 3);
  assert.match(g.question, /Hint: /);
  assert.equal(reviewQuestion(f, "spot", [{ n: 6, code: "x = 1" }]), null, "too few other lines: no fair question");
  const s = reviewQuestion(f, "spot", [{ n: 2, code: "model = Net()" }, { n: 6, code: "optimizer = Adam(model.parameters())" }, { n: 30, code: "far = away()" }])!;
  assert.equal(s.line, "", "the line isn't shown: that is the question");
  assert.deepEqual([...s.options].sort(), ["loader = DataLoader(ds, shuffle=True)", "model = Net()", "optimizer = Adam(model.parameters())"].sort());
  assert.equal(s.options[s.answer], f.code);
});
