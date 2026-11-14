// Whether Claude Code is open in the project folder: a `claude` process whose working folder is that folder (or one
// inside it). Plain code: pgrep finds the processes (the native install runs as "claude"; an npm install runs
// "node …/bin/claude"), lsof says where each one is. Nothing is read from the processes but their folder.
import { execFile } from "node:child_process";
import { realpathSync } from "node:fs";

export type ClaudeWhere = "here" | "elsewhere" | "none";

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

/** "here" if one of `folders` is `dir` or inside it, "elsewhere" if there are others, "none" if there are none. */
export function whereFrom(folders: string[], dir: string): ClaudeWhere {
  if (folders.some((f) => f === dir || f.startsWith(dir + "/"))) return "here";
  return folders.length ? "elsewhere" : "none";
}

/** Where Claude Code is open, seen from the project folder `dir`. */
export async function claudeWhere(dir: string): Promise<ClaudeWhere> {
  let real: string;
  try {
    real = realpathSync(dir);
  } catch {
    return "none";
  }
  // -a: also when Claude Code started Gaide (a development run from a Claude Code session).
  const [byName, byLine] = await Promise.all([output("/usr/bin/pgrep", ["-a", "-x", "claude"]), output("/usr/bin/pgrep", ["-a", "-f", "(/bin/claude|claude-code/cli\\.js)( |$)"])]);
  const pids = pidsIn(`${byName}\n${byLine}`).filter((p) => Number(p) !== process.pid);
  if (!pids.length) return "none";
  return whereFrom(foldersIn(await output("/usr/sbin/lsof", ["-a", "-p", pids.join(","), "-d", "cwd", "-Fn"])), real);
}
