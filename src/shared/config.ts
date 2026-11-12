// Single values the whole app agrees on. Change them here, nowhere else.

/** The app's name while the real one is undecided (PRD §13). */
export const APP_NAME = "ProjectX";

/** The Gemini model every AI call uses (PRD §8). */
export const MODEL_ID = "gemini-3.5-flash-lite";

/** Keychain item that holds the Gemini API key (see src/core/keychain.ts once it's added). */
export const KEYCHAIN_SERVICE = `${APP_NAME} Gemini API key`;
