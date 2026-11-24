// Where the AI runs (from Gloss). Every model call goes through one `ModelProvider`, so the place the model runs
// can be swapped without touching the features that use it: Gemini in the cloud (the model is set in Settings), or the
// pretend AI in tests. client.ts holds the retry and timing logic; this file only moves bytes.
import { redact } from "./redact.ts";

export type ChatMessage = { role: "system" | "user" | "assistant"; content: string; images?: string[] };

export type ChatRequest = {
  model: string;
  messages: ChatMessage[];
  /** JSON schema the reply must follow (the reply is still returned as text; client.ts parses it). */
  schema?: object;
  think?: boolean;
  temperature?: number;
  /** Longest reply, in tokens. */
  maxTokens?: number;
  stop?: string[];
  timeoutMs?: number;
  /** Gemini: how long to wait for the first words (a long JSON answer, like a whole plan, can take a while to start). */
  firstPieceMs?: number;
};

/** Why a call failed, in words a person can act on. */
export class AiError extends Error {
  readonly code: "model-missing" | "bad-output" | "failed" | "offline" | "rate-limited" | "bad-key" | "busy";
  /** For "rate-limited": how long the provider asked us to wait, if it said. */
  readonly retryAfterMs?: number;
  /** For "rate-limited": which limit, when Google said. "day" and "none" (a limit of 0) don't pass by waiting. */
  readonly quota?: "minute" | "day" | "none";
  constructor(code: AiError["code"], message: string, retryAfterMs?: number, quota?: AiError["quota"]) {
    super(message);
    this.code = code;
    this.retryAfterMs = retryAfterMs;
    this.quota = quota;
  }
}

export interface ModelProvider {
  readonly name: string;
  /** One reply, all at once. */
  chat(req: ChatRequest): Promise<string>;
  /**
   * One reply, piece by piece. `onText` gets each new piece; returning `false` stops the reply early
   * (used to cut off a model that starts repeating itself). Resolves with everything received.
   */
  stream(req: ChatRequest, onText: (piece: string) => boolean | void): Promise<string>;
  /** Models available, or null if the provider can't be reached. */
  models(): Promise<string[] | null>;
}

/**
 * Gemini replies must start within this long, or we give up. 20 s stopped tutor answers (with the learner's files and
 * screen) twice in one evening, and idea pictures took up to 10 s to start: 45 s.
 */
const FIRST_PIECE_MS = 45_000;
/**
 * A JSON answer (ideas, a plan) can be slow to start: the 20 s limit stopped idea suggestions that took a bit longer
 * than usual (they take 10 to 15 s in all). The stall limit and the whole request's time limit still apply.
 */
const JSON_FIRST_PIECE_MS = 60_000;
/** Once started, a reply that goes quiet this long has stalled (Gemini normally sends pieces every ~0.1 s). */
const STALL_MS = 15_000;
/** Longest reply we'll accept (a model stuck repeating itself shouldn't run until the timeout). */
const MAX_REPLY_CHARS = 120_000;

/**
 * Google's 429 reply names the limit that was hit (a QuotaFailure with an id like
 * "GenerateRequestsPerDayPerProjectPerModel-FreeTier" and its size), after a long sentence that says nothing.
 * Plain words for it, or null when the reply doesn't say.
 */
export function quotaWords(body: string, model: string): string | null {
  return quotaInfo(body, model)?.words ?? null;
}

function quotaInfo(body: string, model: string): { words: string; per?: AiError["quota"] } | null {
  let v: { quotaId?: string; quotaValue?: string; quotaDimensions?: { model?: string } } | undefined;
  try {
    const details = (JSON.parse(body) as { error?: { details?: { violations?: (typeof v)[] }[] } }).error?.details ?? [];
    v = details.flatMap((d) => d.violations ?? [])[0];
  } catch {
    return null;
  }
  if (!v?.quotaId) return null;
  const id = v.quotaId;
  const which = v.quotaDimensions?.model ?? model;
  const free = /FreeTier/i.test(id) ? "free " : "";
  const what = /Token/i.test(id) ? "words (tokens)" : "requests";
  const size = Number(v.quotaValue);
  if (v.quotaValue !== undefined && size === 0)
    return { per: "none", words: `Google gives this key no ${free}use of ${which} (its limit is 0). Pick another model in Settings, or turn on billing for the key in Google AI Studio.` };
  if (/PerDay/i.test(id))
    return { per: "day", words: `This key used up its ${free}${what} for today on ${which}${size ? ` (${size} a day)` : ""}. It resets tomorrow. Or pick another model in Settings, or turn on billing for the key in Google AI Studio.` };
  if (/PerMinute/i.test(id)) return { per: "minute", words: `Gemini's ${free}limit of ${size || "a few"} ${what} a minute on ${which} was reached. Wait a minute and try again.` };
  return null;
}

/** JPEG or PNG, from the first bytes of the base64 text. */
function imageType(base64: string): string {
  return base64.startsWith("iVBOR") ? "image/png" : "image/jpeg";
}

/**
 * The least thinking each Gemini model allows (thinking adds seconds before the first word). Gemini 3.x
 * Flash-Lite and Flash take "minimal", 3.8 Flash only goes down to "low", 2.5 Flash turns off with a budget of 0.
 */
function leastThinking(model: string): object {
  if (/^gemini-2\./.test(model)) return /lite/.test(model) ? {} : { thinkingConfig: { thinkingBudget: 0 } };
  if (/^gemini-3\.8/.test(model)) return { thinkingConfig: { thinkingLevel: "low" } };
  return { thinkingConfig: { thinkingLevel: "minimal" } };
}

/**
 * Google's Gemini models in the cloud, with the developer's API key (kept in the macOS Keychain; this class only
 * holds it in memory). Every piece of text goes through the redaction filter on its way out, because the free
 * tier lets Google use what it's sent (PRD §12: screen privacy).
 */
export class GeminiProvider implements ModelProvider {
  readonly name = "gemini";
  readonly baseUrl: string;
  private key: string;
  private stallMs: number;

  constructor(key: string, baseUrl = "https://generativelanguage.googleapis.com/v1beta", opts: { stallMs?: number } = {}) {
    this.key = key;
    this.baseUrl = baseUrl;
    this.stallMs = opts.stallMs ?? STALL_MS;
  }

  /** Gemini's request format. Exported shape for tests via `requestBody`. */
  requestBody(req: ChatRequest, withThinking = true): string {
    const clean = (t: string) => redact(t).text;
    const system = req.messages.filter((m) => m.role === "system").map((m) => clean(m.content)).join("\n\n");
    const contents = req.messages
      .filter((m) => m.role !== "system")
      .map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [...(m.images ?? []).map((data) => ({ inlineData: { mimeType: imageType(data), data } })), { text: clean(m.content) }],
      }));
    return JSON.stringify({
      ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
      contents,
      generationConfig: {
        temperature: req.temperature ?? 0.2,
        maxOutputTokens: req.maxTokens ?? 8192,
        ...(req.stop ? { stopSequences: req.stop.slice(0, 5) } : {}),
        ...(req.schema ? { responseMimeType: "application/json", responseJsonSchema: req.schema } : {}),
        ...(withThinking && !req.think ? leastThinking(req.model) : {}),
      },
    });
  }

  /** Turns an error reply into an AiError (never including the key). */
  private async failure(res: Response, model: string): Promise<AiError> {
    const text = await res.text().catch(() => "");
    let message = text;
    let reason = ""; // Google's code for what went wrong, e.g. "API_KEY_INVALID"
    let retryAfterMs: number | undefined;
    try {
      const err = (JSON.parse(text) as { error?: { message?: string; details?: { retryDelay?: string; reason?: string }[] } }).error;
      message = err?.message ?? text;
      reason = err?.details?.find((d) => d.reason)?.reason ?? "";
      const delay = err?.details?.find((d) => d.retryDelay)?.retryDelay; // e.g. "17s"
      if (delay) retryAfterMs = Math.ceil(parseFloat(delay) * 1000);
    } catch {
      /* not JSON */
    }
    const header = Number(res.headers.get("retry-after"));
    if (!retryAfterMs && header > 0) retryAfterMs = header * 1000;
    message = message.replaceAll(this.key, "…").slice(0, 200);
    // Google's words say which limit (per minute or per day, which model): kept, short, without the key.
    if (res.status === 429) {
      const q = quotaInfo(text, model);
      return new AiError("rate-limited", q?.words ?? `Gemini's rate limit was reached${message ? ` (${message.replace(/\s+/g, " ").slice(0, 160)})` : ""}.`, retryAfterMs, q?.per);
    }
    // "High demand": unlike a rate limit, waiting a moment usually fixes it (Buildpath found this in testing).
    if (res.status === 503) return new AiError("busy", "Gemini is overloaded right now.", retryAfterMs);
    if (reason === "ACCESS_TOKEN_TYPE_UNSUPPORTED" || reason === "API_KEY_SERVICE_BLOCKED") {
      // A known problem on Google's side with some new "AQ." keys (Google AI forum, Sep–Oct 2026).
      return new AiError(
        "bad-key",
        `Google refused this key (${reason}). This happens with some new "AQ." keys from AI Studio. Try making a new key in AI Studio, ` +
          `or a standard key: console.cloud.google.com → APIs & Services → Credentials → Create credentials → API key, restricted to the "Generative Language API".`,
      );
    }
    if (res.status === 401 || res.status === 403 || /api[_ ]key/i.test(message)) {
      return new AiError("bad-key", `Gemini didn't accept the API key (Google says: ${message || `error ${res.status}`}${reason ? `, ${reason}` : ""}).`);
    }
    if (res.status === 404) return new AiError("model-missing", `Gemini has no model called "${model}".`);
    return new AiError("failed", `Gemini error ${res.status}: ${message}`);
  }

  async chat(req: ChatRequest): Promise<string> {
    return this.stream(req, () => {});
  }

  async stream(req: ChatRequest, onText: (piece: string) => boolean | void): Promise<string> {
    const abort = new AbortController();
    const giveUp = (why: string) => abort.abort(new DOMException(why, "TimeoutError"));
    // Gives up if nothing arrives for a while: first while waiting for the answer to start, then (shorter)
    // between pieces, so a connection that stalls or never closes falls back to the local model quickly.
    let quiet = setTimeout(() => giveUp("Gemini didn't start answering in time."), req.firstPieceMs ?? (req.schema ? JSON_FIRST_PIECE_MS : FIRST_PIECE_MS));
    const heardFrom = () => {
      clearTimeout(quiet);
      quiet = setTimeout(() => giveUp("Gemini stopped sending its answer."), this.stallMs);
    };
    const timer = setTimeout(() => giveUp("Gemini took too long to answer."), req.timeoutMs ?? 90_000);
    let stopped = false;
    let finished = false;
    let text = "";
    try {
      const send = (withThinking: boolean) =>
        fetch(`${this.baseUrl}/models/${encodeURIComponent(req.model)}:streamGenerateContent?alt=sse`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": this.key },
          body: this.requestBody(req, withThinking),
          signal: abort.signal,
        });
      let res = await send(true);
      // A model that doesn't take our thinking setting: ask again with its default.
      if (res.status === 400) {
        const body = await res.clone().text();
        if (/thinking/i.test(body)) res = await send(false);
      }
      if (!res.ok) throw await this.failure(res, req.model);
      if (!res.body) throw new AiError("failed", "Gemini sent an empty reply.");
      let buffer = "";
      const decoder = new TextDecoder();
      reading: for await (const chunk of res.body) {
        buffer += decoder.decode(chunk as Uint8Array, { stream: true });
        let nl: number;
        while ((nl = buffer.indexOf("\n")) >= 0) {
          const line = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);
          if (!line.startsWith("data:")) continue;
          heardFrom();
          const part = JSON.parse(line.slice(5)) as {
            candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
            promptFeedback?: { blockReason?: string };
            error?: { message?: string };
          };
          if (part.error) throw new AiError("failed", `Gemini: ${part.error.message ?? "error"}`);
          if (part.promptFeedback?.blockReason) throw new AiError("failed", `Gemini declined this (${part.promptFeedback.blockReason}).`);
          const candidate = part.candidates?.[0];
          const piece = (candidate?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? "").join("");
          if (piece) {
            text += piece;
            if (text.length > MAX_REPLY_CHARS) throw new AiError("bad-output", "Gemini's answer ran on far too long.");
            if (onText(piece) === false) {
              stopped = true;
              abort.abort();
              break reading;
            }
          }
          // Gemini says it's finished: done, even if the connection stays open.
          if (candidate?.finishReason) {
            if (candidate.finishReason !== "STOP" && candidate.finishReason !== "MAX_TOKENS" && !text) {
              throw new AiError("failed", `Gemini stopped without answering (${candidate.finishReason}).`);
            }
            finished = true;
            break reading;
          }
        }
      }
      if (!text) throw new AiError("failed", "Gemini sent an empty reply.");
    } catch (err) {
      if (stopped || (finished && text)) return text;
      if (err instanceof AiError) throw err;
      if (abort.signal.aborted) throw new AiError("failed", (abort.signal.reason as Error)?.message ?? "Gemini took too long to answer.");
      if (err instanceof SyntaxError) throw new AiError("failed", "Gemini sent a reply we couldn't read.");
      throw new AiError("offline", "Couldn't reach Gemini (no internet connection?).");
    } finally {
      clearTimeout(quiet);
      clearTimeout(timer);
    }
    return text;
  }

  /**
   * Checks the key and the model with one quick look-up (no text is made, so no thinking time: well under a second).
   * Throws the same AiError a chat would: bad-key, model-missing, rate-limited, offline.
   */
  async checkKey(model: string): Promise<void> {
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl}/models/${encodeURIComponent(model)}`, { headers: { "x-goog-api-key": this.key }, signal: AbortSignal.timeout(10_000) });
    } catch {
      throw new AiError("offline", "Couldn't reach Google to check the key.");
    }
    if (!res.ok) throw await this.failure(res, model);
  }

  /** The Gemini models this key can use (null if the key or the network doesn't work). */
  async models(): Promise<string[] | null> {
    try {
      const res = await fetch(`${this.baseUrl}/models?pageSize=200`, { headers: { "x-goog-api-key": this.key }, signal: AbortSignal.timeout(10_000) });
      if (!res.ok) return null;
      const out = (await res.json()) as { models?: { name: string; supportedGenerationMethods?: string[] }[] };
      return (out.models ?? []).filter((m) => m.supportedGenerationMethods?.includes("generateContent")).map((m) => m.name.replace(/^models\//, ""));
    } catch {
      return null;
    }
  }
}

/**
 * A pretend provider for tests and development checks: never touches the network. `reply` decides
 * what each chat says (by default an empty JSON object), and every request is kept in `calls`.
 */
export class MockProvider implements ModelProvider {
  readonly name = "mock";
  readonly calls: ChatRequest[] = [];
  reply: (req: ChatRequest) => string;
  available: string[];

  constructor(reply: (req: ChatRequest) => string = () => "{}", available = ["mock"]) {
    this.reply = reply;
    this.available = available;
  }

  async chat(req: ChatRequest): Promise<string> {
    this.calls.push(req);
    return this.reply(req);
  }

  async stream(req: ChatRequest, onText: (piece: string) => boolean | void): Promise<string> {
    const text = await this.chat(req);
    onText(text);
    return text;
  }

  async models(): Promise<string[] | null> {
    return this.available;
  }
}

