// Single values the whole app agrees on. Change them here, nowhere else.

/** The app's name (decided 2026-11-12). */
export const APP_NAME = "Gaide";

/** The Gemini model AI calls use, unless another one is set in Settings → AI. */
export const DEFAULT_MODEL_ID = "gemini-3.5-flash";

/** A Gemini model's name, as the API takes it: "gemini-3.5-flash", "gemini-3.5-flash-lite", "gemini-3.8-flash-preview"… */
const GEMINI_MODEL_NAME = /^gemini-[a-z0-9][a-z0-9.-]{0,60}$/;

/**
 * A model name someone typed, cleaned up in plain code: "models/Gemini-3.5-Flash " → "gemini-3.5-flash".
 * Empty → the default. Not a Gemini model name → null.
 */
export function cleanModelId(raw: string): string | null {
  const name = raw.trim().toLowerCase().replace(/^models\//, "");
  if (!name) return DEFAULT_MODEL_ID;
  return GEMINI_MODEL_NAME.test(name) ? name : null;
}

/** Keychain item that holds the Gemini API key (see src/core/keychain.ts). */
export const KEYCHAIN_SERVICE = `${APP_NAME} Gemini API key`;
