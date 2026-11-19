// What the guide's bubble shows: plain words, with commands and keys set apart so they're easy to pick out, and
// what its Copy button copies. Plain code (no AI), so it's tested directly.
import type { TargetRef } from "./plan.ts";
import { NAMES_CODING_AI } from "./codingAi.ts";

/** `strong`: a word to skim for (what to do, and the button or app it's done on), drawn in bold. */
export type BubblePart = { kind: "text" | "code" | "key" | "strong"; text: string };

/** What the bubble's Copy button copies: a command or link, or (`prompt`) the words to give Claude Code. */
export type Copyable = {
  text: string;
  prompt?: boolean;
  /**
   * The button does something else than copy: "show" brings the full help back for this step (the learner was doing
   * it from memory); "do" lets Gaide do the step itself (`text` is the command it will run, shown beside the button).
   */
  action?: "show" | "do";
};

/** Where a pasted command goes: a terminal, or VS Code's terminal panel. */
const TERMINAL_TARGETS = new Set(["terminal.input", "vscode.panel.terminal", "vscode.newTerminal", "vscode.menu.terminal"]);
/** How a command a beginner runs begins. */
const COMMAND =
  /^(?:npm|npx|pnpm|yarn|bun|node|git|gh|cd|ls|mkdir|touch|open|code|cursor|python3?|pip3?|source|\.venv\/bin\/[\w.-]+|uv|pytest|streamlit|uvicorn|flask|jupyter|docker|xcodebuild|xcrun|swift|vercel|brew)(?=\s|$)/;
/** A part the learner must fill in first: <name>, YOUR_KEY, "...". Such a command isn't offered to copy. */
const FILL_IN = /[<>…]|\.\.\.|\bYOUR[_-]|\byour[-_]/;

/**
 * The command a step asks the learner to run, for the Copy button, when the step has none of its own (the AI's
 * steps don't): a terminal step whose words name one command in `backticks`, or a few git commands in a row (they
 * are joined with &&: `git add .` then `git commit -m "…"`). Not for steps where they ask the coding AI for something
 * (those get the prompt), and not for a command with a part to fill in.
 */
export function commandToCopy(step: { title: string; bubble: string; instructions: string; target?: TargetRef }): string | undefined {
  if (!step.target || !("name" in step.target) || !TERMINAL_TARGETS.has(step.target.name)) return undefined;
  if (NAMES_CODING_AI.test(`${step.title} ${step.instructions} ${step.bubble}`)) return undefined;
  // The instructions first: they give the commands in the order to run them.
  const spans = [...`${step.instructions}\n${step.bubble}`.matchAll(/`([^`\n]+)`/g)].map((m) => m[1].trim());
  const commands = [...new Set(spans.filter((s) => COMMAND.test(s)))];
  if (!commands.length || commands.some((c) => FILL_IN.test(c))) return undefined;
  if (commands.length === 1) return commands[0];
  return commands.length <= 3 && commands.every((c) => c.startsWith("git ")) ? commands.join(" && ") : undefined;
}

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

const ACTIONS = "click|double-click|right-click|paste|type|press|drag|open|change|wait|select|choose|pick|save|run|accept|sign in|scroll";
/** An action word where a sentence or a clause starts: "Click here", ", then paste", "and press". */
const ACTION = new RegExp(`(?<=^\\s*|[.:!?;]\\s+|,\\s+|\\bthen\\s+|\\band\\s+)(?:${ACTIONS})\\b`, "gi");
/** The button or app named right after click or drag, in capitals: "click Download & Install", "drag Visual Studio Code". */
const NAMED_THING = /(?<=\b(?:[Cc]lick|[Dd]ouble-click|[Dd]rag) )(?:[A-Z][\w'-]*|&)(?: (?:[A-Z][\w'-]*|&))*/g;

/** Splits words into plain text and the parts to set in bold (ACTION, NAMED_THING). */
function strongParts(t: string): BubblePart[] {
  const found = [...t.matchAll(ACTION), ...t.matchAll(NAMED_THING)].sort((a, b) => a.index - b.index);
  const parts: BubblePart[] = [];
  let from = 0;
  for (const m of found) {
    if (m.index < from) continue;
    if (m.index > from) parts.push({ kind: "text", text: t.slice(from, m.index) });
    parts.push({ kind: "strong", text: m[0] });
    from = m.index + m[0].length;
  }
  if (from < t.length) parts.push({ kind: "text", text: t.slice(from) });
  return parts;
}

/**
 * Splits bubble text into words, `commands` (between backticks) and keys. With `strong`, the words to skim for (what
 * to do, and the button it's done on) are parts of their own, drawn in bold.
 */
export function bubbleParts(text: string, opts?: { strong?: boolean }): BubblePart[] {
  const parts: BubblePart[] = [];
  const add = (kind: BubblePart["kind"], t: string) => {
    if (!t) return;
    if (kind === "text" && opts?.strong) parts.push(...strongParts(t));
    else parts.push({ kind, text: t });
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
