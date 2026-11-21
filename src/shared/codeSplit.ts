// What the learner typed and what the AI wrote, in lines of code: the learning next to the result, at the end of a
// project. Plain code over the plan: done steps whose lines go into a file ("… has the lines, saved."), by owner.
import type { Plan } from "./plan.ts";

export type CodeSplit = { you: number; ai: number };

/** Lines of code (not empty, not only a comment). */
const codeLines = (text: string) => text.split("\n").filter((l) => l.trim() && !l.trim().startsWith("#")).length;

export function codeSplit(plan: Pick<Plan, "milestones">): CodeSplit {
  const split: CodeSplit = { you: 0, ai: 0 };
  for (const s of plan.milestones.flatMap((m) => m.steps)) {
    if (s.status !== "done" || !/ has the lines, saved\.$/.test(s.doneWhen)) continue;
    const n = codeLines(s.solution ?? s.copyText ?? "");
    if (s.owner === "ai") split.ai += n;
    else split.you += n;
  }
  return split;
}

/** One sentence for the end of the project, or null when the plan had no code (or none from the AI). */
export function codeSplitSentence(c: CodeSplit): string | null {
  if (!c.ai || !c.you) return null;
  const share = Math.round((100 * c.you) / (c.you + c.ai));
  return `You typed ${c.you} lines of code yourself: the model, its training and its score. The AI wrote ${c.ai}: the data and charts around them. ${share}% of your project is your own code.`;
}
