// The plan format: Buildpath's shapes (idea → milestones → steps) plus what this app needs on every step:
// a `check` that plain code can run to know the step is done (PRD §4: no AI in step checks), and a `target`
// the arrow points at. zod schemas validate everything read from the database or written by the AI.
import { z } from "zod";
import { CODING_AI_IDS, DEFAULT_CODING_AI } from "./codingAi.ts";
import { STACK_IDS } from "./stacks.ts";

// ---------- checks ----------

/**
 * Programs a `command` check may run. Plans are partly written by an AI, so a check can never run an
 * arbitrary program or go through a shell: argv only, first word from this list.
 */
export const CHECK_PROGRAMS = [
  "node",
  "npm",
  "git",
  "gh",
  "claude",
  "codex",
  "code",
  "cursor",
  "vercel",
  "xcode-select",
  "brew",
  "python3",
  // The project's own Python (its virtual environment), run from the project folder.
  ".venv/bin/python",
  "docker",
  "xcodebuild",
  "swift",
] as const;

/** Python modules a check may run with `-m`. pip only to look (show, list), never to install. */
const PY_MODULES = ["pip", "pytest", "unittest", "py_compile"];
const PIP_LOOK = ["show", "list", "--version", "check"];
/** Docker: only commands that look, never ones that start, stop or delete anything. */
const DOCKER_LOOK = [["info"], ["version"], ["ps"], ["images"], ["compose", "ps"], ["compose", "ls"], ["compose", "config"], ["image", "ls"], ["image", "inspect"], ["container", "ls"], ["container", "inspect"], ["inspect"]];

/**
 * Plain-code rules for the newer programs, which can run any code or change the machine with the wrong arguments.
 * Returns why `argv` isn't allowed, or null. (The first word is checked against CHECK_PROGRAMS separately.)
 */
export function argvProblem(argv: string[]): string | null {
  const [prog, ...args] = argv;
  if (prog === "python3" || prog === ".venv/bin/python") {
    if (args.length === 1 && ["--version", "-V"].includes(args[0])) return null;
    if (args[0] !== "-m" || !PY_MODULES.includes(args[1] ?? "")) return `${prog} may only run --version or -m ${PY_MODULES.join("/")}`;
    if (args[1] === "pip" && !PIP_LOOK.includes(args[2] ?? "")) return "pip may only show or list packages";
    return null;
  }
  if (prog === "docker") {
    return DOCKER_LOOK.some((d) => d.every((w, i) => args[i] === w)) ? null : "docker may only look (info, ps, images, compose ps…)";
  }
  if (prog === "xcodebuild") return args[0] === "-version" || args[0] === "-list" ? null : "xcodebuild may only run -version or -list";
  if (prog === "swift") return args.length === 1 && args[0] === "--version" ? null : "swift may only run --version";
  return null;
}

/** `{project}` (the project folder), `{home}`, `{githubUser}`, `{liveUrl}` are filled in when the check runs. */
const Template = z.string().min(1).max(500);

export const CommandCheckSchema = z.object({
  kind: z.literal("command"),
  argv: z
    .array(z.string().max(200))
    .min(1)
    .max(12)
    .refine((a) => (CHECK_PROGRAMS as readonly string[]).includes(a[0]), { message: "program not allowed in a check" })
    .superRefine((a, ctx) => {
      const problem = argvProblem(a);
      if (problem) ctx.addIssue({ code: "custom", message: problem });
    }),
  /** Where to run it. Default: the project folder if there is one, else home. */
  cwd: z.enum(["project", "home"]).optional(),
  /** Exit code that means success (default 0). */
  exitCode: z.number().int().optional(),
  /** Said to the learner while this fails (pre-written steps). */
  hint: z.string().max(200).optional(),
  /** Regex the output (stdout + stderr) must match. */
  output: z.string().max(200).optional(),
  /** The first version number in the output must be at least this (e.g. "20.0.0" for Node). */
  minVersion: z.string().regex(/^\d+(\.\d+){0,2}$/).optional(),
});

/**
 * Git options a check may pass: ones that only change what Git prints. Every other option is refused, because some
 * run a program or write a file: `git ls-remote --upload-pack=<cmd>` and `git grep -O<cmd>` run <cmd>, and
 * `git log --output=<file>` writes over <file>. Git also takes the start of a long option (`--outp` is `--output`),
 * so this is a list of what is allowed, not of what is refused.
 */
const GIT_LOOK_OPTIONS = new Set([
  "--untracked", "--cached", "--others", "--exclude-standard", "--ignored", "--staged", "--oneline", "--porcelain", "--short", "--branch",
  "--stat", "--shortstat", "--numstat", "--name-only", "--name-status", "--no-color", "--no-patch", "--quiet", "--exit-code", "--count",
  "--all", "--heads", "--tags", "--refs", "--first-parent", "--merges", "--no-merges", "--reverse", "--abbrev-ref", "--is-inside-work-tree",
  "--show-toplevel", "--verify", "--full-name", "--ignore-case", "--word-regexp", "--extended-regexp", "--fixed-strings", "--perl-regexp",
  "--files-with-matches", "--files-without-match", "--line-number",
]);
/** Git options with a value that only picks or formats what is printed: `--max-count=5`, `--format=%H`. */
const GIT_LOOK_VALUE = /^--(?:max-count|abbrev|since|until|after|before|author|committer|grep|format|pretty)=/;
/** Git's short options, alone or together (`-q`, `-qE`, `-5`). Not -O (`git grep -O<cmd>` runs <cmd>) and not -u (`git ls-remote -u <cmd>` too). */
const GIT_LOOK_SHORT = /^-(?:[EFIPacehilnopqrstvwz]+|\d+)$/;

/**
 * A word in a check that isn't an option: a name, a pattern, or a file in the project. Never a place elsewhere on the
 * Mac (`/…`, `~/…`, `{home}`, `..`), and never a Git address that runs a program (`ext::<cmd>`).
 */
function wordProblem(w: string): string | null {
  if (w.includes("::")) return `"${w}" isn't allowed in a check`;
  if (/^(?:\/|~|\{home\})/.test(w) || w.split("/").includes("..")) return `a check may only name files inside the project, not "${w}"`;
  return null;
}

/** Words after a check's fixed start: plain words only (see wordProblem), and no options but `flags`. */
function wordsProblem(prog: string, words: string[], flags: string[] = []): string | null {
  for (const w of words) {
    if (w.startsWith("-")) {
      if (!flags.includes(w)) return `${prog} may not use ${w} in a check`;
    } else {
      const p = wordProblem(w);
      if (p) return p;
    }
  }
  return null;
}

/** `git <look> …`: only options from the lists above, and plain words. After `--` come only files. */
function gitOptionsProblem(args: string[]): string | null {
  for (let i = 1; i < args.length; i++) {
    const a = args[i];
    if (a === "--") return wordsProblem("git", args.slice(i + 1));
    if (!a.startsWith("-")) {
      const p = wordProblem(a);
      if (p) return p;
      continue;
    }
    if (!GIT_LOOK_OPTIONS.has(a) && !GIT_LOOK_VALUE.test(a) && !GIT_LOOK_SHORT.test(a)) return `git may not use ${a} in a check (only options that change what Git prints)`;
    // `git grep -e <pattern>`: the pattern is a pattern, whatever it looks like.
    if (args[0] === "grep" && /^-[a-zA-Z]*e$/.test(a)) i++;
  }
  return null;
}

/**
 * The rules every command check follows when it runs (core/checks/run.ts), and that a check the AI writes must pass
 * before it's saved (core/planner.ts): each program may only look, with options that only change what it prints.
 * Not in the schema itself, so plans already saved still read (a check this refuses just never passes).
 * Returns why `argv` isn't allowed, or null.
 */
export function aiArgvProblem(argv: string[]): string | null {
  const [prog, ...args] = argv;
  /** `ok`: the words the check may start with. After them come only plain words (no options). */
  const only = (ok: string[][], what: string) => {
    const start = ok.find((o) => o.every((w, i) => args[i] === w));
    return start ? wordsProblem(prog, args.slice(start.length)) : `${prog} may only ${what}`;
  };
  switch (prog) {
    case "node":
      return args.length === 1 && ["--version", "-v"].includes(args[0]) ? null : "node may only run --version";
    case "npm":
      return only([["--version"], ["ls"], ["test"], ["run", "build"], ["run", "test"], ["run", "lint"]], "run --version, ls, test, or run build/test/lint");
    case "git": {
      if (args[0] === "config") {
        // Reading a setting only: `git config [--global] [--get] <key>`, never setting one.
        const rest = args.slice(1).filter((a) => a !== "--global" && a !== "--get");
        return rest.length === 1 && /^\w[\w.-]*$/.test(rest[0]) ? null : "git config may only read a setting";
      }
      if (args[0] === "remote") return only([["remote", "-v"], ["remote", "get-url"]], "list remotes");
      if (args[0] === "branch") return args.every((a) => ["branch", "--show-current", "-a", "-r", "--list"].includes(a)) ? null : "git branch may only list";
      if (args[0] === "tag") return args.every((a) => ["tag", "-l", "--list"].includes(a)) ? null : "git tag may only list";
      const LOOK = ["--version", "status", "log", "diff", "show", "rev-parse", "rev-list", "ls-files", "ls-remote", "grep", "describe", "shortlog", "cat-file"];
      return LOOK.includes(args[0] ?? "") ? gitOptionsProblem(args) : "git may only look (status, log, diff, ls-files, grep…)";
    }
    case "gh":
      return only([["--version"], ["auth", "status"], ["repo", "view"]], "run --version, auth status or repo view");
    case "claude":
      return only([["--version"], ["auth", "status"]], "run --version or auth status");
    case "codex":
      return only([["--version"], ["login", "status"]], "run --version or login status");
    case "vercel":
      return only([["--version"], ["whoami"], ["ls"], ["list"], ["inspect"], ["project", "ls"]], "look (--version, whoami, ls, inspect), never deploy");
    case "code":
    case "cursor":
      return only([["--version"], ["--list-extensions"]], "run --version or --list-extensions");
    case "brew":
      return only([["--version"], ["list"]], "run --version or list");
    case "xcode-select":
      return only([["-p"], ["--print-path"], ["--version"]], "print its path");
    case "python3":
    case ".venv/bin/python": {
      const problem = argvProblem(argv);
      if (problem) return problem;
      // `--version`, `-m <module>`, or `-m pip <look>`: then only files and names (pytest may be told to be quiet or stop early).
      const start = args[0] !== "-m" ? 1 : args[1] === "pip" ? 3 : 2;
      return wordsProblem(prog, args.slice(start), args[1] === "pytest" || args[1] === "unittest" ? ["-q", "-v", "-x"] : []);
    }
    case "docker": {
      const problem = argvProblem(argv);
      if (problem) return problem;
      const start = Math.max(...DOCKER_LOOK.filter((d) => d.every((w, i) => args[i] === w)).map((d) => d.length));
      return wordsProblem(prog, args.slice(start));
    }
    case "xcodebuild":
      return argvProblem(argv) ?? wordsProblem(prog, args.slice(1), args[0] === "-list" ? ["-project", "-workspace"] : []);
    default:
      return argvProblem(argv);
  }
}

export const FileCheckSchema = z.object({
  kind: z.literal("file"),
  path: Template,
  /** Default true. false = the file must NOT exist. */
  exists: z.boolean().optional(),
  /** Regex the file's text must match. */
  contains: z.string().max(200).optional(),
  /**
   * The file must have changed after this one (a template, like `path`): a run's output newer than the code it ran.
   * So a run counts only after the learner's last edit. Fine when the other file isn't there.
   */
  newerThan: Template.optional(),
  /**
   * Only the part of a Markdown file under this heading (any level, any case) counts, up to the next heading: a README
   * the learner writes in their own words. `contains` then ignores case.
   */
  section: z.string().min(1).max(120).optional(),
  /** At least this many words (in `section`, if given): a blank left as ___ has none. */
  minWords: z.number().int().min(1).max(500).optional(),
  /** Said to the learner while this fails: what to look at in their own work (pre-written steps). */
  hint: z.string().max(200).optional(),
});

export const HttpCheckSchema = z.object({
  kind: z.literal("http"),
  // {liveUrl} is the deployed site's address, given by the learner at wrap-up.
  url: Template.refine((u) => /^(https?:\/\/|\{liveUrl\})/.test(u), { message: "http(s) URLs only (or {liveUrl})" }),
  status: z.number().int().min(100).max(599).optional(), // default 200
  contains: z.string().max(200).optional(),
});

export const GitCheckSchema = z.object({
  kind: z.literal("git"),
  /** About the project folder's repository. */
  is: z.enum(["repo", "hasCommits", "hasRemote", "clean", "pushed"]),
  /** Said to the learner while this fails: what to look at (pre-written steps). */
  hint: z.string().max(200).optional(),
});

export const AppCheckSchema = z.object({
  kind: z.literal("app"),
  /** Installed if any of these .app bundles exist (in /Applications or ~/Applications). */
  names: z.array(z.string().min(1).max(80)).min(1).max(4),
});

/** A file the learner downloaded: some file (or app) in ~/Downloads whose name matches. */
export const DownloadCheckSchema = z.object({
  kind: z.literal("download"),
  /** Regex on the name, e.g. "^VSCode-darwin.*\\.zip$". Anchor the end, so a download still under way doesn't count. */
  name: z.string().min(1).max(200),
});

/** The kinds of app a `window` check can look at. Each stands for every app that does that job (any browser, any terminal). */
export const WINDOW_APPS = ["browser", "editor", "terminal", "python", "simulator", "docker", "xcode", "finder"] as const;
export type WindowApp = (typeof WINDOW_APPS)[number];

/**
 * What is on the screen, read through Accessibility in plain code (no screenshot, no AI): one of these apps has a
 * window open. With `title`, the window's title matches; with `url` (browsers), the address bar does.
 * `{projectName}` (the project folder's name) is filled in. True only at this moment, so it's checked only while its
 * step is the current one.
 */
export const WindowCheckSchema = z.object({
  kind: z.literal("window"),
  app: z.enum(WINDOW_APPS),
  title: z.string().max(200).optional(),
  url: z.string().max(200).optional(),
});

/**
 * The project's coding AI (Claude Code, Codex) is open in the project folder ("project"), not open anywhere ("none"),
 * or not in the middle of a turn ("idle": a step it works on is done only once it has stopped).
 */
export const CodingAiCheckSchema = z.object({
  kind: z.literal("codingAi"),
  open: z.enum(["project", "none", "idle"]),
});

/** Nothing a program can read proves this step: the learner looks and says it's done (the "Done" button). */
export const ConfirmCheckSchema = z.object({ kind: z.literal("confirm") });

export type Check =
  | z.infer<typeof CommandCheckSchema>
  | z.infer<typeof FileCheckSchema>
  | z.infer<typeof HttpCheckSchema>
  | z.infer<typeof GitCheckSchema>
  | z.infer<typeof AppCheckSchema>
  | z.infer<typeof DownloadCheckSchema>
  | z.infer<typeof WindowCheckSchema>
  | z.infer<typeof CodingAiCheckSchema>
  | z.infer<typeof ConfirmCheckSchema>
  | { kind: "all"; checks: Check[] }
  | { kind: "any"; checks: Check[] };

export const CheckSchema: z.ZodType<Check> = z.lazy(() =>
  z.discriminatedUnion("kind", [
    CommandCheckSchema,
    FileCheckSchema,
    HttpCheckSchema,
    GitCheckSchema,
    AppCheckSchema,
    DownloadCheckSchema,
    WindowCheckSchema,
    CodingAiCheckSchema,
    ConfirmCheckSchema,
    z.object({ kind: z.literal("all"), checks: z.array(CheckSchema).min(1).max(6) }),
    z.object({ kind: z.literal("any"), checks: z.array(CheckSchema).min(1).max(6) }),
  ]),
);

// ---------- targets (what the arrow points at) ----------

export const AxQuerySchema = z.object({
  role: z.string().max(40).optional(),
  subrole: z.string().max(40).optional(),
  text: z.string().max(120).optional(),
  match: z.enum(["exact", "prefix", "contains"]).optional(),
  menuBar: z.boolean().optional(),
});

/**
 * A named target from src/core/targets.ts, any app's front window (by the app's name), a query of its own, or `web`:
 * a part of the page in the browser (a link, a search box), in whichever browser the learner uses.
 */
export const TargetRefSchema = z.union([
  z.object({ name: z.string().min(1).max(60) }),
  z.object({ web: AxQuerySchema }),
  z.object({ app: z.string().regex(/^[\w .+&'-]{1,60}$/) }),
  z.object({
    bundleId: z.string().min(1).max(120),
    query: AxQuerySchema,
    anchor: z.enum(["center", "start"]).optional(),
  }),
]);
export type TargetRef = z.infer<typeof TargetRefSchema>;

// ---------- the plan ----------

export const StepStatusSchema = z.enum(["todo", "done", "skipped"]);
export type StepStatus = z.infer<typeof StepStatusSchema>;

/** A review question: pick one of the options. */
export const RecallSchema = z.object({
  question: z.string().min(1).max(200),
  options: z.array(z.string().min(1).max(120)).min(2).max(4),
  answer: z.number().int().min(0).max(3),
  /** Said after the answer, right or not. */
  explain: z.string().min(1).max(300),
});
export type Recall = z.infer<typeof RecallSchema>;

export const StepSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1).max(120),
  instructions: z.string().min(1).max(2000),
  whyItMatters: z.string().max(1000),
  doneWhen: z.string().min(1).max(500),
  /** What shows on the screen right after the action, when it worked (words in the terminal, a page, a window). Steps saved before this have none. */
  expect: z.string().max(400).optional(),
  estimatedMinutes: z.number().positive().max(600),
  searchTerms: z.array(z.string().min(1).max(80)).max(3),
  /** Plain-code test that the step happened. Required on every step (docs/log/PLAN.md decision 5). */
  check: CheckSchema,
  /** Where the arrow points while this step is current. None = no arrow, bubble near the cursor. */
  target: TargetRefSchema.optional(),
  /** The one short line in the bubble. */
  bubble: z.string().min(1).max(140),
  /** A command or prompt the user can copy with one click (PRD §4: zero copy-paste of errors; this is the reverse). */
  copyText: z.string().min(1).max(2000).optional(),
  /**
   * The full answer, when `copyText` has blanks (___) for the learner to fill in: a step where they think, not copy.
   * Shown only after "Show me".
   */
  solution: z.string().min(1).max(2000).optional(),
  /** With blanks: what to work out to fill them in, on the card above the code (until "Show me"). */
  think: z.string().min(1).max(600).optional(),
  /** On a step that makes a picture (a check on a .png file): what to look for in it, under the picture in Gaide. */
  look: z.string().min(1).max(400).optional(),
  /** On a step where the learner types code: what the lines do, in a sentence or two (on the card, with the code). */
  explain: z.string().min(1).max(800).optional(),
  /** On a step where the learner types code: a short note for each line ("" for none), shown under it on the card. */
  notes: z.array(z.string().max(160)).max(40).optional(),
  /**
   * "ai": the AI wrote these lines (plumbing: loading data, plots, saving), and the learner pastes them. Without it, a
   * step's lines are the learner's own to type. The line between what they learn and what the AI does (docs/log/PLAN.md).
   * "codingAi": the coding AI writes this piece in the project (a "With Claude" plan); the learner pastes the request,
   * after the card says what it will write.
   */
  owner: z.enum(["ai", "codingAi"]).optional(),
  /** A tutor plan's step: the AI's own step it was made from (JSON), so it can be made again for the other mode. */
  tutor: z.string().max(12000).optional(),
  /**
   * A question about this step's idea, asked in the review when the learner comes back after a break (recall after a
   * gap is how things stick). AI-made plans have one on some steps; the starter's questions are in core/review.ts.
   */
  recall: RecallSchema.optional(),
  status: StepStatusSchema,
  completedAt: z.string().optional(),
});
export type Step = z.infer<typeof StepSchema>;

export const MilestoneSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1).max(120),
  goal: z.string().max(500),
  /** "setup" = milestone 0, scripted (PRD §5.3). */
  kind: z.enum(["setup", "build"]),
  steps: z.array(StepSchema).max(20),
});
export type Milestone = z.infer<typeof MilestoneSchema>;

/** PRD §5.1: a few quick inputs. `skills` (what they want to learn) came later, so profiles saved before it read as []. */
export const ProfileSchema = z.object({
  interests: z.array(z.string().min(1).max(60)).min(1).max(10),
  dailyApps: z.array(z.string().min(1).max(60)).max(10),
  skills: z.array(z.string().min(1).max(60)).max(10).default([]),
  hoursPerWeek: z.number().int().min(1).max(40),
});
export type Profile = z.infer<typeof ProfileSchema>;

/** The "picture or mock of the finished thing" on a project card (PRD §5.1): a wireframe, drawn by the app. */
export const MOCK_BLOCKS = ["header", "text", "input", "button", "list", "card", "image", "chart", "table", "tabs"] as const;
export const IdeaMockSchema = z.object({
  blocks: z
    .array(z.object({ kind: z.enum(MOCK_BLOCKS), label: z.string().max(40) }))
    .min(2)
    .max(8),
});
export type IdeaMock = z.infer<typeof IdeaMockSchema>;

/** One project card (PRD §5.1), from Buildpath's ProjectIdea. */
export const ProjectIdeaSchema = z.object({
  title: z.string().min(1).max(120),
  pitch: z.string().min(1).max(300),
  whyItFits: z.string().max(500),
  skillsTaught: z.array(z.string().min(1).max(60)).max(8),
  estimatedHours: z.number().positive().max(200),
  finishedLooksLike: z.string().max(600),
  mock: IdeaMockSchema.optional(),
  /** The kind of project (src/shared/stacks.ts). Ideas saved before there was a choice are web apps. */
  stack: z.enum(STACK_IDS).default("web"),
});
export type ProjectIdea = z.infer<typeof ProjectIdeaSchema>;

export const PlanSchema = z.object({
  id: z.string().min(1),
  idea: ProjectIdeaSchema,
  profile: ProfileSchema,
  /** The user's project folder, once setup made it. */
  projectDir: z.string().optional(),
  // A course in chapters grows to about 45 parts over its 7 chapters (setup too); the AI's own plans have their own,
  // smaller limits (tutorPlan.ts).
  milestones: z.array(MilestoneSchema).max(60),
  /** The AI tool they build with (src/shared/codingAi.ts). Projects saved before there was a choice use Claude Code. */
  codingAi: z.enum(CODING_AI_IDS).default(DEFAULT_CODING_AI),
  createdAt: z.string(),
});
export type Plan = z.infer<typeof PlanSchema>;

/** What Git's name and email commands say when Gaide doesn't know the learner's own (checks refuse these). */
export const GIT_EXAMPLE = { name: "Your Name", email: "you@example.com" };

/** Escapes a value for use inside a double-quoted shell string ("…"): \ " $ and ` get a backslash. */
export function shellQuoted(s: string): string {
  return s.replace(/[\\"$`]/g, "\\$&");
}

export type FillVars = {
  project?: string;
  githubUser?: string;
  home?: string;
  /** Git's identity for the learner: their Mac's full name, GitHub's private email for their account. */
  gitName?: string;
  gitEmail?: string;
  /** The code editor on this Mac, by its app name ("Visual Studio Code", or "Cursor" when only that one is installed). */
  editor?: string;
  /** This Mac's chip, as download pages name it ("Apple silicon" or "Intel chip"). */
  chip?: string;
};

/** The editor's app name when it isn't known which one is installed. */
export const DEFAULT_EDITOR = "Visual Studio Code";

/**
 * Fills {project} (shown with ~ for the home folder) and {githubUser} in text shown to the user.
 * Unknown values stay as they are, so a missing one is visible rather than silently blank.
 * {gitName} and {gitEmail} are for commands, between double quotes: filled in shell-safe, or with the examples
 * (GIT_EXAMPLE), which the learner then changes. {editor} is the code editor's app name; {projectName} is the
 * project folder's own name; {chip} is this Mac's chip, for download pages that ask.
 */
export function fillText(text: string, vars: FillVars): string {
  return text.replace(/\{(project|projectName|githubUser|gitName|gitEmail|editor|chip)\}/g, (m, key: string) => {
    if (key === "chip") return vars.chip ?? "Apple silicon";
    if (key === "githubUser") return vars.githubUser ?? m;
    if (key === "editor") return vars.editor ?? DEFAULT_EDITOR;
    if (key === "projectName") return vars.project ? (vars.project.replace(/\/+$/, "").split("/").pop() ?? m) : m;
    if (key === "gitName") return shellQuoted(vars.gitName ?? GIT_EXAMPLE.name);
    if (key === "gitEmail") return shellQuoted(vars.gitEmail ?? GIT_EXAMPLE.email);
    if (!vars.project) return m;
    return vars.home && vars.project.startsWith(vars.home + "/") ? "~" + vars.project.slice(vars.home.length) : vars.project;
  });
}

/** An example that fillText put in a command because the real value isn't known: the learner types their own over it. */
export type OwnValue = { example: string; what: string };

/** The examples that fillText puts into `text` with these vars, in the order they appear. */
export function ownValuesIn(text: string, vars: FillVars): OwnValue[] {
  const out: (OwnValue & { at: number })[] = [];
  const name = text.indexOf("{gitName}");
  const email = text.indexOf("{gitEmail}");
  if (!vars.gitName && name >= 0) out.push({ example: GIT_EXAMPLE.name, what: "your name", at: name });
  if (!vars.gitEmail && email >= 0) out.push({ example: GIT_EXAMPLE.email, what: "your email", at: email });
  return out.sort((a, b) => a.at - b.at).map(({ example, what }) => ({ example, what }));
}

/** "First change `you@example.com` to your email." for the bubble and the card, or "" when there is nothing to change. */
export function ownValuesSentence(own: OwnValue[]): string {
  if (!own.length) return "";
  const parts = own.map((o) => `\`${o.example}\` to ${o.what}`);
  return `First change ${parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0]}.`;
}

/** A project started with setup only (no idea yet): its idea is filled in when one is picked. */
export const SETUP_ONLY_PITCH = "Getting your Mac ready. You'll pick what to build next.";

export const isSetupOnly = (p: Pick<Plan, "idea" | "milestones">) => p.idea.pitch === SETUP_ONLY_PITCH && !p.milestones.some((m) => m.kind === "build");

/** The step to work on: the first one that isn't done or skipped, in plan order. */
/** Where the steps of a part still being written will be (an AI course writes its parts after it opens): the one
 * step the part has meanwhile. Its check never passes. */
export const WRITING_PATH = "{project}/.gaide-writing-part";

/** The step that holds a part's place while Gaide writes it: nothing to do on it, so no hints and no AI help. */
export const isWritingStep = (s: { check: { kind: string; path?: string } }) => s.check.kind === "file" && s.check.path === WRITING_PATH;

export function currentStep(plan: Pick<Plan, "milestones">): { milestone: Milestone; step: Step } | null {
  for (const milestone of plan.milestones) {
    for (const step of milestone.steps) if (step.status === "todo") return { milestone, step };
  }
  return null;
}

/** The step after `stepId` (for preparing it ahead of time). */
export function nextStepAfter(plan: Pick<Plan, "milestones">, stepId: string): Step | null {
  const all = plan.milestones.flatMap((m) => m.steps);
  const i = all.findIndex((s) => s.id === stepId);
  return all.slice(i + 1).find((s) => s.status === "todo") ?? null;
}

// ---------- the event log (the session record: memory and the wrap-up's README come from here) ----------

export const EVENT_KINDS = [
  "app_started",
  "plan_created",
  "plan_edited",
  "step_started",
  "step_done",
  "step_skipped",
  "check_failed",
  "hint_shown",
  "stuck",
  "error_seen",
  "question_asked",
  "explanation_given",
  "understanding",
  "ai_call",
  "ai_error",
  "claude_changed",
  /** Gaide did a setup step itself, after the learner said yes (text: the command). */
  "gaide_did",
] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

export type GuideEvent = {
  seq: number;
  projectId: string | null;
  stepId: string | null;
  at: string;
  kind: EventKind;
  /** Searchable words (full-text index): an error message, a question, a step title. */
  text: string;
  data: Record<string, unknown>;
};
