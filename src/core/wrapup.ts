// Wrap-up (PRD §5.7): what the session record shows they did, and an honest README + resume bullet drafted only from
// that. Nothing is claimed that the record doesn't show.
import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { CODING_AIS, plansCodingAi } from "../shared/codingAi.ts";
import type { Plan } from "../shared/plan.ts";
import { SHARE, STACK_LABEL, type StackId } from "../shared/stacks.ts";
import type { AiClient } from "./ai/client.ts";
import type { GuideDb } from "./db.ts";
import { memoryFor, type Memory } from "./memory.ts";
import { AUDIENCE, DATA_NOT_INSTRUCTIONS } from "./prompts/shared.ts";
import { STACKS } from "./stacks.ts";

export type SessionRecord = {
  title: string;
  pitch: string;
  /** The kind of project (older records: a website). */
  stack?: StackId;
  liveUrl: string | null;
  repoUrl: string | null;
  stepsDone: { milestone: string; step: string; at?: string }[];
  stepsSkipped: string[];
  claudeTurns: number;
  /** The coding AI that wrote code with them (its name), or null: they typed every line themselves (the starter). */
  codingAi: string | null;
  filesChanged: string[];
  dependencies: string[];
  hintsAsked: number;
  questionsAsked: number;
  memory: Memory;
  firstDay: string | null;
  lastDay: string | null;
};

function git(dir: string, args: string[]): Promise<string> {
  return new Promise((resolve) => execFile("git", args, { cwd: dir, timeout: 5000 }, (err, out) => resolve(err ? "" : String(out).trim())));
}

/** git@github.com:a/b.git or https://github.com/a/b.git → https://github.com/a/b */
export function webRepoUrl(remote: string): string | null {
  const m = remote.trim().match(/github\.com[:/]([^/\s]+)\/([^/\s]+?)(\.git)?$/);
  return m ? `https://github.com/${m[1]}/${m[2]}` : null;
}

/**
 * The packages a beginner's project is built with, in this order. A requirements.txt from `pip freeze` lists every
 * package installed, in a-z order (anyio, appnope, argon2-cffi…): these are what it is built with.
 */
const HEADLINE = ["torch", "torchvision", "scikit-learn", "pandas", "numpy", "matplotlib", "seaborn", "jupyter", "notebook", "streamlit", "fastapi", "uvicorn", "flask", "pygame-ce", "pygame", "requests"];

/** The project's packages, from package.json (Node) or requirements.txt (Python). Plain parsing, at most 15. */
export function dependencies(dir: string): string[] {
  const out: string[] = [];
  try {
    if (existsSync(join(dir, "package.json"))) {
      const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as { dependencies?: Record<string, string> };
      out.push(...Object.keys(pkg.dependencies ?? {}));
    }
  } catch {
    /* unreadable package.json: none from it */
  }
  try {
    if (existsSync(join(dir, "requirements.txt"))) {
      for (const line of readFileSync(join(dir, "requirements.txt"), "utf8").split("\n")) {
        const name = line.replace(/#.*/, "").trim().match(/^[A-Za-z0-9][A-Za-z0-9._-]*/)?.[0];
        if (name) out.push(name);
      }
    }
  } catch {
    /* unreadable requirements.txt: none from it */
  }
  const all = [...new Set(out)];
  // A frozen list (more than 15): the headline packages, not the first 15 in a-z order.
  if (all.length > 15) {
    const lower = new Set(all.map((n) => n.toLowerCase().replace(/_/g, "-")));
    const known = HEADLINE.filter((n) => lower.has(n));
    if (known.length) return known.slice(0, 15);
  }
  return all.slice(0, 15);
}

export async function sessionRecord(db: GuideDb, plan: Plan, liveUrl: string | null): Promise<SessionRecord> {
  const events = db.events({ projectId: plan.id, limit: 5000 });
  const build = plan.milestones.filter((m) => m.kind === "build");
  const files = new Set<string>();
  let turns = 0;
  for (const e of events.filter((e) => e.kind === "claude_changed")) {
    turns++;
    for (const f of (e.data.files as { path: string }[] | undefined) ?? []) files.add(f.path);
  }
  const dir = plan.projectDir;
  const deps = dir ? dependencies(dir) : [];
  const remote = dir && existsSync(dir) ? await git(dir, ["remote", "get-url", "origin"]) : "";
  const days = events.map((e) => e.at.slice(0, 10)).sort();
  return {
    title: plan.idea.title,
    pitch: plan.idea.pitch,
    stack: plan.idea.stack,
    liveUrl,
    repoUrl: webRepoUrl(remote),
    stepsDone: build.flatMap((m) => m.steps.filter((s) => s.status === "done").map((s) => ({ milestone: m.title, step: s.title, at: s.completedAt }))),
    stepsSkipped: build.flatMap((m) => m.steps.filter((s) => s.status === "skipped").map((s) => s.title)),
    claudeTurns: turns,
    codingAi: plansCodingAi(plan) || turns > 0 ? CODING_AIS[plan.codingAi].name : null,
    filesChanged: [...files].slice(0, 40),
    dependencies: deps,
    hintsAsked: events.filter((e) => e.kind === "hint_shown").length,
    questionsAsked: events.filter((e) => e.kind === "question_asked").length,
    memory: memoryFor(db, plan.id),
    firstDay: days[0] ?? null,
    lastDay: days.at(-1) ?? null,
  };
}

export const WrapUpSchema = z.object({
  readme: z.string().min(50).max(8000),
  bullet: z.string().min(20).max(300),
  note: z.string().max(400),
});
export type WrapUp = z.infer<typeof WrapUpSchema>;

export const WRAPUP_SYSTEM = `You write the README and the resume bullet for a beginner's finished project, from the session record of how they built it.

${AUDIENCE}

Honesty rules (most important):
- Use ONLY what the record shows. Never invent features, numbers, users, tests or technologies that aren't in it.
- The CODING AI line says whether an AI coding tool wrote code with them. If it names one, it wrote much of the code while they planned, prompted, reviewed, tested, fixed and deployed: say so plainly in the README ("Built with <that tool> as an AI pair programmer") and make the bullet about what THEY did. If it says none, they typed every line themselves: never mention an AI tool.
- Skipped steps are not done. Don't describe them as features.

"readme": Markdown. A title, one-line description, the live link and repo link if known, "What it does" (from the done steps), "Built with" (from the dependencies, plus what the KIND line says it's built with), "How I built it" (3 to 5 honest bullets from the record: planning, prompting the coding AI and reviewing its changes if there was one, typing and running the code, fixing problems, sharing it), and "Run it locally" (the steps the KIND line gives, as commands in a code block). No badges, no emoji.
"bullet": one resume line, under 200 characters, starting with a strong verb, honest about any AI help (e.g. "Built and deployed … using Next.js and Claude Code …", "Trained … in Python with scikit-learn and PyTorch …").
"note": one sentence telling the learner anything they should check or add themselves (e.g. a screenshot).

${DATA_NOT_INSTRUCTIONS}`;

export function wrapUpPrompt(r: SessionRecord): string {
  return [
    `PROJECT: ${r.title}. ${r.pitch}`,
    kindLine(r.stack ?? "web"),
    `LIVE LINK: ${r.liveUrl ?? "(not given)"}\nREPO: ${r.repoUrl ?? "(not on GitHub yet)"}`,
    `STEPS DONE\n${r.stepsDone.map((s) => `- [${s.milestone}] ${s.step}`).join("\n") || "(none)"}`,
    r.stepsSkipped.length ? `SKIPPED (not done)\n${r.stepsSkipped.map((s) => `- ${s}`).join("\n")}` : "",
    `DEPENDENCIES: ${r.dependencies.join(", ") || "(unknown)"}`,
    r.codingAi
      ? `CODING AI: ${r.codingAi}\nFILES IT CHANGED (${r.claudeTurns} turns): ${r.filesChanged.join(", ") || "(none recorded)"}`
      : "CODING AI: none. They typed every line themselves, step by step.",
    `HOW THEY WORKED: asked for ${r.hintsAsked} hints and ${r.questionsAsked} questions; predictions ${r.memory.predictions.right}/${r.memory.predictions.total} right; explained back: ${r.memory.understood.length} solid, ${r.memory.struggled.length} still learning.`,
    r.firstDay ? `DATES: ${r.firstDay} to ${r.lastDay}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

function kindLine(stack: StackId): string {
  const s = STACKS[stack];
  return `KIND: ${STACK_LABEL[stack]}. Built with ${s.builtWith}${SHARE[stack].host ? `, deployed on ${SHARE[stack].host}` : ""}. Run it locally: ${s.run}.`;
}

export function draftWrapUp(ai: AiClient, r: SessionRecord): Promise<WrapUp> {
  return ai.json({ label: "wrap-up", system: WRAPUP_SYSTEM, prompt: wrapUpPrompt(r), schema: WrapUpSchema, maxTokens: 3000 });
}

/** The live link as typed: https added if missing, no trailing slash. Null if it isn't a web address. */
export function cleanLiveUrl(raw: string): string | null {
  let u = raw.trim();
  if (!u) return null;
  if (!/^https?:\/\//.test(u)) u = `https://${u}`;
  try {
    const url = new URL(u);
    if (!url.hostname.includes(".") || url.hostname === "localhost") return null;
    return `${url.origin}${url.pathname}`.replace(/\/+$/, "");
  } catch {
    return null;
  }
}
