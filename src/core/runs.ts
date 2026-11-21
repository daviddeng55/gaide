// What the learner's run showed, in plain words (PRD v2, the tutor): plain code, no AI.
//  - After a good run: their own numbers from metrics.json (the score, how the loss moved), against the run before.
//  - When a run doesn't get to the end: Gaide runs the same file in a throwaway folder and reads Python's error the
//    way a person beside them would: which line, what Python means, and what to look at.
import { execFile } from "node:child_process";
import { copyFileSync, mkdtempSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";

// ---------- a good run: the learner's own numbers ----------

export type Metrics = { model?: string; accuracy?: number; losses?: number[] };

export function readMetrics(json: string | null): Metrics | null {
  try {
    const v = JSON.parse(json ?? "") as Record<string, unknown>;
    if (!v || typeof v !== "object") return null;
    const m: Metrics = {};
    if (typeof v.model === "string") m.model = v.model.slice(0, 60);
    if (typeof v.accuracy === "number" && v.accuracy >= 0 && v.accuracy <= 1) m.accuracy = v.accuracy;
    if (Array.isArray(v.losses) && v.losses.length && v.losses.every((x) => typeof x === "number" && Number.isFinite(x))) m.losses = (v.losses as number[]).slice(0, 10_000);
    return m;
  } catch {
    return null;
  }
}

const pct = (a: number) => `${(Math.round(a * 1000) / 10).toFixed(1)}%`;
const num = (x: number) => (x >= 100 ? x.toFixed(0) : x >= 10 ? x.toFixed(1) : x.toFixed(2));
/** The starter's test set: 20% of 1,797 pictures. */
const TEST_PICTURES = 360;

/** How the loss moved, in words: it fell smoothly, it jumped around, or it was still falling when training stopped. */
export function lossStory(losses: number[]): string | null {
  if (losses.length < 2) return null;
  const first = losses[0], last = losses[losses.length - 1];
  const ups = losses.slice(1).filter((x, i) => x > losses[i]).length;
  const top = Math.max(...losses);
  const rounds = losses.length;
  if (Math.abs(first - last) < first * 0.01 && ups === 0)
    return `The loss stayed at ${num(first)} for all ${rounds} rounds: the weights never changed. Python found nothing wrong, so the bug is in what the code does, not how it's written.`;
  if (top > first * 2 || ups > rounds / 10)
    return `The loss jumped around: it went up ${ups} times out of ${rounds} rounds, once as high as ${num(top)}, and ended at ${num(last)}. The steps were too big: each nudge overshot, so the weights never settled.`;
  // Stopped early: still going down at the end, and not far from where it started (a full run ends near 0.05).
  if (last > 0.3 && last > first * 0.2 && losses[rounds - 2] > last)
    return `The loss went from ${num(first)} to ${num(last)} and was still falling when training stopped. The network had more to learn: more rounds would have helped.`;
  const fifth = Math.max(1, Math.round(rounds / 5));
  const early = losses[Math.min(rounds - 1, fifth)];
  return `The loss fell from ${num(first)} to ${num(last)} in ${rounds} rounds: the network got less wrong each time. Most of it came early (down to ${num(early)} in the first ${fifth} rounds), then smaller gains.`;
}

/** What a run showed, against the run before it (null: nothing in metrics.json to talk about). */
export function explainRun(now: Metrics | null, before: Metrics | null): string | null {
  if (!now || now.accuracy === undefined) return null;
  const parts: string[] = [];
  const right = Math.round(now.accuracy * TEST_PICTURES);
  parts.push(`Test accuracy ${pct(now.accuracy)}: about ${right} of the ${TEST_PICTURES} test pictures read right.`);
  if (now.accuracy < 0.2) parts.push("That's about what random guessing gets (10%): this run learned almost nothing.");
  if (before?.accuracy !== undefined) {
    const d = now.accuracy - before.accuracy;
    const what = before.model && before.model !== now.model ? `your ${before.model}` : "the run before";
    parts.push(Math.abs(d) < 0.005 ? `About the same as ${what} (${pct(before.accuracy)}).` : `${d > 0 ? "Up" : "Down"} from ${pct(before.accuracy)} for ${what}.`);
  }
  const story = now.losses && lossStory(now.losses);
  if (story) parts.push(story);
  return parts.join(" ");
}

// ---------- a run that stopped: Python's error, read for the learner ----------

export type RunOutput = { code: number | null; output: string; timedOut?: boolean };

/** The error at the end of Python's output: the learner's line (number and text), the kind of error, its message. */
export function readTraceback(output: string, file: string): { line?: number; code?: string; kind: string; message: string } | null {
  const lines = output.replace(/\r/g, "").split("\n");
  let kind = "", message = "", at = -1;
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = /^(\w+(?:\.\w+)*(?:Error|Exception|Interrupt))(?::\s?(.*))?$/.exec(lines[i]);
    if (m) {
      kind = m[1].split(".").pop()!;
      message = (m[2] ?? "").trim();
      at = i;
      break;
    }
  }
  if (at < 0) return null;
  // The last frame in the learner's own file: where in their code it went wrong (not deep inside PyTorch).
  let line: number | undefined, code: string | undefined;
  const name = basename(file).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  for (let i = at - 1; i >= 0; i--) {
    const f = new RegExp(`^\\s*File "(?:[^"]*/)?${name}", line (\\d+)`).exec(lines[i]);
    if (f) {
      line = Number(f[1]);
      const next = lines[i + 1]?.trim();
      if (next && !/^(File |\^|~)/.test(next) && !/^[\^~ ]+$/.test(next)) code = next.slice(0, 120);
      break;
    }
  }
  return { line, code, kind, message: message.slice(0, 300) };
}

const q = (s: string) => `\`${s}\``;

/** What Python's error means, in plain words, with what to look at. */
/** `general`: for a project that isn't the digits starter (no talk of 64 pixels or 10 digits). */
export function explainError(e: NonNullable<ReturnType<typeof readTraceback>>, file: string, general = false): string {
  const where = e.line ? `Line ${e.line} of ${file}${e.code ? ` (${q(e.code)})` : ""}` : file;
  const m = e.message;
  let what: string;
  let r: RegExpExecArray | null;
  if (e.kind === "NameError" && (r = /name '(\w+)' is not defined(?:.*Did you mean: '(\w+)')?/.exec(m)))
    what = `uses ${q(r[1])}, but Python doesn't know that name.${r[2] ? ` Python thinks you meant ${q(r[2])}.` : ""} Look for a spelling slip, or the line that makes ${q(r[1])}: it must come above this one.`;
  else if (e.kind === "ModuleNotFoundError" && (r = /No module named '([\w.]+)'/.exec(m)))
    what = `imports ${q(r[1])}, which this Python doesn't have. Run the file with ${q(".venv/bin/python")}, your project's own Python, not plain ${q("python")}. If you did, check the module's spelling.`;
  else if (e.kind === "ImportError" && (r = /cannot import name '(\w+)'/.exec(m)))
    what = `imports ${q(r[1])}, but that module has no such name. Check its spelling and its capitals: Python reads ${q("load_digits")} and ${q("Load_digits")} as different names.`;
  else if (e.kind === "AttributeError" && (r = /has no attribute '(\w+)'/.exec(m)))
    what = `asks for ${q(r[1])}, which isn't there (${m.replace(/\. Did you mean.*$/, "")}). Check the spelling and the capitals: ${general ? `${q("pd.DataFrame")}, not ${q("pd.Dataframe")}` : `${q("nn.Linear")}, not ${q("nn.linear")}`}.${/Did you mean: '(\w+)'/.test(m) ? ` Python thinks you meant ${q(/Did you mean: '(\w+)'/.exec(m)![1])}.` : ""}`;
  else if (e.kind === "RuntimeError" && (r = /mat1 and mat2 shapes cannot be multiplied \((\d+)x(\d+) and (\d+)x(\d+)\)/.exec(m)))
    what = general
      ? `feeds ${r[2]} numbers into a layer that takes ${r[3]}. The shapes must fit: the first layer takes as many numbers as each example has, and each layer takes in what the one before it gives out.`
      : `feeds ${r[2]} numbers into a layer that takes ${r[3]}. The shapes must fit: each picture has 64 pixels, so the first layer takes 64 in, and each layer takes in what the one before it gives out.`;
  else if (e.kind === "IndexError" && /Target -?\d+ is out of bounds/.test(m))
    what = general
      ? `gives fewer scores than there are answers. The last layer must give one score for each possible answer.`
      : `gives fewer scores than there are answers. The answers are the digits 0 to 9, so the last layer must give 10 scores, one for each.`;
  else if (e.kind === "RuntimeError" && /expected scalar type (\w+) but found (\w+)|found dtype (\w+)/.test(m))
    what = `gives PyTorch the wrong kind of number. The ${general ? "inputs" : "pictures"} must be ${q("float32")} (${q("dtype=torch.float32")}); the answers stay whole numbers.`;
  else if (e.kind === "RuntimeError" && /does not require grad/.test(m))
    what = `calls ${q("backward()")} on something that isn't the loss from the model. ${q("loss")} must come from ${q("loss_fn(model(X_train), y_train)")}.`;
  else if (e.kind === "FileNotFoundError" && (r = /No such file or directory: '([^']+)'/.exec(m)))
    what = `opens ${q(r[1])}, which isn't in your project folder yet.${/metrics\.json/.test(r[1]) ? ` Run ${q("net.py")} first: it writes metrics.json.` : ""}`;
  else if (e.kind === "KeyError" && (r = /^'(\w+)'$/.exec(m)))
    what = `asks for ${q(r[1])}, which isn't in it.${r[1] === "losses" ? ` metrics.json gets the losses only from a run of ${q("net.py")} that saves them: run net.py again first.` : " Check the name's spelling."}`;
  else if (e.kind === "TypeError")
    what = `gives something a value it can't use (${m}). Look at the brackets and what goes inside them on that line.`;
  else if (e.kind === "IndentationError" || e.kind === "TabError")
    what = `has spaces at its start that Python doesn't expect (${m}). A line under ${q("for")}, ${q("if")} or ${q("with")} starts 4 spaces in; the others start at the left edge.`;
  else if (e.kind === "SyntaxError") what = `isn't Python that Python can read (${m}). Look at that line and the one above it: a bracket or a quote not closed, or a colon missing.`;
  else what = `stopped Python with ${e.kind}${m ? `: ${m}` : ""}.`;
  return `Gaide ran ${file} to see: ${where} ${what}`;
}

/** What to tell the learner about a run Gaide tried (null: nothing useful to say). */
export function diagnose(r: RunOutput, file: string, general = false): { ok: boolean; text: string } | null {
  if (r.timedOut) return { ok: false, text: `Gaide ran ${file} to see, and it ran for over a minute without ending. Look for a loop that never stops.` };
  // It works, so a failure the learner sees comes from how it was run: the usual slips, said plainly.
  if (r.code === 0)
    return {
      ok: true,
      text: `Gaide ran your ${file}, and it works, so your code is fine. Now run it yourself, in VS Code's terminal. Does the line start with ${q(">>>")} and say "invalid syntax"? You're inside Python itself: type ${q("exit()")}, press Return, then type the command again. "No module named"? Start the line with ${q(".venv/bin/python")}.`,
    };
  const e = readTraceback(r.output, file);
  return e ? { ok: false, text: explainError(e, file, general) } : null;
}

/**
 * Runs the learner's file the way they would, but in a throwaway copy of the project folder (its own files, not
 * .venv), so nothing in their project changes: the step's check still waits for their own run. With the project's
 * Python. Plain matplotlib (no window).
 */
export function tryRun(o: { projectDir: string; file: string; timeoutMs?: number }): Promise<RunOutput> {
  const python = join(o.projectDir, ".venv", "bin", "python");
  const tmp = mkdtempSync(join(tmpdir(), "gaide-try-"));
  try {
    for (const name of readdirSync(o.projectDir)) {
      if (name.startsWith(".")) continue;
      const from = join(o.projectDir, name);
      const s = statSync(from);
      if (s.isFile() && s.size < 20_000_000) copyFileSync(from, join(tmp, name));
    }
  } catch {
    /* what could be copied is enough */
  }
  return new Promise((done) => {
    execFile(
      python,
      [o.file],
      { cwd: tmp, timeout: o.timeoutMs ?? 60_000, maxBuffer: 2_000_000, env: { ...process.env, MPLBACKEND: "Agg", PYTHONDONTWRITEBYTECODE: "1" } },
      (err, stdout, stderr) => {
        rmSync(tmp, { recursive: true, force: true });
        const e = err as (NodeJS.ErrnoException & { killed?: boolean; code?: number | string }) | null;
        const code = !e ? 0 : typeof e.code === "number" ? e.code : 1;
        done({ code, output: `${stdout}\n${stderr}`, ...(e?.killed ? { timedOut: true } : {}) });
      },
    );
  });
}

/** The files a step runs, in order (`.venv/bin/python net.py && .venv/bin/python plot.py`): none for any other command. */
export function fileRun(copyText: string | undefined): string[] {
  return [...(copyText ?? "").matchAll(/(?:^|&&\s*)\.venv\/bin\/python (\w+\.py)\b/g)].map((m) => m[1]);
}

// ---------- while a run step waits: try the learner's files, and say what went wrong ----------

/** How long a run step is up before Gaide says what its own try showed: first the learner reads Python's words. */
export const DOCTOR_WAIT_MS = 15_000;
/** "It works: run it yourself" comes later still (they may just be slow to type it). */
export const DOCTOR_OK_WAIT_MS = 20_000;

/**
 * For the run step on screen: tries its files (tryRun) whenever they changed, one try at a time, and keeps what it
 * showed. A failure is said after DOCTOR_WAIT_MS, or at once when the learner changed the files while on the step (they
 * are fixing it). `changed` asks for the card again when there is something new to say.
 */
export class RunDoctor {
  private stepId = "";
  private shownAt = 0;
  private firstKey = "";
  private key = "";
  private busy = false;
  private result: { ok: boolean; text: string } | null = null;
  private timers: NodeJS.Timeout[] = [];

  private o: {
    tryRun: (file: string) => Promise<RunOutput>;
    /** Changes whenever the files a run reads change (their modification times). */
    stamp: (files: string[]) => string;
    changed: () => void;
    now?: () => number;
    /** The project isn't the digits starter: explanations in general words (explainError). */
    general?: () => boolean;
  };

  constructor(o: RunDoctor["o"]) {
    this.o = o;
  }

  private now() {
    return this.o.now?.() ?? Date.now();
  }

  /** The hint for this run step now (undefined: nothing to say yet). */
  hintFor(stepId: string, files: string[]): string | undefined {
    if (stepId !== this.stepId) {
      this.reset();
      this.stepId = stepId;
      this.shownAt = this.now();
      this.firstKey = this.o.stamp(files);
      for (const ms of [DOCTOR_WAIT_MS, DOCTOR_OK_WAIT_MS]) this.timers.push(setTimeout(() => this.o.changed(), ms + 50));
    }
    const key = this.o.stamp(files);
    if (key !== this.key && !this.busy) void this.check(stepId, files, key);
    const r = this.result;
    if (!r) return undefined;
    const waited = this.now() - this.shownAt;
    if (r.ok) return waited >= DOCTOR_OK_WAIT_MS ? r.text : undefined;
    return waited >= DOCTOR_WAIT_MS || this.key !== this.firstKey ? r.text : undefined;
  }

  /** Off the run step: nothing waits any more. */
  reset() {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
    this.stepId = "";
    this.key = "";
    this.result = null;
  }

  private async check(stepId: string, files: string[], key: string) {
    this.busy = true;
    this.key = key;
    let said: { ok: boolean; text: string } | null = null;
    try {
      for (const f of files) {
        said = diagnose(await this.o.tryRun(f), f, this.o.general?.() ?? false);
        if (!said?.ok) break;
      }
    } catch {
      said = null;
    }
    this.busy = false;
    if (stepId !== this.stepId) return;
    this.result = said?.ok && files.length > 1 ? { ok: true, text: said.text.replace(`your ${files.at(-1)}`, `your ${files.join(" and ")}`).replace("it works", "they work") } : said;
    this.o.changed();
  }
}
