// The one place features call the AI. Two kinds of call:
//  - json(): structured output, checked with zod; if the answer doesn't fit, ask once more saying what was wrong
//    (Buildpath's rule), then give up with a clear error.
//  - stream(): text that arrives piece by piece, timed, because PRD §4 wants first words in under 1.5 s.
// Which model answers is the provider's business; this file doesn't care.
import type { ZodType } from "zod";
import { toGeminiSchema } from "./gemini-schema.ts";
import { AiError, type ChatMessage, type ModelProvider } from "./provider.ts";
import { DEFAULT_CODING_AI, nameCodingAi, type CodingAiId } from "../../shared/codingAi.ts";

export type AiTiming = {
  /** From sending the request to the first piece of text (what the user waits for). */
  firstPieceMs: number | null;
  totalMs: number;
  chars: number;
};

export type StreamResult = { text: string; timing: AiTiming };

/** Waits before retrying an overloaded model (503). */
const BUSY_RETRY_MS = [2000, 5000];
/**
 * Waits before retrying a structured call after a rate limit (429), when Google doesn't say how long. A course is about
 * 10 calls in a row (planner.ts writeCourse), more than a free key's calls per minute. Streamed answers (the hotkey's
 * help) aren't retried: the learner is waiting. A wait longer than RATE_MAX_WAIT_MS (a daily limit) isn't either.
 */
const RATE_RETRY_MS = [20_000, 40_000, 60_000];
const RATE_MAX_WAIT_MS = 90_000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class AiClient {
  private provider: () => ModelProvider | null;
  private model: () => string;
  /** Called after every call, for the event log and the speed numbers. */
  private onTiming?: (label: string, timing: AiTiming, provider: string) => void;
  /** Called when a call fails for good (after any retries), for the event log. */
  private onError?: (label: string, code: AiError["code"], message: string, provider: string) => void;
  private sleep: (ms: number) => Promise<unknown>;
  /** The coding AI of the project being worked on: the prompts name it (they're written saying "Claude Code"). */
  private codingAi: () => CodingAiId;
  /** Other models to try, best first, when one has used up its calls for the day (each model has its own quota). */
  private fallbacks?: (current: string) => Promise<string[]>;
  /** Told when calls move to another model, so Settings can say so. */
  private onSwitch?: (from: string, to: string, why: string) => void;
  /** Models whose quota is used up, and until when. */
  private spent = new Map<string, number>();

  constructor(o: {
    provider: () => ModelProvider | null;
    model: () => string;
    onTiming?: (label: string, timing: AiTiming, provider: string) => void;
    onError?: (label: string, code: AiError["code"], message: string, provider: string) => void;
    sleep?: (ms: number) => Promise<unknown>;
    codingAi?: () => CodingAiId;
    fallbacks?: (current: string) => Promise<string[]>;
    onSwitch?: (from: string, to: string, why: string) => void;
  }) {
    this.fallbacks = o.fallbacks;
    this.onSwitch = o.onSwitch;
    this.provider = o.provider;
    this.model = o.model;
    this.codingAi = o.codingAi ?? (() => DEFAULT_CODING_AI);
    this.onTiming = o.onTiming;
    this.onError = o.onError;
    this.sleep = o.sleep ?? sleep;
  }

  /** The model to call: the chosen one, or, while its quota is used up, the first fallback that isn't. */
  private async pick(): Promise<string> {
    const now = Date.now();
    for (const [m, until] of this.spent) if (until <= now) this.spent.delete(m);
    const main = this.model();
    if (!this.spent.has(main)) return main;
    for (const m of (await this.fallbacks?.(main).catch(() => [])) ?? []) if (!this.spent.has(m)) return m;
    return main;
  }

  /**
   * A daily limit, or a limit of 0, doesn't pass by waiting: mark the model used up (for 6 hours; Google resets daily
   * quotas at midnight Pacific time) and say whether another model can take the call.
   */
  private async switched(model: string, e: unknown): Promise<boolean> {
    if (!(e instanceof AiError) || e.code !== "rate-limited" || (e.quota !== "day" && e.quota !== "none")) return false;
    this.spent.set(model, Date.now() + 6 * 3600_000);
    const next = await this.pick();
    if (next === model || this.spent.has(next)) return false;
    this.onSwitch?.(model, next, e.message);
    return true;
  }

  /** Plain code: "Claude Code" in a prompt becomes the project's own coding AI. */
  private named(text: string): string {
    const id = this.codingAi();
    return id === DEFAULT_CODING_AI ? text : nameCodingAi(text, id);
  }

  /** Which AI answers right now ("gemini", "mock"), or null if none is set up. */
  providerName(): string | null {
    return this.provider()?.name ?? null;
  }

  private need(label: string): ModelProvider {
    const p = this.provider();
    if (!p) throw this.failed(label, new AiError("bad-key", "No AI is set up yet. Add a Gemini API key in Settings."), "none");
    return p;
  }

  /** Reports a call that failed for good, and returns the error to throw. */
  private failed(label: string, e: unknown, provider: string): unknown {
    const err = e instanceof AiError ? e : null;
    this.onError?.(label, err?.code ?? "failed", (e as Error)?.message?.slice(0, 300) ?? String(e), provider);
    return e;
  }

  /** Streams a reply. `onText` gets each piece; return false from it to stop early. */
  async stream(o: {
    label: string;
    system: string;
    messages: ChatMessage[];
    onText?: (piece: string) => boolean | void;
    maxTokens?: number;
    temperature?: number;
  }): Promise<StreamResult> {
    const p = this.need(o.label);
    for (let attempt = 0; ; attempt++) {
      const t0 = performance.now();
      let first: number | null = null;
      const model = await this.pick();
      try {
        const text = await p.stream(
          {
            model,
            messages: [{ role: "system" as const, content: o.system }, ...o.messages].map((m): ChatMessage => ({ ...m, content: this.named(m.content) })),
            maxTokens: o.maxTokens,
            temperature: o.temperature,
          },
          (piece) => {
            first ??= performance.now() - t0;
            return o.onText?.(piece);
          },
        );
        const timing = { firstPieceMs: first === null ? null : Math.round(first), totalMs: Math.round(performance.now() - t0), chars: text.length };
        this.onTiming?.(o.label, timing, p.name);
        return { text, timing };
      } catch (e) {
        // Only retry if nothing was shown yet: a half-shown answer can't be restarted invisibly.
        if (e instanceof AiError && e.code === "busy" && first === null && attempt < BUSY_RETRY_MS.length) {
          await this.sleep(e.retryAfterMs ?? BUSY_RETRY_MS[attempt]);
          continue;
        }
        if (first === null && (await this.switched(model, e))) {
          attempt--;
          continue;
        }
        throw this.failed(o.label, e, p.name);
      }
    }
  }

  /** Structured output, validated with `schema`. One corrected retry, then a clear error. */
  async json<T>(o: { label: string; system: string; prompt: string; schema: ZodType<T>; temperature?: number; maxTokens?: number; timeoutMs?: number; /** Gemini: how long to wait for the first words. */ firstPieceMs?: number; }): Promise<T> {
    const p = this.need(o.label);
    const jsonSchema = toGeminiSchema(o.schema) as object;
    let prompt = o.prompt;
    let problem = "";
    for (let attempt = 1; attempt <= 2; attempt++) {
      const t0 = performance.now();
      let text: string;
      for (let busy = 0, limited = 0; ; busy++) {
        const model = await this.pick();
        try {
          text = await p.chat({
            model,
            messages: [
              { role: "system", content: this.named(o.system) },
              { role: "user", content: this.named(prompt) },
            ],
            schema: jsonSchema,
            temperature: o.temperature,
            maxTokens: o.maxTokens,
            timeoutMs: o.timeoutMs,
            firstPieceMs: o.firstPieceMs,
          });
          break;
        } catch (e) {
          if (e instanceof AiError && e.code === "busy" && busy < BUSY_RETRY_MS.length) {
            await this.sleep(e.retryAfterMs ?? BUSY_RETRY_MS[busy]);
            continue;
          }
          if (await this.switched(model, e)) {
            busy--;
            continue;
          }
          if (e instanceof AiError && e.code === "rate-limited" && e.quota !== "day" && e.quota !== "none" && limited < RATE_RETRY_MS.length) {
            const wait = e.retryAfterMs ?? RATE_RETRY_MS[limited]!;
            if (wait <= RATE_MAX_WAIT_MS) {
              limited++;
              busy--; // a rate limit doesn't use up the busy retries
              await this.sleep(wait + 1000);
              continue;
            }
          }
          throw this.failed(o.label, e, p.name);
        }
      }
      this.onTiming?.(o.label, { firstPieceMs: null, totalMs: Math.round(performance.now() - t0), chars: text.length }, p.name);
      const parsed = parseAnswer(text, o.schema);
      if ("data" in parsed) return parsed.data;
      problem = parsed.problem;
      prompt = `${o.prompt}\n\nIMPORTANT: your previous answer was rejected because ${parsed.problem}. Answer again with ONLY valid JSON that follows the required structure exactly.`;
    }
    throw this.failed(o.label, new AiError("bad-output", `The AI sent back something we couldn't use (${problem.slice(0, 160)}). Please try again.`), p.name);
  }
}

/** Reads the model's answer as JSON and checks it against the schema (from Buildpath). */
export function parseAnswer<T>(text: string, schema: ZodType<T>): { data: T } | { problem: string } {
  // Models sometimes wrap JSON in ```json fences even when told not to.
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  let json: unknown;
  try {
    json = JSON.parse(cleaned);
  } catch {
    return { problem: "the reply was not valid JSON" };
  }
  const result = schema.safeParse(json);
  if (result.success) return { data: result.data };
  const issue = result.error.issues[0];
  return { problem: `${issue.path.join(".") || "(root)"}: ${issue.message}` };
}
