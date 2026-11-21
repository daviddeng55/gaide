// A step that changes one line of the learner's file (an experiment): which line it is in their file now, and what
// exactly changes on it ("change `50` to `150`"), so the card can say so and VS Code can open the file at that line.
// When the line isn't there because an earlier step was skipped, which step that was. Plain code throughout.
import type { Plan, Step } from "../shared/plan.ts";
import { samePython } from "./checks/run.ts";
import { diff, tokens } from "./checks/near.ts";
import { linePattern } from "./tutorPlan.ts";

export type LineChange = { file: string; from: string; to: string };

/** The change a step asks for (starter.ts change(): "Find the line `a` and change it to `b`."), or null. */
export function changeOf(step: Pick<Step, "instructions" | "doneWhen">): LineChange | null {
  const file = /^([\w.-]+\.py) has the change, saved\.$/.exec(step.doneWhen)?.[1];
  const m = /Find the line `(.+?)` and change it to `(.+?)`\./.exec(step.instructions);
  return file && m ? { file, from: m[1]!, to: m[2]! } : null;
}

/** The line's number in the file (from 1), found the way the checks find lines; null when it isn't there. */
export function lineOf(text: string, line: string): number | null {
  const re = new RegExp(linePattern(line));
  const i = text.split("\n").findIndex((l) => re.test(samePython(l)));
  return i < 0 ? null : i + 1;
}

/** What changes on the line, in a few words: "change `50` to `150`". */
export function whatChanges(from: string, to: string): string {
  const { cost, first } = diff(tokens(from.trim()), tokens(to.trim()));
  if (cost === 1 && first?.kind === "swap") return `change \`${first.typed}\` to \`${first.want}\``;
  return `make it \`${to.trim()}\``;
}

/**
 * The line to change isn't in the file: an earlier step that adds it was skipped. Says which, and how to go back.
 * Null when that isn't why (the learner changed it some other way: the check says what's wrong).
 */
export function missedLine(plan: Pick<Plan, "milestones">, step: Step, c: LineChange): string | null {
  const all = plan.milestones.flatMap((m) => m.steps);
  const here = all.findIndex((s) => s.id === step.id);
  const re = new RegExp(linePattern(c.from), "m");
  const i = all.findIndex((s, k) => k < here && s.status === "skipped" && re.test(samePython(s.solution ?? s.copyText ?? "")));
  if (i < 0) return null;
  return `The line to change isn't in ${c.file} yet: it comes from step ${i + 1}, "${all[i]!.title}", which was skipped. In Gaide's window, open Plan, click that step and choose Do This Step.`;
}
