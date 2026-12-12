// "Predict, then check": before a key step of the ML project, one short question. The learner guesses; after the
// step, Gaide says what really happened. Pre-written, plain code, no AI. A score question is judged against the real
// score in metrics.json, so a surprise (a deeper network that does worse) is shown, not hidden.
import type { StackId } from "../shared/stacks.ts";

export type Answer =
  /** One option is right, whatever happens. */
  | { kind: "fixed"; index: number }
  /** The test accuracy after the step picks the option: option i is right below `upTo[i]` (the last, above all). */
  | { kind: "accuracy"; upTo: number[] }
  /** The accuracy after the step against the one before it: options are higher, about the same, lower. */
  | { kind: "change" };

export type Prediction = {
  /** What the learner is about to do, and what the question is about: shown above it, so a guess isn't in the dark. */
  about: string;
  question: string;
  options: string[];
  answer: Answer;
  /** Said after, right or not. */
  explain: string;
  /** Said when a change counts as about the same: why so small a change means nothing (else: two runs differ that much). */
  same?: string;
};

/** Closer than this (in accuracy, 0 to 1) is "about the same". */
export const SAME = 0.005;

const CHANGE = ["Higher", "About the same", "Lower"];

/** The questions, by the title of the pre-written step they come before (setup/start.ts). */
const ML: Record<string, Prediction> = {
  "Write your model": {
    about: "You're about to type the model's layers. A picture goes in at the first layer; the last layer's numbers are its answer.",
    question: "Your model gets one picture of a digit. How many numbers does its last layer give back?",
    options: ["1: the digit it sees", "10: one score for each digit", "128: one for each hidden number"],
    answer: { kind: "fixed", index: 1 },
    explain: "Ten scores, one for each digit from 0 to 9. The highest score is the model's guess.",
  },
  "Write the training step": {
    about: "The training step is four short lines. Together they measure how wrong the model was and correct its weights a little. Each line has its own job.",
    question: "What happens if you leave out optimizer.step()?",
    options: ["It learns more slowly", "It never learns: the weights never change", "Python stops with an error"],
    answer: { kind: "fixed", index: 1 },
    explain: "backward() only works out the corrections. step() applies them. Without it the code runs, but the model stays as random as it started.",
  },
  "Train your model": {
    about: "Training shows the model every training picture once (one epoch). Then it's tested on pictures it never saw: test accuracy is the share it gets right.",
    question: "Before you train: what test accuracy do you expect after one epoch? (Guessing at random gets 10%.)",
    options: ["About 10%", "About 50%", "About 90% or more"],
    answer: { kind: "accuracy", upTo: [0.3, 0.75] },
    explain: "One pass over 60,000 pictures, in batches of 64, is about 940 small corrections: already a lot of practice.",
  },
  "Train again and compare": {
    about: "You'll train again for three epochs (three passes over the training pictures), then compare the test accuracy with the first run.",
    question: "Three epochs instead of one. Will the test accuracy be higher, about the same, or lower?",
    options: CHANGE,
    answer: { kind: "change" },
    explain: "More passes usually help at first. After many, a model can learn the training pictures by heart and do worse on new ones.",
  },
  "Train the deeper network": {
    about: "You'll add one more layer to the network, train it again, and compare its test accuracy with the last run.",
    question: "One more layer. Will the test accuracy be higher, about the same, or lower than the last run?",
    options: CHANGE,
    answer: { kind: "change" },
    explain: "Deeper is not always better: a bigger model has more to learn, and it can need more epochs or a smaller learning rate.",
  },
};

/** The starter project's questions (setup/starter.ts): the same data and split for both models, so the scores compare. */
const STARTER: Record<string, Prediction> = {
  "Look at the data": {
    about: "When you run look.py, it counts the scanned digits: how many pictures there are of each digit, 0 to 9.",
    question: "What do you think the count will show?",
    options: ["About the same number of each digit", "Many more 1s and 0s than other digits", "Only some of the digits"],
    answer: { kind: "fixed", index: 0 },
    explain: "About 180 of each digit, 1,797 in all. That matters: if one digit came up far more often, a model could score well just by guessing it.",
  },
  "Train your first model": {
    about: "model.py trains a model on 80% of the pictures, then tests it on the 20% it never saw. Test accuracy is the share of those it gets right.",
    question: "What test accuracy do you expect? (Guessing at random gets 10%.)",
    options: ["About 10%", "About 50%", "About 90% or more"],
    answer: { kind: "accuracy", upTo: [0.3, 0.75] },
    explain: "The pictures are tiny, but each digit has its own shape, so even a simple model gets most of them right.",
  },
  "See its mistakes": {
    about: "Your network scored 96.1% on the 360 test pictures. net.py will now count the ones it got wrong, and draw six of them.",
    question: "How many of the 360 will it get wrong?",
    options: ["About 1", "About 14", "About 50"],
    answer: { kind: "fixed", index: 1 },
    explain: "96.1% right means 3.9% wrong: 14 of 360. Look at them in mistakes.png: a 7 drawn like a 4, a 5 drawn like a 9. Some mistakes are the handwriting's, not the network's.",
  },
  "Compare train and test": {
    about: "model.py now scores your model twice: on the test pictures it never saw (96.4% before), and on the training pictures it learned from.",
    question: "How will it do on the pictures it trained on?",
    options: ["Better than on the test pictures", "About the same", "Worse"],
    answer: { kind: "fixed", index: 0 },
    explain: "98.7% on the training pictures, 96.4% on the test ones. A model always does a little better on what it has seen. That is why you test on pictures kept aside: the test score is the honest one. A big gap is called overfitting: the model learned the training pictures by heart.",
  },
  "Write the training loop": {
    about: "The loop runs 100 rounds. In each round, four lines make the network guess, measure how wrong it was, and correct its weights.",
    question: "What would happen if you left out optimizer.step()?",
    options: ["It learns more slowly", "It never learns: the weights never change", "Python stops with an error"],
    answer: { kind: "fixed", index: 1 },
    explain: "Without step(), the corrections are worked out every round but never applied. The code runs without an error, and the network stays as random as it started: a bug Python can't catch for you.",
  },
  "Train your neural network": {
    about: "net.py trains your neural network on the same pictures, and writes its test accuracy to metrics.json, where your first model's score is now.",
    question: "Will your network score higher, about the same, or lower than your first model?",
    options: CHANGE,
    answer: { kind: "change" },
    explain: "On small, simple data a simple model is already near the top. Neural networks pull ahead on bigger data, like photos.",
    same: "Less than half a point counts as about the same: on 360 test pictures, that is one or two pictures.",
  },
  "Train with the big learning rate": {
    about: "You changed one setting: the learning rate, from 0.01 to 1.0. Each nudge to the weights is now 100 times bigger. Everything else is the same.",
    question: "What will the test accuracy do?",
    options: ["Go up: bigger steps learn faster", "Stay about the same", "Go down"],
    answer: { kind: "change" },
    explain: "Each nudge overshoots: the weights jump past the good values, back and forth, and never settle. Too big a learning rate is one of the most common reasons a network doesn't learn.",
    same: "Less than half a point counts as about the same: on 360 test pictures, that is one or two pictures.",
  },
  "Train for 10 rounds": {
    about: "The learning rate is back to 0.01, but the network now trains for 10 rounds instead of 100. With 100 it got about 96%.",
    question: "What test accuracy do you expect after 10 rounds?",
    options: ["Below 70%", "Between 70% and 93%", "93% or more, about the same as 100 rounds"],
    answer: { kind: "accuracy", upTo: [0.7, 0.93] },
    explain: "Ten rounds is ten small corrections. The network learns fastest at the start, so it is already far above guessing (10%), but it hasn't finished: its loss is still falling when training stops.",
  },
};

/** The question before this step, or null. */
export function predictionFor(stack: StackId | undefined, title: string): Prediction | null {
  return stack === "ml" ? (ML[title] ?? STARTER[title] ?? null) : null;
}

const pct = (a: number) => `${(Math.round(a * 1000) / 10).toFixed(1)}%`;

/** The right option, or null when it can't be told (no score to compare). */
export function rightOption(p: Prediction, scores: { before?: number; after?: number }): number | null {
  const { before, after } = scores;
  if (p.answer.kind === "fixed") return p.answer.index;
  if (after === undefined) return null;
  if (p.answer.kind === "accuracy") {
    const i = p.answer.upTo.findIndex((u) => after < u);
    return i === -1 ? p.answer.upTo.length : i;
  }
  if (before === undefined) return null;
  return Math.abs(after - before) < SAME ? 1 : after > before ? 0 : 2;
}

/** What Gaide says after the step: the guess, what happened, and why. */
/** `text` starts with `option` ("About 3.7: the average…" with "About 3.7"), case and a full stop aside. */
function leadsWith(text: string, option: string): boolean {
  const o = option.trim().replace(/[.\s]+$/, "").toLowerCase();
  return !!o && text.trim().toLowerCase().startsWith(o) && !/^[\w%]/.test(text.trim().slice(o.length));
}

export function judge(p: Prediction, guess: number, scores: { before?: number; after?: number }): { right: boolean | null; text: string } {
  const right = rightOption(p, scores);
  const { before, after } = scores;
  const happened =
    p.answer.kind === "accuracy" && after !== undefined
      ? `It got ${pct(after)}.`
      : p.answer.kind === "change" && after !== undefined && before !== undefined
        ? `It went from ${pct(before)} to ${pct(after)}.${right === 1 ? ` ${p.same ?? "Less than half a point counts as about the same: two runs of the same code differ that much, because the pictures come in a new order each time."}` : ""}`
        : p.answer.kind === "fixed" && right !== guess
          ? // An explanation that starts with the answer ("About 3.7: the average is…") follows on: not said twice.
            leadsWith(p.explain, p.options[p.answer.index]!)
            ? "The answer:"
            : `The answer: ${p.options[p.answer.index]}.`
          : "";
  const verdict = right === null ? "" : right === guess ? "You were right. " : "Not this time. ";
  return { right: right === null ? null : right === guess, text: `${verdict}You guessed "${p.options[guess]}". ${happened} ${p.explain}`.replace(/\s+/g, " ").trim() };
}

/** The test accuracy in metrics.json's text, or undefined. */
export function accuracyIn(json: string | null): number | undefined {
  try {
    const a = (JSON.parse(json ?? "") as { accuracy?: unknown }).accuracy;
    return typeof a === "number" && a >= 0 && a <= 1 ? a : undefined;
  } catch {
    return undefined;
  }
}
