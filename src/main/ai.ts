// The AI in the main process: which model answers (Gemini by default, Ollama as the option), the Gemini key
// (Keychain → memory only, never sent to a window), and the speed test for PRD §4.
import { ML_ONLY } from "../shared/focus.ts";
import { AiClient } from "../core/ai/client.ts";
import { AiError, DEFAULT_OLLAMA_MODEL, GeminiProvider, OllamaProvider, type ModelProvider } from "../core/ai/provider.ts";
import { speedTest } from "../core/ai/speed.ts";
import type { GuideDb } from "../core/db.ts";
import { deleteApiKey, looksLikeApiKey, readApiKey, saveApiKey } from "../core/keychain.ts";
import { DEFAULT_CODING_AI } from "../shared/codingAi.ts";
import { cleanModelId, DEFAULT_MODEL_ID } from "../shared/config.ts";
import type { AiView } from "../shared/ipc.ts";
import { mockAi } from "./mock-ai.ts";

const PROVIDER = "ai.provider";
const OLLAMA_MODEL = "ai.ollamaModel";
/** The Gemini model picked in Settings (not set = the default). */
const GEMINI_MODEL = "ai.geminiModel";
const LAST_SPEED = "ai.lastSpeed";

export class AiService {
  readonly client: AiClient;
  private db: GuideDb;
  private send: (v: AiView) => void;
  /** The key, in memory only. */
  private key: string | null = null;
  private keyNote = "";
  private modelNote = "";
  private ollamaRunning: boolean | null = null;
  private testing = false;
  /** Development runs (a throwaway database) never touch the Keychain. */
  private useKeychain: boolean;
  /** GAIDE_AI=mock in a development run: canned answers, no network. */
  private mock: ReturnType<typeof mockAi> | null;

  constructor(db: GuideDb, throwaway: boolean, send: (v: AiView) => void) {
    this.db = db;
    this.send = send;
    this.useKeychain = !throwaway;
    this.mock = throwaway && process.env.GAIDE_AI === "mock" ? mockAi() : null;
    this.client = new AiClient({
      provider: () => this.provider(),
      model: () => this.modelName(),
      onTiming: (label, t, provider) => db.logEvent({ kind: "ai_call", data: { label, provider, ...t } }),
      // The message never holds the key (provider.ts keeps it out of errors).
      onError: (label, code, message, provider) => db.logEvent({ kind: "ai_error", text: message, data: { label, provider, code } }),
      codingAi: () => {
        const active = db.getState("activeProject");
        return (active && db.codingAi(active)) || DEFAULT_CODING_AI;
      },
    });
  }

  async init() {
    if (this.useKeychain) this.key = await readApiKey();
    void this.checkOllama();
    this.push();
  }

  /** Something can answer: a Gemini key, or Ollama chosen (whether it's running shows up when it's called). */
  ready(): boolean {
    return !!this.mock || this.choice() === "ollama" || !!this.key;
  }

  private choice(): "gemini" | "ollama" {
    return !ML_ONLY && this.db.getState(PROVIDER) === "ollama" ? "ollama" : "gemini";
  }

  private ollamaModel() {
    return this.db.getState(OLLAMA_MODEL) ?? DEFAULT_OLLAMA_MODEL;
  }

  /** The Gemini model in use: the one set in Settings, or the default. A saved name that isn't one any more → the default. */
  private geminiModel() {
    return cleanModelId(this.db.getState(GEMINI_MODEL) ?? "") ?? DEFAULT_MODEL_ID;
  }

  private modelName() {
    return this.choice() === "ollama" ? this.ollamaModel() : this.geminiModel();
  }

  private provider(): ModelProvider | null {
    if (this.mock) return this.mock;
    if (this.choice() === "ollama") return new OllamaProvider();
    return this.key ? new GeminiProvider(this.key) : null;
  }

  private async checkOllama() {
    const models = await new OllamaProvider().models();
    this.ollamaRunning = models !== null;
    this.push();
  }

  view(): AiView {
    const last = this.db.getState(LAST_SPEED);
    return {
      provider: this.choice(),
      ready: this.ready(),
      model: this.modelName(),
      hasKey: !!this.key,
      keyNote: this.keyNote,
      geminiModel: this.geminiModel(),
      defaultGeminiModel: DEFAULT_MODEL_ID,
      modelNote: this.modelNote,
      keychainAvailable: this.useKeychain,
      ollamaModel: this.ollamaModel(),
      ollamaRunning: this.ollamaRunning,
      testing: this.testing,
      lastSpeed: last ? JSON.parse(last) : null,
    };
  }

  private push() {
    this.send(this.view());
  }

  /** Checks the key with Google (one tiny request), then saves it to the Keychain. */
  async saveKey(raw: string): Promise<boolean> {
    const key = raw.trim();
    if (!looksLikeApiKey(key)) {
      this.keyNote = "That doesn't look like a Gemini API key.";
      this.push();
      return false;
    }
    if (!this.useKeychain) {
      this.keyNote = "Development run (throwaway database): keys aren't saved.";
      this.push();
      return false;
    }
    try {
      const model = this.geminiModel();
      await new GeminiProvider(key).chat({ model, messages: [{ role: "user", content: "Reply with: OK" }], maxTokens: 5 });
      this.keyNote = `Google accepted the key; ${model} answered.`;
    } catch (e) {
      const err = e as AiError;
      if (err.code === "bad-key" || err.code === "model-missing") {
        this.keyNote = err.message;
        this.push();
        return false;
      }
      // Offline or rate-limited: the key may well be fine. Save it and say it wasn't checked.
      this.keyNote = `Saved, but not checked yet (${err.message})`;
    }
    try {
      await saveApiKey(key);
    } catch (e) {
      this.keyNote = (e as Error).message;
      this.push();
      return false;
    }
    this.key = key;
    this.db.setState(PROVIDER, "gemini");
    this.push();
    return true;
  }

  async deleteKey() {
    if (this.useKeychain) await deleteApiKey();
    this.key = null;
    this.keyNote = "Key removed from the Keychain.";
    this.push();
  }

  setProvider(p: "gemini" | "ollama") {
    this.db.setState(PROVIDER, p);
    if (p === "ollama") void this.checkOllama();
    this.push();
  }

  /**
   * Picks the Gemini model for every AI call (empty = back to the default). The name is checked in plain code first,
   * then against the list of models this key can use, so a typing mistake is caught here and not at the next AI call.
   * No key yet, or Google can't be reached: the name is saved as it is.
   */
  async setGeminiModel(raw: string): Promise<boolean> {
    const name = cleanModelId(raw);
    if (!name) {
      this.modelNote = `"${raw.trim().slice(0, 60)}" isn't a Gemini model name. They look like ${DEFAULT_MODEL_ID}.`;
      this.push();
      return false;
    }
    const known = this.key && !this.mock ? await new GeminiProvider(this.key).models() : null;
    if (known && !known.includes(name)) {
      this.modelNote = `Google has no model called ${name} for this key. Still using ${this.geminiModel()}.`;
      this.push();
      return false;
    }
    this.db.setState(GEMINI_MODEL, name === DEFAULT_MODEL_ID ? null : name);
    this.modelNote = known ? `Using ${name}.` : `Using ${name} (not checked with Google yet).`;
    this.push();
    return true;
  }

  setOllamaModel(name: string) {
    const m = name.trim();
    if (/^[\w.:/-]{1,80}$/.test(m)) this.db.setState(OLLAMA_MODEL, m);
    this.push();
  }

  /** PRD §4: first words in under 1.5 s. Five realistic (~3.5k-token) prompts, timed. */
  async runSpeedTest() {
    if (this.testing) return;
    this.testing = true;
    this.push();
    try {
      if (this.choice() === "ollama") await new OllamaProvider().load(this.ollamaModel()).catch(() => {});
      const r = await speedTest(this.client, 5);
      const summary = {
        at: new Date().toISOString(),
        provider: this.choice(),
        model: this.modelName(),
        medianFirstMs: r.medianFirstMs,
        worstFirstMs: r.worstFirstMs,
        under1500: r.under1500,
        runs: r.runs.length,
        error: null as string | null,
      };
      this.db.setState(LAST_SPEED, JSON.stringify(summary));
    } catch (e) {
      this.db.setState(
        LAST_SPEED,
        JSON.stringify({ at: new Date().toISOString(), provider: this.choice(), model: this.modelName(), error: (e as Error).message }),
      );
    } finally {
      this.testing = false;
      this.push();
    }
  }
}
