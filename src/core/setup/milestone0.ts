// Milestone 0 (PRD §5.3): get a beginner's Mac ready. Scripted, no AI, every step checked by plain code.
// Order: Apple's command line tools first (they bring Git), then VS Code, GitHub, Git's identity, Claude Code, and
// the project folder. What only one kind of project needs (Node, Python, Docker, Xcode) comes later, with its plan
// (src/core/setup/tools.ts).
import { GIT_EXAMPLE, type Check } from "../../shared/plan.ts";
import type { NewMilestone, NewStep } from "../db.ts";

/** Apple's /usr/bin/git opens an "install the command line tools" dialog when they're missing. Any check that
 *  runs git must confirm they're installed first (`all` stops at the first failure). */
export const withTools = (...checks: Check[]): Check => ({ kind: "all", checks: [{ kind: "command", argv: ["xcode-select", "-p"], cwd: "home" }, ...checks] });

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Git's name is set, and isn't the example ("Your Name"): what `git config --global user.name` prints. */
export const GIT_NAME_SET = `^(?!\\s*${esc(GIT_EXAMPLE.name)}\\s*$)\\s*\\S`;
/** Git's email looks like one, and isn't the example (you@example.com). */
export const GIT_EMAIL_SET = `^(?!\\s*${esc(GIT_EXAMPLE.email)}\\s*$)\\s*[^@\\s]+@[^@\\s]+\\.[^@\\s]+`;

/** Git's identity. Saved plans that still have the first version of this step get this one (db.ts, migration 4). */
export const GIT_IDENTITY: NewStep = {
  title: "Tell Git your name and email",
  instructions:
    'In Terminal, paste the command below and press Return. Gaide fills in your Mac\'s name and the private email GitHub gives your account, so your commits count as yours and your real email stays private. If it shows "Your Name" or "you@example.com", change them to your own before you press Return.',
  whyItMatters: "Every save point (commit) in Git is signed with your name, so your work is credited to you.",
  doneWhen: "`git config --global user.name` and `user.email` print your own name and email (not the examples).",
  estimatedMinutes: 2,
  searchTerms: ["git config user.name"],
  check: withTools(
    { kind: "command", argv: ["git", "config", "--global", "user.name"], cwd: "home", output: GIT_NAME_SET },
    { kind: "command", argv: ["git", "config", "--global", "user.email"], cwd: "home", output: GIT_EMAIL_SET },
  ),
  target: { name: "terminal.input" },
  bubble: "Tell Git who you are: paste this here and press Return",
  // One line, so one paste and one Return set both (a pasted second line would wait, or run unseen).
  copyText: 'git config --global user.name "{gitName}" && git config --global user.email "{gitEmail}"',
};

const STEPS: NewStep[] = [
  {
    title: "Install Apple's command line tools",
    instructions:
      "In Terminal, type `xcode-select --install` and press Return. A window opens: click **Install** and wait (5 to 15 minutes). This also installs Git.",
    whyItMatters: "Git (which saves your project's history) and other developer tools come in this package from Apple.",
    doneWhen: "`xcode-select -p` prints a folder and `git --version` prints a version.",
    estimatedMinutes: 15,
    searchTerms: ["xcode command line tools"],
    check: withTools({ kind: "command", argv: ["git", "--version"], cwd: "home", output: "git version" }),
    target: { name: "terminal.input" },
    // Installing takes minutes after the command: say so, or the learner thinks it didn't work.
    bubble: "Type xcode-select --install here and press Return. Then click Install and wait about 10 minutes",
    copyText: "xcode-select --install",
  },
  {
    title: "Install VS Code",
    instructions: "Go to code.visualstudio.com, download VS Code, and drag it into your Applications folder. (Cursor works too.)",
    whyItMatters: "This is where you'll see and edit your project's files.",
    doneWhen: "VS Code (or Cursor) is in Applications.",
    estimatedMinutes: 5,
    searchTerms: ["download VS Code mac"],
    check: { kind: "app", names: ["Visual Studio Code", "Cursor"] },
    target: { name: "chrome.address" },
    bubble: "Go to code.visualstudio.com and download VS Code",
    copyText: "https://code.visualstudio.com/download",
  },
  {
    title: "Create a GitHub account",
    instructions: "Go to github.com/signup and make a free account. Then type your username in Gaide (below) so it can check.",
    whyItMatters: "GitHub stores your code online. It's where people see your work, and where it's put online from.",
    doneWhen: "github.com/<your username> exists.",
    estimatedMinutes: 5,
    searchTerms: ["github sign up"],
    check: { kind: "http", url: "https://api.github.com/users/{githubUser}" },
    target: { name: "chrome.address" },
    bubble: "Make a GitHub account at github.com/signup, then type your username in Gaide",
    copyText: "https://github.com/signup",
  },
  GIT_IDENTITY,
  {
    title: "Install Claude Code",
    instructions: "In Terminal, run Anthropic's install command (copy it from Gaide) and press Return.",
    whyItMatters: "Claude Code is the AI that writes code with you. The guide explains what it changes.",
    doneWhen: "`claude --version` prints a version.",
    estimatedMinutes: 3,
    searchTerms: ["install claude code"],
    check: { kind: "command", argv: ["claude", "--version"], cwd: "home", output: "Claude Code" },
    target: { name: "terminal.input" },
    bubble: "Paste the install command here and press Return",
    copyText: "curl -fsSL https://claude.ai/install.sh | bash",
  },
  {
    title: "Sign in to Claude Code",
    instructions:
      "In Terminal, type `claude` and press Return, then follow the sign-in steps in your browser. You need a Claude plan. Once you're signed in, type `/exit` and press Return: you'll start Claude Code again inside your project, and the next steps are typed in Terminal itself.",
    whyItMatters: "Claude Code runs on your own Claude account.",
    doneWhen: "`claude auth status` says you're logged in.",
    estimatedMinutes: 3,
    searchTerms: ["claude code login"],
    check: { kind: "command", argv: ["claude", "auth", "status"], cwd: "home", output: '"loggedIn":\\s*true' },
    target: { name: "terminal.input" },
    // Leave Claude Code afterwards: the next steps' commands are for the shell, not for Claude Code.
    bubble: "Type claude and press Return, sign in in your browser, then type /exit",
    copyText: "claude",
  },
  {
    title: "Make your project folder",
    instructions: "In Terminal, run `mkdir -p {project}` to make the folder your project will live in.",
    whyItMatters: "Every file of your project goes in this one folder.",
    doneWhen: "The folder {project} exists.",
    estimatedMinutes: 1,
    searchTerms: ["mkdir terminal"],
    check: { kind: "file", path: "{project}" },
    target: { name: "terminal.input" },
    bubble: "Type mkdir -p {project} and press Return",
    copyText: "mkdir -p {project}",
  },
  {
    title: "Make it a Git repository",
    instructions: "In Terminal, run `cd {project} && git init`. Git will now keep track of every change in the folder.",
    whyItMatters: "With Git you can see what changed (including what Claude Code changed) and go back if something breaks.",
    doneWhen: "{project} is a Git repository.",
    estimatedMinutes: 1,
    searchTerms: ["git init"],
    check: withTools({ kind: "git", is: "repo" }),
    target: { name: "terminal.input" },
    bubble: "Type cd {project} && git init and press Return",
    copyText: "cd {project} && git init",
  },
];

export function setupMilestone(): NewMilestone {
  return {
    title: "Get your Mac ready",
    goal: "By the end of this milestone you'll have every tool installed and an empty project folder tracked by Git.",
    kind: "setup",
    steps: STEPS.map((s) => ({ ...s })),
  };
}

/** "My Climbing Log!" → "my-climbing-log": safe in a shell command without quotes. */
export function slugify(name: string): string {
  return (
    name
      .normalize("NFKD")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "my-first-project"
  );
}

/** Shown while a target's app isn't open (or is on another desktop). */
export const OPEN_APP_HINT: Record<string, string> = {
  Terminal: "Open Terminal: press ⌘ Space, type Terminal, press Return",
  Chrome: "Open Chrome (or switch to it)",
  "VS Code": "Open VS Code (or switch to it)",
  Python: "Run your code: its window opens by itself",
  Simulator: "Press Run in Xcode: the Simulator opens by itself",
  Docker: "Open Docker Desktop (or switch to it)",
  Xcode: "Open Xcode (or switch to it)",
  Finder: "Open Finder: click the smiling face in the Dock",
};
