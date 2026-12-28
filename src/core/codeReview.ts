// Review (docs/log/PLAN.md "You lead, Claude types", step 2): plain-code checks on the ML code Claude just wrote. No AI. Each
// rule reads the whole file (a missing seed or eval() is only known from all of it) but names only a line Claude added
// in this turn. A rule that isn't sure says nothing: the accuracy test (accuracy.test.ts) holds them to zero wrong.

export type ReviewKind =
  | "scale-before-split"
  | "fill-before-split"
  | "train-on-test"
  | "score-on-train"
  | "select-on-test"
  | "no-eval"
  | "no-seed"
  | "no-optimizer-step"
  | "no-zero-grad"
  | "target-leak";

/** `hint`: the rule taught the first time, said again as a clue for the guided question. */
export type ReviewIdea = { title: string; why: string; fix: string; hint: string };

/** What each problem is, why it matters and what to do: a fixed table, the same words every time. */
export const REVIEW_IDEAS: Record<ReviewKind, ReviewIdea> = {
  "scale-before-split": {
    title: "It scales the data before the split",
    why: "The scaler learns the mean and spread of every row, the test rows too. Then the test is not on new data.",
    fix: "Split first. Fit the scaler on the training rows only, then use it on the test rows.",
    hint: "Which rows does the scaler learn from?",
  },
  "fill-before-split": {
    title: "It fills the gaps before the split",
    why: "The fill value comes from every row, the test rows too. Then the test is not on new data.",
    fix: "Split first. Take the fill value from the training rows only.",
    hint: "Which rows does the fill value come from?",
  },
  "train-on-test": {
    title: "It trains on the test data",
    why: "The model learns from the rows it is tested on, so its test score means nothing.",
    fix: "Train on the training data only. Keep the test data for the end.",
    hint: "Which rows does the model learn from here?",
  },
  "score-on-train": {
    title: "It scores the model on the training data",
    why: "The model already saw these rows, so the score looks better than it really is.",
    fix: "Score on the test data, which the model never saw.",
    hint: "Has the model seen these rows before?",
  },
  "select-on-test": {
    title: "It chooses with the test data",
    why: "A setting is picked because its test score is best, so the test score ends up too high.",
    fix: "Choose with a validation set, or cross-validation on the training data. Use the test data once, at the end.",
    hint: "Which data picks the best setting?",
  },
  "no-eval": {
    title: "The test has no eval mode",
    why: "Without model.eval(), dropout and batch norm act as in training. Without torch.no_grad(), the test keeps gradients it doesn't need.",
    fix: "Call model.eval(), and run the test inside with torch.no_grad():.",
    hint: "What do dropout and gradients do during a test?",
  },
  "no-seed": {
    title: "There is no seed",
    why: "Each run shuffles the data and starts the model differently, so you can't repeat a result.",
    fix: "Set a seed at the top, for example torch.manual_seed(0) or random_state=0.",
    hint: "Would a second run give the same result?",
  },
  "no-optimizer-step": {
    title: "The weights never change",
    why: "loss.backward() finds how to change each weight, but without optimizer.step() no weight changes.",
    fix: "Call optimizer.step() after loss.backward().",
    hint: "What changes the weights after loss.backward()?",
  },
  "no-zero-grad": {
    title: "The gradients add up",
    why: "PyTorch adds each batch's gradients to the last ones. Without optimizer.zero_grad(), each step uses all the batches so far.",
    fix: "Call optimizer.zero_grad() before loss.backward().",
    hint: "What happens to the last batch's gradients?",
  },
  "target-leak": {
    title: "The answer is in the inputs",
    why: "The target column stays in X, so the model can read the answer instead of learning it.",
    fix: "Drop the target column from the inputs, for example df.drop(columns=[target]).",
    hint: "Is the answer column still in X?",
  },
};

export type Finding = { kind: ReviewKind; file: string; n: number; code: string };

/** The code of a line with the words in strings and a trailing comment taken out. */
function bare(line: string): string {
  return line.replace(/(["'])(?:\\.|(?!\1).)*\1/g, '""').replace(/#.*$/, "");
}

/** The code lines of a Python file (1-based `n`): not blank, comments, docstrings or imports. */
function codeLines(text: string): { n: number; raw: string; code: string; indent: number }[] {
  const out: { n: number; raw: string; code: string; indent: number }[] = [];
  let doc = false;
  text.split("\n").forEach((raw, i) => {
    const inDoc = doc || /^\s*("""|''')/.test(raw);
    if ((raw.match(/"""|'''/g)?.length ?? 0) % 2) doc = !doc;
    if (inDoc) return;
    const code = bare(raw);
    if (!code.trim() || /^\s*(import\s|from\s+\S+\s+import\s)/.test(code)) return;
    out.push({ n: i + 1, raw, code, indent: raw.match(/^\s*/)![0].length });
  });
  return out;
}

const SPLIT = /train_test_split\(|random_split\(/;
const SCALER_FIT = /(StandardScaler|MinMaxScaler|RobustScaler)\(\)\.fit(_transform)?\(|[Ss]caler\w*\.fit(_transform)?\(/;
const FILL_FROM_ALL = /\.fillna\([^)]*\.(median|mean|mode)\(/;
const SEED = /manual_seed\(|random_state\s*=|np\.random\.seed\(|random\.seed\(|set_seed\(|\bseed\s*=\s*\w|default_rng\(\s*\w|random\.Random\(\s*\w/;
const RANDOM_DATA = /train_test_split\(|random_split\(|shuffle\s*=\s*True|KFold\(/;
const RANDOM_MODEL = /nn\.(Linear|Conv[123]d|LSTM|GRU|Embedding)\(|RandomForest\w*\(|GradientBoosting\w*\(/;
const METRIC = "(?:accuracy_score|r2_score|mean_squared_error|mean_absolute_error|f1_score|roc_auc_score)";
const SCORE_TRAIN = new RegExp(`\\.(predict|score)\\(\\s*X_train\\b|${METRIC}\\(\\s*y_train\\b`);
const SCORE_HELD = new RegExp(`\\.(predict|score)\\(\\s*X_(test|val)|${METRIC}\\(\\s*y_(test|val)`);
const TEST_FN = /^\s*def\s+(evaluate|test|validate)\w*\(|^\s*for\b.*\bin\b.*\b(test|val)\w*_?loader\b/;

/** The body of a block: the lines after `at` that are indented more than it. */
function body(lines: ReturnType<typeof codeLines>, at: number) {
  const out: ReturnType<typeof codeLines> = [];
  for (let i = at + 1; i < lines.length && lines[i]!.indent > lines[at]!.indent; i++) out.push(lines[i]!);
  return out;
}

/** The problems in one Python file, each once, at the first line that shows it. */
export function reviewFile(file: string, text: string): Finding[] {
  if (!file.endsWith(".py")) return [];
  const lines = codeLines(text);
  const found = new Map<ReviewKind, number>();
  const add = (kind: ReviewKind, n: number | undefined) => n && !found.has(kind) && found.set(kind, n);
  const first = (re: RegExp) => lines.find((l) => re.test(l.code))?.n;
  const all = lines.map((l) => l.code).join("\n");

  // Scaled, or gaps filled from every row, before the split.
  const split = first(SPLIT);
  if (split) {
    for (const l of lines.filter((l) => l.n < split && !/train/i.test(l.code))) {
      if (SCALER_FIT.test(l.code)) add("scale-before-split", l.n);
      if (FILL_FROM_ALL.test(l.code)) add("fill-before-split", l.n);
    }
  }

  // Training on the test data: fit on it, or a loop over it that steps the weights.
  add("train-on-test", lines.find((l) => /\.fit\(\s*X_test\b/.test(l.code))?.n);
  lines.forEach((l, i) => {
    if (/^\s*for\b.*\bin\b.*\btest\w*/.test(l.code) && body(lines, i).some((b) => /\.backward\(|optimizer\.step\(/.test(b.code))) add("train-on-test", l.n);
  });

  // Scoring on the training data: a "test" result made from training data, or no score but on the training rows.
  lines.forEach((l, i) => {
    if (/[(,[]\s*$/.test(lines[i - 1]?.code ?? "")) return; // inside a call that goes on from the line before
    const m = l.code.match(/^\s*([\w\s,]*\btest\w*[\w\s,]*?)\s+=\s+(?!=)(.*)$/);
    const trainNames = (m?.[2].match(/\b\w*train\w*\b/g) ?? []).filter((t) => t.includes("_") && !/split|test/.test(t));
    if (m && !SPLIT.test(m[2]) && trainNames.length) add("score-on-train", l.n);
  });
  if (!SCORE_HELD.test(all)) add("score-on-train", first(SCORE_TRAIN));

  // Choosing with the test data.
  add("select-on-test", first(/cross_val_score\([^)]*\bX_test\b|^\s*if\s+\w*test\w*\s*[<>]=?\s*\w*best/));

  // PyTorch's test with no eval mode and no torch.no_grad() anywhere.
  if (/\btorch\b/.test(text) && !/\.eval\(\)|no_grad|inference_mode/.test(all)) add("no-eval", first(TEST_FN));

  // Random but no seed: at the line that shuffles (or else the first layer, which starts random).
  if (!SEED.test(all)) add("no-seed", first(RANDOM_DATA) ?? first(RANDOM_MODEL));

  // A PyTorch training loop with a missing piece.
  const backward = first(/\.backward\(/);
  if (backward && !/optimizer\.step\(|scaler\.step\(|\.step\(\s*\)/.test(all.replace(/scheduler\.step\(/g, ""))) add("no-optimizer-step", backward);
  if (backward && !/zero_grad\(/.test(all)) add("no-zero-grad", backward);

  // The target column left in the inputs: y comes from df[T], X from df, and T is never dropped.
  const target = all.match(/^\s*y\s*=.*\bdf\[([^\]]+)\]/m)?.[1];
  if (target) {
    const dropped = lines.some((l) => l.code.includes(".drop(") && l.code.includes(target));
    if (!dropped) add("target-leak", lines.find((l) => /^\s*X\s*=.*\bdf\b/.test(l.code) && !l.code.includes("["))?.n);
  }

  const raw = text.split("\n");
  return [...found].map(([kind, n]) => ({ kind, file, n, code: raw[n - 1]!.trim() }));
}

/** The problems on lines Claude added in this turn (`added`: the new line numbers of each file). */
export function reviewTurn(files: { file: string; text: string; added: Set<number> }[]): Finding[] {
  return files.flatMap((f) => reviewFile(f.file, f.text).filter((x) => f.added.has(x.n)));
}

// ---------- teach it, then fade the help ----------

/** First time a problem shows: shown and explained, no question. Then a guided question with a hint. Then: which line? */
export type ReviewLevel = "show" | "guided" | "spot";
/** What the learner did with each problem so far: times shown, and right answers to its questions. */
export type ReviewRecord = Partial<Record<ReviewKind, { seen: number; right: number }>>;

export function readReviewRecord(json: string | null): ReviewRecord {
  try {
    const r = JSON.parse(json ?? "{}") as ReviewRecord;
    return r && typeof r === "object" ? r : {};
  } catch {
    return {};
  }
}

export function reviewLevel(rec: ReviewRecord, kind: ReviewKind): ReviewLevel {
  const r = rec[kind];
  if (!r?.seen) return "show";
  return r.right ? "spot" : "guided";
}

export function afterReview(rec: ReviewRecord, kind: ReviewKind, right: boolean): ReviewRecord {
  const r = rec[kind] ?? { seen: 0, right: 0 };
  return { ...rec, [kind]: { seen: r.seen + 1, right: r.right + (right ? 1 : 0) } };
}

export type ReviewQuestion = { line: string; question: string; options: string[]; answer: number; why: string };

const KINDS = Object.keys(REVIEW_IDEAS) as ReviewKind[];

/** The answer after a question: what is wrong, why, and the fix. */
export function reviewWhy(kind: ReviewKind): string {
  const x = REVIEW_IDEAS[kind];
  return `${x.title}. ${x.why} ${x.fix}`;
}

/**
 * The question for a problem at `level` ("guided" or "spot"). `others`: other code lines Claude added in the same file
 * (for "spot"; none of them may have a problem). Null when a fair question can't be made: then the problem is shown.
 */
export function reviewQuestion(f: Finding, level: "guided" | "spot", others: { n: number; code: string }[]): ReviewQuestion | null {
  const why = reviewWhy(f.kind);
  if (level === "guided") {
    // The right problem and two others, the right one at a place that depends on the line (not always first).
    const i = KINDS.indexOf(f.kind);
    const wrong = [KINDS[(i + 3) % KINDS.length]!, KINDS[(i + 6) % KINDS.length]!];
    const at = f.n % 3;
    const kinds = [...wrong.slice(0, at), f.kind, ...wrong.slice(at)];
    return { line: f.code, question: `What is wrong with this line? Hint: ${REVIEW_IDEAS[f.kind].hint}`, options: kinds.map((k) => REVIEW_IDEAS[k].title), answer: at, why };
  }
  // Two other lines near it, each different and short enough to read on the card.
  const near = others
    .map((o) => ({ ...o, code: o.code.trim() }))
    .filter((o) => o.n !== f.n && o.code !== f.code && o.code.length >= 8 && o.code.length <= 90)
    .filter((o, i, all) => all.findIndex((x) => x.code === o.code) === i)
    .sort((a, b) => Math.abs(a.n - f.n) - Math.abs(b.n - f.n))
    .slice(0, 2)
    .sort((a, b) => a.n - b.n);
  if (near.length < 2 || f.code.length > 90) return null;
  const lines = [...near.map((o) => o.code), f.code].sort((a, b) => (a < b ? -1 : 1));
  return { line: "", question: "One of these lines Claude wrote has a problem. Which one?", options: lines, answer: lines.indexOf(f.code), why };
}
