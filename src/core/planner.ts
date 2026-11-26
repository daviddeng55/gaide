// Project ideas and build plans from the AI, checked before anything is saved. The AI never writes ids, statuses or
// copy text, and every check it writes must pass the same rules as a hand-written one (allowed programs only).
import { z } from "zod";
import {
  aiArgvProblem,
  AppCheckSchema,
  type Check,
  CheckSchema,
  FileCheckSchema,
  GitCheckSchema,
  ProjectIdeaSchema,
  IdeaMockSchema,
  type Plan,
  type Profile,
  type ProjectIdea,
} from "../shared/plan.ts";
import type { AiClient } from "./ai/client.ts";
import type { NewMilestone, NewStep } from "./db.ts";
import { IDEAS_SYSTEM, ideasPrompt } from "./prompts/ideas.ts";
import { planPrompt, planSystem, replanPrompt } from "./prompts/plan.ts";
import { parseTarget } from "./prompts/shared.ts";
import { completeWording, whereTyped, wordingProblem } from "./stepRules.ts";
import { ML_STACKS, type StackId } from "../shared/stacks.ts";
import { TUTOR_OUTLINE_SYSTEM, TUTOR_PLAN_SYSTEM, tutorOutlinePrompt, tutorPartPrompt, tutorReplanPrompt } from "./prompts/tutorPlan.ts";
import {
  courseProblems,
  filesAfter,
  filesSoFar,
  type Mode,
  type Outline,
  OutlineSchema,
  outlineProblems,
  type Settled,
  settleSteps,
  settleTutorPlan,
  type TutorMilestone,
  lessHelp,
  type TutorPlanResult,
  TutorPartSchema,
  TutorReplanSchema,
  type TutorStep,
  toTutorMilestones,
} from "./tutorPlan.ts";
import { type CodingAiId, plansCodingAi } from "../shared/codingAi.ts";

/** ML projects are tutor plans: the learner types the code (src/core/tutorPlan.ts). */
export const isTutorStack = (stack: StackId) => (ML_STACKS as readonly StackId[]).includes(stack);

// ---------- what the AI must return ----------

export const IdeasOutputSchema = z.object({
  ideas: z.array(ProjectIdeaSchema.extend({ mock: IdeaMockSchema, stack: z.enum(ML_STACKS) })).length(3),
});

/**
 * Checks the AI may write: one level deep (no all/any), so Gemini's schema stays simple. Shapes only: the safety
 * rules (allowed programs, http URLs) are applied per step afterwards, so one bad check can be repaired instead
 * of throwing away the whole plan.
 */
const LooseCheckSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("command"),
    argv: z.array(z.string().max(200)).min(1).max(12),
    cwd: z.enum(["project", "home"]).optional(),
    exitCode: z.number().int().optional(),
    output: z.string().max(200).optional(),
    minVersion: z.string().max(20).optional(),
  }),
  FileCheckSchema,
  z.object({ kind: z.literal("http"), url: z.string().min(1).max(500), status: z.number().int().optional(), contains: z.string().max(200).optional() }),
  GitCheckSchema,
  AppCheckSchema,
]);
type LooseCheck = z.infer<typeof LooseCheckSchema>;

const AiStepSchema = z.object({
  title: z.string().min(1).max(120),
  instructions: z.string().min(1).max(2000),
  /** What shows on the screen right after the action, when it worked. */
  expect: z.string().max(400),
  whyItMatters: z.string().max(1000),
  doneWhen: z.string().min(1).max(500),
  estimatedMinutes: z.number().positive().max(600),
  searchTerms: z.array(z.string().min(1).max(80)).max(3),
  check: LooseCheckSchema,
  /** A target name, "app:<App Name>" or "none": made safe by parseTarget (anything else means no arrow). */
  target: z.string().max(80),
  bubble: z.string().min(1).max(140),
});
type AiStep = z.infer<typeof AiStepSchema>;

// The prompt asks for 5 to 12 steps; 1 or 2 is still a usable milestone, so it isn't a reason to start over.
const AiMilestoneSchema = z.object({
  title: z.string().min(1).max(120),
  goal: z.string().max(500),
  steps: z.array(AiStepSchema).min(1).max(14),
});
type AiMilestone = z.infer<typeof AiMilestoneSchema>;

export const PlanOutputSchema = z.object({ milestones: z.array(AiMilestoneSchema).min(3).max(7) });
export const ReplanOutputSchema = z.object({ milestones: z.array(AiMilestoneSchema).min(1).max(7) });

/** What a check fills in when it runs (src/core/checks/run.ts). Anything else in {braces} would stay as it is. */
const FILLED = ["project", "home", "githubUser", "liveUrl"];
/** The GitHub username written another way: {your-username}, {github_user}, {username}, {login}… */
const GITHUB_USER_SLIP = /\{(?:your[-_ ]?)?(?:github[-_ ]?)?(?:user[-_ ]?name|user|login|handle)\}/gi;
/** The Mac's home folder written as a path with a name to fill in: /Users/{username}. */
const HOME_SLIP = /^\/Users\/\{[^}]*\}/;

/** {placeholders} a check can't fill in, or null. */
export function unknownPlaceholders(c: Check | LooseCheck): string | null {
  const texts = c.kind === "command" ? c.argv : c.kind === "file" ? [c.path] : c.kind === "http" ? [c.url] : [];
  const bad = texts.flatMap((t) => [...t.matchAll(/\{([^{}]*)\}/g)].map((m) => m[1])).filter((k) => !FILLED.includes(k));
  return bad.length ? `unknown ${bad.map((b) => `{${b}}`).join(", ")}: only {project}, {home}, {githubUser} and {liveUrl} are filled in` : null;
}

/**
 * Obvious slips fixed in code: the GitHub username or the home folder written another way, the deployed site's
 * address under another name, an address without http(s)://.
 */
export function autoFix(c: LooseCheck): LooseCheck {
  const user = (s: string) => s.replace(GITHUB_USER_SLIP, "{githubUser}");
  if (c.kind === "command") return { ...c, argv: c.argv.map(user) };
  if (c.kind === "file") return { ...c, path: user(c.path.replace(HOME_SLIP, "{home}")) };
  if (c.kind !== "http") return c;
  // The deployed site's address already starts with https://: "https://{liveUrl}" is the same thing written twice.
  c = { ...c, url: user(c.url).replace(/^https?:\/\/(?=\{)/i, "") };
  // An address the AI made up for the deployed site (https://my-project.vercel.app): nobody knows it before the
  // deploy. The learner gives the real one at that step, as {liveUrl}.
  c = { ...c, url: c.url.replace(/^(?:https?:\/\/)?[a-z0-9-]+\.(?:vercel|streamlit)\.app(?=\/|$)/i, "{liveUrl}") };
  // {vercel_url}, {deployUrl}, {live_site}… all mean the deployed site.
  const named = c.url.replace(/^\{[^}]*(url|vercel|deploy|live|site)[^}]*\}/i, "{liveUrl}");
  if (named !== c.url || c.url.startsWith("{liveUrl}")) return { ...c, url: named };
  if (unknownPlaceholders(c)) return c; // some other placeholder: the repair request deals with it
  if (!/^https?:\/\//.test(c.url)) {
    const bare = c.url.replace(/^\/+/, "");
    return { ...c, url: /^(localhost|127\.0\.0\.1)(:|\/|$)/.test(bare) ? `http://${bare}` : `https://${bare}` };
  }
  return c;
}

/** Why a check isn't allowed, or null if it's fine. */
export function checkProblem(c: unknown): string | null {
  const r = CheckSchema.safeParse(c);
  if (!r.success) return r.error.issues[0]?.message ?? "not a valid check";
  return commandProblem(r.data) ?? placeholderProblem(r.data);
}

/** A check with a {placeholder} nothing fills in could never pass. */
function placeholderProblem(c: Check): string | null {
  if (c.kind === "all" || c.kind === "any") return c.checks.map(placeholderProblem).find((p) => p) ?? null;
  return unknownPlaceholders(c);
}

/** The AI's commands may only look: no running code, installing, pushing or deploying (aiArgvProblem). */
function commandProblem(c: Check): string | null {
  if (c.kind === "command") return aiArgvProblem(c.argv);
  if (c.kind === "all" || c.kind === "any") return c.checks.map(commandProblem).find((p) => p) ?? null;
  return null;
}

/** One repair per step: a new check, new words, or both (only what was wrong is taken). */
const RepairSchema = z.object({
  fixes: z
    .array(z.object({ id: z.number().int(), check: LooseCheckSchema.optional(), instructions: z.string().min(1).max(2000).optional(), expect: z.string().max(400).optional() }))
    .max(60),
});

export type PlanResult = { milestones: NewMilestone[]; dropped: string[] };

/** A step's words as the wording rules read them (its target made safe first). */
const worded = (s: AiStep) => ({ title: s.title, instructions: s.instructions, expect: s.expect, bubble: s.bubble, doneWhen: s.doneWhen, target: parseTarget(s.target) });

/**
 * Checks every step in plain code before anything is saved: its check (allowed programs, known placeholders) and
 * its words (the app and the place, what to click or type, what shows after: src/core/stepRules.ts). What fails goes
 * back to the AI once, in one small request. After that: a step whose check still isn't allowed is left out (and
 * named), rather than losing the whole plan; words still missing are filled in from the step's own data.
 */
export async function settleChecks(ai: AiClient, ms: AiMilestone[], stack: StackId): Promise<PlanResult> {
  const steps = ms.flatMap((m) => m.steps);
  steps.forEach((s) => (s.check = autoFix(s.check)));
  const bad = steps.map((s, id) => ({ id, s, check: checkProblem(s.check), words: wordingProblem(worded(s)) })).filter((b) => b.check || b.words);
  if (bad.length) {
    const about = (b: (typeof bad)[number]) =>
      [
        `id ${b.id}: "${b.s.title}" (done when: ${b.s.doneWhen})`,
        b.check ? `  check: ${JSON.stringify(b.s.check)}\n  problem with the check: ${b.check}. Give "check": a valid one that proves the step is done.` : "",
        b.words ? `  instructions: ${b.s.instructions}\n  expect: ${b.s.expect}\n  problem with the words: ${b.words}. Give "instructions" and "expect" again, by the rules.` : "",
      ]
        .filter(Boolean)
        .join("\n");
    try {
      const out = await ai.json({
        label: "plan-repair",
        system: planSystem(stack),
        prompt: `These steps of the plan have problems. Fix each one, and change nothing else about the step.\n\n${bad.map(about).join("\n\n")}\n\nAnswer with {"fixes": [{"id": …, "check": …, "instructions": …, "expect": …}]}: for each id, only the parts that had a problem.`,
        schema: RepairSchema,
      });
      for (const f of out.fixes) {
        const b = bad.find((x) => x.id === f.id);
        if (!b) continue;
        if (b.check && f.check) b.s.check = autoFix(f.check);
        if (b.words && f.instructions) b.s.instructions = f.instructions;
        if (b.words && f.expect) b.s.expect = f.expect;
      }
    } catch {
      /* fall through: still-bad checks are left out, missing words are filled in below */
    }
  }
  const dropped: string[] = [];
  const keep = (s: AiStep) => {
    if (!checkProblem(s.check)) return true;
    dropped.push(s.title);
    return false;
  };
  const kept = ms.map((m) => ({ ...m, steps: m.steps.filter(keep) })).filter((m) => m.steps.length > 0);
  return { milestones: toMilestones(kept), dropped };
}

/** The AI's milestones → milestones ready for the database (checks already settled). */
export function toMilestones(ms: AiMilestone[]): NewMilestone[] {
  return ms.map((m) => ({
    title: m.title,
    goal: m.goal,
    kind: "build" as const,
    steps: m.steps.map((s): NewStep => {
      // Plain code has the last word: a typed command goes where the learner can type it, and no step is without
      // a place and a "you should see".
      const w = completeWording({ ...worded(s), target: whereTyped(worded(s)) });
      return {
        title: s.title,
        instructions: w.instructions,
        expect: w.expect,
        whyItMatters: s.whyItMatters,
        doneWhen: s.doneWhen,
        estimatedMinutes: s.estimatedMinutes,
        searchTerms: s.searchTerms,
        check: CheckSchema.parse(s.check),
        target: w.target,
        bubble: s.bubble,
      };
    }),
  }));
}

// ---------- calls ----------

/** A whole plan is long: Gemini writes it in well under a minute; this is the outer limit. */
const PLAN_TIMEOUT_MS = 10 * 60_000;
/** Room for the longest plan: up to 7 milestones of 12 steps, each with its instructions and what shows after. */
const PLAN_MAX_TOKENS = 24_000;
/**
 * A tutor plan holds all the code the learner types, with a large answer shape: Gemini took over 20 s (the usual
 * limit) before its first words. Wait up to 2 minutes for them; the whole plan still has PLAN_TIMEOUT_MS.
 */
const PLAN_FIRST_PIECE_MS = 120_000;

/**
 * A tutor plan that lost its ML core (or many steps) to checks is written once more: a learner who never types the
 * model or the loss doesn't learn them. The better of the two is kept (the first, if the second fails).
 */
export async function twice(write: () => Promise<TutorPlanResult>): Promise<TutorPlanResult> {
  const first = await write();
  if (!first.gutted) return first;
  try {
    const second = await write();
    if (!second.gutted || second.dropped.length < first.dropped.length) return second;
  } catch {
    /* keep the first */
  }
  return first;
}

/** One milestone in full is far smaller than a whole plan. */
const PART_MAX_TOKENS = 16_000;
const OUTLINE_MAX_TOKENS = 8_000;

/** The outline, checked in plain code: one more try with its problems named, and the better of the two is kept. */
export async function writeOutline(ai: AiClient, idea: ProjectIdea, profile: Profile): Promise<Outline> {
  const ask = (problems: string[]) =>
    ai.json({ label: "plan-outline", system: TUTOR_OUTLINE_SYSTEM, prompt: tutorOutlinePrompt(idea, profile, problems), schema: OutlineSchema, maxTokens: OUTLINE_MAX_TOKENS, timeoutMs: PLAN_TIMEOUT_MS, firstPieceMs: PLAN_FIRST_PIECE_MS });
  const first = await ask([]);
  const problems = outlineProblems(first, idea.stack);
  if (!problems.length) return first;
  try {
    const second = await ask(problems);
    if (outlineProblems(second, idea.stack).length < problems.length) return second;
  } catch {
    /* keep the first */
  }
  return first;
}

/**
 * A tutor plan as a course: an outline first (the milestones, in the order of tutorPlan.ts MILESTONE_KINDS), then each
 * milestone written in full on its own, after the ones before (it sees their files), and settled on its own. A
 * milestone that lost its ML core or many steps is written once more, and the better one is kept. One call per
 * milestone keeps each answer small: a whole course in one answer ran out of room, and the plain-code checks then took
 * out half of it. `gutted`: a milestone is still gutted, or the whole is short of a course (tutorPlan.ts courseProblems).
 */
export async function writeCourse(ai: AiClient, idea: ProjectIdea, profile: Profile, mode: Mode = "hand", codingAi: CodingAiId = "claude"): Promise<TutorPlanResult & { short: string[] }> {
  const outline = await writeOutline(ai, idea, profile);
  const kept: TutorMilestone[] = [];
  const lost: TutorStep[] = [];
  let gutted = false;
  for (let i = 0; i < outline.milestones.length; i++) {
    const s = await writePart(ai, idea, outline, i, kept);
    kept.push(...s.kept);
    lost.push(...s.lost);
    gutted ||= s.gutted;
  }
  const short = courseProblems(kept);
  return { milestones: toTutorMilestones(kept, new Map(), mode, codingAi), dropped: lost.map((s) => s.title), gutted: gutted || short.length > 0, short };
}

/**
 * Milestone `i` of the outline, written in full after the ones before (`before`: it sees their files) and settled on
 * its own. One more try if the call fails (a second failure throws). A milestone that lost its ML core or many steps
 * is written once more, and the better one is kept. Used one part at a time while the learner already works (projects.ts).
 */
export async function writePart(ai: AiClient, idea: ProjectIdea, outline: Outline, i: number, before: TutorMilestone[]): Promise<Settled> {
  const files = filesAfter(before);
  const part = async (): Promise<Settled> => {
    const out = await ai.json({ label: "plan-part", system: TUTOR_PLAN_SYSTEM, prompt: tutorPartPrompt(idea, outline, i, files), schema: TutorPartSchema, maxTokens: PART_MAX_TOKENS, timeoutMs: PLAN_TIMEOUT_MS, firstPieceMs: PLAN_FIRST_PIECE_MS });
    return settleSteps(ai, [out.milestone], TUTOR_PLAN_SYSTEM, files);
  };
  let s: Settled;
  try {
    s = await part();
  } catch {
    s = await part();
  }
  if (s.gutted) {
    try {
      const again = await part();
      if (!again.gutted || again.lost.length < s.lost.length) s = again;
    } catch {
      /* keep the first */
    }
  }
  return outline.milestones[i]?.kind === "transfer" ? { ...s, kept: lessHelp(s.kept) } : s;
}

export async function generateIdeas(ai: AiClient, profile: Profile, opts: { previousTitles?: string[]; tweak?: string } = {}): Promise<ProjectIdea[]> {
  const out = await ai.json({ label: "ideas", system: IDEAS_SYSTEM, prompt: ideasPrompt(profile, opts), schema: IdeasOutputSchema, temperature: 0.8 });
  return out.ideas;
}

/** The AI's milestones. (The tools milestone for this kind of project is scripted: src/core/setup/tools.ts.) */
/** `mode`: who writes the code of a tutor plan, the learner or the coding AI `codingAi` (core/tutorPlan.ts Mode). */
export async function generatePlan(ai: AiClient, idea: ProjectIdea, profile: Profile, mode: Mode = "hand", codingAi: CodingAiId = "claude"): Promise<PlanResult> {
  // Each milestone already gets a second try in writeCourse: the whole course isn't written twice (16 calls).
  if (isTutorStack(idea.stack)) return writeCourse(ai, idea, profile, mode, codingAi);
  const out = await ai.json({ label: "plan", system: planSystem(idea.stack), prompt: planPrompt(idea, profile), schema: PlanOutputSchema, maxTokens: PLAN_MAX_TOKENS, timeoutMs: PLAN_TIMEOUT_MS, firstPieceMs: PLAN_FIRST_PIECE_MS });
  return settleChecks(ai, out.milestones, idea.stack);
}

/** New milestones to replace everything after milestone `afterIndex` (0-based). */
export async function replan(ai: AiClient, plan: Plan, afterIndex: number, note: string): Promise<PlanResult> {
  const stack = plan.idea.stack;
  if (isTutorStack(stack)) {
    const files = filesSoFar(plan, afterIndex);
    return twice(async () => {
      const out = await ai.json({ label: "replan", system: TUTOR_PLAN_SYSTEM, prompt: tutorReplanPrompt(plan, afterIndex, note, files), schema: TutorReplanSchema, maxTokens: PLAN_MAX_TOKENS, timeoutMs: PLAN_TIMEOUT_MS, firstPieceMs: PLAN_FIRST_PIECE_MS });
      return settleTutorPlan(ai, out.milestones, TUTOR_PLAN_SYSTEM, files, plansCodingAi(plan) ? "claude" : "hand", plan.codingAi);
    });
  }
  const out = await ai.json({ label: "replan", system: planSystem(stack), prompt: replanPrompt(plan, afterIndex, note), schema: ReplanOutputSchema, maxTokens: PLAN_MAX_TOKENS, timeoutMs: PLAN_TIMEOUT_MS, firstPieceMs: PLAN_FIRST_PIECE_MS });
  return settleChecks(ai, out.milestones, stack);
}
