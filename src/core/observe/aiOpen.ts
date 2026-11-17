// Whether the coding AI is open in the project folder, and in which app: its process (e.g. `claude`, `codex`) with a
// working folder that is that folder (or one inside it). Plain code: pgrep finds the processes (a native install runs
// under the tool's name; an npm install runs "node …/bin/<tool>"), ps says which of them are sessions in a terminal
// (not background helpers such as `claude daemon`) and which app each terminal belongs to, lsof says where each one
// is. Only their folder and command line are read.
import { execFile } from "node:child_process";
import { realpathSync } from "node:fs";
import { CODING_AIS, type CodingAiId } from "../../shared/codingAi.ts";

export type AiWhere = "here" | "elsewhere" | "none";
/** Where the coding AI is open, and the apps its sessions in the project folder run in ("Terminal", "Visual Studio Code"). */
export type AiSeen = { where: AiWhere; apps: string[]; /** The folder each open session is in. */ folders?: string[] };

type Proc = { ppid: string; tty: string; command: string };

const output = (cmd: string, args: string[]) =>
  new Promise<string>((resolve) => execFile(cmd, args, { timeout: 2000 }, (_e, stdout) => resolve(String(stdout ?? ""))));

/** Process ids in pgrep's output (one per line). */
export function pidsIn(text: string): string[] {
  return [...new Set(text.split("\n").map((l) => l.trim()).filter((l) => /^\d+$/.test(l)))];
}

/** Working folders in `lsof -Fn` output (the lines that start with "n"). */
export function foldersIn(text: string): string[] {
  return text
    .split("\n")
    .filter((l) => l.startsWith("n/"))
    .map((l) => l.slice(1));
}

/** `folder` is `dir` or a folder inside it (a folder with a longer name, "x-2" next to "x", isn't). */
const inside = (folder: string, dir: string) => folder === dir || folder.startsWith(dir + "/");

/** "here" if one of `folders` is `dir` or inside it, "elsewhere" if there are others, "none" if there are none. */
export function whereFrom(folders: string[], dir: string): AiWhere {
  if (folders.some((f) => inside(f, dir))) return "here";
  return folders.length ? "elsewhere" : "none";
}

/** Process ids from `ps -o pid=,command=` output whose command line doesn't match `ignore` (e.g. a desktop app's helper). */
export function pidsNotMatching(text: string, ignore: RegExp): string[] {
  return text
    .split("\n")
    .map((l) => l.trim().match(/^(\d+)\s+(.*)$/))
    .filter((m): m is RegExpMatchArray => !!m && !ignore.test(m[2]))
    .map((m) => m[1]);
}

/** Processes in `ps -A -o pid=,ppid=,tty=,command=` output, by process id. */
export function procsIn(text: string): Map<string, Proc> {
  const out = new Map<string, Proc>();
  for (const line of text.split("\n")) {
    const m = line.trim().match(/^(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/);
    if (m) out.set(m[1], { ppid: m[2], tty: m[3], command: m[4] });
  }
  return out;
}

/** A session someone types into: it has a terminal ("??" = none), and isn't a background helper (`claude daemon …`). */
export const isSession = (p: Proc | undefined): p is Proc => !!p && p.tty !== "??" && !/\sdaemon(\s|$)/.test(p.command);

/** The app a process runs in: the first parent that is a Mac app ("/Applications/Visual Studio Code.app/…" gives "Visual Studio Code"). */
export function hostApp(procs: Map<string, Proc>, pid: string): string | null {
  let at = procs.get(pid)?.ppid;
  for (let i = 0; at && at !== "0" && at !== "1" && i < 40; i++) {
    const p = procs.get(at);
    if (!p) return null;
    const app = p.command.match(/\/([^/]+)\.app\//);
    if (app) return app[1];
    at = p.ppid;
  }
  return null;
}

/** Each process's working folder, from `lsof -Fpn` output ("p<pid>" lines, then "n<folder>"). */
export function cwdsIn(text: string): Map<string, string> {
  const out = new Map<string, string>();
  let pid = "";
  for (const l of text.split("\n")) {
    if (l.startsWith("p")) pid = l.slice(1);
    else if (l.startsWith("n/") && pid) out.set(pid, l.slice(1));
  }
  return out;
}

/** Where the coding AI `id` is open, seen from the project folder `dir`, and which apps its sessions there run in. */
export async function aiWhere(dir: string, id: CodingAiId): Promise<AiSeen> {
  const none: AiSeen = { where: "none", apps: [] };
  let real: string;
  try {
    real = realpathSync(dir);
  } catch {
    return none;
  }
  const p = CODING_AIS[id].process;
  // -a: also when the tool started Gaide (a development run from a Claude Code session).
  const [byName, byLine] = await Promise.all([output("/usr/bin/pgrep", ["-a", "-x", p.name]), output("/usr/bin/pgrep", ["-a", "-f", p.line])]);
  const found = pidsIn(`${byName}\n${byLine}`).filter((x) => Number(x) !== process.pid);
  if (!found.length) return none;
  const procs = procsIn(await output("/bin/ps", ["-A", "-o", "pid=,ppid=,tty=,command="]));
  const ignore = p.ignore ? new RegExp(p.ignore) : null;
  const pids = found.filter((x) => isSession(procs.get(x)) && !ignore?.test(procs.get(x)!.command));
  if (!pids.length) return none;
  const cwds = cwdsIn(await output("/usr/sbin/lsof", ["-a", "-p", pids.join(","), "-d", "cwd", "-Fpn"]));
  const folders = [...cwds.values()];
  const where = whereFrom(folders, real);
  const apps = [...new Set(pids.filter((x) => inside(cwds.get(x) ?? "", real)).map((x) => hostApp(procs, x)).filter((a): a is string => !!a))];
  return { where, apps, folders };
}

/** How often to look whether the coding AI is open, at most (the guide asks every couple of seconds). */
export const AI_LOOK_MS = 1500;
/** An answer up to this old is used at once while a new look runs (about 90 ms): the arrow doesn't wait for it. */
export const AI_KEEP_MS = 10_000;

/**
 * Remembers where the coding AI was last seen, so the guide's arrow doesn't wait for a look each time. A fresh answer
 * is used as it is. A recent one is used at once while a new look runs: if the new look says something else,
 * `changed` is called (the guide shows the step again). Only an old answer, or none, makes the caller wait.
 */
export class AiLookout {
  private look: (dir: string, ai: CodingAiId) => Promise<AiSeen>;
  private changed: () => void;
  private seen: { dir: string; ai: CodingAiId; at: number; seen: AiSeen } | null = null;
  /** The look that is running now (one at a time). `tell`: an older answer was used meanwhile. */
  private running: { dir: string; ai: CodingAiId; tell: boolean; done: Promise<AiSeen> } | null = null;

  constructor(look: (dir: string, ai: CodingAiId) => Promise<AiSeen>, changed: () => void) {
    this.look = look;
    this.changed = changed;
  }

  private start(dir: string, ai: CodingAiId) {
    if (this.running?.dir === dir && this.running.ai === ai) return this.running;
    const run = { dir, ai, tell: false, done: Promise.resolve<AiSeen>({ where: "none", apps: [] }) };
    run.done = this.look(dir, ai)
      .catch((): AiSeen => ({ where: "none", apps: [] }))
      .then((seen) => {
        const was = this.seen?.dir === dir && this.seen.ai === ai ? this.seen.seen : null;
        this.seen = { dir, ai, at: Date.now(), seen };
        if (this.running === run) this.running = null;
        if (run.tell && was && (was.where !== seen.where || was.apps.join("|") !== seen.apps.join("|"))) this.changed();
        return seen;
      });
    return (this.running = run);
  }

  async now(dir: string, ai: CodingAiId): Promise<AiSeen> {
    const had = this.seen?.dir === dir && this.seen.ai === ai ? this.seen : null;
    const age = had ? Date.now() - had.at : Infinity;
    if (had && age <= AI_LOOK_MS) return had.seen;
    const run = this.start(dir, ai);
    if (!had || age > AI_KEEP_MS) return run.done;
    run.tell = true;
    return had.seen;
  }
}

/** Editors with a terminal of their own (VS Code and the apps built from it). Any other app is a terminal app. */
const EDITOR = /^(Visual Studio Code|Code - Insiders|VSCodium|Cursor|Windsurf)$/;
const placeOf = (app: string) => (EDITOR.test(app) ? "editor" : "terminal");
/** How the guide names an app: "VS Code" is shorter. */
export const appLabel = (app: string) => (app.startsWith("Visual Studio Code") ? "VS Code" : app);

/**
 * The app the coding AI runs in, when the arrow would point at a different kind of place: the step points at a
 * terminal app (`terminal.…`) but the AI runs in VS Code's terminal, or the other way round. Null when it fits, or
 * when it's not known (no app found, or a target that isn't a terminal).
 */
export function aiRunsElsewhere(target: string | undefined, apps: string[]): string | null {
  const want = target?.startsWith("vscode.") ? "editor" : target?.startsWith("terminal.") ? "terminal" : null;
  if (!want || !apps.length || apps.some((a) => placeOf(a) === want)) return null;
  return apps[0];
}
