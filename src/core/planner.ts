// Project ideas and build plans from the AI, checked before anything is saved. The AI never writes ids, statuses or
// copy text, and every check it writes must pass the same rules as a hand-written one (allowed programs only).
import { z } from "zod";
import {
  AppCheckSchema,
  CheckSchema,
  FileCheckSchema,
  GitCheckSchema,
  HttpCheckSchema,
  CommandCheckSchema,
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
import { TARGET_NAMES } from "./prompts/shared.ts";

// ---------- what the AI must return ----------

export const IdeasOutputSchema = z.object({
  ideas: z.array(ProjectIdeaSchema.extend({ mock: IdeaMockSchema })).length(3),
});

/** Checks the AI may write: one level deep (no all/any), so Gemini's schema stays simple. */
const AiCheckSchema = z.discriminatedUnion("kind", [CommandCheckSchema, FileCheckSchema, HttpCheckSchema, GitCheckSchema, AppCheckSchema]);

const AiStepSchema = z.object({
  title: z.string().min(1).max(120),
  instructions: z.string().min(1).max(2000),
  whyItMatters: z.string().max(1000),
  doneWhen: z.string().min(1).max(500),
  estimatedMinutes: z.number().positive().max(600),
  searchTerms: z.array(z.string().min(1).max(80)).max(3),
  check: AiCheckSchema,
  target: z.enum(["none", ...TARGET_NAMES]),
  bubble: z.string().min(1).max(140),
});

const AiMilestoneSchema = z.object({
  title: z.string().min(1).max(120),
  goal: z.string().max(500),
  steps: z.array(AiStepSchema).min(3).max(8),
});

export const PlanOutputSchema = z.object({ milestones: z.array(AiMilestoneSchema).min(3).max(7) });
export const ReplanOutputSchema = z.object({ milestones: z.array(AiMilestoneSchema).min(1).max(7) });

type AiMilestone = z.infer<typeof AiMilestoneSchema>;

/** The AI's milestones → milestones ready for the database. */
export function toMilestones(ms: AiMilestone[]): NewMilestone[] {
  return ms.map((m) => ({
    title: m.title,
    goal: m.goal,
    kind: "build" as const,
    steps: m.steps.map(
      (s): NewStep => ({
        title: s.title,
        instructions: s.instructions,
        whyItMatters: s.whyItMatters,
        doneWhen: s.doneWhen,
        estimatedMinutes: s.estimatedMinutes,
        searchTerms: s.searchTerms,
        check: CheckSchema.parse(s.check),
        target: s.target === "none" ? undefined : { name: s.target },
        bubble: s.bubble,
      }),
    ),
  }));
}

// ---------- calls ----------

/** A whole plan is long: Gemini writes it in well under a minute, a small local model can take many minutes. */
const PLAN_TIMEOUT_MS = 10 * 60_000;

export async function generateIdeas(ai: AiClient, profile: Profile, opts: { previousTitles?: string[]; tweak?: string } = {}): Promise<ProjectIdea[]> {
  const out = await ai.json({ label: "ideas", system: IDEAS_SYSTEM, prompt: ideasPrompt(profile, opts), schema: IdeasOutputSchema, temperature: 0.8 });
  return out.ideas;
}

export async function generatePlan(ai: AiClient, idea: ProjectIdea, profile: Profile): Promise<NewMilestone[]> {
  const out = await ai.json({ label: "plan", system: planSystem(), prompt: planPrompt(idea, profile), schema: PlanOutputSchema, maxTokens: 16_000, timeoutMs: PLAN_TIMEOUT_MS });
  return toMilestones(out.milestones);
}

/** New milestones to replace everything after milestone `afterIndex` (0-based). */
export async function replan(ai: AiClient, plan: Plan, afterIndex: number, note: string): Promise<NewMilestone[]> {
  const out = await ai.json({ label: "replan", system: planSystem(), prompt: replanPrompt(plan, afterIndex, note), schema: ReplanOutputSchema, maxTokens: 16_000, timeoutMs: PLAN_TIMEOUT_MS });
  return toMilestones(out.milestones);
}
