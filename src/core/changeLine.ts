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
  // A short piece taken out, and nothing put in (".shift(1)" in a long line): name the piece, not the whole line.
  const [a, b] = [from.trim(), to.trim()];
  let p = 0;
  while (p < a.length && p < b.length && a[p] === b[p]) p++;
  let q = 0;
  while (q < a.length - p && q < b.length - p && a[a.length - 1 - q] === b[b.length - 1 - q]) q++;
  const cut = a.slice(p, a.length - q);
  if (b.length === a.length - cut.length && cut.trim() && cut.length <= 40 && a.indexOf(cut) === a.lastIndexOf(cut)) return `take out \`${cut}\``;
  return `make it \`${to.trim()}\``;
}

/**
 * Said before a write step is skipped: the first later step that needs its lines (runs the file, or changes a line the
 * step adds), so the learner knows what skipping breaks. Null when nothing later needs them, or it isn't a write step.
 */
export function neededLater(plan: Pick<Plan, "milestones">, step: Step): string | null {
  const file = /^([\w.-]+\.py) has the lines, saved\.$/.exec(step.doneWhen)?.[1];
  const code = samePython(step.solution ?? step.copyText ?? "");
  if (!file || !code.trim()) return null;
  const all = plan.milestones.flatMap((m) => m.steps);
  const here = all.findIndex((s) => s.id === step.id);
  for (let k = here + 1; k < all.length; k++) {
    const s = all[k]!;
    if (s.status === "done" || s.status === "skipped") continue;
    const c = changeOf(s);
    const how =
      c?.file === file && new RegExp(linePattern(c.from), "m").test(code) ? `changes a line this step adds to ${file}`
      : s.check.kind === "file" && s.check.newerThan === `{project}/${file}` ? `runs ${file}`
      : null;
    if (how) return `Later steps need these lines: step ${k + 1}, "${s.title}", ${how}.`;
  }
  return null;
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
