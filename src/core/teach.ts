// The teaching layer (PRD §5.5): AI calls with their output checked, and the rule-based stuck detector.
import { z } from "zod";
import { CODING_AIS, NAMES_CODING_AI, plansCodingAi } from "../shared/codingAi.ts";
import type { Check, Milestone, Plan, Step } from "../shared/plan.ts";
import type { AiClient, StreamResult } from "./ai/client.ts";
import { diffPriority, type FileChange } from "./observe/snapshot.ts";
import { riskyCommand, WAITING_SAY, type Seen } from "./observe/trouble.ts";
import {
  askPrompt,
  askSystem,
  EXPLAIN_BACK_ASK_SYSTEM,
  EXPLAIN_BACK_CHECK_SYSTEM,
  explainBackAsk,
  explainBackCheck,
  explainPrompt,
  explainSystem,
  hintPrompt,
  hintSystem,
  PREDICT_SYSTEM,
  predictPrompt,
  PROMPT_HELP_SYSTEM,
  promptHelpPrompt,
  TROUBLE_SYSTEM,
  troublePrompt,
  where,
  type Dial,
  type HintLevel,
} from "./prompts/teach.ts";

export const PromptHelpSchema = z.object({ prompt: z.string().min(10).max(1200), tip: z.string().min(1).max(300) });
export type PromptHelp = z.infer<typeof PromptHelpSchema>;

export const PredictSchema = z.object({
  question: z.string().min(5).max(200),
  options: z.array(z.string().min(1).max(120)).length(3),
  answer: z.number().int().min(0).max(2),
  why: z.string().min(1).max(300),
});
export type Predict = z.infer<typeof PredictSchema>;

export const ExplainBackQuestionSchema = z.object({ question: z.string().min(5).max(200) });
export const ExplainBackVerdictSchema = z.object({ verdict: z.enum(["solid", "partly", "not yet"]), reply: z.string().min(1).max(500) });
export type ExplainBackVerdict = z.infer<typeof ExplainBackVerdictSchema>;

/**
 * Plain code before the AI: when only lockfiles, images, fonts or other machine-made files changed (they ran
 * `npm install`, or added a logo), there's no code to explain, so the words are fixed and no AI call is made.
 * Null = some real code changed: ask the AI.
 */
export function plainExplanation(files: Pick<FileChange, "path">[]): string | null {
  if (!files.length || files.some((f) => diffPriority(f.path) < 2)) return null;
  const names = files.slice(0, 3).map((f) => f.path.split("/").pop()).join(", ") + (files.length > 3 ? ` and ${files.length - 3} more` : "");
  if (files.every((f) => diffPriority(f.path) === 3))
    return `Only machine-written files changed (${names}). Tools write these for you (installing packages does), so nothing here needs reading.`;
  return `Only images, fonts or generated files changed (${names}). There's no code to read here.`;
}

export function explainChange(
  ai: AiClient,
  o: { plan: Plan; step: Step | null; files: FileChange[]; diff: string; truncated: boolean; dial: Dial; memory?: string; onText: (piece: string) => void },
): Promise<StreamResult> {
  return ai.stream({
    label: "explain-change",
    system: explainSystem(o.dial),
    messages: [{ role: "user", content: explainPrompt(where(o.plan, o.step, o.memory), o.files, o.diff, o.truncated) }],
    onText: o.onText,
    maxTokens: o.dial === "line" ? 500 : 220,
  });
}

/**
 * Steps where they ask the coding AI for something get a prompt to copy: build steps only (setup is scripted), and
 * only when the step names a coding AI (Claude Code, Codex), in its words or its bubble (not "run npm run dev").
 */
export function wantsPrompt(plan: Pick<Plan, "milestones">, step: Step): boolean {
  const isBuild = plan.milestones.find((m) => m.steps.some((s) => s.id === step.id))?.kind === "build";
  return isBuild && NAMES_CODING_AI.test(`${step.title} ${step.instructions} ${step.bubble}`);
}

/**
 * A change seen in the project counts as the coding AI's turn (recorded, explained by the AI) only in a plan that has a
 * coding AI (not the starter), and, for one without hooks (Codex: a quiet moment ends a "turn"), only on a step that
 * asks it for something. Otherwise it is the learner's own typing.
 */
export function isCodingAiTurn(plan: Pick<Plan, "milestones" | "codingAi">, step: Step | null): boolean {
  if (!plansCodingAi(plan)) return false;
  return CODING_AIS[plan.codingAi].hooks || !step || wantsPrompt(plan, step);
}

export function promptHelp(ai: AiClient, plan: Plan, step: Step): Promise<PromptHelp> {
  return ai.json({ label: "prompt-help", system: PROMPT_HELP_SYSTEM, prompt: promptHelpPrompt(where(plan, step)), schema: PromptHelpSchema, temperature: 0.4 });
}

export function hint(
  ai: AiClient,
  o: {
    plan: Plan;
    step: Step;
    level: HintLevel;
    dial: Dial;
    waiting: string;
    minutesOnStep: number;
    lastChangeFiles: string[];
    question?: string;
    sameErrorTwice?: string;
    memory?: string;
    /** Their files the step is about, as they are now. */
    code?: { file: string; text: string }[];
    /** The text on their screen (the focused window: often the terminal with an error). */
    screen?: string;
    onText: (p: string) => void;
  },
): Promise<StreamResult> {
  return ai.stream({
    label: `hint-${o.level}`,
    system: hintSystem(o.level, o.dial, !plansCodingAi(o.plan)),
    messages: [{ role: "user", content: hintPrompt({ ...o, context: where(o.plan, o.step, o.memory) }) }],
    onText: o.onText,
    maxTokens: o.level === "show" ? 350 : 220,
  });
}

export async function predictQuestion(ai: AiClient, plan: Plan, step: Step): Promise<Predict> {
  return ai.json({ label: "predict", system: PREDICT_SYSTEM, prompt: predictPrompt(where(plan, step)), schema: PredictSchema, temperature: 0.6 });
}

export async function explainBackQuestion(ai: AiClient, plan: Plan, m: Milestone): Promise<string> {
  return (await ai.json({ label: "explain-back-ask", system: EXPLAIN_BACK_ASK_SYSTEM, prompt: explainBackAsk(plan, m), schema: ExplainBackQuestionSchema })).question;
}

export function checkExplainBack(ai: AiClient, plan: Plan, question: string, answer: string): Promise<ExplainBackVerdict> {
  return ai.json({ label: "explain-back-check", system: EXPLAIN_BACK_CHECK_SYSTEM, prompt: explainBackCheck(plan, question, answer), schema: ExplainBackVerdictSchema, temperature: 0.1 });
}

// ---------- what the tutor looks at ----------

/** Files a learner writes and reads (code, notes, settings), not data or pictures. */
const TEXT_FILE = /\.(py|md|txt|json|toml|cfg|ini|ya?ml|js|ts|tsx|jsx|html|css|sh|swift|r|sql)$/i;

/**
 * The learner's files a step is about: the text files under the project its check looks at ("{project}/net.py" →
 * "net.py"), first seen first. A step's own output (metrics.json from a run) counts too: it shows what the run did.
 */
/** `command`: the step's command (".venv/bin/python plot.py"): the files it runs come first. */
export function stepFiles(check: Check, command?: string): string[] {
  const out: string[] = [];
  for (const m of (command ?? "").matchAll(/(?:^|[\s/])([\w-]+\.py)\b/g)) if (!out.includes(m[1]!)) out.push(m[1]!);
  const add = (path: string) => {
    const m = /^\{project\}\/([\w./-]+)$/.exec(path);
    if (m && !m[1]!.includes("..") && TEXT_FILE.test(m[1]!) && !out.includes(m[1]!)) out.push(m[1]!);
  };
  const walk = (c: Check) => {
    if (c.kind === "all" || c.kind === "any") c.checks.forEach(walk);
    else if (c.kind === "file") {
      add(c.path);
      if (c.newerThan) add(c.newerThan);
    } else if (c.kind === "command") c.argv.forEach(add);
  };
  walk(check);
  return out;
}

// ---------- an error in the terminal (the guide adapts: the step stays, the bubble says what to do first) ----------

export const TroubleSchema = z.object({ isError: z.boolean(), say: z.string().max(400), command: z.string().max(300) });

/** What the bubble says about an error: the words, and a command to copy when one command fixes it. Null: not an error after all. */
export type TroubleHelp = { say: string; command?: string };

type SeenError = Extract<Seen, { kind: "error" }>;

/** Shown when the AI can't be asked (not set up, or it failed): the error is named, and the hotkey is offered. */
export function plainTrouble(e: Pick<SeenError, "line">): TroubleHelp {
  const line = e.line.length > 90 ? `${e.line.slice(0, 87)}…` : e.line;
  return { say: `That gave an error: "${line}". Check what you typed for a typo and try again. Still stuck? Press Option-G and ask Gaide about it.` };
}

/** Plain code before the AI: errors with one known answer need no AI call. Null = ask the AI. */
export function knownTrouble(e: SeenError): TroubleHelp | null {
  return e.waiting ? { say: WAITING_SAY } : null;
}

/**
 * Asks the AI what to say about an error in the terminal. The answer is checked by plain code: a fix that could
 * destroy work is never offered (the plain words are shown instead), and a command is only kept when it's one line.
 */
export async function troubleHelp(
  ai: AiClient,
  o: { plan: Plan; step: Step; app: string; stepCommand?: string; error: SeenError; memory?: string },
): Promise<TroubleHelp | null> {
  const r = await ai.json({
    label: "trouble",
    system: TROUBLE_SYSTEM,
    prompt: troublePrompt({ context: where(o.plan, o.step, o.memory), app: o.app, stepCommand: o.stepCommand, line: o.error.line, excerpt: o.error.excerpt, times: o.error.times }),
    schema: TroubleSchema,
    temperature: 0.2,
    maxTokens: 300,
  });
  if (!r.isError) return null;
  const say = r.say.replace(/\s+/g, " ").trim();
  const command = r.command.trim();
  if (!say || riskyCommand(command) || riskyCommand(say)) return plainTrouble(o.error);
  return command ? { say, command } : { say };
}

// ---------- stuck detection (PRD §5.5: no progress for 5 minutes, or the same error twice) ----------

/** A check result that means "something is broken" rather than "not done yet". */
/**
 * The learner's files the tutor would read but can't see as they are: Gaide reads files from the disk, and lines typed
 * but not saved aren't there yet. A file that is empty on disk (a new file before ⌘S), or one VS Code's window title
 * marks as changed ("● look.py — digits"). Plain code: asking an AI about an empty file only gets "your file is empty".
 */
export function unsavedFiles(code: { file: string; text: string }[], windowTitle?: string): string[] {
  const dirty = /^\s*●\s*(.+?)(?:\s+[—-]\s+|$)/.exec(windowTitle ?? "")?.[1]?.trim();
  return code.filter((c) => c.text.trim() === "" || c.file === dirty || c.file.endsWith(`/${dirty}`)).map((c) => c.file);
}

/**
 * A run step that can't finish: its script doesn't save the file the step waits for. When an earlier step that writes
 * that script was skipped, that is why: say which one, and how to go back. Plain code, before any AI (an AI saw only
 * the file, and guessed). Null: nothing to say (the AI is asked as usual).
 */
export function missedStep(plan: Pick<Plan, "milestones">, step: Step, code: { file: string; text: string }[]): string | null {
  const c = step.check;
  if (c.kind !== "file" || !c.newerThan) return null;
  const makes = /^\{project\}\/([\w.-]+)$/.exec(c.path)?.[1];
  const script = /^\{project\}\/([\w.-]+\.py)$/.exec(c.newerThan)?.[1];
  const text = code.find((f) => f.file === script)?.text;
  if (!makes || !script || text === undefined || text.includes(makes)) return null;
  const all = plan.milestones.flatMap((m) => m.steps);
  const here = all.findIndex((s) => s.id === step.id);
  const writesIt = (s: Step) => JSON.stringify(s.check).includes(`{project}/${script}`) && !!s.copyText && s.copyText.includes(makes);
  const i = all.findIndex((s, k) => k < here && s.status === "skipped" && writesIt(s));
  if (i < 0) return null;
  return `${script} doesn't save ${makes} yet, so running it can't make it. The lines that save it are in step ${i + 1}, "${all[i]!.title}", which was skipped. In Gaide's window, open Plan, click that step and choose Do This Step.`;
}

/** Said on the card in place of an AI answer when the files aren't saved (see unsavedFiles). */
export function saveFirst(files: string[]): string {
  const names = files.join(" and ");
  return `Gaide reads your files after you save them, and ${names} ${files.length > 1 ? "aren't" : "isn't"} saved yet. In VS Code, press ⌘S: the white dot on the file's tab goes away. Then ask again.`;
}

export function looksLikeError(detail: string): boolean {
  return /answered [45]\d\d|failed \(exit|didn't answer|isn't installed/.test(detail);
}

export type StuckReason = { kind: "slow"; minutes: number } | { kind: "same-error"; detail: string };

export class StuckDetector {
  private stepId: string | null = null;
  private lastProgress = 0;
  private errors = new Map<string, number>();
  private lastError = "";
  private reported = new Set<string>();
  private readonly now: () => number;
  private readonly slowMs: number;

  constructor(o: { now?: () => number; slowMs?: number } = {}) {
    this.now = o.now ?? Date.now;
    this.slowMs = o.slowMs ?? 5 * 60_000;
  }

  /** A new current step. */
  step(stepId: string | null) {
    if (stepId === this.stepId) return;
    this.stepId = stepId;
    this.lastProgress = this.now();
    this.errors.clear();
    this.lastError = "";
    this.reported.clear();
  }

  /** The learner did something (files changed, Claude finished a turn). */
  progress() {
    this.lastProgress = this.now();
  }

  /**
   * The step's check said `detail`. Returns "same-error" when an error comes back after the learner changed
   * something (seen twice, separated by activity), once per error.
   */
  checked(detail: string): StuckReason | null {
    if (!looksLikeError(detail)) {
      this.lastError = "";
      return null;
    }
    if (detail === this.lastError) return null; // still the same failure, no new attempt yet
    this.lastError = detail;
    const n = (this.errors.get(detail) ?? 0) + 1;
    this.errors.set(detail, n);
    if (n >= 2 && !this.reported.has(`err:${detail}`)) {
      this.reported.add(`err:${detail}`);
      return { kind: "same-error", detail };
    }
    return null;
  }

  /** Something changed after an error: the next time it shows up counts as a second time. */
  attempted() {
    this.lastError = "";
    this.progress();
  }

  /** Call every so often: "slow" once, after 5 minutes with no progress on a step. */
  tick(): StuckReason | null {
    if (!this.stepId || this.reported.has("slow")) return null;
    const idle = this.now() - this.lastProgress;
    if (idle < this.slowMs) return null;
    this.reported.add("slow");
    return { kind: "slow", minutes: Math.round(idle / 60_000) };
  }

  minutesOnStep(): number {
    return Math.max(0, Math.round((this.now() - this.lastProgress) / 60_000));
  }
}

/** PRD §5.8: a question about what's on screen. Follow-ups carry the earlier turns. */
export function askAboutScreen(
  ai: AiClient,
  o: {
    plan: Plan | null;
    step: Step | null;
    dial: Dial;
    memory?: string;
    screen: { app: string; window?: string; text?: string; selected?: string };
    question: string;
    /** What Gaide's check of the current step says now. */
    checkNow?: string;
    history: { role: "user" | "assistant"; content: string }[];
    onText: (piece: string) => void;
  },
): Promise<StreamResult> {
  const context = o.plan ? where(o.plan, o.step, o.memory) : "They haven't picked a project yet.";
  const first = askPrompt({ context, ...o.screen, question: o.question, checkNow: o.checkNow });
  return ai.stream({
    label: "ask",
    system: askSystem(o.dial),
    messages: o.history.length ? [...o.history, { role: "user", content: o.question }] : [{ role: "user", content: first }],
    onText: o.onText,
    maxTokens: o.dial === "line" ? 600 : 350,
  });
}

/** The first question's full prompt (kept so follow-ups can repeat it as history). */
export function firstAskMessage(o: { plan: Plan | null; step: Step | null; memory?: string; screen: { app: string; window?: string; text?: string; selected?: string }; question: string; checkNow?: string }) {
  const context = o.plan ? where(o.plan, o.step, o.memory) : "They haven't picked a project yet.";
  return askPrompt({ context, ...o.screen, question: o.question, checkNow: o.checkNow });
}
