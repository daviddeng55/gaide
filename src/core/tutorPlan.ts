// AI-made ML plans in the tutor style (the main path): the learner types the code, plain code checks it. The AI writes
// only the teaching: which file, the code, the ___ to work out, why, what shows after. Plain code does the rest, the
// same way as the starter (src/core/setup/starter.ts): the line checks come from the code itself, the instructions and
// arrows come from the step's type, and every step is checked against the steps before it (a file is written before
// it is run or changed; a run writes the file its check waits for). What is wrong is fixed in plain code when it can be,
// then repaired by the AI; only what is still wrong after that is left out.
import { z } from "zod";
import { settingsIn } from "./observe/liveValues.ts";
import { HAS_EPOCHS, METRICS_ASK } from "./metrics.ts";
import { CODING_AIS, type CodingAiId } from "../shared/codingAi.ts";
import type { Check, Plan, Recall } from "../shared/plan.ts";
import type { Prediction } from "./predict.ts";
import type { AiClient } from "./ai/client.ts";
import { samePython } from "./checks/run.ts";
import { DATASET_URLS, loadsRealData, urlsIn } from "./datasets.ts";
import type { NewMilestone, NewStep } from "./db.ts";
import { compiles } from "./setup/start.ts";
import { BLANK, change, type Line, RUN_ERROR, run, TYPE_IN_VSCODE, write } from "./setup/starter.ts";

// ---------- what the AI must return ----------

/** One flat shape for all three types (a simple schema for Gemini); plain code checks each type's fields. */
export const TutorStepSchema = z.object({
  type: z.enum(["write", "given", "run", "change", "find"]),
  title: z.string().min(1).max(120),
  /** The Python file the step is about. */
  file: z.string().min(1).max(40),
  why: z.string().min(1).max(600),
  /** What shows right after, when it worked. */
  expect: z.string().min(1).max(400),
  /** write: the lines to type (the full answer). given: the lines the AI wrote, which the learner pastes. */
  code: z.string().max(2000).optional(),
  /** write: the same lines, with ___ where the learner works the answer out. */
  blanks: z.string().max(2000).optional(),
  /** write with blanks: what to work out, said before the lines. */
  think: z.string().max(600).optional(),
  /** write: what each part does. */
  explain: z.string().max(800).optional(),
  /** write: one short note per line of "code" ("" for an empty line), said under the line on the card. */
  notes: z.array(z.string().max(300)).max(40).optional(),
  /** run: the file the script writes last (csv, json, png or txt): the step is done when it is newer than the script. */
  makes: z.string().max(40).optional(),
  /** run, when it makes a .png: what to look for in the picture. */
  look: z.string().max(400).optional(),
  /** change: the line as it is now, word for word. */
  replaces: z.string().max(300).optional(),
  /** change: the line as it should be. */
  line: z.string().max(300).optional(),
  /** 1 to 3 words to search for. */
  search: z.string().max(80).optional(),
  /**
   * find: the learner finds a resource on its real website (a dataset page, a model, a docs page), with Gaide on the
   * screen. `open`: where to start (pasted into the browser's address bar). `page`: a pattern of the address that
   * means they found it (the step ticks off by itself). `point`: a link or box on the page to point at (early on;
   * left out later, as the learner needs less help). `link`: the exact page, shown only after a real try.
   * `file` is the script the find is for.
   */
  open: z.string().max(300).optional(),
  page: z.string().max(200).optional(),
  point: z.object({ role: z.string().max(40).optional(), text: z.string().max(120), match: z.enum(["exact", "prefix", "contains"]).optional() }).optional(),
  link: z.string().max(300).optional(),
  /** write, run, change: a question about the step's idea, for the review after a break. */
  recall: z.string().max(300).optional(),
  /** The answers to pick from; the right one is recallChoices[recallAnswer]. */
  recallChoices: z.array(z.string().max(200)).max(6).optional(),
  recallAnswer: z.number().int().optional(),
  /** Said after the answer, right or not. */
  recallExplain: z.string().max(400).optional(),
  /**
   * run: a guess before the run ("How far off will the average be?"). The learner picks before running; the output
   * then shows who was right, and `explain` says why. Guessing first makes the answer stick (it is not a test).
   * Only with numbers a real run gives: npm run check:courses runs every course.
   */
  guess: z
    .object({
      question: z.string().max(200),
      choices: z.array(z.string().max(120)).max(4),
      answer: z.number().int(),
      explain: z.string().max(300),
    })
    .optional(),
});
export type TutorStep = z.infer<typeof TutorStepSchema>;

const TutorMilestoneSchema = z.object({
  title: z.string().min(1).max(120),
  goal: z.string().max(500),
  steps: z.array(TutorStepSchema).min(1).max(14),
});
export type TutorMilestone = z.infer<typeof TutorMilestoneSchema>;

export const TutorPlanSchema = z.object({ milestones: z.array(TutorMilestoneSchema).min(2).max(6) });
export const TutorReplanSchema = z.object({ milestones: z.array(TutorMilestoneSchema).min(1).max(6) });
/** One milestone of a course, written on its own (planner.ts writeCourse). */
export const TutorPartSchema = z.object({ milestone: TutorMilestoneSchema });

// ---------- the line checks, from the code ----------

/** Where the learner may put spaces: between two names or numbers there must be at least one. */
const TOKEN = /\s+|[A-Za-z_]\w*|\d+(?:\.\d+)?(?:e-?\d+)?|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|./g;
const WORD = /^[A-Za-z_\d]/;
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
/** A check's "contains" is at most this long (FileCheckSchema). */
const MAX_PATTERN = 200;
const END = "\\s*(#.*)?$";

/** The line without a comment at its end (a # inside quotes stays). */
export function withoutComment(line: string): string {
  let quote: string | null = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (quote) {
      if (ch === "\\") i++;
      else if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === "#") return line.slice(0, i).trimEnd();
  }
  return line.trimEnd();
}

/**
 * A pattern for one line of code, as the starter's hand-written ones are: spaces optional around signs, either kind of
 * quote, a comment of the learner's own allowed at the end. A line at the left edge starts with ^ (so "indented by
 * mistake" can be said); an indented one with ^\s+. A long line is checked up to where the pattern fits.
 */
export function linePattern(line: string, most = MAX_PATTERN): string {
  const indented = /^\s/.test(line);
  const code = samePython(withoutComment(line)).trim();
  const parts: string[] = [];
  let prev: string | null = null;
  let spaced = false;
  for (const t of code.match(TOKEN) ?? []) {
    if (/^\s+$/.test(t)) {
      spaced = true;
      continue;
    }
    const piece = /^["']/.test(t) ? `["']${esc(t.slice(1, -1))}["']` : esc(t);
    if (prev !== null) parts.push(spaced && WORD.test(prev) && WORD.test(t) ? "\\s+" : "\\s*");
    parts.push(piece);
    prev = t;
    spaced = false;
  }
  const start = indented ? "^\\s+" : "^";
  let body = parts.join("");
  if ((start + body + END).length <= most) return start + body + END;
  // Too long: as many whole pieces as fit (a separator never ends it).
  while (parts.length > 1 && (start + parts.join("")).length > most) parts.splice(-2, 2);
  body = parts.join("");
  return start + body;
}

const shown = (line: string) => {
  const t = withoutComment(line).trim();
  return t.length > 120 ? `${t.slice(0, 117)}…` : t;
};

/** The lines a learner types, as checks: one per line of code (comments and empty lines aren't checked). */
export function linesWanted(code: string, blanks?: string): Line[] {
  const full = code.split("\n");
  const holes = blanks?.split("\n");
  const want: Line[] = [];
  full.forEach((l, i) => {
    if (!withoutComment(l).trim()) return;
    const hole = holes?.[i];
    // A line that is in the code more than once (two `nn.MaxPool2d(2),`): one copy must not pass for both (or for the
    // one with the ___ left in), so the file must have it as often as the code does.
    const times = full.filter((x) => linePattern(x) === linePattern(l)).length;
    const pattern = Array(times).fill(linePattern(l)).join("[\\s\\S]*?");
    if (hole?.includes(BLANK)) {
      // First that the line is there at all, then that the ___ holds the right thing.
      // Each ___ becomes .+? (2 characters longer than its stand-in): leave room, so the check fits in MAX_PATTERN.
      const holes = hole.split(BLANK).length - 1;
      const skeleton = linePattern(hole.split(BLANK).join("\u0000"), MAX_PATTERN - 2 * holes).split(esc("\u0000")).join(".+?");
      want.push([skeleton, `The line ${shown(hole)} isn't there yet.`]);
      want.push([pattern, `Look again at what you put in place of the ___ in: ${shown(hole)}`]);
    } else want.push([pattern, `The line ${shown(l)} isn't there yet.`]);
  });
  return want;
}

// ---------- plain-code rules ----------

/** What .venv has (src/core/setup/starter.ts, ML_PACKAGES), and Python's own modules a beginner project needs. */
const ALLOWED_IMPORTS = ["pandas", "numpy", "sklearn", "torch", "torchvision", "matplotlib", "json", "math", "random", "csv", "statistics", "collections", "pathlib", "time", "re", "pickle"];
/** Things a script must not do: ask for typing (the run never ends), open a window, run commands, fetch from the web. */
const FORBIDDEN: [RegExp, string][] = [
  [/\binput\s*\(/, "input() waits for typing: the run never ends"],
  [/\bplt\.show\s*\(/, "plt.show() opens a window: save the picture with plt.savefig instead"],
  // (`model.eval()` is PyTorch's own method, not Python's eval: a name after a dot is allowed.)
  [/(?<!\.)\b(?:subprocess|os\.system|os\.remove|shutil|eval|exec)\b/, "no commands, deleting or eval in the learner's code"],
  [/\b(?:requests|urllib|http\.client)\b/, "no fetching from the web"],
  [/\bfetch_\w+\s*\(/, "sklearn's fetch_ functions download data: use a load_ dataset or a torchvision one"],
];
const PY_FILE = /^[a-z][a-z0-9_]{0,30}\.py$/;
const MADE_FILE = /^[a-z][a-z0-9_]{0,30}\.(csv|json|png|txt|md)$/;
const MAX_CODE_LINES = 25;
/** given steps hold more (data loading, a plot): pasted, not typed. */
const MAX_GIVEN_LINES = 40;

/**
 * The ML lines a learner must type themselves, never in the AI's pasted code: the model, its loss and optimizer, the
 * training loop, the fit and the score. The line between what they learn and what the AI does, in plain code.
 */
const CORE: [RegExp, string][] = [
  [/\bnn\.(?:Module|Linear|Conv\d?d|Sequential|ReLU|CrossEntropyLoss|MSELoss)\b/, "the network"],
  [/\boptim\.\w+\s*\(/, "the optimizer"],
  [/\.backward\s*\(/, "the training step"],
  [/\.fit\s*\(/, "fitting the model"],
  [/\.predict\s*\(/, "the model's predictions"],
  [/\b(?:accuracy_score|mean_squared_error|f1_score|r2_score|silhouette_score)\b/, "the score"],
  [/\b(?:RandomForest|LogisticRegression|LinearRegression|DecisionTree|KNeighbors|SVC|GradientBoosting)\w*\s*\(/, "the model"],
];

/** What of the ML core a given step's code holds (null: none): those lines are the learner's to type. */
export function coreIn(code: string): string | null {
  return CORE.find(([re]) => re.test(code))?.[1] ?? null;
}

/** `lines()` groups checks by 6, and a group of groups also holds 6: 36, less the file and compile checks. */
const MAX_WANT = 34;

/** What the files hold so far, step by step (the AI's code, as the learner will type it). */
type Files = Map<string, string>;

/**
 * The websites a find step may send the learner to: where ML data, models and docs live. Plain code checks each
 * address, so no step points a beginner at a site nobody checked.
 */
export const FIND_SITES = ["archive.ics.uci.edu", "github.com", "raw.githubusercontent.com", "huggingface.co", "scikit-learn.org", "pandas.pydata.org", "pytorch.org", "docs.python.org"];

const siteOk = (url: string) => {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && FIND_SITES.some((d) => u.hostname === d || u.hostname.endsWith(`.${d}`));
  } catch {
    return false;
  }
};

function findProblem(s: TutorStep): string | null {
  if (!s.page?.trim()) return `a find step needs "page": a pattern of the address that means the learner found it`;
  try {
    new RegExp(s.page);
  } catch {
    return `"page" isn't a pattern: ${s.page}`;
  }
  if (!s.open && !s.link) return `a find step needs "open" (where to start) or "link" (the page, shown after a try)`;
  for (const u of [s.open, s.link]) if (u && !siteOk(u)) return `${u} isn't on a site Gaide guides: ${FIND_SITES.join(", ")}`;
  if (s.link && !new RegExp(s.page, "i").test(s.link)) return `"link" must be a page "page" matches: ${s.link}`;
  if (s.code || s.blanks || s.makes || s.replaces || s.guess) return "a find step has no code, run or guess: it ends on the page";
  return null;
}

/** Why a step can't be used as it is, or null. `files` is what the steps before it wrote. */
export function stepProblem(s: TutorStep, files: Files, imports: readonly string[] = []): string | null {
  if (!PY_FILE.test(s.file)) return `"file" must be a short Python file name like train.py (small letters, no folders), not "${s.file}"`;
  if (s.type === "find") return findProblem(s);
  if (s.type === "given") {
    if (!s.code?.trim()) return `a given step needs "code"`;
    if (!s.explain?.trim()) return `a given step needs "explain"`;
    if (s.blanks || s.code.includes(BLANK)) return `a given step has no ${BLANK}: the learner pastes it. Parts to work out go in a write step`;
    const core = coreIn(s.code);
    if (core) return `a given step's code has ${core}: that is what the learner learns, so it goes in a write step they type`;
  }
  if (s.type === "write" || s.type === "given") {
    if (!s.code?.trim()) return `a write step needs "code"`;
    if (!s.explain?.trim()) return `a write step needs "explain"`;
    if (s.code.includes(BLANK)) return `"code" is the full answer, with no ${BLANK}: the blanks go in "blanks"`;
    const lines = s.code.split("\n");
    const most = s.type === "given" ? MAX_GIVEN_LINES : MAX_CODE_LINES;
    if (lines.length > most) return `"code" has ${lines.length} lines: at most ${most}. Split it into two ${s.type} steps`;
    for (const m of s.code.matchAll(/^\s*(?:from|import)\s+([\w.]+)/gm)) {
      const top = m[1]!.split(".")[0]!;
      if (!ALLOWED_IMPORTS.includes(top) && !imports.includes(top)) return `"${top}" isn't installed: only ${ALLOWED_IMPORTS.join(", ")}`;
    }
    for (const [re, why] of FORBIDDEN) if (re.test(s.code)) return why;
    const unlisted = urlsIn(s.code).find((u) => !DATASET_URLS.has(u));
    if (unlisted) return `${unlisted} isn't in REAL DATASETS: load only a URL from that list, word for word`;
    if (/\bopen\s*\(\s*["'][^"']*[/\\]/.test(s.code)) return "files are opened by name in the project folder, with no folders in the path";
    if (s.blanks) {
      const holes = s.blanks.split("\n");
      if (holes.length !== lines.length) return `"blanks" must have the same lines as "code" (${lines.length}), with ${BLANK} in place of some parts`;
      if (!s.blanks.includes(BLANK)) return `"blanks" has no ${BLANK}`;
      for (let i = 0; i < lines.length; i++) {
        if (!holes[i]!.includes(BLANK)) {
          if (holes[i] !== lines[i]) return `line ${i + 1} of "blanks" differs from "code" but has no ${BLANK}`;
          continue;
        }
        const fits = new RegExp(`^${holes[i]!.split(BLANK).map(esc).join(".+?")}$`).test(lines[i]!);
        if (!fits) return `line ${i + 1} of "blanks" isn't line ${i + 1} of "code" with ${BLANK} in place of a part`;
        // A long line's check is cut at MAX_PATTERN: a ___ past the cut is never checked, so the line passes with it left in.
        if (new RegExp(linePattern(lines[i]!), "m").test(holes[i]!)) return `the ${BLANK} on line ${i + 1} is too far along a long line for Gaide to check: put it earlier, or split the line in two`;
      }
      if (!s.think?.trim()) return `with "blanks", "think" says what to work out`;
    }
    const want = linesWanted(s.code, s.blanks);
    if (want.length === 0) return `"code" has no lines to type`;
    if (want.length > MAX_WANT) return `too many lines to check in one step: split it into two write steps`;
    // The lines checked must be in the file once it's typed (written after what's there).
    const after = samePython([files.get(s.file) ?? "", s.code].join("\n"));
    const missed = want.find(([p]) => !new RegExp(p, "m").test(after));
    if (missed) return `Gaide can't check one of the lines of "code": ${missed[1]}`;
    return null;
  }
  const text = files.get(s.file);
  if (text === undefined) return `${s.file} isn't written by an earlier step: a write step makes it first`;
  if (s.type === "run") {
    if (!s.makes || !MADE_FILE.test(s.makes)) return `a run step needs "makes": the file the script writes last, like results.json or loss.png`;
    if (!writes(text, s.makes)) return `${s.file} never writes ${s.makes}: its code must save it (to_csv, json.dump, plt.savefig, open with "w")`;
    const missing = readsIn(text).find((name) => ![...files.values()].some((t) => writes(t, name)));
    if (missing) return `${s.file} reads ${missing}, but no file written before saves it: use the name an earlier step saved`;
    if (s.look && !s.makes.endsWith(".png")) return `"look" is only for a run that makes a .png`;
    return null;
  }
  // change
  if (!s.replaces?.trim() || !s.line?.trim()) return `a change step needs "replaces" (the line as it is) and "line" (as it should be)`;
  if (s.line.includes("\n")) return `"line" is one line`;
  if (!text.split("\n").some((l) => l.trim() === s.replaces!.trim())) return `${s.file} has no line "${s.replaces.trim()}" at this point: "replaces" must be a line of it, word for word`;
  const p = linePattern(changedLine(text, s.replaces, s.line));
  if (new RegExp(p, "m").test(samePython(text))) return `${s.file} already has "${s.line.trim()}": the change would be done before it starts`;
  return null;
}

/**
 * A change step's new line, with the indentation its old line has in the file. The AI (or a course) often writes the
 * line without its leading spaces; inside a list or a loop the file's line is indented, and a check made from the bare
 * line (linePattern: ^ with no spaces) would never pass, however right the learner's change.
 */
export function changedLine(text: string, replaces: string, line: string): string {
  const old = text.split("\n").find((l) => l.trim() === replaces.trim());
  return `${/^\s*/.exec(old ?? "")![0]}${line.trim()}`;
}

/**
 * Does this code write `name` (not only read it)? A save call with the name, or with a variable that holds it:
 * to_csv, to_json, savefig, write_text, or open with "w", "a" or "x". A real plan's run waited for raw_spotify.csv
 * from a script that only read it (read_csv), and the step could never tick off.
 */
export function writes(code: string, name: string): boolean {
  const names = [`f?["']${esc(name)}["']`, ...[...code.matchAll(new RegExp(`^\\s*([A-Za-z_]\\w*)\\s*=\\s*f?["']${esc(name)}["']`, "gm"))].map((m) => `${m[1]}\\b`)];
  return names.some(
    (n) => new RegExp(`\\b(?:to_csv|to_json|savefig|write_text)\\s*\\(\\s*${n}`).test(code) || new RegExp(`\\bopen\\s*\\(\\s*${n}\\s*,\\s*(?:mode\\s*=\\s*)?["'][wax]`).test(code),
  );
}

/** The files a script reads by name (read_csv, read_json, open without "w", np.load, torch.load). */
export function readsIn(code: string): string[] {
  const out = new Set<string>();
  for (const m of code.matchAll(/\b(?:read_csv|read_json|np\.load|torch\.load|open)\s*\(\s*f?["']([\w.-]+\.[a-z]{2,4})["']([^)\n]*)/g)) {
    if (/^\s*,\s*(?:mode\s*=\s*)?["'][wax]/.test(m[2]!)) continue; // open(..., "w"): a write
    out.add(m[1]!);
  }
  return [...out];
}

/** The file's text after the step (for the steps after it). */
function apply(s: TutorStep, files: Files) {
  if (s.type === "write" || s.type === "given") files.set(s.file, [files.get(s.file), s.code!].filter((t) => t !== undefined && t !== "").join("\n"));
  if (s.type === "change") {
    // No such file: its write step was deleted in the plan editor (the change step stays, and can't be done as it is).
    const text = files.get(s.file);
    if (text === undefined) return;
    files.set(s.file, text.split("\n").map((l) => (l.trim() === s.replaces!.trim() ? l.replace(l.trim(), s.line!.trim()) : l)).join("\n"));
  }
}

/**
 * Every step's problem, in order, given what the earlier ones wrote. A step with a problem writes nothing, unless
 * `asWritten`: then its code still goes in the file, so a later step is judged on its own (a run of a file whose write
 * step is wrong is not wrong itself; only the write step needs a repair).
 */
/** `imports`: more modules the plan may use, installed by its course (a chapter's packages, courses/index.ts). */
export function planProblems(ms: TutorMilestone[], start: Files = new Map(), asWritten = false, imports: readonly string[] = []): (string | null)[] {
  const files: Files = new Map(start);
  // The text of each file at its last run: a run is done when its output is newer than the file, so a second run of
  // the same text is done before it starts, and Gaide can't tell when the learner ran it.
  const ranAs = new Map<string, string>();
  return ms.flatMap((m) => m.steps).map((s) => {
    let p = stepProblem(s, files, imports);
    if (!p && s.type === "run") {
      if (ranAs.get(s.file) === files.get(s.file)) p = `${s.file} hasn't changed since its last run: Gaide can't tell when this run is done. Change a line of it first`;
      else ranAs.set(s.file, files.get(s.file)!);
    }
    if (!p || (asWritten && (s.type === "write" || s.type === "given") && s.code?.trim())) apply(s, files);
    return p;
  });
}

// ---------- to steps ----------

/** A check's hint: the first that fits the 200 characters a hint may have (a long file name made one too long). */
const hintFit = (...options: string[]) => options.find((o) => o.length <= 200) ?? options.at(-1)!.slice(0, 200);
const fit = (...options: string[]) => options.find((o) => o.length <= 140) ?? options.at(-1)!.slice(0, 140);

/**
 * Who writes the code: the learner ("hand": they type it, Gaide checks each line) or Claude Code ("claude": the learner
 * asks it for each piece, the card teaches what it writes; the learner still runs the code and makes the changes).
 */
export type { Mode } from "../shared/mode.ts";
import type { Mode } from "../shared/mode.ts";

/** `imports`: more modules the project's .venv has, installed by its course's chapters ("transformers"): a request to the coding AI may use them. */
export function toTutorMilestones(ms: TutorMilestone[], start: Files = new Map(), mode: Mode = "hand", codingAi: CodingAiId = "claude", imports: readonly string[] = []): NewMilestone[] {
  const files: Files = new Map(start);
  const flat = ms.flatMap((m) => m.steps);
  let at = -1;
  return ms.map((m) => ({
    title: m.title,
    goal: m.goal,
    kind: "build" as const,
    steps: m.steps.map((s): NewStep => {
      at++;
      const search = s.search?.trim() || `python ${s.file}`;
      let step: NewStep;
      if (mode === "claude" && (s.type === "write" || s.type === "given")) step = claudeStep(s, files, flat.slice(at + 1), CODING_AIS[codingAi].name, search, imports);
      else if (s.type === "given") step = given(s, !files.has(s.file), search);
      else if (s.type === "write") {
        const fresh = !files.has(s.file);
        const fill = s.blanks ? ", fill in the ___," : "";
        step = write({
          title: s.title,
          file: s.file,
          fresh,
          code: s.code!,
          ...(s.blanks ? { blanks: s.blanks, think: s.think } : {}),
          explain: s.explain!,
          ...(s.notes ? { notes: s.notes } : {}),
          why: s.why,
          expect: s.expect,
          want: linesWanted(s.code!, s.blanks),
          bubble: fresh
            ? // "Paste", as the card says over the lines and its Copy button (it said "type" above "Paste these lines").
              fit(`Make ${s.file}: hover your folder's name here, click New File, type ${s.file}. Then paste the lines${fill} and press ⌘S`, `Make ${s.file} here with New File. Paste the lines${fill} and press ⌘S`)
            : fit(`In ${s.file}, at the end: paste the lines${s.blanks ? " and fill in the ___" : ""}. Then press ⌘S`, `In ${s.file}: paste the lines, then press ⌘S`),
          minutes: Math.min(15, 2 + Math.ceil(s.code!.split("\n").length / 3)),
          search,
        });
      } else if (s.type === "find") {
        step = findStep(s, search);
      } else if (s.type === "run") {
        const png = s.makes!.endsWith(".png");
        step = run({
          title: s.title,
          file: s.file,
          why: s.why,
          expect: mode === "claude" ? ownNumbers(s.expect, CODING_AIS[codingAi].name) : s.expect,
          done: { kind: "file", path: `{project}/${s.makes}`, newerThan: `{project}/${s.file}`, hint: hintFit(`No new ${s.makes} yet. ${RUN_ERROR}`, `No new ${s.makes} yet. If it stopped with an error, read its last lines.`) },
          doneWhen: `${s.makes} is in your project, from your last run of ${s.file}.`,
          ...(png ? { instructions: `${TYPE_IN_VSCODE} Then click **${s.makes}** in the file list: VS Code shows the picture.`, ...(s.look ? { look: s.look } : {}) } : {}),
        });
      } else {
        step = change({
          title: s.title,
          file: s.file,
          line: s.line!.trim(),
          instructions: `Find the line \`${s.replaces!.trim()}\` and change it to \`${s.line!.trim()}\`.`,
          why: s.why,
          expect: s.expect,
          want: [[linePattern(changedLine(files.get(s.file) ?? "", s.replaces!, s.line!)), hintFit(`Change the line ${shown(s.replaces!)} to: ${shown(s.line!)}`, `Change the line to: ${shown(s.line!)}`)]],
          bubble: fit(`In ${s.file}: change the line to what Gaide shows. Then press ⌘S`),
          search,
        });
      }
      const recall = recallFrom(s);
      if (recall) step = { ...step, recall };
      step = { ...step, tutor: JSON.stringify(s) };
      // In "claude" mode a change step's line is one Claude was asked to keep as it is (claudeStep).
      if (mode === "claude" && s.type === "change") step = { ...step, instructions: `${CODING_AIS[codingAi].name} wrote ${s.file}; this change is yours. ${step.instructions}` };
      apply(s, files);
      return step;
    }),
  }));
}

/**
 * In "claude" mode the text of a run ("what you'll see", a guess's answer) has the numbers of the course's own code.
 * Claude writes its own, which may print others: said after the text, where it fits (400 characters, plan.ts).
 */
export const ownNumbers = (text: string, ai: string, max = 400): string => {
  const said = `${text} These are the course's numbers: ${ai}'s code may print others.`;
  return said.length <= max ? said : text;
};

/**
 * A find step on the card: where to start (Copy puts it on the clipboard for the address bar), what to look for, and,
 * early on, an arrow at the link to click. It ticks off when the browser is on the page. After a real try, Gaide's
 * help shows the exact page (the runner reveals `solution` in place of `copyText`).
 *
 * With an arrow (`point`), the card's words are the way there (`think`), not "Click …" alone: a button or link they
 * name with capitals ("Then click Raw") is a spot the arrow moves on to after the first click (shared/strip.ts
 * spotsIn). Without one, `think` stays the card's "Work it out" (help fades: only the goal).
 */
function findStep(s: TutorStep, search: string): NewStep {
  const start = s.open ?? s.link!;
  const way = s.point && s.think ? s.think : undefined;
  return {
    title: s.title,
    // The why keeps its own first letter: it often starts with a name ("UCI's Download button…", "Hugging Face is…").
    instructions: `${s.open ? "In your browser, click the address bar, paste the address (⌘V) and press Return. " : "In your browser: "}${s.why}`,
    whyItMatters: s.why,
    doneWhen: "Your browser is on the page.",
    expect: s.expect,
    estimatedMinutes: 3,
    searchTerms: [search],
    check: { kind: "window", app: "browser", url: s.page! },
    target: s.point ? { web: { role: s.point.role, text: s.point.text, match: s.point.match ?? "contains" } } : { name: "chrome.address" },
    bubble: fit(way ?? (s.point ? `Click ${s.point.text}` : s.open ? "Paste the address here, press Return, then find it on the site" : "Find it on the site")),
    copyText: start,
    ...(s.think && !way ? { think: s.think } : {}),
    ...(s.link && s.link !== start ? { solution: s.link } : {}),
  };
}

// ---------- "claude" mode: Claude Code writes the piece, the card teaches it first ----------

/** Called names that say nothing about the step (Python's own, and list and dict methods). */
const PLAIN_CALLS = new Set(["print", "range", "len", "list", "dict", "open", "float", "round", "sorted", "enumerate", "zip", "str", "int", "sum", "max", "min", "abs", "format", "append", "items", "keys", "values", "dump", "load", "item", "tolist"]);

/**
 * The library calls a step's code makes that the file doesn't have yet (`imshow`, `train_test_split`): evidence that
 * Claude wrote this piece, whatever its own spacing and names. Dotted calls, and names imported with `from … import`.
 */
export function newCalls(code: string, before: string): string[] {
  const imported = new Set<string>();
  for (const m of code.matchAll(/^\s*from\s+[\w.]+\s+import\s+([^\n#]+)/gm)) for (const n of m[1]!.split(",")) imported.add(n.trim().split(/\s+as\s+/)[0]!);
  const out = new Set<string>();
  for (const m of code.matchAll(/\b([A-Za-z_][\w.]*)\s*\(/g)) {
    const name = m[1]!.split(".").pop()!;
    if (!m[1]!.includes(".") && !imported.has(name)) continue;
    if (name.length < 3 || PLAIN_CALLS.has(name) || new RegExp(`\\b${esc(name)}\\s*\\(`).test(before)) continue;
    out.add(name);
  }
  return [...out].slice(0, 4);
}

/** The names a step's code makes at the left edge (`digits = …`, `def train`): Claude uses them too, so later steps fit. */
export function namesIn(code: string): string[] {
  const out = new Set<string>();
  for (const m of code.matchAll(/^(?:def|class)\s+([A-Za-z_]\w*)|^([A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)*)\s*=(?!=)/gm))
    for (const n of (m[1] ?? m[2]!).split(",")) if (n.trim() !== "_") out.add(n.trim());
  return [...out].slice(0, 10);
}

/** `all` takes up to 6 checks: a longer list goes in groups of 6. */
function allOf(checks: Check[]): Check {
  if (checks.length <= 6) return { kind: "all", checks };
  const groups: Check[] = [];
  for (let i = 0; i < checks.length; i += 6) groups.push({ kind: "all", checks: checks.slice(i, i + 6) });
  return allOf(groups);
}

/**
 * A write or given step, for Claude Code to write. The learner pastes a request made in plain code from the step (what
 * the piece does and why, what it must save, which lines a later change needs). The card teaches the same words first,
 * so the live cards and the guess after the turn come after the idea was on screen. Done when Claude has stopped and
 * the file has the piece: one of its library calls, every file a later run waits for, every line a later change
 * changes, and Python can read it. `later`: the steps after this one. `imports`: the modules its chapters installed.
 */
export function claudeStep(s: TutorStep, files: Files, later: TutorStep[], ai: string, search: string, imports: readonly string[] = []): NewStep {
  const fresh = !files.has(s.file);
  const path = `{project}/${s.file}`;
  // The steps that use this piece: up to the next piece of the same file.
  const next = later.findIndex((x) => (x.type === "write" || x.type === "given") && x.file === s.file);
  const uses = (next < 0 ? later : later.slice(0, next)).filter((x) => x.file === s.file);
  const before = files.get(s.file) ?? "";
  const makes = [...new Set(uses.filter((x) => x.type === "run" && x.makes && !before.includes(x.makes)).map((x) => x.makes!))];
  // The lines a later change needs, as they are in the code: an item inside a list keeps its indent for the check.
  // Every later change of the file, also one after its next piece (model.py's `model = LogisticRegression()`, changed
  // after the piece that scores it): no later request has the line, so only this one can ask for it word for word.
  const changes = later.filter((x) => x.type === "change" && x.file === s.file && x.replaces);
  const keep = [...new Set(changes.map((x) => s.code!.split("\n").find((l) => l.trim() === x.replaces!.trim() && !before.split("\n").some((b) => b.trim() === l.trim()))).filter((l): l is string => !!l))];
  const calls = newCalls(s.code!, before);
  const settings = settingsIn(s.code!).filter((x) => !keep.some((l) => l.trim() === x.line.trim()));
  const names = namesIn(s.code!).filter((n) => !new RegExp(`\\b${esc(n)}\\b`).test(before));
  const explain = s.explain!.replace(/\s+$/, "");
  const prompt = [
    `${fresh ? `Create ${s.file} in this project` : `Add to the end of ${s.file}, after what is there`}: ${explain}`,
    `What it is for: ${s.why.trim()}`,
    // The data's address, word for word: the steps after it need its columns and its numbers. (The link a learner
    // copied in a find step is gone from the clipboard once they copy this request.)
    urlsIn(s.code!).length ? `Load the data from ${urlsIn(s.code!).join(" and ")}, word for word.` : "",
    // The settings, as numbers: the learner may pick others (core/decide.ts). Not one on a line a later change needs.
    settings.length ? `Settings: ${settings.map((x) => `${x.name} = ${x.value}`).join(", ")}.` : "",
    keep.length ? `Write ${keep.length === 1 ? "this line" : "these lines"} exactly as shown, each on its own line, because I will change ${keep.length === 1 ? "it" : "them"} later: ${keep.map((l) => `\`${l.trim()}\``).join(", ")}.` : "",
    names.length ? `Use these names, so the next steps fit: ${names.map((n) => `\`${n}\``).join(", ")}.` : "",
    makes.length ? `At the end, save ${makes.join(" and ")} in the project folder (plt.savefig, to_csv or json.dump).` : "",
    HAS_EPOCHS.test(s.code!) ? METRICS_ASK : "",
    `Use only ${[...ALLOWED_IMPORTS, ...imports.filter((m) => !ALLOWED_IMPORTS.includes(m))].join(", ")} (they are in .venv). No input(), no plt.show(). Write only ${s.file}, and don't run it: I run it myself. Keep it short and plain for a beginner, with a short comment on each part.`,
  ]
    .filter(Boolean)
    .join("\n");
  const wait = `Wait until ${ai} stops; if it asks for permission, press Return.`;
  const checks: Check[] = [
    { kind: "codingAi", open: "idle" },
    { kind: "file", path, hint: hintFit(`No ${s.file} yet. ${wait}`) },
    ...(calls.length ? [{ kind: "file" as const, path, contains: `\\b(${calls.map(esc).join("|")})\\s*\\(`, hint: hintFit(`${s.file} doesn't have the new piece yet. ${wait}`) }] : []),
    ...makes.map((m): Check => ({ kind: "file", path, contains: esc(m), hint: hintFit(`${s.file} doesn't save ${m} yet. Ask ${ai}: "Make ${s.file} save ${m} at the end."`, `${s.file} doesn't save ${m} yet.`) })),
    ...keep.map((l): Check => ({ kind: "file", path, contains: linePattern(l), hint: hintFit(`Ask ${ai}: "Put the line ${l.trim()} on its own line in ${s.file}." A later step changes it.`) })),
    compiles(s.file),
    // Nothing new to look for in a file that was there already: the learner says when Claude is done.
    ...(!fresh && !calls.length && !makes.length && !keep.length ? [{ kind: "confirm" as const }] : []),
  ];
  return {
    title: fit(`Ask ${ai}: ${s.title.charAt(0).toLowerCase()}${s.title.slice(1)}`, `Ask ${ai} for ${s.file}`),
    instructions: `In Terminal, where ${ai} is open, click the line you type on, paste the request (press ⌘V) and press Return.`,
    whyItMatters: s.why,
    doneWhen: `${ai} wrote ${s.file} and stopped.`,
    expect: `${ai} shows the lines it adds to ${s.file}, then stops and waits for you. ${s.file} is in VS Code's file list.`,
    estimatedMinutes: 3,
    searchTerms: [search],
    check: allOf(checks),
    target: { name: "terminal.input" },
    bubble: fit(`Read what ${ai} will write first. Then paste the request here and press Return`, `Paste the request to ${ai} here and press Return`),
    copyText: prompt.slice(0, 2000),
    explain: explain.slice(0, 800),
    owner: "codingAi",
  };
}

/**
 * The AI's lines, pasted: the same check as a write step (the lines are in the file, saved), so the steps after it
 * work alike, with words that say the AI wrote them, and a Copy button (no "type it yourself").
 */
function given(s: TutorStep, fresh: boolean, search: string): NewStep {
  const base = write({
    title: s.title,
    file: s.file,
    fresh,
    code: s.code!,
    explain: s.explain!,
    ...(s.notes ? { notes: s.notes } : {}),
    why: s.why,
    expect: s.expect,
    want: linesWanted(s.code!),
    bubble: "",
    minutes: 2,
    search,
  });
  const where = fresh ? `In VS Code's file list on the left, move the pointer over your folder's name and click the **New File** icon (a page with a +). Type \`${s.file}\` and press Return: the empty file opens.` : `In VS Code, click **${s.file}** in the file list and click at the end of its last line. Press Return twice.`;
  return {
    ...base,
    instructions: `${where} The AI wrote these lines for you: they do the work around the ML. ${s.explain!.replace(/[.\s]+$/, "")}. Copy the lines, paste them into the file and press ⌘S.`,
    bubble: fresh ? fit(`Make ${s.file} here with New File. Paste the AI's lines and press ⌘S`) : fit(`In ${s.file}, at the end: paste the AI's lines. Then press ⌘S`),
    owner: "ai",
  };
}

// ---------- the review question: kept only when plain code finds nothing wrong (the step stays either way) ----------

/**
 * A step's review question, or null when it has none or it is not fit to ask: on a given step (the AI's lines, not
 * theirs), not a question, 3 or 4 answers, all different, the right one in range and not already in the question.
 * The answers are turned round by a number from the question, so the right one isn't always in the same place (AI
 * models put it first most of the time).
 */
/**
 * A run step's guess, as the guide asks it (predict.ts Prediction): before the run, with what is about to happen above
 * it. Null when it isn't a run, or the guess isn't sound: 2 to 4 short choices, a question that doesn't give the answer
 * away, and an explanation. The choices keep their order (numbers go from small to big).
 */
export function guessFrom(s: TutorStep): Prediction | null {
  const g = s.guess;
  if (s.type !== "run" || !g) return null;
  const question = g.question.trim();
  const options = g.choices.map((c) => c.trim());
  const explain = g.explain.trim();
  if (question.length < 10 || !question.endsWith("?") || !explain) return null;
  if (options.length < 2 || options.length > 4 || options.some((o) => !o)) return null;
  if (new Set(options.map((o) => o.toLowerCase())).size !== options.length) return null;
  if (g.answer < 0 || g.answer >= options.length) return null;
  const right = options[g.answer]!.toLowerCase();
  if (right.length >= 4 && question.toLowerCase().includes(right)) return null;
  return { about: s.why.trim(), question, options, answer: { kind: "fixed", index: g.answer }, explain };
}

export function recallFrom(s: TutorStep): Recall | null {
  if (s.type === "given" || !s.recall) return null;
  const question = s.recall.trim();
  const explain = s.recallExplain?.trim() ?? "";
  const options = (s.recallChoices ?? []).map((o) => o.trim());
  const answer = s.recallAnswer;
  if (question.length < 10 || question.length > 200 || !question.endsWith("?")) return null;
  if (!explain || explain.length > 300) return null;
  if (options.length < 3 || options.length > 4 || options.some((o) => !o || o.length > 120)) return null;
  if (new Set(options.map((o) => o.toLowerCase())).size !== options.length) return null;
  if (answer === undefined || answer < 0 || answer >= options.length) return null;
  const right = options[answer]!.toLowerCase();
  if (right.length >= 4 && question.toLowerCase().includes(right)) return null; // the question gives it away
  let turn = 0;
  for (const ch of question) turn = (turn * 31 + ch.charCodeAt(0)) % 1009;
  turn %= options.length;
  return {
    question,
    options: options.map((_, i) => options[(i + turn) % options.length]!),
    answer: (answer - turn + options.length) % options.length,
    explain,
  };
}

// ---------- settling: plain-code fixes, repairs, then what's still wrong is left out ----------

/** At most REPAIR_MAX steps per repair: with 60, Gemini refused the schema ("too many states for serving"). */
const REPAIR_MAX = 10;
const RepairSchema = z.object({ fixes: z.array(z.object({ id: z.number().int(), step: TutorStepSchema })).max(REPAIR_MAX) });

export type TutorPlanResult = { milestones: NewMilestone[]; dropped: string[]; gutted: boolean };

/**
 * Empty lines at the start or end of a step's code only confuse ("lines 2–4", a gap to type): left out, and the same
 * lines from the ___ version, so the two still line up.
 */
export function tidy(s: TutorStep): TutorStep {
  if (s.type !== "write" || !s.code) return s;
  const lines = s.code.split("\n");
  let [a, b] = [0, lines.length];
  while (a < b && !lines[a]!.trim()) a++;
  while (b > a && !lines[b - 1]!.trim()) b--;
  const holes = s.blanks?.split("\n");
  // Notes line up with the code, or they're left out (a note under the wrong line teaches the wrong thing).
  const notes = s.notes?.length === lines.length ? s.notes.slice(a, b).map((n) => n.trim().slice(0, 140)) : undefined;
  const { notes: _drop, ...rest } = s;
  return {
    ...rest,
    code: lines.slice(a, b).join("\n"),
    ...(holes && holes.length === lines.length ? { blanks: holes.slice(a, b).join("\n") } : {}),
    ...(notes?.some((n) => n) ? { notes } : {}),
  };
}

// ---------- saving a step without the AI ----------

/** A line that can't start a new step: it goes on from the line before (else, a closing bracket, a decorated def…). */
const GOES_ON = /^(?:else\b|elif\b|except\b|finally\b|[)\]}])/;

/** How far a line opens brackets (strings and the comment left out). */
function depthOf(line: string): number {
  const t = withoutComment(line).replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, "");
  return (t.match(/[([{]/g)?.length ?? 0) - (t.match(/[)\]}]/g)?.length ?? 0);
}

/** Where code can be cut into two steps: before a line at the left edge that starts a new statement. */
export function cutPoints(code: string): number[] {
  const lines = code.split("\n");
  const out: number[] = [];
  let depth = 0;
  let prev = "";
  lines.forEach((l, i) => {
    const t = withoutComment(l).trimEnd();
    if (i > 0 && depth === 0 && t && !/^\s/.test(l) && !GOES_ON.test(t) && !/[:\\,]$/.test(prev) && !prev.startsWith("@")) out.push(i);
    depth += depthOf(l);
    if (t) prev = t;
  });
  return out;
}

/** A write step too long to type and check in one go, cut into parts at statement edges (null: no cut fits). */
export function splitStep(s: TutorStep): TutorStep[] | null {
  const lines = s.code!.split("\n");
  const holes = s.blanks?.split("\n");
  const cuts = [...cutPoints(s.code!), lines.length];
  const fits = (a: number, b: number) => b - a <= MAX_CODE_LINES && linesWanted(lines.slice(a, b).join("\n"), holes?.slice(a, b).join("\n")).length <= MAX_WANT;
  const parts: [number, number][] = [];
  let a = 0;
  while (a < lines.length) {
    const b = cuts.filter((c) => c > a && fits(a, c)).at(-1);
    if (b === undefined) return null;
    parts.push([a, b]);
    a = b;
  }
  if (parts.length < 2) return null;
  return parts.map(([a, b], n) => {
    const blanks = holes?.slice(a, b).join("\n");
    const last = n === parts.length - 1;
    const { recall, recallChoices, recallAnswer, recallExplain, ...rest } = s;
    return {
      ...rest,
      title: n === 0 ? s.title : `${s.title} (part ${n + 1})`.slice(0, 120),
      code: lines.slice(a, b).join("\n"),
      ...(blanks?.includes(BLANK) ? { blanks, think: s.think } : { blanks: undefined, think: undefined }),
      ...(s.notes?.length === lines.length ? { notes: s.notes.slice(a, b) } : { notes: undefined }),
      ...(last ? { recall, recallChoices, recallAnswer, recallExplain } : { expect: `These lines are in ${s.file}, saved: its tab shows no white dot.` }),
    };
  });
}

/**
 * What plain code can fix in a step, so it is not lost: AI-pasted code that holds the ML becomes the learner's to type
 * (better for learning, too); ___ parts that don't fit are taken out, and the full lines stay; too many lines are cut
 * into parts. What is still wrong goes to the AI's repair.
 */
export function salvage(s: TutorStep, files: Files): TutorStep[] {
  if ((s.type !== "write" && s.type !== "given") || !s.code?.trim()) return [s];
  let t = s;
  if (t.type === "given" && coreIn(t.code!)) t = { ...t, type: "write" };
  if (t.blanks || t.think) {
    const plain: TutorStep = { ...t, blanks: undefined, think: undefined };
    if (t.type === "given" || (stepProblem(t, files) && !stepProblem(plain, files))) t = plain;
  }
  if (t.type === "write" && (t.code!.split("\n").length > MAX_CODE_LINES || linesWanted(t.code!, t.blanks).length > MAX_WANT)) return splitStep(t) ?? [t];
  return [t];
}

function salvageAll(ms: TutorMilestone[], start: Files): TutorMilestone[] {
  const files: Files = new Map(start);
  return ms.map((m) => ({
    ...m,
    steps: m.steps.flatMap((s) => {
      const out = salvage(s, files);
      for (const x of out) if (!stepProblem(x, files) || ((x.type === "write" || x.type === "given") && x.code?.trim())) apply(x, files);
      return out;
    }),
  }));
}

// ---------- settling ----------

/** AI repairs before what's still wrong is left out. */
const REPAIR_ROUNDS = 2;

/**
 * Checks the AI's plan in plain code and keeps as much of it as can be kept: plain-code fixes first, then up to
 * REPAIR_ROUNDS repairs by the AI of the steps that are wrong themselves (not those only wrong because an earlier one
 * is). Still wrong, it's left out, with the steps that needed it. `gutted`: it lost the ML the learner is there for (a
 * model, a loss, a fit, a score), or more than 1 step in 8: better to write the plan again than to teach half of it.
 */
export async function settleTutorPlan(ai: AiClient, ms: TutorMilestone[], system: string, start: Files = new Map(), mode: Mode = "hand", codingAi: CodingAiId = "claude"): Promise<TutorPlanResult> {
  const s = await settleSteps(ai, ms, system, start);
  return { milestones: toTutorMilestones(s.kept, start, mode, codingAi), dropped: s.lost.map((x) => x.title), gutted: s.gutted || !hasRealData(s.kept, start) };
}

/** A settled piece of a plan: what is kept (still the AI's shape), what was left out, and whether it lost too much. */
export type Settled = { kept: TutorMilestone[]; lost: TutorStep[]; total: number; gutted: boolean };

/** settleTutorPlan without the last part: the kept milestones stay in the AI's shape, so more can be settled after them. */
export async function settleSteps(ai: AiClient, ms: TutorMilestone[], system: string, start: Files = new Map()): Promise<Settled> {
  ms = salvageAll(ms.map((m) => ({ ...m, steps: m.steps.map(tidy) })), start);
  for (let round = 0; round < REPAIR_ROUNDS; round++) {
    const steps = ms.flatMap((m) => m.steps);
    const bad = planProblems(ms, start, true)
      .map((p, id) => ({ id, p }))
      .filter((b): b is { id: number; p: string } => b.p !== null)
      .slice(0, REPAIR_MAX);
    if (!bad.length) break;
    try {
      const out = await ai.json({
        label: "plan-repair",
        system,
        prompt: `These steps of the plan have problems. Give each one again, fixed, and change nothing else about it. Keep what it teaches: never fix a step by taking out its model, training or score.\n\n${bad
          .map((b) => `id ${b.id}: ${JSON.stringify(steps[b.id])}\n  problem: ${b.p}`)
          .join("\n\n")}\n\nAnswer with {"fixes": [{"id": …, "step": {…the whole step…}}]}.`,
        schema: RepairSchema,
        firstPieceMs: 60_000, // whole steps again, code and all: slow to start, like the plan
      });
      for (const f of out.fixes) if (bad.some((b) => b.id === f.id) && steps[f.id]) Object.assign(steps[f.id]!, tidy(f.step));
    } catch {
      break; // the AI can't help now: what's still wrong is left out below
    }
    ms = salvageAll(ms, start);
  }
  // Leave out what's still wrong; that can take away a file a later step needs, so look again until nothing changes.
  const total = ms.reduce((n, m) => n + m.steps.length, 0);
  const lost: TutorStep[] = [];
  let kept = ms;
  for (;;) {
    const ps = planProblems(kept, start);
    if (ps.every((p) => p === null)) break;
    let i = 0;
    kept = kept
      .map((m) => ({ ...m, steps: m.steps.filter((s) => (ps[i++] === null ? true : (lost.push(s), false))) }))
      .filter((m) => m.steps.length > 0);
  }
  const lostCore = lost.some((s) => (s.type === "write" || s.type === "given") && s.code && coreIn(s.code));
  const gutted = kept.length === 0 || lostCore || lost.length > Math.max(1, Math.floor(total / 8));
  return { kept, lost, total, gutted };
}

/** What every file holds after these milestones (for the milestone written next). */
export function filesAfter(ms: TutorMilestone[], start: Files = new Map()): Files {
  const files: Files = new Map(start);
  for (const s of ms.flatMap((m) => m.steps)) if (!stepProblem(s, files)) apply(s, files);
  return files;
}

// ---------- the course ----------

/**
 * What each milestone of a course is for. A whole plan is a course in this order (some kinds are optional): real
 * data first, a baseline to beat, a first model, where it goes wrong, better inputs, a neural network, overfitting and
 * tuning, and last the same ideas on new data with less help.
 */
export const MILESTONE_KINDS = ["data", "baseline", "model", "errors", "features", "network", "tuning", "transfer"] as const;
export type MilestoneKind = (typeof MILESTONE_KINDS)[number];

export const OutlineSchema = z.object({
  milestones: z
    .array(
      z.object({
        kind: z.enum(MILESTONE_KINDS),
        title: z.string().min(1).max(120),
        goal: z.string().max(500),
        /** The idea it teaches, in plain words. */
        teaches: z.string().max(400),
        /** What each step does, in a few words (the milestone's writer gets these). */
        steps: z.array(z.string().max(200)).min(1).max(12),
      }),
    )
    .min(1)
    .max(10),
});
export type Outline = z.infer<typeof OutlineSchema>;
export type OutlineMilestone = Outline["milestones"][number];

/** The least a whole course has, so there is enough to learn: about 4 to 8 hours of work. */
export const COURSE = { minMilestones: 6, minSteps: 35, minChanges: 2, stepsPer: [4, 9] as const };
/** Kinds every course has: the network only in an "ml" project (a "data" project may use a second classic model). */
const MUST_HAVE: MilestoneKind[] = ["data", "baseline", "model", "errors", "transfer"];

/** What the outline is missing, as problems to give back to the AI (empty: it's a full course). */
export function outlineProblems(o: Outline, stack: string): string[] {
  const out: string[] = [];
  const kinds = o.milestones.map((m) => m.kind);
  if (o.milestones.length < COURSE.minMilestones) out.push(`${o.milestones.length} milestones: a course has at least ${COURSE.minMilestones}`);
  for (const k of [...MUST_HAVE, ...(stack === "ml" ? (["network"] as const) : [])]) if (!kinds.includes(k)) out.push(`no "${k}" milestone`);
  if (kinds[0] !== "data") out.push(`the first milestone is "data"`);
  if (kinds.at(-1) !== "transfer") out.push(`the last milestone is "transfer"`);
  const steps = o.milestones.reduce((n, m) => n + m.steps.length, 0);
  if (steps < COURSE.minSteps) out.push(`${steps} steps in all: a course has at least ${COURSE.minSteps}`);
  for (const m of o.milestones)
    if (m.steps.length < COURSE.stepsPer[0] || m.steps.length > COURSE.stepsPer[1]) out.push(`"${m.title}" has ${m.steps.length} steps: ${COURSE.stepsPer[0]} to ${COURSE.stepsPer[1]}`);
  return out;
}

/**
 * The transfer part is the same ideas on new data with less help (prompts/tutorPlan.ts): its write steps keep no line
 * notes, even when the AI wrote some. Plain code, so the promise holds whatever the AI did.
 */
export function lessHelp(ms: TutorMilestone[]): TutorMilestone[] {
  return ms.map((m) => ({ ...m, steps: m.steps.map((s) => (s.type === "write" && s.notes ? (({ notes: _, ...rest }) => rest)(s) : s)) }));
}

/** What the finished course (its kept steps) is short of. Empty: enough to learn. */
export function courseProblems(ms: TutorMilestone[], start: Files = new Map()): string[] {
  const out: string[] = [];
  const steps = ms.flatMap((m) => m.steps);
  if (ms.length < COURSE.minMilestones) out.push(`${ms.length} milestones`);
  if (steps.length < COURSE.minSteps) out.push(`${steps.length} steps`);
  if (steps.filter((s) => s.type === "change").length < COURSE.minChanges) out.push("fewer than 2 experiments");
  const typed = steps.filter((s) => s.type === "write").map((s) => s.code ?? "").join("\n");
  // (A model that writes text is scored by its loss: CrossEntropyLoss, typed by the learner, counts.)
  if (!/\b(?:accuracy_score|mean_squared_error|mean_absolute_error|f1_score|r2_score|silhouette_score|CrossEntropyLoss|\.score\s*\()/.test(typed)) out.push("no score the learner types");
  if (!hasRealData(ms, start)) out.push("no real data");
  return out;
}

/** Does the plan (with the files already there) load real data, not data its code makes up? */
export function hasRealData(ms: TutorMilestone[], start: Files = new Map()): boolean {
  const code = [...start.values(), ...ms.flatMap((m) => m.steps).map((s) => s.code ?? "")];
  return code.some(loadsRealData);
}

/** What a plan's earlier steps had the learner write, as far as their steps say (for a re-plan of the rest). */
export function filesSoFar(plan: Plan, upTo: number): Files {
  const files: Files = new Map();
  for (const m of plan.milestones.slice(0, upTo + 1))
    for (const s of m.steps) {
      const file = /^\{project\}\/([a-z][a-z0-9_]*\.py)$/.exec(firstFilePath(s.check) ?? "")?.[1];
      if (!file || !s.copyText || !/ has the lines, saved\.$/.test(s.doneWhen)) continue; // write steps only (a change's old line isn't kept)
      const code = s.solution ?? s.copyText;
      files.set(file, [files.get(file), code].filter(Boolean).join("\n"));
    }
  return files;
}

function firstFilePath(c: Plan["milestones"][number]["steps"][number]["check"]): string | null {
  if (c.kind === "file") return c.path;
  if (c.kind === "all" || c.kind === "any") return c.checks.map(firstFilePath).find((p) => p) ?? null;
  return null;
}
