import assert from "node:assert/strict";
import { test } from "node:test";
import { liveSentence, partsIn, type LiveCard } from "./observe/liveParts.ts";
import { fairTurnGuess, GuessRest, taughtBefore, type TurnGuessRaw } from "./turnGuess.ts";

const diff = `--- a/train.py\n+++ b/train.py\n@@ -0,0 +1,4 @@\n+import torch\n+for epoch in range(5):\n+    loss.backward()\n+    optimizer.step()\n`;
const cards: LiveCard[] = partsIn(diff).map(({ part, file }) => ({ ...part, file, text: liveSentence(part) }));
const good: TurnGuessRaw = {
  part: "train",
  line: "    loss.backward()",
  clue: "learn from its mistakes",
  question: "What does loss.backward() work out?",
  options: ["How much each weight should change", "The model's accuracy on test data", "Which rows to load next"],
  answer: 0,
  why: "It finds the gradients: for each weight, which way and how much to move to make the loss smaller.",
};

test("a fair guess is kept, with its answers turned round so the right one moves", () => {
  const g = fairTurnGuess(good, cards, diff)!;
  assert.ok(g);
  assert.equal(g.part, "train");
  assert.equal(g.file, "train.py");
  assert.equal(g.line, "loss.backward()");
  assert.equal(g.options[g.answer], "How much each weight should change");
  assert.deepEqual([...g.options].sort(), [...good.options].sort());
});

test("not fair: a part they never saw, a clue not on its card, a line Claude didn't write", () => {
  assert.equal(fairTurnGuess({ ...good, part: "loss" }, cards, diff), null);
  assert.equal(fairTurnGuess(good, [], diff), null, "no card came on screen");
  assert.equal(fairTurnGuess({ ...good, clue: "computes the gradients" }, cards, diff), null);
  assert.equal(fairTurnGuess({ ...good, line: "model.eval()" }, cards, diff), null);
  assert.equal(fairTurnGuess({ ...good, line: "import torch" }, cards, diff), null, "an import is not a key line");
});

test("not fair: the card or the question gives the answer away", () => {
  const inCard = { ...good, options: ["It helps the model learn from its mistakes", "It loads the data", "It draws a chart"] };
  assert.equal(fairTurnGuess(inCard, cards, diff), null);
  const sameWords = { ...good, options: ["Mistakes the model learns from", "It loads the data", "It draws a chart"] };
  assert.equal(fairTurnGuess(sameWords, cards, diff), null, "every meaning word of the answer is on the card");
  assert.equal(fairTurnGuess({ ...good, question: "Does it work out how much each weight should change?" }, cards, diff), null);
});

test("not fair: a badly made question", () => {
  assert.equal(fairTurnGuess({ ...good, question: "What does loss.backward() do" }, cards, diff), null, "not a question");
  assert.equal(fairTurnGuess({ ...good, options: ["A", "a", "B"] }, cards, diff), null, "two answers the same");
  assert.equal(fairTurnGuess({ ...good, answer: 3 }, cards, diff), null);
});

test("Not sure yet twice in a row: the next 3 turns ask no guess; a real answer starts the count again", () => {
  const r = new GuessRest();
  assert.equal(r.ask(), true);
  r.picked(true);
  r.picked(false); // a real answer between: not in a row
  r.picked(true);
  assert.equal(r.ask(), true, "only one Not sure in a row");
  r.picked(true);
  assert.deepEqual([r.ask(), r.ask(), r.ask(), r.ask()], [false, false, false, true]);
  r.picked(true);
  r.picked(true);
  r.reset();
  assert.equal(r.ask(), true, "a forgotten project starts again");
});

test("taught first: a clue may come from what the step's card said before Claude started, never from nowhere", () => {
  const taught = taughtBefore({ owner: "codingAi", whyItMatters: "Training changes the weights so the loss gets smaller.", explain: "`loss.backward()` computes the gradients; `optimizer.step()` moves each weight." });
  assert.match(taught, /computes the gradients/);
  const fromTeaching = { ...good, clue: "computes the gradients" };
  assert.equal(fairTurnGuess(fromTeaching, cards, diff), null, "not on the live card, and nothing taught before");
  assert.ok(fairTurnGuess(fromTeaching, cards, diff, taught), "taught before the turn: fair");
  assert.equal(fairTurnGuess({ ...good, clue: "the learning rate" }, cards, diff, taught), null, "in neither");
  // Only a "With Claude" step teaches the code ahead; other steps taught nothing to reason from.
  assert.equal(taughtBefore({ owner: undefined, whyItMatters: "Why.", explain: "What." }), "");
  assert.equal(taughtBefore(null), "");
});
