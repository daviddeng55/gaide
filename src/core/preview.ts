// The picture on each idea card: a small page of the finished project, written by the AI (prompts/preview.ts).
// Plain code cleans the AI's HTML before it is shown: no scripts, no frames, no event handlers, nothing loaded from
// outside, and a size limit. The renderer then shows it in a sandboxed frame (no scripts allowed there either) with a
// policy that blocks every network load. If anything looks wrong, there is no preview and the card keeps its sketch.
import type { ProjectIdea } from "../shared/plan.ts";
import type { AiClient } from "./ai/client.ts";
import { PREVIEW_SYSTEM, previewPrompt } from "./prompts/preview.ts";

const MAX_IN = 20_000; // longer than this, the AI didn't follow the brief
const MAX_OUT = 16_000;

/** Whole elements that are removed with what's inside them. */
const DROP_WITH_CONTENT = /<(script|iframe|frame|frameset|object|embed|applet|noscript|template|foreignObject|title)\b[\s\S]*?<\/\1\s*>/gi;
/** Tags removed on their own (an unclosed script, a link to a style sheet, a form). Text inside a form stays. */
const DROP_TAG = /<\/?(script|iframe|frame|frameset|object|embed|applet|noscript|template|foreignObject|link|meta|base|form|title)\b[^>]*>/gi;
const EVENT_ATTR = /[\s/](?:on[a-z]+)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;
/** Attributes that point somewhere. Kept only for an inline image (data:image/...). */
const URL_ATTR = /[\s/](href|src|srcset|action|formaction|poster|background|xlink:href|ping)\s*=\s*("([^"]*)"|'([^']*)'|[^\s>]+)/gi;
const CSS_IMPORT = /@import[^;]*;?/gi;
const CSS_URL = /url\(\s*(['"]?)(.*?)\1\s*\)/gi;
const LOOKS_LIKE_PAGE = /<(html|body|div|main|section|header|pre|table|ul|h1|h2|p)\b/i;

/** Blocks every load (scripts, fonts, styles from files, frames, fetches); allows inline styles and data: images. */
export const PREVIEW_CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src data:";

const isDataImage = (v: string) => /^\s*data:image\/(png|jpe?g|gif|webp|svg\+xml)[;,]/i.test(v);

/** The AI's HTML, made safe to show; null if there's nothing usable. */
export function cleanPreview(raw: string): string | null {
  let s = raw.trim();
  if (!s || s.length > MAX_IN) return null;
  // Code fences, if the AI added them anyway.
  s = s.replace(/^```[a-z]*\s*\n?/i, "").replace(/\n?```\s*$/, "");
  if (!LOOKS_LIKE_PAGE.test(s)) return null;

  s = s.replace(/<!--[\s\S]*?-->/g, "");
  s = s.replace(/<!doctype[^>]*>/gi, "");
  s = s.replace(DROP_WITH_CONTENT, "");
  s = s.replace(DROP_TAG, "");
  s = s.replace(EVENT_ATTR, " ");
  s = s.replace(URL_ATTR, (all, _name: string, value: string, dq?: string, sq?: string) => (isDataImage(dq ?? sq ?? value) ? all : " "));
  s = s.replace(CSS_IMPORT, "");
  s = s.replace(CSS_URL, (all, _q: string, value: string) => (isDataImage(value) ? all : "none"));
  s = s.replace(/javascript\s*:/gi, "");
  s = s.replace(/expression\s*\(/gi, "(");
  s = s.replace(/-moz-binding|behavior\s*:/gi, "");

  s = s.trim();
  if (!s || s.length > MAX_OUT || !LOOKS_LIKE_PAGE.test(s)) return null;
  return `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${PREVIEW_CSP}">${s}`;
}

/** Only fast AIs draw previews: Gemini takes a few seconds, a local model takes minutes. */
export const drawsPreviews = (provider: string | null) => provider === "gemini" || provider === "mock";

/** One idea's preview, cleaned. Null when the AI fails or its page doesn't pass the checks: the card keeps its sketch. */
export async function generatePreview(ai: AiClient, idea: ProjectIdea): Promise<string | null> {
  try {
    const { text } = await ai.stream({
      label: "preview",
      system: PREVIEW_SYSTEM,
      messages: [{ role: "user", content: previewPrompt(idea) }],
      maxTokens: 3000,
      temperature: 0.7,
    });
    return cleanPreview(text);
  } catch {
    return null;
  }
}
