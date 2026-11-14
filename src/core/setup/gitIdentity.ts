// Git's identity for the "Tell Git your name and email" step, filled in so the learner pastes one right command:
// the Mac account's full name, and the private email GitHub gives every account (<id>+<username>@users.noreply.
// github.com). Commits signed with that email count as the learner's on GitHub, and their real email stays private.
// Plain code (no AI); tested with a fake GitHub.
import { execFile } from "node:child_process";

/** The Mac account's full name (as in System Settings → Users & Groups), or undefined. */
export function macFullName(): Promise<string | undefined> {
  return new Promise((resolve) => {
    execFile("/usr/bin/id", ["-F"], { timeout: 2000 }, (err, out) => {
      const name = String(out ?? "").trim();
      resolve(!err && name && name.length <= 100 && !/[\n\r]/.test(name) ? name : undefined);
    });
  });
}

export type GithubIdentity = { email: string; name?: string };

/** GitHub's private commit email for `login` (and the account's public name, if it has one). Undefined if GitHub can't say. */
export async function githubIdentity(login: string, fetchFn: typeof fetch = fetch): Promise<GithubIdentity | undefined> {
  try {
    const res = await fetchFn(`https://api.github.com/users/${encodeURIComponent(login)}`, {
      signal: AbortSignal.timeout(5000),
      headers: { "user-agent": "gaide-guide", accept: "application/vnd.github+json" },
    });
    if (!res.ok) return undefined;
    const j = (await res.json()) as { id?: unknown; login?: unknown; name?: unknown };
    if (typeof j.id !== "number" || !Number.isSafeInteger(j.id) || typeof j.login !== "string" || !/^[A-Za-z0-9-]{1,39}$/.test(j.login)) return undefined;
    const name = typeof j.name === "string" && j.name.trim() && !/[\n\r]/.test(j.name) ? j.name.trim().slice(0, 100) : undefined;
    return { email: `${j.id}+${j.login}@users.noreply.github.com`, name };
  } catch {
    return undefined;
  }
}
