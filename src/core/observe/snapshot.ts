// What Claude Code changed: a snapshot of the whole project before a turn and after it, and the diff between them.
// A snapshot is a Git tree written with a separate, temporary index, so the learner's own staging area, branch and
// history are never touched. Untracked files are included; .gitignore'd ones (node_modules, .env) are not.
import { execFile } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isSecretFile } from "../ai/redact.ts";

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

/**
 * Folders never put in a snapshot, even without a .gitignore: installed packages and build output (a Python
 * virtual environment alone is thousands of files).
 */
export const HEAVY_DIRS = ["node_modules", ".venv", "venv", "__pycache__", ".ipynb_checkpoints", ".pytest_cache", "DerivedData", ".build", ".next"];
const EXCLUDE = HEAVY_DIRS.map((d) => `:(exclude,glob)**/${d}/**`);

/** The project's current contents as a Git tree id, or null if it isn't a Git repository. */
export async function snapshot(dir: string): Promise<string | null> {
  const tmp = mkdtempSync(join(tmpdir(), "gaide-index-"));
  const env = { GIT_INDEX_FILE: join(tmp, "index") };
  try {
    if ((await git(dir, ["add", "-A", "--", ".", ...EXCLUDE], env)).code !== 0) return null;
    const tree = await git(dir, ["write-tree"], env);
    return tree.code === 0 ? tree.out.trim() : null;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

const STATUS: Record<string, FileChange["status"]> = { A: "added", M: "modified", D: "deleted", R: "renamed", C: "added", T: "modified" };

/** Lockfiles: thousands of machine-written lines. Listed, never quoted. */
const LOCKFILE = /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|poetry\.lock|uv\.lock|Pipfile\.lock|Package\.resolved|Cargo\.lock|go\.sum)$|\.(pbxproj|xcuserstate)$/;

/**
 * What to show the AI first: the learner's code, then config and docs, then assets and generated files. Lockfiles
 * aren't shown at all.
 */
export function diffPriority(path: string): 0 | 1 | 2 | 3 {
  if (LOCKFILE.test(path)) return 3;
  if (/(^|\/)next-env\.d\.ts$|(^|\/)Contents\.json$|\.(map|min\.js|svg|png|jpe?g|gif|webp|ico|woff2?|ttf|otf|wav|mp3|ogg|csv|tsv|parquet|xcscheme|storyboard|plist)$/i.test(path)) return 2;
  if (/(^|\/)[^/]*\.config\.[cm]?[jt]s$/.test(path)) return 1;
  if (/\.(tsx?|jsx?|[cm]js|css|scss|sass|html|vue|svelte|py|ipynb|swift|go|rs|java|kt|rb|c|cpp|h|gd|cs|sql)$|(^|\/)(Dockerfile|compose\.ya?ml|docker-compose\.ya?ml|manifest\.json)$/i.test(path)) return 0;
  return 1;
}

/** `diff --git a/x b/y` sections of a patch, keyed by the new path. */
function sections(patch: string): { path: string; text: string }[] {
  const out: { path: string; text: string }[] = [];
  for (const part of patch.split(/^(?=diff --git )/m)) {
    if (!part.startsWith("diff --git ")) continue;
    const m = part.match(/^diff --git a\/.+? b\/(.+)$/m);
    out.push({ path: m ? m[1] : "", text: part });
  }
  return out;
}

/**
 * The diff text for the AI, at most `max` characters: code first, every file gets a fair share (so one huge file
 * can't crowd out the rest), lockfiles are named but not quoted.
 */
export function budgetDiff(patch: string, max = MAX_DIFF_CHARS): { diff: string; truncated: boolean } {
  const parts = sections(patch)
    .map((s) => ({ ...s, priority: diffPriority(s.path) }))
    .sort((a, b) => a.priority - b.priority);
  // A file of keys and passwords (.env, kaggle.json) is named, never quoted, even when .gitignore doesn't list it.
  const shown = parts.filter((p) => p.priority < 3 && !isSecretFile(p.path));
  const notes = [
    ...parts.filter((p) => isSecretFile(p.path)).map((p) => `(${p.path}: may hold keys or passwords, not shown)\n`),
    ...parts.filter((p) => p.priority === 3 && !isSecretFile(p.path)).map((p) => `(${p.path}: lockfile changed, not shown)\n`),
  ];
  let left = max - notes.join("").length;
  let truncated = false;
  const chunks: string[] = [];
  shown.forEach((p, i) => {
    // An even share of what's left for this file and the ones after it.
    const share = Math.floor(left / (shown.length - i));
    let text = p.text;
    if (text.length > share) {
      text = `${text.slice(0, Math.max(0, share - 40))}\n… (rest of ${p.path} cut)\n`;
      truncated = true;
    }
    chunks.push(text);
    left -= text.length;
  });
  return { diff: (chunks.join("") + notes.join("")).slice(0, max), truncated };
}

/** Everything that changed between two snapshots. */
export async function changesBetween(dir: string, before: string, after: string): Promise<Changes> {
  if (before === after) return { files: [], diff: "", truncated: false };
  // -z: paths exactly as they are (no quoting) and renames as two separate paths, so counts match names.
  const [names, nums, patch] = await Promise.all([
    git(dir, ["diff", "--name-status", "-z", "-M", before, after]),
    git(dir, ["diff", "--numstat", "-z", "-M", before, after]),
    git(dir, ["diff", "-M", "--no-color", "--unified=2", before, after]),
  ]);
  const counts = new Map<string, { added: number; removed: number }>();
  const n = nums.out.split("\0");
  for (let i = 0; i < n.length; i++) {
    const [a, r, path] = n[i].split("\t");
    if (r === undefined) continue;
    const name = path || n[(i += 2)]; // a rename: "a\tr\t" then old\0new
    counts.set(name, { added: Number(a) || 0, removed: Number(r) || 0 }); // "-" for binary files → 0
  }
  const files: FileChange[] = [];
  const t = names.out.split("\0");
  for (let i = 0; i < t.length && t[i]; ) {
    const code = t[i++];
    const path = code[0] === "R" || code[0] === "C" ? ((i += 1), t[i++]) : t[i++];
    files.push({ path, status: STATUS[code[0]] ?? "modified", ...(counts.get(path) ?? { added: 0, removed: 0 }) });
  }
  return { files, ...budgetDiff(patch.out) };
}
