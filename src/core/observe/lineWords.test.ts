import { test } from "node:test";
import assert from "node:assert/strict";
import { explainLine } from "./lineWords.ts";
import { partsIn } from "./liveParts.ts";

// Claude Code's own try_tree.py (2026-11-28, David's Spam Catcher folder), as a diff that adds the whole file.
const TRY_TREE = `from pathlib import Path
import pandas as pd
from sklearn.feature_extraction.text import CountVectorizer
from sklearn.metrics import accuracy_score
from sklearn.model_selection import train_test_split
from sklearn.tree import DecisionTreeClassifier

folder = Path(__file__).parent

# Read the cleaned copy
df = pd.read_csv(folder / "clean_messages.csv")

X_train, X_test, y_train, y_test = train_test_split(
    df["message"], df["label"], test_size=0.2, stratify=df["label"], random_state=42
)

vectorizer = CountVectorizer()
train_counts = vectorizer.fit_transform(X_train)
test_counts = vectorizer.transform(X_test)

model = DecisionTreeClassifier(random_state=42)
model.fit(train_counts, y_train)
predictions = model.predict(test_counts)

print(f"Test accuracy: {accuracy_score(y_test, predictions):.2%}")`;
const diff = (file: string, text: string) => {
  const lines = text.split("\n");
  return [`+++ b/${file}`, `@@ -0,0 +1,${lines.length} @@`, ...lines.map((l) => `+${l}`)].join("\n");
};

test("each part of Claude's real file gets a sentence about its own line, with its own names and numbers", () => {
  const parts = partsIn(diff("try_tree.py", TRY_TREE));
  const say = Object.fromEntries(parts.map((p) => [p.part.id, explainLine(p.part.id, p.code)]));
  assert.equal(say.load, "Reads clean_messages.csv into a table called df: one row per example.");
  // The split's settings are on the line after the call's first line: read whole, so 20%, not the 25% default.
  assert.match(say.split!, /^Cuts the rows in two: 80% to learn from, 20% kept back to test it on rows it didn.t learn from\./);
  assert.match(say.split!, /stratify/);
  assert.match(say.prep!, /^Learns the word list from these texts/);
  assert.match(say.model!, /^The model is a decision tree\./);
  assert.equal(say.train, "This is where the model learns: from the inputs in train_counts, with the right answers in y_train.");
  assert.equal(say.test, "The model guesses an answer for each row of test_counts, the rows kept back for the test.");
  assert.equal(parts.find((p) => p.part.id === "train")?.part.what, "the training", "no loop in a scikit-learn fit");
});

test("a call whose end is missing gets no number: nothing rather than a wrong default", () => {
  assert.equal(explainLine("split", 'X_train, X_test = train_test_split(df["message"],'), null);
  assert.match(explainLine("split", "a, b = train_test_split(X, y)")!, /75% to learn from, 25% kept back/); // the real default
});

test("PyTorch's training lines and a line the table doesn't know", () => {
  assert.equal(explainLine("train", "    loss.backward()"), "Works out, for every weight, which way to move it to make the loss smaller.");
  assert.equal(explainLine("train", "for epoch in range(20):"), "Goes over all the training data 20 times. Each pass is one epoch.");
  assert.match(explainLine("optimizer", "optimizer = optim.Adam(model.parameters(), lr=0.001)")!, /^Adam changes the weights after each batch\. lr=0\.001 is how big each change is/);
  assert.equal(explainLine("model", "model = SomethingNew()"), null);
  assert.match(explainLine("optimizer", "optimizer = torch.optim.Adam(model.parameters(), lr=1e-3)")!, /lr=1e-3 is/);
  assert.match(explainLine("train", "trainer.train()")!, /^Starts the training/);
  assert.match(explainLine("optimizer", "optimizer = torch.optim.Adam(model.parameters(), lr=LR)")!, /lr=LR is how big each change is/);
  // Planted bug (accuracy set 04): trained on the test rows. The card says so, and never "it never learned from".
  assert.match(explainLine("train", "model.fit(X_test, y_test)")!, /kept back for the test\. Then the test can't be fair/);
});
