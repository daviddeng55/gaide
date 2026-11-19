// The PATH a user's own Terminal would have. An app opened from Finder gets a bare PATH (/usr/bin:/bin…), so
// `node` installed by the Node installer, Homebrew, nvm or Claude Code's installer wouldn't be found by checks.
import { execFile } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const MARK = "__PX_PATH__";

/** Places installers put programs, in the order a typical shell would search them. */
export function knownDirs(home = homedir()): string[] {
  const dirs = [
    join(home, ".local/bin"), // Claude Code's native installer
    join(home, ".claude/local"),
    "/opt/homebrew/bin",
    "/opt/homebrew/sbin",
    "/usr/local/bin", // the Node.js installer
    join(home, ".volta/bin"),
    join(home, ".npm-global/bin"),
    join(home, ".bun/bin"),
    "/usr/bin",
    "/bin",
    "/usr/sbin",
    "/sbin",
  ];
  // nvm: the newest installed Node version.
  const nvm = join(home, ".nvm/versions/node");
  if (existsSync(nvm)) {
    const versions = readdirSync(nvm)
      .filter((v) => /^v\d/.test(v))
      .sort((a, b) => compareVersions(b.slice(1), a.slice(1)));
    if (versions[0]) dirs.unshift(join(nvm, versions[0], "bin"));
  }
  return dirs;
}

/** Joins PATH lists, keeping the first occurrence of each folder. */
export function mergePaths(...lists: (string | undefined)[]): string {
  const seen = new Set<string>();
  for (const list of lists) for (const d of (list ?? "").split(":")) if (d && !seen.has(d)) seen.add(d);
  return [...seen].join(":");
}

/** Asks the user's login shell for its PATH (reads ~/.zprofile, ~/.zshrc). Falls back to "" after `timeoutMs`. */
export function loginShellPath(timeoutMs = 4000): Promise<string> {
  const shell = process.env.SHELL && /\/(zsh|bash)$/.test(process.env.SHELL) ? process.env.SHELL : "/bin/zsh";
  return new Promise((resolve) => {
    execFile(shell, ["-ilc", `printf '${MARK}%s${MARK}' "$PATH"`], { timeout: timeoutMs, env: { HOME: homedir(), TERM: "dumb" } }, (_err, stdout) => {
      const m = String(stdout ?? "").match(new RegExp(`${MARK}(.*)${MARK}`));
      resolve(m ? m[1] : "");
    });
  });
}

/**
 * When the files a login shell reads to set PATH last changed (the shell's start-up files, /etc/paths and
 * /etc/paths.d): installers add their folder there. Plain file times, so it costs next to nothing to ask often.
 */
export function pathFilesStamp(home = homedir()): string {
  const files = [".zshenv", ".zprofile", ".zshrc", ".zlogin", ".bash_profile", ".bashrc", ".profile"].map((f) => join(home, f));
  return [...files, "/etc/paths", "/etc/paths.d"]
    .map((f) => {
      try {
        return statSync(f).mtimeMs;
      } catch {
        return 0;
      }
    })
    .join(",");
}

/** Login shell PATH first, then the known folders, then whatever this process had. */
export async function userPath(): Promise<string> {
  return mergePaths(await loginShellPath(), knownDirs().join(":"), process.env.PATH);
}

/** -1, 0 or 1, comparing "20.11.1" with "20.9" number by number. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}
