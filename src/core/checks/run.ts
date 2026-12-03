// Runs a step's check: plain code, no AI (PRD §4). Each kind answers "did it happen?" in milliseconds.
// Output of commands is only tested against a pattern; it's never returned, stored or logged (it can hold
// personal details, e.g. `claude auth status` prints the account's email).
import { hintedLine, nearLine } from "./near.ts";
import { execFile } from "node:child_process";
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { homedir, tmpdir, userInfo } from "node:os";
import { basename, join } from "node:path";
import { aiArgvProblem, CHECK_PROGRAMS, type Check, type WindowApp } from "../../shared/plan.ts";
import { compareVersions } from "./shellPath.ts";

export type CheckVars = {
  project?: string;
  githubUser?: string;
  /** The deployed site, e.g. https://send-log.vercel.app (no trailing slash). */
  liveUrl?: string;
};

/** A window that is open now: its title and, for a browser whose address bar can be read, the address in it. */
export type SeenWindow = { title: string; url?: string };

/** Where the project's coding AI is open: in the project folder, only in another folder, or nowhere. */
export type CodingAiOpen = "project" | "elsewhere" | "none";

export type CheckContext = {
  vars: CheckVars;
  /** PATH for command checks (see shellPath.ts). */
  path: string;
  home?: string;
  timeoutMs?: number;
  /** Folders searched by `app` checks (default /Applications and ~/Applications). */
  appDirs?: string[];
  /** Folder searched by `download` checks (default ~/Downloads). */
  downloadsDir?: string;
  /** The open windows of one kind of app, for `window` checks (screen.ts). Missing, or null = the screen can't be read (Accessibility is off). */
  windows?: (app: WindowApp) => Promise<SeenWindow[] | null>;
  /** Where the project's coding AI is open, for `codingAi` checks. */
  codingAi?: () => Promise<CodingAiOpen>;
  /** The coding AI is in the middle of a turn (only known for one with hooks, Claude Code), for `idle` checks. */
  aiTurning?: () => boolean;
};

export type CheckResult = {
  ok: boolean;
  /** Short reason, safe to show and log (never command output). */
  detail: string;
  /** A value the user has to give before this can pass (e.g. their GitHub username). */
  needs?: keyof CheckVars;
  /** `detail` is the check's own hint for the learner (what to look at in their work), not the plain reason. */
  hinted?: boolean;
  /** A file check: the line is there, but indented where it must start at the left edge. */
  indented?: boolean;
  /** A file check: a line of the learner's is almost the one wanted, and what differs (checks/near.ts). */
  near?: string;
  /** Plain code can't tell here (a `confirm` check, or the screen can't be read): the learner says when it's done. */
  ask?: boolean;
  ms: number;
};

type Outcome = Omit<CheckResult, "ms">;

/** Running totals, for measuring what the guide costs while it waits (GAIDE_PERF): checks run, programs started. */
export const checkStats = { checks: 0, spawns: 0, spawnMs: 0 };

/** Fills in {project}, {home}, {githubUser}. Returns the missing variable instead if one isn't set. */
export function expand(template: string, ctx: CheckContext): { text: string } | { needs: keyof CheckVars } {
  const home = ctx.home ?? homedir();
  let missing: keyof CheckVars | undefined;
  const text = template
    .replace(/\{(project|home|githubUser|liveUrl)\}/g, (_m, key: string) => {
      if (key === "home") return home;
      const v = ctx.vars[key as keyof CheckVars];
      if (!v) missing ??= key as keyof CheckVars;
      if (key === "liveUrl") return (v ?? "").replace(/\/+$/, "");
      return key === "githubUser" ? encodeURIComponent(v ?? "") : (v ?? "");
    })
    .replace(/^~(?=\/|$)/, home);
  return missing ? { needs: missing } : { text };
}

/**
 * A small, predictable environment for checks. USER matters: Claude Code finds its login in the Keychain by
 * user name, so without it `claude auth status` says "not logged in".
 */
export function commandEnv(ctx: CheckContext): NodeJS.ProcessEnv {
  const user = userInfo().username;
  return {
    HOME: ctx.home ?? homedir(),
    PATH: ctx.path,
    USER: user,
    LOGNAME: user,
    SHELL: process.env.SHELL ?? "/bin/zsh",
    TMPDIR: process.env.TMPDIR ?? tmpdir(),
    LANG: "en_US.UTF-8",
    NO_COLOR: "1",
    // A check only looks. Without this, `git status` takes the repository's lock for a moment to tidy its index, and
    // a `git add` or `git commit` by the learner (or the coding AI) at that moment fails with "index.lock exists".
    GIT_OPTIONAL_LOCKS: "0",
  };
}

function run(argv: string[], ctx: CheckContext, cwd: string): Promise<{ code: number; output: string; missing: boolean }> {
  return new Promise((resolve) => {
    const t0 = performance.now();
    checkStats.spawns++;
    execFile(
      argv[0],
      argv.slice(1),
      { cwd, timeout: ctx.timeoutMs ?? 4000, env: commandEnv(ctx), maxBuffer: 1 << 20 },
      (err, stdout, stderr) => {
        checkStats.spawnMs += performance.now() - t0;
        const e = err as (NodeJS.ErrnoException & { code?: number | string }) | null;
        resolve({
          code: e ? (typeof e.code === "number" ? e.code : -1) : 0,
          output: `${stdout ?? ""}${stderr ?? ""}`,
          missing: e?.code === "ENOENT",
        });
      },
    );
  });
}

const firstVersion = (s: string) => s.match(/\d+(?:\.\d+){0,2}/)?.[0];

/** How a path is shown: inside the project relative to it, otherwise with ~ for the home folder. */
export function shortPath(path: string, project: string | undefined, home: string): string {
  if (project && path.startsWith(project + "/")) return path.slice(project.length + 1);
  if (project && path === project) return path.startsWith(home + "/") ? "~" + path.slice(home.length) : path;
  return path.startsWith(home + "/") ? "~" + path.slice(home.length) : path;
}

/**
 * Python as a check reads it: the same code, written the one way the checks' patterns expect. A learner's right code
 * in another style must pass (`print (x)`, `nn.Linear(in_features=64, out_features=32)`, `range(0, 100)`,
 * `import torch.nn as nn`). It only ever makes more code match, never less.
 */
export function samePython(text: string): string {
  return text
    .replace(/([\w\])]) +\(/g, "$1(") // print (x) → print(x)
    .replace(/\b(?:in_features|out_features|params)\s*=\s*/g, "") // keyword names the patterns don't name
    .replace(/\brange\(\s*0\s*,\s*/g, "range(") // range(0, 100) → range(100)
    .replace(/^import torch\.nn as nn\s*(#.*)?$/gm, "from torch import nn");
}

/** The text under a Markdown heading (any level, case and spaces ignored), up to the next heading; null: no such heading. */
export function sectionOf(markdown: string, heading: string): string | null {
  const want = heading.trim().replace(/\s+/g, " ").toLowerCase();
  const lines = markdown.replace(/\r/g, "").split("\n");
  const start = lines.findIndex((l) => /^#{1,6}\s/.test(l) && l.replace(/^#+\s*/, "").trim().replace(/\s+/g, " ").toLowerCase() === want);
  if (start < 0) return null;
  const end = lines.findIndex((l, i) => i > start && /^#{1,6}\s/.test(l));
  return lines.slice(start + 1, end < 0 ? undefined : end).join("\n");
}

/** Words: runs of letters, or a number (96.4 is one word). A blank left as ___ is none. */
export const wordCount = (text: string) => (text.match(/\p{N}+(?:[.,]\p{N}+)*|\p{L}[\p{L}\p{N}'’-]*/gu) ?? []).length;

/** A failing check with a hint for the learner says the hint instead of the plain reason. */
async function check(c: Check, ctx: CheckContext): Promise<Outcome> {
  const r = await checkOne(c, ctx);
  if (r.ok || r.needs || !("hint" in c) || !c.hint) return r;
  return { ...r, detail: r.indented ? leftEdge(c.hint) : (r.near ?? c.hint), hinted: true };
}

/** The hint for a line that is there, but indented: "The line x isn't there yet." → "The line x should start at the left edge…". */
export function leftEdge(hint: string): string {
  const edge = "should start at the left edge, with no spaces before it (Python stops on a line indented by mistake).";
  const m = /^(The (?:first |last )?line .+?) (?:isn't there yet|isn't right yet)\b.*$/.exec(hint);
  return m ? `${m[1]} ${edge}` : `${hint.replace(/[.\s]+$/, "")}. It's there, but it ${edge}`;
}

async function checkOne(c: Check, ctx: CheckContext): Promise<Outcome> {
  const home = ctx.home ?? homedir();
  switch (c.kind) {
    case "command": {
      // The schema already allows only these; checked again because a check could be built in code.
      if (!(CHECK_PROGRAMS as readonly string[]).includes(c.argv[0])) return { ok: false, detail: `${c.argv[0]} isn't allowed` };
      // Whoever wrote the check (the AI, a plan saved before these rules, a change sent from a window), it only looks:
      // no option that runs a program or writes a file (git ls-remote --upload-pack=…, node -e).
      const problem = aiArgvProblem(c.argv);
      if (problem) return { ok: false, detail: problem };
      const where = c.cwd === "home" || !ctx.vars.project || !existsSync(ctx.vars.project) ? home : ctx.vars.project;
      // {project}, {home}, {githubUser} and ~ in the arguments are filled in too: there's no shell to do it, and a
      // check like `python -m py_compile {project}/main.py` could otherwise never pass. The program stays as it is.
      const argv = [c.argv[0]];
      for (const a of c.argv.slice(1)) {
        const e = expand(a, ctx);
        if ("needs" in e) return { ok: false, detail: `needs ${e.needs}`, needs: e.needs };
        argv.push(e.text);
      }
      const r = await run(argv, ctx, where);
      if (r.missing) return { ok: false, detail: `${c.argv[0]} isn't installed` };
      if (r.code !== (c.exitCode ?? 0)) return { ok: false, detail: `${c.argv.join(" ")} failed (exit ${r.code})` };
      if (c.output && !new RegExp(c.output, "i").test(r.output)) return { ok: false, detail: `${c.argv.join(" ")} didn't say what was expected` };
      if (c.minVersion) {
        const v = firstVersion(r.output);
        if (!v) return { ok: false, detail: `no version from ${c.argv[0]}` };
        if (compareVersions(v, c.minVersion) < 0) return { ok: false, detail: `${c.argv[0]} ${v} is older than ${c.minVersion}` };
      }
      return { ok: true, detail: `${c.argv.join(" ")} worked` };
    }
    case "file": {
      const p = expand(c.path, ctx);
      if ("needs" in p) return { ok: false, detail: `needs ${p.needs}`, needs: p.needs };
      const name = shortPath(p.text, ctx.vars.project, home);
      const exists = existsSync(p.text);
      if (c.exists === false) return exists ? { ok: false, detail: `${name} still exists` } : { ok: true, detail: `${name} is gone` };
      if (!exists) return { ok: false, detail: `${name} doesn't exist yet` };
      if (c.section || c.minWords) {
        if (!statSync(p.text).isFile()) return { ok: false, detail: `${name} isn't a file` };
        const all = readFileSync(p.text, "utf8");
        const text = c.section ? sectionOf(all, c.section) : all;
        if (text === null) return { ok: false, detail: `${name} has no part "${c.section}"` };
        if (c.minWords && wordCount(text) < c.minWords) return { ok: false, detail: `${name}${c.section ? `'s part "${c.section}"` : ""} has fewer than ${c.minWords} words` };
        if (c.contains && !new RegExp(c.contains, "mi").test(text)) return { ok: false, detail: `${name}${c.section ? `'s part "${c.section}"` : ""} doesn't say it yet` };
      } else if (c.contains) {
        if (!statSync(p.text).isFile()) return { ok: false, detail: `${name} isn't a file` };
        const raw = readFileSync(p.text, "utf8");
        const text = p.text.endsWith(".py") ? samePython(raw) : raw;
        if (!new RegExp(c.contains, "m").test(text)) {
          // A line that must start at the left edge, there but with spaces before it (Python stops on it): say so.
          const indented = /^\^[^\\\s]/.test(c.contains) && new RegExp(`^[ \t]+${c.contains.slice(1)}`, "m").test(text);
          // Typed with a slip ("possesion"): the line they meant, and the word that differs.
          const wanted = !indented && "hint" in c && c.hint ? hintedLine(c.hint) : null;
          const near = wanted && p.text.endsWith(".py") ? nearLine(raw, wanted) : null;
          return { ok: false, detail: indented ? `${name} has it, but indented` : `${name} doesn't have it yet`, ...(indented ? { indented } : {}), ...(near ? { near } : {}) };
        }
      }
      if (c.newerThan) {
        const o = expand(c.newerThan, ctx);
        if ("needs" in o) return { ok: false, detail: `needs ${o.needs}`, needs: o.needs };
        if (existsSync(o.text) && statSync(p.text).mtimeMs < statSync(o.text).mtimeMs)
          return { ok: false, detail: `${name} is older than ${shortPath(o.text, ctx.vars.project, home)}` };
      }
      return { ok: true, detail: `${name} exists` };
    }
    case "http": {
      const u = expand(c.url, ctx);
      if ("needs" in u) return { ok: false, detail: `needs ${u.needs}`, needs: u.needs };
      // Plans saved before the fix in planner.ts hold "https://{liveUrl}": the address would start with https:// twice.
      u.text = u.text.replace(/^https?:\/\/(?=https?:\/\/)/i, "");
      try {
        const res = await fetch(u.text, { signal: AbortSignal.timeout(ctx.timeoutMs ?? 4000), headers: { "user-agent": "gaide-guide" } });
        const want = c.status ?? 200;
        if (res.status !== want) return { ok: false, detail: `${u.text} answered ${res.status}` };
        if (c.contains && !new RegExp(c.contains, "i").test(await res.text())) return { ok: false, detail: `${u.text} doesn't show it yet` };
        return { ok: true, detail: `${u.text} answered ${res.status}` };
      } catch {
        return { ok: false, detail: `${u.text} didn't answer` };
      }
    }
    case "git": {
      const dir = ctx.vars.project;
      if (!dir) return { ok: false, detail: "needs project", needs: "project" };
      if (!existsSync(dir)) return { ok: false, detail: `${dir} doesn't exist yet` };
      const git = (...args: string[]) => run(["git", ...args], ctx, dir);
      // The folder itself must be the repository (not just inside one, e.g. a home folder under Git).
      const top = await git("rev-parse", "--show-toplevel");
      if (top.missing) return { ok: false, detail: "git isn't installed" };
      if (top.code !== 0 || realpathSync(top.output.trim()) !== realpathSync(dir)) return { ok: false, detail: "not a Git repository yet" };
      if (c.is === "repo") return { ok: true, detail: "Git repository" };
      if (c.is === "hasCommits") {
        return (await git("rev-parse", "--verify", "--quiet", "HEAD")).code === 0 ? { ok: true, detail: "has commits" } : { ok: false, detail: "no commits yet" };
      }
      if (c.is === "hasRemote") return (await git("remote")).output.trim() ? { ok: true, detail: "has a remote" } : { ok: false, detail: "no remote yet" };
      if (c.is === "clean") return (await git("status", "--porcelain")).output.trim() ? { ok: false, detail: "uncommitted changes" } : { ok: true, detail: "clean" };
      // pushed: has an upstream and nothing waiting to go up.
      const ahead = await git("rev-list", "--count", "@{u}..HEAD");
      if (ahead.code !== 0) return { ok: false, detail: "not pushed yet" };
      return Number(ahead.output.trim()) === 0 ? { ok: true, detail: "pushed" } : { ok: false, detail: "commits not pushed yet" };
    }
    case "app": {
      const dirs = ctx.appDirs ?? ["/Applications", join(home, "Applications")];
      const found = c.names.find((n) => dirs.some((d) => existsSync(join(d, `${n}.app`))));
      return found ? { ok: true, detail: `${found} is installed` } : { ok: false, detail: `${c.names[0]} isn't installed` };
    }
    case "download": {
      let names: string[] = [];
      try {
        names = readdirSync(ctx.downloadsDir ?? join(home, "Downloads"));
      } catch {
        /* no Downloads folder: nothing downloaded */
      }
      const wanted = new RegExp(c.name, "i");
      const found = names.find((n) => wanted.test(n));
      return found ? { ok: true, detail: `${found} is in Downloads` } : { ok: false, detail: "not in Downloads yet" };
    }
    case "window": {
      const name = WINDOW_APP_NAME[c.app];
      const seen = ctx.windows ? await ctx.windows(c.app) : null;
      if (!seen) return { ok: false, detail: "Gaide can't see your windows (Accessibility is off)", ask: true };
      if (!seen.length) return { ok: false, detail: `${name} has no window open yet` };
      // {projectName} is the project folder's own name ("my-climbing-log"), matched as plain text.
      const project = ctx.vars.project ? basename(ctx.vars.project) : undefined;
      if (!project && /\{projectName\}/.test(`${c.title ?? ""}${c.url ?? ""}`)) return { ok: false, detail: "needs project", needs: "project" };
      const pattern = (p: string | undefined) => (p ? new RegExp(p.replaceAll("{projectName}", (project ?? "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), "i") : null);
      const title = pattern(c.title);
      const url = pattern(c.url);
      if (seen.some((w) => (!title || title.test(w.title)) && (!url || (w.url !== undefined && url.test(w.url))))) return { ok: true, detail: `${name} shows it` };
      // A browser that keeps its address bar to itself (Arc): only the learner can tell where it is.
      if (url && seen.every((w) => w.url === undefined)) return { ok: false, detail: `Gaide can't read the address in ${name}`, ask: true };
      return { ok: false, detail: `${name} doesn't show it yet` };
    }
    case "codingAi": {
      if (c.open === "idle") return ctx.aiTurning?.() ? { ok: false, detail: "the coding AI is still working: wait until it stops" } : { ok: true, detail: "the coding AI has stopped" };
      if (!ctx.codingAi) return { ok: false, detail: "Gaide can't look for the coding AI here", ask: true };
      const where = await ctx.codingAi();
      if (c.open === "none") return where === "none" ? { ok: true, detail: "the coding AI is closed" } : { ok: false, detail: "the coding AI is still open" };
      if (where === "project") return { ok: true, detail: "the coding AI is open in the project" };
      return { ok: false, detail: where === "elsewhere" ? "the coding AI is open in another folder" : "the coding AI isn't open yet" };
    }
    case "confirm":
      return { ok: false, detail: "waiting for you to say it's done", ask: true };
    case "all": {
      // In order, stopping at the first failure. Order matters: `xcode-select -p` before `git`, because running
      // Apple's git without the Command Line Tools pops up an install dialog.
      for (const sub of c.checks) {
        const r = await check(sub, ctx);
        if (!r.ok) return r;
      }
      return { ok: true, detail: "all passed" };
    }
    case "any": {
      let first: Outcome | undefined;
      for (const sub of c.checks) {
        const r = await check(sub, ctx);
        if (r.ok) return r;
        first ??= r;
      }
      return first!;
    }
  }
}

/** How a `window` check's kind of app is named in what the learner reads. */
const WINDOW_APP_NAME: Record<WindowApp, string> = {
  browser: "The browser",
  editor: "VS Code",
  terminal: "Terminal",
  python: "Python",
  simulator: "The Simulator",
  docker: "Docker Desktop",
  xcode: "Xcode",
  finder: "Finder",
};

export async function runCheck(c: Check, ctx: CheckContext): Promise<CheckResult> {
  const t0 = performance.now();
  checkStats.checks++;
  let r: Outcome;
  try {
    r = await check(c, ctx);
  } catch (e) {
    r = { ok: false, detail: `check failed: ${(e as Error).message}` };
  }
  return { ...r, ms: Math.round(performance.now() - t0) };
}

const LOCAL_URL = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i;

/** Every URL an http check (or one inside "all"/"any") asks for. */
function httpUrls(c: Check): string[] {
  if (c.kind === "http") return [c.url];
  return "checks" in c && Array.isArray(c.checks) ? c.checks.flatMap(httpUrls) : [];
}

/**
 * A check whose answer changes only when the project folder does, and that starts programs: Git's checks (with
 * `xcode-select -p`, which stays true once the tools are in). The project's watcher checks again the moment the
 * folder (its .git included) changes, so polling it often only costs programs started.
 */
function watchedGit(c: Check): boolean {
  if (c.kind === "git") return true;
  if (c.kind === "command" && c.argv[0] === "git" && c.cwd === "project") return true; // `git rev-list …` in the project
  if (c.kind === "all") return c.checks.some((x) => watchedGit(x) && x.kind !== "all") && c.checks.every((x) => watchedGit(x) || (x.kind === "command" && x.argv[0] === "xcode-select") || (x.kind === "file" && x.path.startsWith("{project}/")));
  return false;
}

/** After this long with nothing happening, checks are run less often (see pollInterval). */
export const QUIET_MS = 2 * 60_000;
export const LONG_QUIET_MS = 10 * 60_000;

/**
 * How often to re-run a check while waiting for it. Network checks back off so they can't hit rate limits.
 * `quietMs`: how long since anything happened (the step was shown, a file changed, the learner pressed Check).
 */
export function pollInterval(c: Check, attempt: number, lastMs: number, quietMs = 0): number {
  // A server on this Mac (the learner's dev server) is local: no rate limit, and the tick should come at once.
  const network = httpUrls(c).some((u) => !LOCAL_URL.test(u));
  if (network) return Math.min(30_000, 2000 * 1.5 ** Math.min(attempt, 10));
  // Local checks: fast, but never more than half the time spent running the check. Git's: the watcher is the fast
  // path (a commit is seen at once), so once a second is enough (it was about 11 programs a second).
  const fast = Math.max(watchedGit(c) ? 1000 : 250, lastMs * 2);
  if (quietMs < QUIET_MS) return fast;
  // A long quiet (the learner is reading, signing in somewhere, or away): ease off, more for a check that costs
  // more (one that starts a program each time). Anything happening brings the fast pace back at once.
  if (quietMs < LONG_QUIET_MS) return Math.max(fast, Math.min(2000, lastMs * 6));
  return Math.max(500, fast, Math.min(4000, lastMs * 12));
}
