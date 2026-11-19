// The test report: what happened in one project, from the event log, in plain code (no AI).
// A tester saves it from Settings and sends it to David. It holds step names, times, hints, error messages and the
// questions typed into Gaide (passwords and card numbers blanked, the home folder shown as ~). No code, no screen
// text, no API key.
import { redact } from "./ai/redact.ts";
import { CODING_AIS, plansCodingAi } from "../shared/codingAi.ts";
import type { GuideEvent, Plan, Step } from "../shared/plan.ts";

/** Gaps longer than this between two events count as a break, not as time spent. Working in the coding AI or
 *  reading can be quiet for a while, so only a long gap is a break. */
const BREAK_MS = 30 * 60_000;
/** AI calls this long after the project's last event still count as part of the session. */
const AI_SLACK_MS = 60_000;

export type ReportInput = {
  plan: Plan;
  /** Every event of the project, plus the AI events (they have no project), in any order. */
  events: GuideEvent[];
  version: string;
  home: string;
  now: Date;
};

const ms = (iso: string) => Date.parse(iso);
/** "1 hint", "2 hints". */
const n = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** "under 1 min", "4 min", "1 h 05 min". */
export function duration(t: number): string {
  const min = Math.round(t / 60_000);
  if (min < 1) return "under 1 min";
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")} min`;
}

/** Text that came from the user or a tool: blank secrets, hide the home folder, one line, short, safe in a table. */
export function clean(text: string, home: string, max = 200): string {
  let s = redact(text).text;
  if (home) s = s.split(home).join("~");
  s = s.replace(/\s+/g, " ").trim();
  if (s.length > max) s = s.slice(0, max - 1) + "…";
  return s.replace(/\|/g, "\\|");
}

const time = (iso: string) => new Date(iso).toLocaleString("en-CA", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });

/** Time spent: the sum of the gaps between events, leaving out breaks. */
function activeMs(at: number[]): number {
  let total = 0;
  for (let i = 1; i < at.length; i++) {
    const gap = at[i] - at[i - 1];
    if (gap > 0 && gap <= BREAK_MS) total += gap;
  }
  return total;
}

type StepStats = {
  step: Step;
  milestone: string;
  /** From the last start before it was done (or now, if it isn't done) to done. Null if it never started. */
  tookMs: number | null;
  /** Done before the guide got to it (the coding AI did it with an earlier step). */
  ahead: boolean;
  hints: number;
  questions: number;
  errors: number;
  stuck: number;
  /** Gaide ran it for them (after their yes). */
  gaide: boolean;
};

export function testReport(input: ReportInput): string {
  const { plan, home } = input;
  const all = [...input.events].sort((a, b) => a.seq - b.seq);
  const mine = all.filter((e) => e.projectId === plan.id);
  const first = mine.length ? ms(mine[0].at) : ms(plan.createdAt);
  const last = mine.length ? ms(mine[mine.length - 1].at) : first;
  const ai = all.filter((e) => (e.kind === "ai_call" || e.kind === "ai_error") && ms(e.at) >= first && ms(e.at) <= last + AI_SLACK_MS);
  const byStep = new Map<string, GuideEvent[]>();
  for (const e of mine) if (e.stepId) byStep.set(e.stepId, [...(byStep.get(e.stepId) ?? []), e]);

  const steps: StepStats[] = plan.milestones.flatMap((m) =>
    m.steps.map((step) => {
      const ev = byStep.get(step.id) ?? [];
      const end = ev.find((e) => e.kind === "step_done" || e.kind === "step_skipped");
      const starts = ev.filter((e) => e.kind === "step_started" && (!end || e.seq < end.seq));
      const start = starts[starts.length - 1];
      const stop = end ? ms(end.at) : step.status === "todo" && start ? Math.max(last, ms(start.at)) : null;
      const count = (k: GuideEvent["kind"]) => ev.filter((e) => e.kind === k).length;
      return {
        step,
        milestone: m.title,
        tookMs: start && stop !== null ? activeMs([ms(start.at), ...ev.filter((e) => e.seq > start.seq && ms(e.at) <= stop).map((e) => ms(e.at)), stop]) : null,
        ahead: !!end && !start,
        hints: count("hint_shown"),
        questions: count("question_asked"),
        errors: count("error_seen"),
        stuck: count("stuck"),
        gaide: count("gaide_did") > 0,
      };
    }),
  );

  const done = steps.filter((s) => s.step.status === "done").length;
  const skipped = steps.filter((s) => s.step.status === "skipped").length;
  const hints = mine.filter((e) => e.kind === "hint_shown");
  const level = (l: string) => hints.filter((e) => e.data.level === l).length;
  const questions = mine.filter((e) => e.kind === "question_asked");
  const understanding = mine.filter((e) => e.kind === "understanding");
  // The AI's predict questions, and the guesses before pre-written steps once judged (right is null: no score to tell by).
  const predicts = understanding.filter((e) => e.data.kind === "predict" || (e.data.kind === "guess_result" && typeof e.data.right === "boolean"));
  const predictedRight = predicts.filter((e) => e.data.correct === true || e.data.right === true).length;
  const backs = understanding.filter((e) => e.data.kind === "explain_back");
  const verdict = (v: string) => backs.filter((e) => e.data.verdict === v).length;
  const calls = ai.filter((e) => e.kind === "ai_call");
  const aiErrors = ai.filter((e) => e.kind === "ai_error");
  const firsts = calls.map((e) => e.data.firstPieceMs).filter((n): n is number => typeof n === "number").sort((a, b) => a - b);
  const median = firsts.length ? firsts[Math.floor(firsts.length / 2)] : null;
  const secs = (n: number) => `${(n / 1000).toFixed(1)} s`;
  const stepTitle = (id: string | null) => steps.find((s) => s.step.id === id)?.step.title ?? "";
  const took = (s: StepStats) => (s.ahead ? "done ahead" : s.tookMs === null ? "" : duration(s.tookMs));
  const help = (s: StepStats) =>
    [s.gaide && "Gaide did it", s.hints && n(s.hints, "hint"), s.questions && `${s.questions} ⌥G`, s.errors && n(s.errors, "error"), s.stuck && "stuck"].filter(Boolean).join(", ");

  const out: string[] = [];
  out.push(`# Gaide test report: ${clean(plan.idea.title, home, 120)}`, "");
  out.push(`Made ${time(input.now.toISOString())} · Gaide ${input.version} · ${plansCodingAi(plan) ? `builds with ${CODING_AIS[plan.codingAi].name}` : "no coding AI (the learner types every line)"} · ${plan.idea.stack} project`, "");
  out.push(
    "> **What's in this file:** step names, how long each took, hints, error messages and the questions you typed into Gaide. Passwords and card numbers are blanked out. **Not in it:** your code, your screen, your API key. Read it before you send it.",
    "",
  );

  out.push("## Summary", "");
  out.push(`- **Steps:** ${done} done, ${skipped} skipped, ${steps.length - done - skipped} left (of ${steps.length})`);
  out.push(`- **Time:** ${duration(activeMs(mine.map((e) => ms(e.at))))} of work (breaks over 30 min left out), ${time(new Date(first).toISOString())} to ${time(new Date(last).toISOString())}`);
  out.push(
    `- **Help:** ${n(hints.length, "hint")} (nudge ${level("nudge")}, hint ${level("hint")}, show me ${level("show")}), ${n(questions.length, "⌥G question")}, stuck ${n(mine.filter((e) => e.kind === "stuck").length, "time")}, the same error twice ${n(mine.filter((e) => e.kind === "error_seen").length, "time")}`,
  );
  if (predicts.length || backs.length)
    out.push(
      `- **Understanding:** ${[predicts.length && `predictions ${predictedRight} of ${predicts.length} right`, backs.length && `explain it back: ${verdict("solid")} solid, ${verdict("partly")} partly, ${verdict("not yet")} not yet`].filter(Boolean).join("; ")}`,
    );
  out.push(`- **AI:** ${n(calls.length, "answer")}, ${aiErrors.length} failed${median === null ? "" : `; first words in ${secs(median)} (typical)`}`, "");

  const slow = steps.filter((s) => s.tookMs !== null && s.tookMs >= 60_000 && !s.ahead).sort((a, b) => b.tookMs! - a.tookMs!).slice(0, 5);
  if (slow.length) {
    out.push("## Slowest steps", "", "| Step | Took | Planned | Help |", "|---|---|---|---|");
    for (const s of slow) out.push(`| ${clean(s.step.title, home, 80)} | ${took(s)} | ${s.step.estimatedMinutes} min | ${help(s)} |`);
    out.push("");
  }

  out.push("## Every step", "");
  for (const m of plan.milestones) {
    out.push(`### ${clean(m.title, home, 120)}`, "", "| # | Step | Status | Took | Planned | Help |", "|---|---|---|---|---|---|");
    steps
      .filter((s) => m.steps.includes(s.step))
      .forEach((s, i) => out.push(`| ${i + 1} | ${clean(s.step.title, home, 80)} | ${s.step.status} | ${took(s)} | ${s.step.estimatedMinutes} min | ${help(s)} |`));
    out.push("");
  }

  const problems = [
    ...aiErrors.map((e) => `- ${time(e.at)} · AI failed (${String(e.data.label)}, ${String(e.data.code)}): ${clean(e.text, home)}`),
    ...mine.filter((e) => e.kind === "error_seen").map((e) => `- ${time(e.at)} · same error twice on "${clean(stepTitle(e.stepId), home, 80)}": ${clean(e.text, home)}`),
    ...mine.filter((e) => e.kind === "stuck").map((e) => `- ${time(e.at)} · no progress for ${String(e.data.minutes)} min on "${clean(stepTitle(e.stepId), home, 80)}"`),
    ...steps.filter((s) => s.step.status === "skipped").map((s) => `- skipped: "${clean(s.step.title, home, 80)}"`),
  ];
  if (problems.length) out.push("## Problems", "", ...problems, "");

  if (questions.length) {
    out.push("## Questions asked", "");
    for (const e of questions) out.push(`- ${time(e.at)}${e.stepId ? ` · ${clean(stepTitle(e.stepId), home, 60)}` : ""}: ${clean(e.text, home)}`);
    out.push("");
  }
  const asked = hints.filter((e) => typeof e.data.question === "string" && e.data.question);
  if (asked.length) {
    out.push("## Questions typed with a hint", "");
    for (const e of asked) out.push(`- ${time(e.at)} · ${clean(stepTitle(e.stepId), home, 60)}: ${clean(String(e.data.question), home)}`);
    out.push("");
  }

  if (calls.length) {
    const labels = [...new Set(calls.map((e) => String(e.data.label)))];
    out.push("## AI speed", "", "| Call | Times | Average | Slowest | First words (avg) |", "|---|---|---|---|---|");
    for (const l of labels) {
      const c = calls.filter((e) => e.data.label === l);
      const tot = c.map((e) => Number(e.data.totalMs) || 0);
      const fp = c.map((e) => e.data.firstPieceMs).filter((n): n is number => typeof n === "number");
      out.push(`| ${clean(l, home, 40)} | ${c.length} | ${secs(tot.reduce((a, b) => a + b, 0) / c.length)} | ${secs(Math.max(...tot))} | ${fp.length ? secs(fp.reduce((a, b) => a + b, 0) / fp.length) : ""} |`);
    }
    out.push("");
  }
  return out.join("\n");
}
