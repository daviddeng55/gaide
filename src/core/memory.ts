// What the guide remembers about the learner (PRD §5.6), worked out from the event log by plain rules. It's
// shown in the plan window and added to teaching prompts, so explanations build on what they already know.
import type { GuideEvent } from "../shared/plan.ts";
import type { GuideDb } from "./db.ts";

export type Memory = {
  stepsDone: number;
  /** Predictions and explain-backs that went well / not. */
  understood: string[];
  struggled: string[];
  /** Steps where they asked for "Show me" or got stuck. */
  hardSteps: string[];
  errorsSeen: string[];
  questionsAsked: number;
  predictions: { right: number; total: number };
};

const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))];

export function rememberFrom(events: GuideEvent[], stepTitle: (id: string | null) => string): Memory {
  const understood: string[] = [];
  const struggled: string[] = [];
  const hard: string[] = [];
  const errors: string[] = [];
  let right = 0;
  let total = 0;
  let done = 0;
  let questions = 0;
  const asked = new Map<string | null, string>();
  for (const e of events) {
    if (e.kind === "step_done") done++;
    if (e.kind === "question_asked") questions++;
    if (e.kind === "understanding") {
      const d = e.data as { kind?: string; correct?: boolean; verdict?: string; right?: boolean | null };
      // A guess before a pre-written step (its question), judged after it (predict.ts). null: it couldn't be told.
      if (d.kind === "guess") asked.set(e.stepId, e.text);
      else if (d.kind === "guess_result" && typeof d.right === "boolean") {
        total++;
        if (d.right) right++;
        (d.right ? understood : struggled).push(asked.get(e.stepId) ?? stepTitle(e.stepId));
      } else if (d.kind === "predict") {
        total++;
        if (d.correct) right++;
        (d.correct ? understood : struggled).push(e.text);
      } else if (d.kind === "explain_back") {
        (d.verdict === "solid" ? understood : struggled).push(e.text);
      }
    }
    if (e.kind === "hint_shown" && (e.data as { level?: string }).level === "show") hard.push(stepTitle(e.stepId));
    if (e.kind === "error_seen") {
      errors.push(e.text);
      hard.push(stepTitle(e.stepId));
    }
  }
  return {
    stepsDone: done,
    understood: uniq(understood).slice(-6),
    struggled: uniq(struggled).slice(-6),
    hardSteps: uniq(hard).slice(-6),
    errorsSeen: uniq(errors).slice(-4),
    questionsAsked: questions,
    predictions: { right, total },
  };
}

export function memoryFor(db: GuideDb, projectId: string): Memory {
  const plan = db.getPlan(projectId);
  const titles = new Map(plan?.milestones.flatMap((m) => m.steps.map((s) => [s.id, s.title] as const)) ?? []);
  // Oldest first, so "latest" lists keep the most recent.
  const events = db.events({ projectId, limit: 2000 }).reverse();
  return rememberFrom(events, (id) => (id ? (titles.get(id) ?? "") : ""));
}

/** A few lines for AI prompts. Empty when there's nothing worth saying yet. */
export function memoryText(m: Memory): string {
  const lines: string[] = [];
  if (m.understood.length) lines.push(`They got these right: ${m.understood.join("; ")}`);
  if (m.struggled.length) lines.push(`They found these hard (build on them gently): ${m.struggled.join("; ")}`);
  if (m.hardSteps.length) lines.push(`Steps where they needed the most help: ${m.hardSteps.join("; ")}`);
  if (m.errorsSeen.length) lines.push(`Errors they've already met: ${m.errorsSeen.join("; ")}`);
  return lines.length ? `WHAT YOU REMEMBER ABOUT THEM\n${lines.join("\n")}` : "";
}
