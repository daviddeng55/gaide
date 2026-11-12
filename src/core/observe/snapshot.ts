// What Claude Code changed: a snapshot of the whole project before a turn and after it, and the diff between them.
// A snapshot is a Git tree written with a separate, temporary index, so the learner's own staging area, branch and
// history are never touched. Untracked files are included; .gitignore'd ones (node_modules, .env) are not.
import { execFile } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export type FileChange = { path: string; status: "added" | "modified" | "deleted" | "renamed"; added: number; removed: number };
export type Changes = { files: FileChange[]; diff: string; truncated: boolean };

/** Diff text sent to the AI is capped: enough to explain a step, small enough to stay fast (PRD §10: ~3.5k tokens a call). */
export const MAX_DIFF_CHARS = 12_000;

function git(dir: string, args: string[], env: NodeJS.ProcessEnv = {}): Promise<{ code: number; out: string }> {
  return new Promise((resolve) => {
    execFile("git", args, { cwd: dir, env: { ...process.env, ...env, GIT_OPTIONAL_LOCKS: "0" }, maxBuffer: 8 << 20, timeout: 10_000 }, (err, stdout) => {
      resolve({ code: err ? ((err as { code?: number }).code ?? 1) : 0, out: String(stdout ?? "") });
    });
  });
}

/** The project's current contents as a Git tree id, or null if it isn't a Git repository. */
export async function snapshot(dir: string): Promise<string | null> {
  const tmp = mkdtempSync(join(tmpdir(), "px-index-"));
  const env = { GIT_INDEX_FILE: join(tmp, "index") };
  try {
    if ((await git(dir, ["add", "-A", "--", "."], env)).code !== 0) return null;
    const tree = await git(dir, ["write-tree"], env);
    return tree.code === 0 ? tree.out.trim() : null;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

const STATUS: Record<string, FileChange["status"]> = { A: "added", M: "modified", D: "deleted", R: "renamed" };

/** Everything that changed between two snapshots. */
export async function changesBetween(dir: string, before: string, after: string): Promise<Changes> {
  if (before === after) return { files: [], diff: "", truncated: false };
  const [names, nums, patch] = await Promise.all([
    git(dir, ["diff", "--name-status", "-M", before, after]),
    git(dir, ["diff", "--numstat", "-M", before, after]),
    git(dir, ["diff", "-M", "--no-color", "--unified=2", before, after]),
  ]);
  const counts = new Map<string, { added: number; removed: number }>();
  for (const line of nums.out.split("\n").filter(Boolean)) {
    const [a, r, ...rest] = line.split("\t");
    counts.set(rest.at(-1)!, { added: Number(a) || 0, removed: Number(r) || 0 });
  }
  const files = names.out
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [code, ...paths] = line.split("\t");
      const path = paths.at(-1)!;
      return { path, status: STATUS[code[0]] ?? "modified", ...(counts.get(path) ?? { added: 0, removed: 0 }) };
    });
  const truncated = patch.out.length > MAX_DIFF_CHARS;
  return { files, diff: truncated ? patch.out.slice(0, MAX_DIFF_CHARS) : patch.out, truncated };
}
