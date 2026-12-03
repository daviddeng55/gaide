// Milestone 0 (PRD §5.3): get a beginner's Mac ready. Scripted, no AI, every step checked by plain code.
// Order: Apple's command line tools first (they bring Git), then VS Code, GitHub, Git's identity, the coding AI (Claude Code or Codex), and
// the project folder. What only one kind of project needs (Node, Python, Docker, Xcode) comes later, with its plan
// (src/core/setup/tools.ts), and then the project's own start (src/core/setup/start.ts).
import { CODING_AIS, DEFAULT_CODING_AI, type CodingAiId } from "../../shared/codingAi.ts";
import { GIT_EXAMPLE, type Check, type Step } from "../../shared/plan.ts";
import type { NewMilestone, NewStep } from "../db.ts";

/** Apple's /usr/bin/git opens an "install the command line tools" dialog when they're missing. Any check that
 *  runs git must confirm they're installed first (`all` stops at the first failure). */
export const withTools = (...checks: Check[]): Check => ({ kind: "all", checks: [{ kind: "command", argv: ["xcode-select", "-p"], cwd: "home" }, ...checks] });

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Git's name is set, and isn't the example ("Your Name"): what `git config --global user.name` prints. */
export const GIT_NAME_SET = `^(?!\\s*${esc(GIT_EXAMPLE.name)}\\s*$)\\s*\\S`;
/** Git's email looks like one, and isn't the example (you@example.com). */
export const GIT_EMAIL_SET = `^(?!\\s*${esc(GIT_EXAMPLE.email)}\\s*$)\\s*[^@\\s]+@[^@\\s]+\\.[^@\\s]+`;

/**
 * How every pre-written step is worded (the tester's three problems: not enough detail, gaps, wrong instructions):
 *  - `instructions` name the app, the exact place in it, and the exact thing to click, paste or type;
 *  - `expect` says what shows on the screen right after, so the learner knows it worked;
 *  - one action per step, each with a check of its own, so the arrow never waits in the wrong app.
 */
export const PASTE = "click its window, paste the command (press ⌘V) and press Return";

/** Git's identity. Saved plans that still have the first version of this step get this one (db.ts, migration 4). */
export const GIT_IDENTITY: NewStep = {
  title: "Tell Git your name and email",
  instructions:
    `In Terminal, ${PASTE}. Gaide fills in your Mac's name and the private email GitHub gives your account, so your commits count as yours and your real email stays private. If the command shows "Your Name" or "you@example.com", change them to your own before you press Return.`,
  whyItMatters: "Every save point (commit) in Git is signed with your name, so your work is credited to you.",
  doneWhen: "`git config --global user.name` and `user.email` print your own name and email (not the examples).",
  expect: "Nothing is printed. Terminal shows a new empty line: that means it worked.",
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

const EDITORS = ["Visual Studio Code", "Cursor"];

/**
 * VS Code in one line, from Microsoft's own link (Gaide runs on Apple silicon only: the arm64 build). curl shows its
 * progress in Terminal. The app goes into Applications, or into the user's own Applications folder when the Mac's one
 * can't be written to (a standard user). A download with curl isn't quarantined, so VS Code opens with no question.
 * Before: two steps in the browser and Finder (a button to find, a zip to open, a drag), the slowest part of setup.
 */
const VSCODE_ZIP = "~/Downloads/VSCode-darwin-arm64.zip";
export const VSCODE_LINE =
  `curl -fL -o ${VSCODE_ZIP} https://update.code.visualstudio.com/latest/darwin-arm64/stable && ` +
  `(ditto -xk ${VSCODE_ZIP} /Applications || (mkdir -p ~/Applications && ditto -xk ${VSCODE_ZIP} ~/Applications)) && rm ${VSCODE_ZIP}`;

export const INSTALL_VSCODE: NewStep = {
  title: "Install VS Code",
  instructions: `Gaide can do this for you: click **Do it for me**. Or in Terminal, ${PASTE}. It downloads VS Code from Microsoft (about 400 MB: 1 to 5 minutes) and puts it in Applications. (If you already use Cursor, that works too.)`,
  whyItMatters: "VS Code is the editor: the app where you write and read your project's files.",
  doneWhen: "Visual Studio Code (or Cursor) is in Applications.",
  expect: "A line that counts up to 100% while it downloads. Then a few quiet seconds while it unpacks, and Terminal shows a new empty line.",
  estimatedMinutes: 4,
  searchTerms: ["install VS Code mac"],
  check: { kind: "app", names: EDITORS },
  target: { name: "terminal.input" },
  bubble: "Gaide can install VS Code for you. Or paste this here and press Return: it downloads for a few minutes",
  copyText: VSCODE_LINE,
};

export const BEFORE_AI: NewStep[] = [
  {
    title: "Install Apple's command line tools",
    instructions:
      `In Terminal, ${PASTE}. A small window opens: click **Install**, then **Agree**. Wait until it says the software was installed (5 to 15 minutes), then click **Done**. This also installs Git.`,
    whyItMatters: "Git (which saves your project's history) and other developer tools come in this package from Apple.",
    doneWhen: "`xcode-select -p` prints a folder and `git --version` prints a version.",
    expect: "First a small window with an **Install** button. About 10 minutes later it says \"The software was installed.\"",
    estimatedMinutes: 15,
    searchTerms: ["xcode command line tools"],
    check: withTools({ kind: "command", argv: ["git", "--version"], cwd: "home", output: "git version" }),
    target: { name: "terminal.input" },
    // Installing takes minutes after the command: say so, or the learner thinks it didn't work.
    bubble: "Paste this here and press Return. A window opens: click Install, then Agree. It takes about 10 minutes",
    copyText: "xcode-select --install",
  },
  INSTALL_VSCODE,
  {
    title: "Create a GitHub account",
    instructions:
      "In your browser, click the address bar, paste the address and press Return. Fill in your email, a password and a username, then type the code GitHub emails you. After that, come back to Gaide's window and type your username in the box below. (Already have an account? Only type your username below.)",
    whyItMatters: "GitHub stores your code online. It's where people see your work, and where it's put online from.",
    doneWhen: "github.com/<your username> exists.",
    expect: "GitHub shows your own home page. Click the round picture at the top right: your username is at the top of that menu.",
    estimatedMinutes: 5,
    searchTerms: ["github sign up"],
    check: { kind: "http", url: "https://api.github.com/users/{githubUser}" },
    target: { name: "chrome.address" },
    bubble: "Paste this address here, press Return and make a free account. Then type your username in Gaide's window",
    copyText: "https://github.com/signup",
  },
  GIT_IDENTITY,
];

export const AFTER_AI: NewStep[] = [
  {
    title: "Make your project folder",
    instructions: `In Terminal, ${PASTE}. It makes the folder {project}, where your project will live.`,
    whyItMatters: "Every file of your project goes in this one folder.",
    doneWhen: "The folder {project} exists.",
    expect: "Nothing is printed. Terminal shows a new empty line: that means it worked.",
    estimatedMinutes: 1,
    searchTerms: ["mkdir terminal"],
    check: { kind: "file", path: "{project}" },
    target: { name: "terminal.input" },
    bubble: "Paste mkdir -p {project} here and press Return",
    copyText: "mkdir -p {project}",
  },
  {
    title: "Make it a Git repository",
    instructions: `In Terminal, ${PASTE}. \`cd\` goes into your project folder, and \`git init\` tells Git to keep track of every change in it.`,
    whyItMatters: "With Git you can see what changed (including what your coding AI changed) and go back if something breaks.",
    doneWhen: "{project} is a Git repository.",
    expect: "One line that starts with \"Initialized empty Git repository in\". The line you type on now shows your folder's name, {projectName}.",
    estimatedMinutes: 1,
    searchTerms: ["git init"],
    check: withTools({ kind: "git", is: "repo" }),
    target: { name: "terminal.input" },
    bubble: "Paste cd {project} && git init here and press Return",
    copyText: "cd {project} && git init",
  },
];

/** The coding AI's pre-written steps: installing it, signing in and leaving it (setup), and starting it in the project (the project's start). */
export type CodingAiRole = "install" | "signIn" | "leave" | "start";

/**
 * Claude Code's installer puts `claude` in ~/.local/bin, which a new Mac's Terminal doesn't search: the next step
 * ("type claude") then says "command not found". So the install line also adds that folder to the shell's start-up
 * file (once), and to this Terminal window right away.
 */
export const LOCAL_BIN = `(grep -qs '\\.local/bin' ~/.zshrc || echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.zshrc) && export PATH="$HOME/.local/bin:$PATH"`;

/**
 * The coding AI's steps, for the tool this project uses. Swapped when the learner picks another tool
 * (codingAiStepRole finds them in a saved plan).
 */
export function codingAiSteps(id: CodingAiId): Record<CodingAiRole, NewStep> {
  const a = CODING_AIS[id];
  return {
    install: {
      title: `Install ${a.name}`,
      instructions: `In Terminal, ${PASTE}. It downloads ${a.name} from ${a.maker}${a.localBin ? " and makes sure Terminal can find it" : ""}. Wait until the line you type on comes back (about a minute).`,
      whyItMatters: `${a.name} is the AI that writes code with you. The guide explains what it changes.`,
      doneWhen: `\`${a.command} --version\` prints a version.`,
      expect: `Lines of text for about a minute. The last ones say that ${a.name} was installed, then you get an empty line to type on again.`,
      estimatedMinutes: 3,
      searchTerms: [`install ${a.name.toLowerCase()}`],
      check: { kind: "command", argv: [a.command, "--version"], cwd: "home", output: a.versionOutput },
      target: { name: "terminal.input" },
      bubble: "Paste the install command here and press Return. Wait about a minute, until you can type again",
      copyText: a.localBin ? `${a.install} && ${LOCAL_BIN}` : a.install,
    },
    signIn: {
      title: `Sign in to ${a.name}`,
      instructions: `In Terminal, type \`${a.command}\` and press Return. ${a.name} starts and asks a few questions (colours, how to sign in): press Return to take the first answer each time. To sign in, choose ${a.account}. Your browser opens: sign in there and click the button that allows ${a.name}. Then go back to Terminal and press Return until you see a box you can type in.`,
      whyItMatters: `${a.name} runs on your own ${a.maker} account.`,
      doneWhen: `\`${a.signedIn.argv.join(" ")}\` says you're signed in.`,
      expect: `Your browser says you can close the page. Terminal shows ${a.name}'s own screen: a box with a line to type on.`,
      estimatedMinutes: 3,
      searchTerms: [`${a.name.toLowerCase()} sign in`],
      check: { kind: "command", argv: a.signedIn.argv, cwd: "home", ...(a.signedIn.output ? { output: a.signedIn.output } : {}) },
      target: { name: "terminal.input" },
      bubble: `Type ${a.command} here and press Return. Press Return at each question, sign in in your browser, then come back`,
      copyText: a.command,
    },
    // Its own step, with its own check: the next commands are for Terminal, and would go to the coding AI otherwise.
    // The sign-in step ticks off as soon as the browser sign-in works, while the coding AI may still show a screen or
    // two that only take Return ("Login successful", security notes): so the words start there, not at /exit.
    leave: {
      title: `Leave ${a.name}`,
      instructions: `In Terminal, ${a.name} may still show a screen or two that say to press Return (or Enter): press Return until you see a box you can type in. Type \`${a.exit}\` in that box and press Return. (You start it again later, inside your project.)`,
      whyItMatters: `The next commands are for Terminal itself. While ${a.name} is open, it would read them as requests.`,
      doneWhen: `${a.name} is closed.`,
      expect: `${a.name}'s box is gone. The last line is Terminal's own again: it ends in % and waits for a command.`,
      estimatedMinutes: 1,
      searchTerms: [`${a.name.toLowerCase()} exit`],
      check: { kind: "codingAi", open: "none" },
      target: { name: "terminal.input" },
      bubble: `First press Return until ${a.name} shows a box to type in. Then type ${a.exit} and press Return`,
      copyText: a.exit,
    },
    start: {
      title: `Start ${a.name} in your project`,
      instructions: `In Terminal, ${PASTE}. It goes into your project folder and starts ${a.name} there. If ${a.name} asks whether you trust this folder, press Return to say yes. From now on, this Terminal window is where you talk to ${a.name}.`,
      whyItMatters: `${a.name} works on the folder it is started in. Started in your project, it reads and changes only your project's files.`,
      doneWhen: `${a.name} is open in {project}.`,
      expect: `${a.name}'s box with a line to type on. Above or below it you can read your folder's name, {projectName}.`,
      estimatedMinutes: 1,
      searchTerms: [`start ${a.name.toLowerCase()}`],
      check: { kind: "codingAi", open: "project" },
      target: { name: "terminal.input" },
      bubble: `Paste this here and press Return to start ${a.name} in your project. Press Return if it asks to trust the folder`,
      copyText: `cd {project} && ${a.command}`,
    },
  };
}

/** Which of the coding AI's pre-written steps this is, for any tool (by its check), or null. */
export function codingAiStepRole(step: Pick<Step, "check">): CodingAiRole | null {
  const c = step.check;
  if (c.kind === "codingAi") return c.open === "none" ? "leave" : c.open === "project" ? "start" : null;
  if (c.kind !== "command") return null;
  for (const a of Object.values(CODING_AIS)) {
    if (c.argv.length === 2 && c.argv[0] === a.command && c.argv[1] === "--version") return "install";
    if (c.argv.join(" ") === a.signedIn.argv.join(" ")) return "signIn";
  }
  return null;
}

export function setupMilestone(codingAi: CodingAiId = DEFAULT_CODING_AI): NewMilestone {
  const ai = codingAiSteps(codingAi);
  return {
    title: "Get your Mac ready",
    goal: "By the end of this milestone you'll have every tool installed and an empty project folder tracked by Git.",
    kind: "setup",
    steps: [...BEFORE_AI, ai.install, ai.signIn, ai.leave, ...AFTER_AI].map((s) => ({ ...s })),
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
