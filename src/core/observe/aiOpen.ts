// Whether the coding AI is open in the project folder: its process (e.g. `claude`, `codex`) with a working folder
// that is that folder (or one inside it). Plain code: pgrep finds the processes (a native install runs under the
// tool's name; an npm install runs "node …/bin/<tool>"), lsof says where each one is. Only their folder and command
// line are read.
import { execFile } from "node:child_process";
import { realpathSync } from "node:fs";
import { CODING_AIS, type CodingAiId } from "../../shared/codingAi.ts";

export type AiWhere = "here" | "elsewhere" | "none";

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
export function whereFrom(folders: string[], dir: string): AiWhere {
  if (folders.some((f) => f === dir || f.startsWith(dir + "/"))) return "here";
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

/** Where the coding AI `id` is open, seen from the project folder `dir`. */
export async function aiWhere(dir: string, id: CodingAiId): Promise<AiWhere> {
  let real: string;
  try {
    real = realpathSync(dir);
  } catch {
    return "none";
  }
  const p = CODING_AIS[id].process;
  // -a: also when the tool started Gaide (a development run from a Claude Code session).
  const [byName, byLine] = await Promise.all([output("/usr/bin/pgrep", ["-a", "-x", p.name]), output("/usr/bin/pgrep", ["-a", "-f", p.line])]);
  let pids = pidsIn(`${byName}\n${byLine}`).filter((x) => Number(x) !== process.pid);
  if (pids.length && p.ignore) pids = pidsNotMatching(await output("/bin/ps", ["-o", "pid=,command=", "-p", pids.join(",")]), new RegExp(p.ignore));
  if (!pids.length) return "none";
  return whereFrom(foldersIn(await output("/usr/sbin/lsof", ["-a", "-p", pids.join(","), "-d", "cwd", "-Fn"])), real);
}
