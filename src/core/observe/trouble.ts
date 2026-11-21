// Notices when something in the learner's terminal went wrong (PRD §5.4, Observe: terminal output). Plain code only:
// what is new on the screen since the last look, and whether a line of it looks like an error. The guide then keeps
// the step, but says what to do about the error first (main/teach.ts). Nothing here calls the AI.

/** Terminal apps: the only apps the guide reads by itself, without the learner asking (their text is read through Accessibility). */
export const TERMINAL_APPS = [
  "com.apple.Terminal",
  "com.googlecode.iterm2",
  "com.mitchellh.ghostty",
  "dev.warp.Warp-Stable",
  "net.kovidgoyal.kitty",
  "com.github.wez.wezterm",
  "org.alacritty",
  "co.zeit.hyper",
];

/** A terminal pads its text with spaces and blank lines: without them, the same screen always reads the same. */
export function tidy(text: string): string {
  return text.replace(/[ \t]+$/gm, "").replace(/\s+$/, "");
}

/** How much of the earlier text is looked for in the newer one to line the two up. */
const ANCHOR = 200;

/**
 * What `now` shows that `before` didn't, for a terminal (text is only added at the end). It starts at the line the
 * new part begins on: that first line was there before (the prompt), with the command they typed after it. The line
 * they type on can also change (they erase a word and type another): then the lines above it line the two up.
 * Null: the two can't be lined up (the screen was cleared, another tab, a full-screen program drew over it).
 */
export function added(before: string, now: string): string | null {
  if (!before) return null;
  const anchor = before.slice(-ANCHOR);
  const at = now.lastIndexOf(anchor);
  if (at >= 0) return now.slice(now.lastIndexOf("\n", at + anchor.length - 1) + 1);
  const above = before.slice(0, Math.max(0, before.lastIndexOf("\n"))).slice(-ANCHOR);
  const up = above ? now.lastIndexOf(`${above}\n`) : -1;
  return up < 0 ? null : now.slice(up + above.length + 1);
}

/**
 * Lines that say a command failed. Each starts at the left edge: the shell and command line tools write errors there.
 * What a coding AI shows inside its own screen is indented, so its errors (which it handles itself) don't match.
 */
const ERROR_LINES: RegExp[] = [
  /^-?(?:zsh|bash|sh): .+/, // zsh: command not found: nmp · bash: nmp: command not found · zsh: parse error near …
  /^[^\s:]+: .*(?:command not found|no such file or directory|permission denied|operation not permitted|not a directory|is a directory|(?:illegal|invalid|unknown|unrecognized) option)/i,
  /^npm (?:ERR!|error)(?: |$)/,
  /^(?:fatal|error|ERROR|Error|FAILED|panic): ?\S/,
  /^[A-Za-z_][\w.]*(?:Error|Exception)(?::| \[)/, // ModuleNotFoundError: … · TypeError [ERR_…]: …
  /^Traceback \(most recent call last\):/,
  /^(?:xcrun|xcode-select|brew|pip3?|git|gh|vercel|docker|node|python3?|code|ssh|sudo): (?:error|fatal)\b/i,
  /^curl: \(\d+\) /,
  /^ssh: \S|^\S+@\S+: Permission denied/,
  /^remote: (?:error|fatal|Repository not found|Permission to|Invalid|Support for password)/i,
  /^ ?! \[(?:remote )?rejected\]/,
  /^Sorry, try again\.|^sudo: \d+ incorrect password/,
  /^ ?(?:⨯|✘) \S/, // Next.js and Vite mark a failed build this way
  /^unknown (?:command|option|shorthand flag)\b/i,
];

const TRACEBACK = /^Traceback \(most recent call last\):/;

/**
 * zsh shows this instead of its prompt while it waits for the rest of a command: a quote that was opened and never
 * closed (a command pasted without its last quote). Nothing is wrong on screen, and nothing happens until Control-C.
 */
const WAITING = /^(?:(?:d?quote|bquote|heredoc|cmdsubst|pipe|cmdand|cmdor|braceparam|subsh|cursh|math|mathsubst)\s?)+> ?/;

/** The line that best names the error: after a Python traceback the last one (the error itself), else the first. */
export function errorLine(lines: string[]): string | null {
  const hits = lines.filter((l) => l.length <= 400 && ERROR_LINES.some((p) => p.test(l)));
  if (!hits.length) return null;
  if (hits.some((l) => TRACEBACK.test(l))) return hits.findLast((l) => !TRACEBACK.test(l)) ?? hits[0];
  return hits[0];
}

/** Said with no AI call: the shell waits for the rest of a command. */
export const WAITING_SAY = "Terminal waits for the rest of a command: a quote was opened but never closed. Press Control-C to cancel it. Then do the step again.";

/** How much terminal text goes with an error (to the AI): the command line, and the end of what it printed. */
const EXCERPT = 1500;

function excerpt(text: string): string {
  if (text.length <= EXCERPT) return text;
  const first = text.slice(0, text.indexOf("\n") + 1 || 0).slice(0, 300);
  const tail = text.slice(-(EXCERPT - first.length));
  return `${first}…\n${tail.slice(tail.indexOf("\n") + 1)}`;
}

export type Seen =
  /** A command just failed. `times`: how often this same line came up on this step. `waiting`: the shell waits for the rest of a command. */
  | { kind: "error"; line: string; excerpt: string; times: number; waiting?: true }
  /** After an error: they ran something else, and it gave no error. */
  | { kind: "moved-on" };

/**
 * Follows one terminal's text, look by look. An error counts only when it is new (it wasn't on screen at the look
 * before) and the output has stopped growing (the same text twice in a row): one answer per failed command, with
 * all of what it printed. Typing alone (no Return yet) is neither an error nor moving on.
 */
export class TerminalWatch {
  private key = "";
  private prev: string | null = null;
  /** The text before the output that is coming in now (null: nothing is coming in). */
  private base: string | null = null;
  private active: string | null = null;
  private counts = new Map<string, number>();

  /** A new step: errors count from zero again. What's on screen stays known, so an old error isn't taken for a new one. */
  step() {
    this.active = null;
    this.counts.clear();
  }

  /** The help for the error is no longer shown (the learner closed it). */
  drop() {
    this.active = null;
  }

  /** `key`: which terminal this is (the app). Another one than last time: only remembered, as the new starting point. */
  look(key: string, raw: string): Seen | null {
    const text = tidy(raw);
    if (key !== this.key || this.prev === null) {
      this.key = key;
      this.prev = text;
      this.base = null;
      return null;
    }
    if (text !== this.prev) {
      if (this.base === null) this.base = this.prev;
      this.prev = text;
      if (!added(this.base, text)) this.base = null; // can't tell what's new: start again from here
      return null;
    }
    if (this.base === null) return null;
    const a = added(this.base, text);
    this.base = null;
    if (!a) return null;
    const lines = a.split("\n");
    const fresh = lines.slice(1); // the first line is the prompt they typed at
    const waiting = WAITING.test(lines.at(-1) ?? "");
    const line = waiting ? lines.at(-1)!.trim() : errorLine(fresh);
    if (!line) {
      // A whole new line with no error: a command ran. (Letters typed at the prompt add no line.)
      if (!this.active || !fresh.some((l) => l.trim())) return null;
      this.active = null;
      return { kind: "moved-on" };
    }
    const times = (this.counts.get(line) ?? 0) + 1;
    this.counts.set(line, times);
    this.active = line;
    return { kind: "error", line, excerpt: excerpt(a), times, ...(waiting ? { waiting: true as const } : {}) };
  }
}

const KEYS = /\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AIza[0-9A-Za-z_-]{20,}|xox[abprs]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16})/g;
const NAMED_SECRET = /\b([A-Za-z0-9_]*(?:KEY|TOKEN|SECRET|PASSWORD|PASSWD|key|token|secret|password)[A-Za-z0-9_]*["']?\s*[=:]\s*)["']?[^\s"']{6,}["']?/g;
const URL_LOGIN = /(:\/\/[^\s/:@]+:)[^\s/@]+@/g;
const LONG_BLOB = /\b(?:[0-9a-f]{32,}|[A-Za-z0-9+_-]{40,}={0,2})/g;

/**
 * Terminal text on its way to the AI: no API keys, tokens or passwords (a terminal can show a `.env` file), and no
 * home folder name (it is the person's account name). Plain code, before any AI call.
 */
export function scrub(text: string, home?: string): string {
  let t = text.replace(KEYS, "[key]").replace(NAMED_SECRET, "$1[hidden]").replace(URL_LOGIN, "$1[hidden]@").replace(LONG_BLOB, "[hidden]");
  if (home && home.length > 1) t = t.split(home).join("~");
  return t;
}

/** A fix the AI suggests is never offered to copy when it could destroy work, needs the admin password, or is more than one line. */
const RISKY = /\bsudo\b|\brm\b|--force\b|--hard\b|--no-verify\b|\bpush\b.*\s-f\b|\bclean\s+-|\|\s*(?:sh|bash|zsh)\b|\bmkfs|\bdd\s|\bchmod\s+-R|\bchown\b|\bkillall\b|>\s*[~/.]|\n/;

export function riskyCommand(command: string): boolean {
  return RISKY.test(command);
}

// ---------- VS Code's terminal: it gives no text to other apps, so Gaide's helper extension reports each command ----------

/** A command that ended in an editor's terminal, as the helper extension (resources/gaide-vscode) reports it. */
export type EndedCommand = { command: string; exitCode: number; output: string; app?: string };

/** One line of the helper's file. Null: not a line of ours (cut off, or something else wrote there). */
export function parseEnded(line: string): EndedCommand | null {
  try {
    const v = JSON.parse(line) as Record<string, unknown>;
    if (typeof v.command !== "string" || typeof v.exitCode !== "number" || !Number.isInteger(v.exitCode)) return null;
    return { command: v.command.slice(0, 500), exitCode: v.exitCode, output: typeof v.output === "string" ? v.output.slice(-8000) : "", app: typeof v.app === "string" ? v.app.slice(0, 60) : undefined };
  } catch {
    return null;
  }
}

/** What a terminal's raw output shows as text: no colour codes or cursor moves, and a line drawn over (a progress bar) only as it ended. */
export function plainOutput(raw: string): string {
  const text = raw
    .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, "") // titles and shell marks
    .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "") // colours, cursor moves
    .replace(/\x1b[@-Z\\-_=>]/g, "")
    .replace(/\r+\n/g, "\n")
    .split("\n")
    .map((l) => l.slice(l.lastIndexOf("\r") + 1))
    .join("\n")
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x08\x0b-\x1f\x7f]/g, "");
  return tidy(text);
}

/**
 * Follows the commands the helper reports. The exit code says whether a command failed (no guessing from its
 * words): 0 is fine; above 128 it was stopped with Control-C or closed, which is the learner's own doing.
 */
export class CommandWatch {
  private active = false;
  private counts = new Map<string, number>();

  step() {
    this.active = false;
    this.counts.clear();
  }

  drop() {
    this.active = false;
  }

  ended(c: EndedCommand): Seen | null {
    if (c.exitCode > 128) return null;
    if (c.exitCode === 0) {
      if (!this.active) return null;
      this.active = false;
      return { kind: "moved-on" };
    }
    const out = plainOutput(c.output);
    const lines = out.split("\n").filter((l) => l.trim());
    const line = (errorLine(lines) ?? lines.at(-1) ?? `exit code ${c.exitCode}`).trim().slice(0, 400);
    const times = (this.counts.get(line) ?? 0) + 1;
    this.counts.set(line, times);
    this.active = true;
    return { kind: "error", line, excerpt: excerpt(`$ ${c.command.trim()}\n${out}`), times };
  }
}
