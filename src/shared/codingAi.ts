// The coding AI the learner builds with: an AI tool they run in the terminal that edits the project's files.
// Each project picks one (Plan.codingAi). Everything tool-specific is here: its name, how to install it, how to
// sign in, how a check sees it's ready, and how to find it running. Adding a tool is one entry.

export const CODING_AI_IDS = ["claude", "codex"] as const;
export type CodingAiId = (typeof CODING_AI_IDS)[number];

export type CodingAi = {
  /** What the learner sees and the prompts say ("Ask Claude Code to …"). */
  name: string;
  /** The command that starts it in the terminal. */
  command: string;
  maker: string;
  /** The account it runs on, for the sign-in step. */
  account: string;
  /** One line to paste in Terminal that installs it (no Node or Homebrew needed). */
  install: string;
  /** Its installer puts the command in ~/.local/bin, which a new Mac's Terminal doesn't search (the install step adds it). */
  localBin?: boolean;
  /** `<command> --version` output that means it's installed (regex). */
  versionOutput: string;
  /** A command that only looks (never signs in) and succeeds when signed in, plus the output it must show. */
  signedIn: { argv: string[]; output?: string };
  /** Typed inside the tool to leave it. */
  exit: string;
  /** Finding it running (aiOpen.ts): its process name, and a pattern for its command line when run by Node. */
  process: { name: string; line: string; ignore?: string };
  /** Its hooks tell the guide when a turn starts and ends. Without them, a turn ends after a quiet moment. */
  hooks: boolean;
};

export const CODING_AIS: Record<CodingAiId, CodingAi> = {
  claude: {
    name: "Claude Code",
    command: "claude",
    maker: "Anthropic",
    account: "a Claude plan (Pro or Max)",
    install: "curl -fsSL https://claude.ai/install.sh | bash",
    localBin: true,
    versionOutput: "Claude Code",
    signedIn: { argv: ["claude", "auth", "status"], output: '"loggedIn":\\s*true' },
    exit: "/exit",
    process: { name: "claude", line: "(/bin/claude|claude-code/cli\\.js)( |$)" },
    hooks: true,
  },
  codex: {
    name: "Codex",
    command: "codex",
    maker: "OpenAI",
    account: "a ChatGPT plan",
    install: "curl -fsSL https://chatgpt.com/codex/install.sh | sh",
    versionOutput: "codex",
    // Exits 0 when signed in ("Logged in using ChatGPT"), 1 when not.
    signedIn: { argv: ["codex", "login", "status"] },
    exit: "/exit",
    // The Codex desktop app runs its own `codex app-server`: that one isn't the learner's terminal.
    process: { name: "codex", line: "(/bin/codex|@openai/codex/bin/codex\\.js)( |$)", ignore: "app-server|\\.app/" },
    hooks: false,
  },
};

export const DEFAULT_CODING_AI: CodingAiId = "claude";

/** Any coding AI's name or command in a step's words ("Ask Claude Code…", "ask Codex…"). */
export const NAMES_CODING_AI = new RegExp(`\\b(${CODING_AI_IDS.join("|")})\\b`, "i");

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const OTHER_NAMES = Object.values(CODING_AIS).map((a) => a.name);

/**
 * Words written for one coding AI, for another: every tool's name becomes this one's ("Ask Claude Code to add the
 * form" → "Ask Codex to add the form"). Plain code, for prompts to the guide's AI and for saved step words.
 * Only full names change, never commands (`claude --version`) or links (claude.ai).
 */
export function nameCodingAi(text: string, id: CodingAiId): string {
  const name = CODING_AIS[id].name;
  const swap = (t: string, from: string, to: string) => t.replace(new RegExp(`\\b${escape(from)}\\b(?![\\w-]|\\.\\w)`, "g"), to);
  // Headings in prompts are in capitals ("FILES CLAUDE CODE CHANGED").
  return OTHER_NAMES.filter((n) => n !== name).reduce((t, n) => swap(swap(t, n, name), n.toUpperCase(), name.toUpperCase()), text);
}

/** The plan has the coding AI's steps (start it, leave it…). Not the starter: there the learner types every line. */
export const plansCodingAi = (plan: { milestones: { steps: { check: { kind: string } }[] }[] }): boolean =>
  plan.milestones.some((m) => m.steps.some((s) => s.check.kind === "codingAi"));
