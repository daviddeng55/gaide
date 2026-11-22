// A short review when the learner comes back (recall after a gap is how things stick): one or two questions about what
// they did before, on the card, before the next step. The starter's are pre-written here; an AI-made plan's are written
// with the plan, on its steps, and checked in plain code (core/tutorPlan.ts). No AI at review time. A question answered
// wrong comes back next time; one answered right twice is known.

import type { Plan } from "../shared/plan.ts";

export type ReviewQuestion = {
  /** Asked only once the step with this title is done (the learner has met the idea). */
  after: string;
  question: string;
  options: string[];
  answer: number;
  /** Said after the answer, right or not. */
  explain: string;
};

/** Away at least this long: the next start of guiding begins with a review. */
export const REVIEW_GAP_MS = 4 * 60 * 60 * 1000;
/** Questions per review. */
export const REVIEW_SIZE = 2;
/** Answered right this many times: not asked again. */
const KNOWN = 2;

/** The starter's questions (setup/starter.ts), each about an idea from one step. */
export const REVIEW: ReviewQuestion[] = [
  {
    after: "Look at the data",
    question: "look.py printed (1797, 65). What is the 65?",
    options: ["65 pictures", "64 pixels and 1 label for each picture", "65 different digits"],
    answer: 1,
    explain: "Each row is one picture: its 64 pixel numbers, plus the label column you added.",
  },
  {
    after: "See one digit",
    question: "How does a model see one picture of a digit?",
    options: ["As a photo, the way you see it", "As 64 numbers, one for each pixel", "As the digit's name"],
    answer: 1,
    explain: "8 by 8 pixels, each a number. Everything a model learns, it learns from numbers.",
  },
  {
    after: "Compare train and test",
    question: "Why do you score a model on test pictures it never saw?",
    options: ["They are easier", "A model does better on what it has seen, so only new pictures give an honest score", "It is faster"],
    answer: 1,
    explain: "Your first model got 98.7% on its training pictures and 96.4% on new ones. The test score is the honest one.",
  },
  {
    after: "Write your network",
    question: "Your network's last layer is nn.Linear(32, 10). Why 10?",
    options: ["10 rounds of training", "One score for each digit, 0 to 9", "10 pixels"],
    answer: 1,
    explain: "The last layer gives one score for each possible answer. The highest score is the network's guess.",
  },
  {
    after: "Write the training loop",
    question: "In the training loop, what does loss.backward() do?",
    options: ["It applies the corrections", "It works out which way to nudge each weight", "It clears the last corrections"],
    answer: 1,
    explain: "backward() works out the corrections, step() applies them, and zero_grad() clears them before the next round.",
  },
  {
    after: "Train with the big learning rate",
    question: "With lr=1.0, your network scored 8.1%. Why?",
    options: ["Too few rounds", "Each nudge was too big: the weights overshot and never settled", "The network was too small"],
    answer: 1,
    explain: "The learning rate is the size of each nudge. Too big, and the loss jumps around instead of going down.",
  },
  {
    after: "Train for 10 rounds",
    question: "After 10 rounds, the loss was still falling when training stopped. What does that tell you?",
    options: ["The network had more to learn: more rounds would help", "The learning rate is too big", "The data is wrong"],
    answer: 0,
    explain: "A loss still going down means training stopped early. With 100 rounds it got to 96.1%.",
  },
  {
    after: "Run the fixed copy",
    question: "A network runs with no error, but its loss stays the same every round. Where do you look first?",
    options: ["The data file", "The training loop: something stops the weights from changing", "The print lines"],
    answer: 1,
    explain: "A loss that never moves means the weights never change. In buggy.py, zero_grad() wiped out the corrections before step().",
  },
];

/** An AI-made plan's questions: the ones on its steps (written with the plan, checked in core/tutorPlan.ts). */
export function planReview(plan: Plan): ReviewQuestion[] {
  return plan.milestones.flatMap((m) => m.steps).flatMap((s) => (s.recall ? [{ after: s.title, ...s.recall }] : []));
}

/** What the learner did with each question before, by its text. */
export type ReviewRecord = Record<string, { right: number; wrong: number; at: string }>;

export function readReviewRecord(json: string | null): ReviewRecord {
  try {
    const v = JSON.parse(json ?? "{}") as unknown;
    return v && typeof v === "object" && !Array.isArray(v) ? (v as ReviewRecord) : {};
  } catch {
    return {};
  }
}

/**
 * The questions for a review: about steps that are done, not yet known. One answered wrong last time comes first;
 * then ones never asked (the most recent idea first: the one most likely to fade); then the longest ago.
 */
export function pickReview(done: ReadonlySet<string>, record: ReviewRecord, n = REVIEW_SIZE, pool: readonly ReviewQuestion[] = REVIEW): ReviewQuestion[] {
  const order = new Map(pool.map((q, i) => [q, i]));
  const rank = (q: ReviewQuestion) => {
    const r = record[q.question];
    if (r && r.wrong > 0 && r.wrong >= r.right) return 0;
    return r ? 2 : 1;
  };
  return pool.filter((q) => done.has(q.after) && (record[q.question]?.right ?? 0) < KNOWN)
    .sort((a, b) => rank(a) - rank(b) || (rank(a) === 1 ? order.get(b)! - order.get(a)! : (record[a.question]?.at ?? "").localeCompare(record[b.question]?.at ?? "")))
    .slice(0, n);
}

/** The record after an answer. */
export function afterAnswer(record: ReviewRecord, q: ReviewQuestion, choice: number, at: string): ReviewRecord {
  const r = record[q.question] ?? { right: 0, wrong: 0, at };
  const right = choice === q.answer;
  return { ...record, [q.question]: { right: r.right + (right ? 1 : 0), wrong: r.wrong + (right ? 0 : 1), at } };
}

/** What Gaide says after an answer. */
export function reviewReply(q: ReviewQuestion, choice: number): { right: boolean; text: string } {
  const right = choice === q.answer;
  return { right, text: `${right ? "Right." : `Not quite: the answer is "${q.options[q.answer]}".`} ${q.explain}` };
}
