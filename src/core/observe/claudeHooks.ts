// Claude Code tells the guide what it's doing, through hooks in the learner's project
// (.claude/settings.local.json, which is personal and not committed). Each hook appends one tiny line to a file the
// app watches: when a prompt is sent, when a file is edited, and when Claude finishes its turn. No prompt text or
// file contents are written: what changed is read from Git snapshots (snapshot.ts).
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export type ClaudeEvent = { event: "prompt" | "edit" | "stop"; at: number };

/** Every command we add contains this, so we can find (and remove) exactly our hooks later. */
const MARK = "projectx-guide";

const shellQuote = (s: string) => `'${s.replaceAll("'", `'\\''`)}'`;

function hookCommand(eventsFile: string, event: ClaudeEvent["event"]): string {
  // printf with the time in seconds; `: <mark>` is a no-op that labels the command as ours.
  return `printf '{"event":"${event}","at":%s}\\n' "$(date +%s)" >> ${shellQuote(eventsFile)} # ${MARK}`;
}

type HookEntry = { matcher?: string; hooks: { type: string; command: string }[] };
type Settings = { hooks?: Record<string, HookEntry[]>; [k: string]: unknown };

export function settingsPath(projectDir: string) {
  return join(projectDir, ".claude", "settings.local.json");
}

function read(path: string): Settings {
  if (!existsSync(path)) return {};
  try {
    return JSON.parse(readFileSync(path, "utf8")) as Settings;
  } catch {
    throw new Error(`${path} isn't valid JSON; not changing it.`);
  }
}

const ours = (e: HookEntry) => e.hooks.some((h) => h.command.includes(MARK));

/** Adds our three hooks, keeping any the learner (or another tool) already has. Safe to run again. */
export function installHooks(projectDir: string, eventsFile: string) {
  const path = settingsPath(projectDir);
  const s = read(path);
  const hooks = { ...(s.hooks ?? {}) };
  const add = (name: string, event: ClaudeEvent["event"], matcher?: string) => {
    const kept = (hooks[name] ?? []).filter((e) => !ours(e));
    hooks[name] = [...kept, { ...(matcher ? { matcher } : {}), hooks: [{ type: "command", command: hookCommand(eventsFile, event) }] }];
  };
  add("UserPromptSubmit", "prompt");
  add("PostToolUse", "edit", "Edit|Write|MultiEdit|NotebookEdit");
  add("Stop", "stop");
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify({ ...s, hooks }, null, 2) + "\n");
  keepOutOfGit(projectDir);
}

/**
 * The hooks file holds a path on this Mac, so it must never be committed (a learner's `git add -A` would push it
 * to GitHub). Listed in .git/info/exclude: Git's own, uncommitted ignore list for this copy of the repo.
 */
function keepOutOfGit(projectDir: string) {
  const exclude = join(projectDir, ".git", "info", "exclude");
  if (!existsSync(join(projectDir, ".git"))) return;
  const line = ".claude/settings.local.json";
  const current = existsSync(exclude) ? readFileSync(exclude, "utf8") : "";
  if (current.split("\n").some((l) => l.trim() === line)) return;
  mkdirSync(dirname(exclude), { recursive: true });
  appendFileSync(exclude, `${current && !current.endsWith("\n") ? "\n" : ""}# Added by ProjectX (holds a path on this Mac)\n${line}\n`);
}

/** Removes only our hooks. */
export function removeHooks(projectDir: string) {
  const path = settingsPath(projectDir);
  if (!existsSync(path)) return;
  const s = read(path);
  const hooks: Record<string, HookEntry[]> = {};
  for (const [name, entries] of Object.entries(s.hooks ?? {})) {
    const kept = entries.filter((e) => !ours(e));
    if (kept.length) hooks[name] = kept;
  }
  const { hooks: _old, ...rest } = s;
  writeFileSync(path, JSON.stringify(Object.keys(hooks).length ? { ...rest, hooks } : rest, null, 2) + "\n");
}

export function hooksInstalled(projectDir: string): boolean {
  try {
    const s = read(settingsPath(projectDir));
    return ["UserPromptSubmit", "PostToolUse", "Stop"].every((n) => (s.hooks?.[n] ?? []).some(ours));
  } catch {
    return false;
  }
}

/** New events since `offset` (bytes) in the events file. Bad lines are skipped. */
export function readEvents(eventsFile: string, offset: number): { events: ClaudeEvent[]; offset: number } {
  if (!existsSync(eventsFile)) return { events: [], offset: 0 };
  const buf = readFileSync(eventsFile);
  const start = offset > buf.length ? 0 : offset; // the file was reset
  const text = buf.subarray(start).toString("utf8");
  const end = text.lastIndexOf("\n") + 1; // only complete lines
  const events: ClaudeEvent[] = [];
  for (const line of text.slice(0, end).split("\n")) {
    try {
      const e = JSON.parse(line) as ClaudeEvent;
      if ((e.event === "prompt" || e.event === "edit" || e.event === "stop") && typeof e.at === "number") events.push(e);
    } catch {
      /* skip */
    }
  }
  return { events, offset: start + Buffer.byteLength(text.slice(0, end)) };
}
