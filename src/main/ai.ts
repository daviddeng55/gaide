// The AI in the main process: the Gemini model that answers, and the Gemini key (Keychain → memory only, never sent
// to a window).
import { AiClient } from "../core/ai/client.ts";
import { AiError, GeminiProvider, type ModelProvider } from "../core/ai/provider.ts";
import type { GuideDb } from "../core/db.ts";
import { deleteApiKey, looksLikeApiKey, readApiKey, saveApiKey } from "../core/keychain.ts";
import { DEFAULT_CODING_AI } from "../shared/codingAi.ts";
import { cleanModelId, DEFAULT_MODEL_ID } from "../shared/config.ts";
import type { AiView } from "../shared/ipc.ts";
import { mockAi } from "./dev/mock-ai.ts";

/** The Gemini model picked in Settings (not set = the default). */
const GEMINI_MODEL = "ai.geminiModel";

export class AiService {
  readonly client: AiClient;
  private db: GuideDb;
  private send: (v: AiView) => void;
  /** The key, in memory only. */
  private key: string | null = null;
  private keyNote = "";
  private modelNote = "";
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
      model: () => this.geminiModel(),
      onTiming: (label, t, provider) => db.logEvent({ kind: "ai_call", data: { label, provider, ...t } }),
      // The message never holds the key (provider.ts keeps it out of errors).
      onError: (label, code, message, provider) => db.logEvent({ kind: "ai_error", text: message, data: { label, provider, code } }),
      fallbacks: (current) => this.fallbackModels(current),
      onSwitch: (from, to, why) => {
        this.modelNote = `${why} For now Gaide uses ${to} instead of ${from}.`;
        db.logEvent({ kind: "ai_error", text: `switched ${from} → ${to}`, data: { label: "model-switch", provider: "gemini", code: "rate-limited" } });
        this.push();
      },
      codingAi: () => {
        const active = db.getState("activeProject");
        return (active && db.codingAi(active)) || DEFAULT_CODING_AI;
      },
    });
  }

  async init() {
    if (this.useKeychain) this.key = await readApiKey();
    this.push();
  }

  /** Something can answer: a Gemini key (or the pretend AI in a development run). */
  ready(): boolean {
    return !!this.mock || !!this.key;
  }

  private known: { key: string; models: Promise<string[] | null> } | null = null;

  /**
   * Models to use when `current` has used up its quota for the day: each Gemini model has its own. Only plain
   * "gemini-<version>-flash" and "-flash-lite" names this key can use (no previews): lite first (the biggest free
   * quota), newest first.
   */
  private async fallbackModels(current: string): Promise<string[]> {
    if (!this.key || this.mock) return [];
    if (this.known?.key !== this.key) this.known = { key: this.key, models: new GeminiProvider(this.key).models() };
    return fallbackOrder(current, (await this.known.models) ?? []);
  }

  /** The Gemini model in use: the one set in Settings, or the default. A saved name that isn't one any more → the default. */
  private geminiModel() {
    return cleanModelId(this.db.getState(GEMINI_MODEL) ?? "") ?? DEFAULT_MODEL_ID;
  }

  private provider(): ModelProvider | null {
    if (this.mock) return this.mock;
    return this.key ? new GeminiProvider(this.key) : null;
  }

  view(): AiView {
    return {
      ready: this.ready(),
      model: this.geminiModel(),
      hasKey: !!this.key,
      keyNote: this.keyNote,
      geminiModel: this.geminiModel(),
      defaultGeminiModel: DEFAULT_MODEL_ID,
      modelNote: this.modelNote,
      keychainAvailable: this.useKeychain,
    };
  }

  private push() {
    this.send(this.view());
  }

  /** Checks the key with Google (one quick model look-up, no text made), then saves it to the Keychain. */
  async saveKey(raw: string): Promise<boolean> {
    const key = raw.trim();
    if (!looksLikeApiKey(key)) {
      this.keyNote = "That doesn't look like a Gemini API key.";
      this.push();
      return false;
    }
    try {
      const model = this.geminiModel();
      await new GeminiProvider(key).checkKey(model);
      this.keyNote = `Google accepted the key; ${model} is ready.`;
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
    // A development run (throwaway database) never touches the Keychain: the key is kept in memory for this run only,
    // so a real-AI check can run (learner-smoke.ts waits for it).
    if (!this.useKeychain) {
      this.keyNote += " Development run: kept in memory for this run only, not saved.";
      this.key = key;
      this.push();
      return true;
    }
    try {
      await saveApiKey(key);
    } catch (e) {
      this.keyNote = (e as Error).message;
      this.push();
      return false;
    }
    this.key = key;
    this.push();
    return true;
  }

  async deleteKey() {
    if (this.useKeychain) await deleteApiKey();
    this.key = null;
    this.keyNote = "Key removed from the Keychain.";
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
}

/** The models to fall back to, from the key's list: plain flash and flash-lite only, lite first, newest first. */
export function fallbackOrder(current: string, models: string[]): string[] {
  const version = (m: string) => Number(/^gemini-(\d+(?:\.\d+)?)-/.exec(m)?.[1] ?? 0);
  return models
    .filter((m) => m !== current && /^gemini-\d+(\.\d+)?-flash(-lite)?$/.test(m))
    .sort((a, b) => Number(b.endsWith("-lite")) - Number(a.endsWith("-lite")) || version(b) - version(a));
}
