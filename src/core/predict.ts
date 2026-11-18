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
    question: "Your model gets one picture of a digit. How many numbers does its last layer give back?",
    options: ["1: the digit it sees", "10: one score for each digit", "128: one for each hidden number"],
    answer: { kind: "fixed", index: 1 },
    explain: "Ten scores, one for each digit from 0 to 9. The highest score is the model's guess.",
  },
  "Write the training step": {
    question: "What happens if you leave out optimizer.step()?",
    options: ["It learns more slowly", "It never learns: the weights never change", "Python stops with an error"],
    answer: { kind: "fixed", index: 1 },
    explain: "backward() only works out the corrections. step() applies them. Without it the code runs, but the model stays as random as it started.",
  },
  "Train your model": {
    question: "Before you train: what test accuracy do you expect after one epoch? (Guessing at random gets 10%.)",
    options: ["About 10%", "About 50%", "About 90% or more"],
    answer: { kind: "accuracy", upTo: [0.3, 0.75] },
    explain: "One pass over 60,000 pictures, in batches of 64, is about 940 small corrections: already a lot of practice.",
  },
  "Train again and compare": {
    question: "Three epochs instead of one. Will the test accuracy be higher, about the same, or lower?",
    options: CHANGE,
    answer: { kind: "change" },
    explain: "More passes usually help at first. After many, a model can learn the training pictures by heart and do worse on new ones.",
  },
  "Train the deeper network": {
    question: "One more layer. Will the test accuracy be higher, about the same, or lower than the last run?",
    options: CHANGE,
    answer: { kind: "change" },
    explain: "Deeper is not always better: a bigger model has more to learn, and it can need more epochs or a smaller learning rate.",
  },
};

/** The starter project's questions (setup/starter.ts): the same data and split for both models, so the scores compare. */
const STARTER: Record<string, Prediction> = {
  "Look at the data": {
    question: "Before you run it: how many pictures of digits are in this dataset?",
    options: ["About 200", "About 1,800", "About 60,000"],
    answer: { kind: "fixed", index: 1 },
    explain: "1,797 pictures, about 180 of each digit. Small enough to train on in seconds, big enough to learn from.",
  },
  "Train your first model": {
    question: "Before you run it: what test accuracy do you expect? (Guessing at random gets 10%.)",
    options: ["About 10%", "About 50%", "About 90% or more"],
    answer: { kind: "accuracy", upTo: [0.3, 0.75] },
    explain: "The pictures are tiny, but each digit has its own shape, so even a simple model gets most of them right.",
  },
  "Write the training loop": {
    question: "What does loss.backward() do?",
    options: ["It undoes the last step", "It works out which way to nudge each weight", "It prints the loss"],
    answer: { kind: "fixed", index: 1 },
    explain: "backward() works out the corrections (the gradients). optimizer.step() then applies them.",
  },
  "Train your neural network": {
    question: "Your neural network against your first model (the score in metrics.json now). Higher, about the same, or lower?",
    options: CHANGE,
    answer: { kind: "change" },
    explain: "On small, simple data a simple model is already near the top. Neural networks pull ahead on bigger data, like photos.",
    same: "Less than half a point counts as about the same: on 360 test pictures, that is one or two pictures.",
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
export function judge(p: Prediction, guess: number, scores: { before?: number; after?: number }): { right: boolean | null; text: string } {
  const right = rightOption(p, scores);
  const { before, after } = scores;
  const happened =
    p.answer.kind === "accuracy" && after !== undefined
      ? `It got ${pct(after)}.`
      : p.answer.kind === "change" && after !== undefined && before !== undefined
        ? `It went from ${pct(before)} to ${pct(after)}.${right === 1 ? ` ${p.same ?? "Less than half a point counts as about the same: two runs of the same code differ that much, because the pictures come in a new order each time."}` : ""}`
        : p.answer.kind === "fixed" && right !== guess
          ? `The answer: ${p.options[p.answer.index]}.`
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
