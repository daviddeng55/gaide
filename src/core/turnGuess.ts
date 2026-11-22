// The guess at the end of Claude's turn: one AI call asks about one key line, then plain code keeps it only if it is
// fair. Fair: the learner was told enough first. It is about a part whose live card they had time to read, its clue is
// in what they saw (that card, or what the step's card taught before Claude started), the line is one Claude really
// wrote, and nothing they saw gives the answer away. "Not sure yet" is always a choice (on screen).
import { z } from "zod";
import type { Plan, Step } from "../shared/plan.ts";
import type { AiClient } from "./ai/client.ts";
import { addedCode, type LiveCard } from "./observe/liveParts.ts";
import { TURN_GUESS_SYSTEM, turnGuessPrompt, where } from "./prompts/teach.ts";

export const TurnGuessSchema = z.object({
  part: z.string().min(1).max(40),
  line: z.string().min(1).max(300),
  clue: z.string().min(1).max(120),
  question: z.string().min(1).max(300),
  options: z.array(z.string().min(1).max(200)).length(3),
  answer: z.number().int(),
  why: z.string().min(1).max(400),
});
export type TurnGuessRaw = z.infer<typeof TurnGuessSchema>;

/** A guess fit to ask. `answer` is the index in `options` (turned round, so it isn't always first). */
export type TurnGuess = { part: string; file: string; line: string; question: string; options: string[]; answer: number; why: string };

/** The diff the AI reads: long enough for one turn, short enough to stay cheap. */
const DIFF_CHARS = 8000;

/**
 * What the step's card taught before Claude started: a "With Claude" step says why the piece matters and what it will
 * write (core/tutorPlan.ts claudeStep). Other steps taught nothing about the code ahead.
 */
export function taughtBefore(step: Pick<Step, "owner" | "whyItMatters" | "explain"> | null): string {
  return step?.owner === "codingAi" ? [step.whyItMatters, step.explain].filter(Boolean).join(" ") : "";
}

export function askTurnGuess(ai: AiClient, o: { plan: Plan; step: Step | null; cards: LiveCard[]; diff: string; truncated: boolean }): Promise<TurnGuessRaw> {
  const cut = o.diff.length > DIFF_CHARS;
  return ai.json({
    label: "turn-guess",
    system: TURN_GUESS_SYSTEM,
    prompt: turnGuessPrompt(where(o.plan, o.step), o.cards, taughtBefore(o.step), o.diff.slice(0, DIFF_CHARS), o.truncated || cut),
    schema: TurnGuessSchema,
    temperature: 0.5,
    maxTokens: 500,
  });
}

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const code = (s: string) => s.replace(/\s+/g, " ").trim();
const SMALL = new Set(["the", "and", "for", "that", "this", "with", "from", "into", "your", "you", "its", "it's", "are", "was", "will", "more", "each", "very", "they", "them", "what", "when", "which"]);
/** The words that carry meaning: 3 letters or more, not "the", "and", …, with a last "s" off ("learns" is "learn"). */
const words = (s: string) =>
  norm(s)
    .split(" ")
    .filter((w) => w.length >= 3 && !SMALL.has(w))
    .map((w) => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w));

/**
 * Plain code, after the AI: the guess, or null when it isn't fair to ask.
 * - its part is one whose card they had time to read this turn (`cards`), and the clue is in that card's words or in
 *   what the step taught before (`taught`), so they have something to reason from;
 * - its line is a line of code the turn added (not a comment or an import);
 * - a question that ends with "?", 3 different answers, the right one in range, a short why;
 * - nothing they saw gives it away: the right answer is not in the card or the question, and its meaning words are not
 *   all in the card.
 */
export function fairTurnGuess(g: TurnGuessRaw, cards: LiveCard[], diff: string, taught = ""): TurnGuess | null {
  const card = cards.find((c) => c.id === g.part);
  if (!card) return null;
  const clue = norm(g.clue);
  const inSeen = (text: string) => ` ${norm(text)} `.includes(` ${clue} `);
  if (clue.length < 3 || !(inSeen(card.text) || (taught && inSeen(taught)))) return null;
  const line = code(g.line);
  const at = addedCode(diff).find((l) => code(l.code) === line);
  if (!at || line.length < 3 || line.length > 160) return null;
  const question = g.question.trim();
  const why = g.why.trim();
  const options = g.options.map((o) => o.trim());
  if (question.length < 10 || question.length > 200 || !question.endsWith("?")) return null;
  if (!why || why.length > 300) return null;
  if (options.some((o) => !o || o.length > 120) || new Set(options.map(norm)).size !== options.length) return null;
  if (g.answer < 0 || g.answer >= options.length) return null;
  const right = norm(options[g.answer]!);
  const seen = norm(`${card.text} ${question}`);
  if (right.length >= 4 && seen.includes(right)) return null;
  const meaning = words(right);
  const cardWords = new Set(words(card.text));
  if (meaning.length && meaning.every((w) => cardWords.has(w))) return null;
  // Turned round by a number from the question: AI models put the right answer first most of the time.
  let turn = 0;
  for (const ch of question) turn = (turn * 31 + ch.charCodeAt(0)) % 1009;
  turn %= options.length;
  return {
    part: card.id,
    file: at.file,
    line,
    question,
    options: options.map((_, i) => options[(i + turn) % options.length]!),
    answer: (g.answer - turn + options.length) % options.length,
    why,
  };
}

/**
 * "Not sure yet" twice in a row: the learner needs more before guesses help.
 * The next 3 turns that would ask a guess explain with no guess. Any real answer starts the count again.
 */
export class GuessRest {
  private notSureRun = 0;
  private rest = 0;
  private readonly after: number;
  private readonly turns: number;
  constructor(after = 2, turns = 3) {
    this.after = after;
    this.turns = turns;
  }

  /** A turn that could ask a guess: true if it should. A turn in the rest uses one of the rest turns. */
  ask(): boolean {
    if (this.rest <= 0) return true;
    this.rest--;
    return false;
  }

  picked(notSure: boolean) {
    if (!notSure) {
      this.notSureRun = 0;
      return;
    }
    if (++this.notSureRun < this.after) return;
    this.notSureRun = 0;
    this.rest = this.turns;
  }

  reset() {
    this.notSureRun = 0;
    this.rest = 0;
  }
}
