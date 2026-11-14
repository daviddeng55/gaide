// What the guide's bubble shows: plain words, with commands and keys set apart so they're easy to pick out.
// Plain code (no AI), so it's tested directly.

export type BubblePart = { kind: "text" | "code" | "key"; text: string };

const NAMED = "Return|Enter|Tab|Esc|Escape|Space|Delete";
const MOD = "Cmd|Command|Ctrl|Control|Option|Shift";
/**
 * Keys: ⌘S or ⌃⇧G (the Mac's own signs), Ctrl+C (a named combination), and a named key right after "press" or
 * "hit" (so "the Terminal tab" and "leave a space" stay plain words).
 */
const KEY = new RegExp(
  [
    `[⌘⌥⌃⇧]+(?:${NAMED}|[A-Za-z0-9](?![A-Za-z0-9]))?`,
    `\\b(?:${MOD})(?:[+-](?:${MOD}|${NAMED}|[A-Za-z0-9]))+(?![A-Za-z0-9])`,
    `(?<=\\b[Pp]ress |\\b[Hh]it )(?:${NAMED})\\b`,
  ].join("|"),
  "g",
);

/** Splits bubble text into words, `commands` (between backticks) and keys. */
export function bubbleParts(text: string): BubblePart[] {
  const parts: BubblePart[] = [];
  const add = (kind: BubblePart["kind"], t: string) => {
    if (t) parts.push({ kind, text: t });
  };
  const words = (t: string) => {
    let from = 0;
    for (const m of t.matchAll(KEY)) {
      add("text", t.slice(from, m.index));
      add("key", m[0]);
      from = m.index + m[0].length;
    }
    add("text", t.slice(from));
  };
  let from = 0;
  for (const m of text.matchAll(/`([^`\n]+)`/g)) {
    words(text.slice(from, m.index));
    add("code", m[1]);
    from = m.index + m[0].length;
  }
  words(text.slice(from));
  return parts;
}

/**
 * What the bubble's Copy button shows next to "Copy": the command (or link), so it's clear what gets copied. Nothing
 * when the words above already show it as a command. Links are shown without "https://" and "www."; of a command
 * with more lines, the first line and "…".
 */
export function copyNote(text: string, copy: string): string | null {
  if (bubbleParts(text).some((p) => p.kind === "code" && p.text === copy)) return null;
  const lines = copy.split("\n").filter((l) => l.trim());
  const first = (lines[0] ?? "").trim();
  const shown = /^https?:\/\//.test(first) ? first.replace(/^https?:\/\/(?:www\.)?/, "").replace(/\/$/, "") : first;
  return lines.length > 1 ? `${shown} …` : shown;
}

/**
 * Marks `code` (the step's command to copy) where the text quotes it word for word:
 * "Type git init and press Return" → "Type `git init` and press Return". Only a whole phrase counts, so the
 * command `claude` never marks part of "claude.ai".
 */
export function markCode(text: string, code: string | undefined): string {
  if (!code || /[`\n]/.test(code) || text.includes("`")) return text;
  const at = text.indexOf(code);
  if (at < 0) return text;
  const before = text[at - 1];
  const after = text.slice(at + code.length);
  if (before !== undefined && !/\s/.test(before)) return text;
  if (!/^(?:$|\s|[,.;:!?)](?:\s|$))/.test(after)) return text;
  return `${text.slice(0, at)}\`${code}\`${after}`;
}
