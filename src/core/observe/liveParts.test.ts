import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { LiveCards, liveSentence, partsIn, type LiveCard } from "./liveParts.ts";

const diff = (file: string, ...added: string[]) => `diff --git a/${file} b/${file}\n--- a/${file}\n+++ b/${file}\n@@ -0,0 +1 @@\n${added.map((l) => `+${l}`).join("\n")}\n`;
const ids = (d: string) => partsIn(d).map((x) => x.part.id);

test("the parts of an ML project are found in the lines an edit adds", () => {
  assert.deepEqual(ids(diff("train.py", "for epoch in range(10):", "    optimizer.zero_grad()", "    loss.backward()", "    optimizer.step()")), ["train"]);
  assert.deepEqual(ids(diff("train.py", "optimizer = torch.optim.Adam(model.parameters())", "criterion = nn.CrossEntropyLoss()")), ["optimizer", "loss"]);
  assert.deepEqual(ids(diff("train.py", "model.eval()", "with torch.no_grad():")), ["test"]);
  assert.deepEqual(ids(diff("prep.py", "df = pd.read_csv('data.csv')", "X_train, X_test, y_train, y_test = train_test_split(X, y)")), ["load", "split"]);
  assert.deepEqual(ids(diff("model.py", "class Net(nn.Module):", "    self.fc = nn.Linear(4, 3)")), ["model"]);
});

test("a scaler's fit is data preparation, not training", () => {
  assert.deepEqual(ids(diff("prep.py", "scaler = StandardScaler()", "scaler.fit(X_train)")), ["prep"]);
});

test("imports, comments, removed lines and files that aren't code are not read", () => {
  assert.deepEqual(ids(diff("train.py", "import torch.optim as optim", "from sklearn.model_selection import train_test_split", "# loss.backward() here")), []);
  assert.deepEqual(ids("+++ b/train.py\n-loss.backward()\n"), []);
  assert.deepEqual(ids(diff("notes.txt", "loss.backward()")), []);
  assert.deepEqual(ids(diff("app.py", "print('hello')")), [], "no match: no card");
});

test("a notebook's code is read inside its JSON", () => {
  assert.deepEqual(ids(diff("train.ipynb", `    "    loss.backward()\\n",`)), ["train"]);
});

test("the card's words", () => {
  const [{ part }] = partsIn(diff("train.py", "loss.backward()"));
  assert.equal(liveSentence(part), "Right now Claude is writing the training loop. It helps the model learn from its mistakes, again and again, and it is for each pass over the training data.");
});

test("one card for each different part in a turn, and each stays up before the next", () => {
  mock.timers.enable({ apis: ["setTimeout", "Date"] });
  try {
    const shown: string[] = [];
    const cards = new LiveCards((c: LiveCard) => shown.push(c.id), 4000);
    cards.add(partsIn(diff("train.py", "optimizer.zero_grad()")));
    cards.add(partsIn(diff("train.py", "loss.backward()"))); // the same part again
    cards.add(partsIn(diff("train.py", "model.eval()")));
    assert.deepEqual(shown, ["train"], "the test card waits");
    mock.timers.tick(3999);
    assert.deepEqual(shown, ["train"]);
    mock.timers.tick(1);
    assert.deepEqual(shown, ["train", "test"]);
    cards.add(partsIn(diff("train.py", "optimizer.step()")));
    mock.timers.tick(8000);
    assert.deepEqual(shown, ["train", "test"], "no new card for a part seen in this turn");
    assert.deepEqual(
      cards.shown().map((c) => c.id),
      ["train", "test"],
    );
    cards.add(partsIn(diff("train.py", "plt.plot(losses)")));
    cards.add(partsIn(diff("train.py", "torch.save(model, 'm.pt')")));
    mock.timers.tick(3000);
    cards.stop();
    assert.deepEqual(
      cards.shown().map((c) => c.id),
      ["train", "test", "plot"],
      "a card still in line when the turn ends was never seen",
    );
    cards.newTurn();
    cards.add(partsIn(diff("train.py", "optimizer.step()")));
    assert.deepEqual(shown, ["train", "test", "plot", "train"], "a new turn may show it again");
    assert.deepEqual(cards.shown(), [], "a card that just came isn't read yet");
    mock.timers.tick(2500);
    assert.deepEqual(
      cards.shown().map((c) => c.id),
      ["train"],
    );
    cards.newTurn();
    cards.add(partsIn(diff("train.py", "model.eval()")));
    mock.timers.tick(1000);
    cards.stop();
    mock.timers.tick(5000);
    assert.deepEqual(cards.shown(), [], "the turn ended a second after it came: too short to read, so no guess about it");
    cards.stop();
  } finally {
    mock.timers.reset();
  }
});

test("each part has its line in the new file, from the hunk headers; a notebook's has none", () => {
  const d = [
    "diff --git a/train.py b/train.py",
    "--- a/train.py",
    "+++ b/train.py",
    "@@ -10,4 +10,5 @@ def main():",
    " model = Net()",
    "-old = 1",
    "+criterion = nn.CrossEntropyLoss()",
    " x = 2",
    "+",
    "+for epoch in range(5):",
    "@@ -40,1 +41,2 @@",
    " pass",
    "+    model.eval()",
    "\\ No newline at end of file",
  ].join("\n");
  assert.deepEqual(
    partsIn(d).map((x) => [x.part.id, x.file, x.line]),
    [
      ["loss", "train.py", 11],
      ["train", "train.py", 14],
      ["test", "train.py", 42],
    ],
  );
  const nb = diff("nb.ipynb", '    "for epoch in range(5):\\n",');
  assert.deepEqual(partsIn(nb).map((x) => [x.part.id, x.line]), [["train", undefined]]);
  const cards: LiveCard[] = [];
  const c = new LiveCards((x) => void cards.push(x), 10);
  c.add(partsIn(d).slice(0, 1));
  c.stop();
  assert.equal(cards[0]?.line, 11);
});
