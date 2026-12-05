// The coach: for each step, who does it and how much help the learner gets. Plain code, no AI.
//  - Boring one-time setup (install a tool, set Git's name, make the folder, start a new app from a template) is
//    work Gaide can do itself, when the learner says yes. Only commands from a fixed list, never sudo.
//  - Everything else is the learner's, and the help fades with their own record: the first time a skill comes up
//    they get every part and a Copy button; then they type it themselves; then they do it from memory. "Show me"
//    is always one click away, and using it brings more help back the next time.
import { CODING_AIS } from "../shared/codingAi.ts";
import { commandToCopy } from "../shared/bubble.ts";
import { NAMES_CODING_AI } from "../shared/codingAi.ts";
import { fillText, type FillVars, type Step } from "../shared/plan.ts";
import { codingAiStepRole, GIT_IDENTITY, LOCAL_BIN, VSCODE_LINE } from "./setup/milestone0.ts";
import { ML_TOOLS_LINE, PLANT_BUG, PLANT_BUG_PY } from "./setup/starter.ts";
import { DOCKER_INSTALL_LINE } from "./setup/tools.ts";

// ---------- what Gaide can do itself ----------

/** One program to run, without a shell unless the line is one of ours (`zsh -lc` with a fixed text). */
export type Run = { argv: string[]; cwd: "home" | "project" };
export type Doable = { /** The command as the learner would have typed it (shown before they say yes). */ command: string; runs: Run[] };

const sh = (script: string, cwd: Run["cwd"]): Run => ({ argv: ["/bin/zsh", "-lc", script], cwd });
const IN_PROJECT = "cd {project} && ";
/** Fixed lines that run inside the project folder. Nothing the learner typed is ever part of them. */
const PROJECT_LINES = [
  /^git init$/,
  /^python3 -m venv \.venv$/,
  /^\.venv\/bin\/pip install [\w .[\]=<>~,-]+ && \.venv\/bin\/pip freeze > requirements\.txt$/,
  /^npx --yes create-next-app@latest \. [\w -]+$/,
];
const INSTALL_LINES = new Set([...Object.values(CODING_AIS).flatMap((a) => [a.install, `${a.install} && ${LOCAL_BIN}`]), DOCKER_INSTALL_LINE]);
/** The editors' own command-line programs, inside the apps (they may not be on the PATH yet). */
const EDITOR_CLI: Record<string, string> = {
  "Visual Studio Code": "/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code",
  Cursor: "/Applications/Cursor.app/Contents/Resources/app/bin/cursor",
};

/** The editor extension a pre-written "Add … to VS Code" step installs (read from its check), or null. */
function extensionOf(check: Step["check"] | undefined): string | null {
  if (check?.kind !== "any") return null;
  const f = check.checks.find((c) => c.kind === "file" && c.path === "{home}/.vscode/extensions/extensions.json");
  const id = f?.kind === "file" ? f.contains?.replace(/\\\./g, ".") : undefined;
  return id && /^[a-z0-9-]+\.[a-z0-9-]+$/i.test(id) ? id : null;
}

/**
 * What Gaide would run to do this step itself, or null when the step is the learner's. Only pre-written setup steps
 * (`prewritten`), matched by their own command text: a step the AI wrote is never run by Gaide.
 */
export function doable(step: Pick<Step, "copyText"> & Partial<Pick<Step, "check">>, vars: FillVars, prewritten: boolean): Doable | null {
  const c = step.copyText;
  // The starter's bug to find: a fixed script, run by the project's Python in the project folder (it writes buggy.py).
  if (c === PLANT_BUG && vars.project) return { command: c, runs: [{ argv: [`${vars.project}/.venv/bin/python`, "-c", PLANT_BUG_PY], cwd: "project" }] };
  if (!prewritten || !c || /\bsudo\b/.test(c)) return null;
  const project = vars.project;
  const command = fillText(c, vars);
  const done = (runs: Run[], shown = command): Doable => ({ command: shown, runs });
  const ext = extensionOf(step.check);
  const cli = EDITOR_CLI[vars.editor ?? "Visual Studio Code"];
  // The editor is in /Applications, or in the user's own Applications folder (Install VS Code's fallback).
  if (ext && cli) return done([sh(`"${cli}" --install-extension ${ext} || "$HOME${cli}" --install-extension ${ext}`, "home")], `${vars.editor === "Cursor" ? "cursor" : "code"} --install-extension ${ext}`);
  if (c === "xcode-select --install") return done([{ argv: ["xcode-select", "--install"], cwd: "home" }]);
  if (INSTALL_LINES.has(c) || c === VSCODE_LINE) return done([sh(c, "home")]);
  if (c === GIT_IDENTITY.copyText) {
    const { gitName, gitEmail } = vars;
    if (!gitName || !gitEmail) return null; // not known yet: the learner fills them in
    return done([
      { argv: ["git", "config", "--global", "user.name", gitName], cwd: "home" },
      { argv: ["git", "config", "--global", "user.email", gitEmail], cwd: "home" },
    ]);
  }
  if (!project) return null;
  if (c === "mkdir -p {project}") return done([{ argv: ["mkdir", "-p", project], cwd: "home" }]);
  if (c === 'open -a "{editor}" {project}' && vars.editor) return done([{ argv: ["open", "-a", vars.editor, project], cwd: "home" }]);
  if (c.startsWith(IN_PROJECT)) {
    const rest = c.slice(IN_PROJECT.length);
    if (rest === ML_TOOLS_LINE || PROJECT_LINES.some((p) => p.test(rest))) return done([sh(rest, "project")]);
  }
  return null;
}

// ---------- skills: what the learner has done before ----------

/** `typeFirst`: an important part they type themselves from the very first time (the command is shown, not copied). */
export type Skill = { id: string; label: string; kind: "command" | "prompt" | "click" | "file"; typeFirst?: boolean };

/** Docker's two commands and a commit: typed by the learner from the start, because typing it is how it sticks. */
const TYPE_FIRST = new Set(["docker-build", "docker-run", "git-commit"]);
/** Code the learner types into a file, by how the lines start. Always typed from the start: this is the lesson. */
const CODE_SKILLS: [RegExp, { id: string; label: string }][] = [
  [/^model = nn\./, { id: "pytorch-model", label: "Build a model in PyTorch" }],
  [/^optimizer\.zero_grad\(\)\n/, { id: "training-step", label: "Write the training step" }],
  [/^FROM \S+\n/, { id: "dockerfile", label: "Write a Dockerfile" }],
  // The starter project (setup/starter.ts).
  [/^import pandas as pd\n/, { id: "pandas-look", label: "Look at data with pandas" }],
  [/^import json\nfrom sklearn\./, { id: "sklearn-model", label: "Train a scikit-learn model" }],
  [/^import json\nimport torch\n/, { id: "torch-data", label: "Get data ready for PyTorch" }],
  [/^(?:losses = \[\]\n)?for epoch in range\(/, { id: "training-loop", label: "Write a training loop" }],
  [/^accuracy = \(model\(/, { id: "score-model", label: "Score a model on test data" }],
  [/^import json\nimport matplotlib|^import matplotlib\.pyplot as plt\n/, { id: "matplotlib", label: "Draw with matplotlib" }],
  [/^train_accuracy = model\.score\(/, { id: "train-score", label: "Compare train and test scores" }],
  [/^guesses = model\(/, { id: "mistakes", label: "Look at a model's mistakes" }],
  // Experiments: one setting changed, then trained again (each its own skill: one doesn't make the other known).
  [/^optimizer = torch\.optim\.\w+\(model\.parameters\(\), lr=1\.0\)$/, { id: "experiment-lr", label: "Try another learning rate" }],
  [/^optimizer = .*\nfor epoch in range\(\d+\):$/, { id: "experiment-rounds", label: "Try another number of rounds" }],
];

const RUNS_APP = /^(?:npm (?:run dev|start)|(?:\.venv\/bin\/)?(?:streamlit run|uvicorn|flask run)\b|docker compose up|(?:\.venv\/bin\/python|python3?) \S+\.py)/;
const DOCKER_LABEL: Record<string, string> = { "docker-build": "Build a Docker image", "docker-run": "Run a container" };
const GIT_LABEL: Record<string, string> = { status: "See what changed with Git", push: "Send your commits to GitHub", pull: "Get changes from GitHub", log: "Read your project's history" };

/** A step that asks the coding AI for something (not installing it, signing in, starting or leaving it). */
export function asksCodingAi(step: Pick<Step, "title" | "instructions" | "bubble" | "check" | "copyText">): boolean {
  if (codingAiStepRole(step)) return false;
  return /\b(?:ask|request)\b/i.test(`${step.title} ${step.bubble}`) && NAMES_CODING_AI.test(`${step.title} ${step.instructions} ${step.bubble}`);
}

/**
 * The skill a step practises, or null when there's nothing to get better at (a one-time visit to a website, an
 * installer's buttons). The same skill comes back in later steps: that's when the help fades.
 */
export function skillOf(step: Pick<Step, "title" | "instructions" | "bubble" | "check" | "copyText" | "target" | "owner">): Skill | null {
  if (step.copyText === PLANT_BUG) return null; // Gaide's own job
  if (step.owner === "ai") return null; // the AI's lines: pasted, nothing to learn by typing them
  // A request Gaide wrote for the coding AI (a "With Claude" step): it holds what the checks need (the names, the files
  // to save, the lines a later change needs), so it never fades to "write it yourself".
  if (step.owner === "codingAi") return null;
  const role = codingAiStepRole(step);
  if (role === "start") return { id: "ai-start", label: "Start the coding AI in your project", kind: "command" };
  if (role) return null;
  if (asksCodingAi(step)) return { id: "prompt", label: "Ask the coding AI for a change", kind: "prompt" };
  // Lines of code to type in the editor: the ML project's model and training step, a Dockerfile.
  const lines = CODE_SKILLS.find(([re]) => re.test(step.copyText ?? ""));
  if (lines) return { ...lines[1], kind: "file", typeFirst: true };
  const whole = step.copyText ?? commandToCopy(step);
  if (whole) {
    const c = whole.startsWith(IN_PROJECT) ? whole.slice(IN_PROJECT.length) : whole;
    if (/^https?:\/\/(?:localhost|127\.0\.0\.1)/.test(c)) return { id: "open-local", label: "Open your app in the browser", kind: "command" };
    if (/^[a-z]+:\/\//.test(c) || !/^[\w./-]+(?:\s|$)/.test(c)) return null; // a website, a folder to pick, a name to search for
    // Training a model is the ML project's main command: typed from the start.
    if (/^(?:\.venv\/bin\/python|python3?) train\w*\.py$/.test(c)) return { id: "train", label: "Train your model", kind: "command", typeFirst: true };
    // Running one of the learner's own Python files with the project's Python (the starter project).
    // Two files, one after the other (train, then draw): new the first time, so its own skill.
    if (/^\.venv\/bin\/python \w+\.py(?: && \.venv\/bin\/python \w+\.py)+$/.test(c)) return { id: "run-two", label: "Run two files, one after the other", kind: "command", typeFirst: true };
    if (/^\.venv\/bin\/python \w+\.py$/.test(c)) return { id: "run-python", label: "Run a Python file", kind: "command", typeFirst: true };
    if (RUNS_APP.test(c)) return { id: "run-app", label: "Start your app", kind: "command" };
    const git = /^git (\w[\w-]*)/.exec(c)?.[1];
    if (git === "add" || git === "commit") return { id: "git-commit", label: "Save a version with Git", kind: "command", typeFirst: true };
    if (git) return { id: `git-${git}`, label: GIT_LABEL[git] ?? `git ${git}`, kind: "command" };
    const [prog, sub] = c.split(/\s+/);
    const two = ["npm", "npx", "docker", "pip", "pip3", "gh", "vercel"].includes(prog) && sub && /^[a-z][\w-]*$/.test(sub);
    const id = two ? `${prog}-${sub}` : prog;
    return { id, label: DOCKER_LABEL[id] ?? (two ? `${prog} ${sub}` : `${prog} in the terminal`), kind: "command", ...(TYPE_FIRST.has(id) ? { typeFirst: true } : {}) };
  }
  const t = step.target && "name" in step.target ? step.target.name : "";
  if (t === "vscode.sourceControl") return { id: "source-control", label: "Commit and push in VS Code", kind: "click" };
  if (t === "chrome.reload") return { id: "reload", label: "Reload the page to see a change", kind: "click" };
  return null;
}

/** How often a skill was done: `solo` without the answer shown, `helped` with it (copied, or "Show me"). */
export type SkillRecord = { solo: number; helped: number };
export type SkillBook = Record<string, SkillRecord>;

/**
 * How much help a step gets:
 *  - "show": every part, with a Copy button (the first time);
 *  - "type": the command is shown, but they type it themselves (a request to the coding AI: they write their own);
 *  - "recall": only the goal. They do it from memory.
 */
export type Level = "show" | "type" | "recall";

/** Done alone this many times: the next time is from memory. */
const KNOWN_AFTER = 2;

/**
 * Lines typed into a file (`kind: "file"`) never go to "recall": each step's lines are new, and the check wants those
 * exact lines, so hiding them leaves the learner stuck. They stay at "type": shown, and typed by the learner.
 */
export function levelOf(rec: SkillRecord | undefined, o: { ship?: boolean; typeFirst?: boolean; kind?: Skill["kind"] } = {}): Level {
  if (o.ship) return "show"; // "Just ship it": the help never fades
  if (!rec || rec.solo + rec.helped === 0) return o.typeFirst ? "type" : "show";
  return rec.solo >= KNOWN_AFTER && o.kind !== "file" ? "recall" : "type";
}

/** The record after a step was done. Help at "from memory" takes one step back: the next time shows the command again. */
export function after(rec: SkillRecord | undefined, o: { helped: boolean; level: Level }): SkillRecord {
  const r = rec ?? { solo: 0, helped: 0 };
  if (!o.helped) return { ...r, solo: r.solo + 1 };
  return { helped: r.helped + 1, solo: o.level === "recall" ? Math.min(r.solo, KNOWN_AFTER - 1) : r.solo };
}

export function readSkills(json: string | null): SkillBook {
  try {
    const v = JSON.parse(json ?? "{}") as unknown;
    if (!v || typeof v !== "object" || Array.isArray(v)) return {};
    const book: SkillBook = {};
    for (const [k, r] of Object.entries(v as Record<string, { solo?: unknown; helped?: unknown }>)) {
      const solo = Number(r?.solo), helped = Number(r?.helped);
      if (Number.isInteger(solo) && Number.isInteger(helped) && solo >= 0 && helped >= 0) book[k] = { solo, helped };
    }
    return book;
  } catch {
    return {};
  }
}

// ---------- the help for one step ----------

export type Coaching = {
  skill: Skill;
  level: Level;
  /** How often they have done this skill before. */
  times: number;
  /** The bubble's words in place of the step's own (undefined: the step's own). */
  say?: string;
  /**
   * The cursor guide's card keeps the step's own words (where, and how: New File, the terminal's empty line) and shows
   * what to type in its box: `say` only quotes the command for the character's bubble, which has no box.
   */
  stepWordsOnCard?: boolean;
  /** The bubble's button: Copy (the command or prompt), "Show me" (bring the full help back), or none. */
  button: "copy" | "show" | "none";
  /** One line for Gaide's window: why the help looks like this. */
  note: string;
};

/** "Write a Dockerfile" → "write a Dockerfile": names (Docker, Git, AI) keep their capitals. */
export const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const stop = (s: string) => s.replace(/[.\s]+$/, "");
const nth = (n: number) => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);

/**
 * A command with the part to remember as a blank, for "from memory". A command that ends in a file
 * (`.venv/bin/python baseline.py`) keeps the file and blanks the program: `___ baseline.py`. Any other keeps its first
 * word: `git ___`. A one-word command, or a long one, has no frame (null).
 */
export function recallFrame(command: string): string | null {
  const c = command.replace(/^cd \S+ && /, "");
  const words = c.trim().split(/\s+/);
  if (words.length < 2 || c.length > 80) return null;
  const last = words.at(-1)!;
  return /^[\w./-]+\.\w+$/.test(last) ? `___ ${last}` : `${words[0]} ___`;
}

/**
 * The help a step gets from the learner's record. `command`: the step's command with its values filled in (none for
 * a request to the coding AI or a click). `revealed`: they asked to be shown, so everything is back for this step.
 */
export function coachFor(step: Pick<Step, "title"> & { bubble?: string }, skill: Skill, rec: SkillRecord | undefined, o: { command?: string; revealed?: boolean; ship?: boolean } = {}): Coaching {
  const times = (rec?.solo ?? 0) + (rec?.helped ?? 0);
  const level = levelOf(rec, { ship: o.ship, typeFirst: skill.typeFirst, kind: skill.kind });
  const base = { skill, level, times };
  if (level === "show" || o.revealed)
    return { ...base, button: "copy", note: o.revealed ? "Shown again for this step. Next time Gaide gives a little more help here." : `New to you: ${lowerFirst(skill.label)}. Gaide shows every part this time.` };
  const title = stop(step.title);
  if (level === "recall") {
    // From memory, with a frame: the command with the part to remember as a blank, and what goes there. A bare "you
    // know this" left the learner with nothing to start from (they had copied it, not typed it: tester, 2026-12-04).
    const frame = o.command ? recallFrame(o.command) : null;
    const say = frame
      ? `${title}. From memory: type \`${frame}\` with the blank filled in, and press Return. The blank: how you ${lowerFirst(skill.label)}`
      : `${title}. You know this one: do it from memory`;
    return { ...base, say, button: "show", note: `You did this ${nth(rec!.solo)} before. This time, type it from memory.` };
  }
  if (skill.kind === "prompt")
    return { ...base, say: `${title}. Write the request yourself: say what to build, where it shows, and to keep it simple`, button: "show", note: `You asked the coding AI ${nth(times)} before. This time, write the request in your own words.` };
  // Lines or a command shown on the card get Copy: typing out what you can see teaches nothing (David, 2026-11-28).
  // Help still fades for what they've done alone often: "recall" (above) hides it.
  if (skill.kind === "file" || skill.kind === "command")
    return { ...base, button: "copy", note: times === 0 ? `New to you: ${lowerFirst(skill.label)}. Read what each line does, then copy it.` : `You did this ${nth(times)} before. Read it, then copy it.` };
  return { ...base, button: "show", note: `You did this ${nth(times)} before. Try it without the steps first.` };
}
