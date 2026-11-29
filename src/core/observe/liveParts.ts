// While Claude Code writes, the guide says which part of the ML project it is writing now ("the training loop").
// Plain code only, no AI: a fixed list of patterns, read on the lines each edit adds. One card for each different
// part in a turn, not one for each line, and each card stays long enough to read.
import { diffPriority } from "./snapshot.ts";
import { valueFor, type LiveValue } from "./liveValues.ts";
import { explainLine } from "./lineWords.ts";

export type LivePart = { id: string; what: string; helps: string; for: string };
type Pattern = LivePart & { re: RegExp; not?: RegExp };

/** Names of held-back data (`X_test`, `test_loader`, `val_ds`, `valid`), not "eval" or "value". */
const TEST_DATA = /test|(^|[^a-z])val(id\w*)?(?![a-z])/i;
/** A test line that names no data: right only when the edit also has held-back data (not XOR checked on its 4 rows). */
const TEST_MODE = /\.eval\(\)|torch\.no_grad|inference_mode/;

/** First match wins, so the order matters: `optimizer.step()` is the training loop, `optim.Adam(...)` the optimizer. */
const PATTERNS: Pattern[] = [
  {
    id: "test",
    // `.predict(X_train)` scores the data it learned from, so a test line must name held-back data (see partsIn).
    re: /\.eval\(\)|torch\.no_grad|inference_mode|accuracy_score|classification_report|confusion_matrix|\.predict\(|\.score\(/,
    what: "the test",
    helps: "check the model on data it never saw",
    for: "knowing if the model really learned",
  },
  {
    id: "train",
    re: /\.zero_grad\(|\.backward\(|optimizer\.step\(|\.train\(\)|^\s*for\s+epoch\b|\.fit\(/,
    not: /scaler|encoder|vectorizer|imputer|transformer/i,
    what: "the training loop",
    helps: "the model learn from its mistakes, again and again",
    for: "each pass over the training data",
  },
  {
    id: "split",
    re: /train_test_split|random_split|KFold|cross_val/,
    what: "the train and test split",
    helps: "keep some data away from the model",
    for: "a fair test at the end",
  },
  {
    id: "loader",
    re: /DataLoader\(|\w*Dataset\(|\(Dataset\)/,
    what: "the data loader",
    helps: "feed the data to the model in small batches",
    for: "training without loading all the data at once",
  },
  {
    id: "load",
    re: /\bpd\.read_\w+\(|load_dataset\(|datasets\.\w+\(|np\.load(txt)?\(|fetch_\w+\(|load_(iris|digits|wine|breast_cancer|diabetes)\(/,
    what: "the code that loads the data",
    helps: "bring the examples into Python",
    for: "everything after it: the model learns from these rows",
  },
  {
    id: "prep",
    re: /\.(fillna|dropna)\(|StandardScaler|MinMaxScaler|LabelEncoder|OneHotEncoder|get_dummies|transforms\.|([Ss]caler|[Ee]ncoder|[Vv]ectorizer|[Ii]mputer|tfidf)\w*\.fit_transform\(|Normalize\(/,
    what: "the data preparation",
    helps: "put the data in a clean, even form",
    for: "the model, which learns badly from messy or uneven numbers",
  },
  {
    id: "loss",
    re: /nn\.\w*Loss\(|F\.(cross_entropy|mse_loss|nll_loss|binary_cross_entropy)/,
    what: "the loss",
    helps: "measure how wrong the model is",
    for: "telling training which way to improve",
  },
  {
    id: "optimizer",
    re: /optim\.\w+\(/,
    what: "the optimizer",
    helps: "change the model's weights a little at each step",
    for: "making the loss smaller",
  },
  {
    id: "model",
    re: /\(nn\.Module\)|nn\.(Linear|Conv[123]d|Sequential|LSTM|GRU|RNN|Embedding|Dropout|ReLU|BatchNorm\w*|Flatten)\b|\b(LogisticRegression|LinearRegression|Ridge|Lasso|RandomForest\w*|DecisionTree\w*|KNeighbors\w*|SVC|SVR|GradientBoosting\w*|XGB\w*|MultinomialNB|GaussianNB|BernoulliNB|ComplementNB)\(/,
    what: "the model",
    helps: "turn the inputs into a prediction",
    for: "the part of the project that learns",
  },
  {
    id: "plot",
    re: /\bplt\.\w+\(|\bsns\.\w+\(|\.plot\(/,
    what: "a chart",
    helps: "you see the numbers as a picture",
    for: "spotting patterns and problems fast",
  },
  {
    id: "save",
    re: /torch\.save\(|joblib\.dump\(|pickle\.dump\(|save_pretrained\(|\.save_model\(/,
    what: "the code that saves the model",
    helps: "keep what the model learned",
    for: "using it later without training it again",
  },
];

const SKIP_LINE = /^\s*(#|\/\/|import\s|from\s+\S+\s+import\s)|^\s*$/;
/** `from x import (` with the names on the lines after it, up to `)`. */
const IMPORT_OPEN = /^\s*(from\s+\S+\s+)?import\s[^)]*\($/;
const TRIPLE = /"""|'''/g;

/** The code with the words inside strings and a trailing comment taken out: `print("Dataset: ...")` is not a loader. */
function bare(code: string): string {
  return code.replace(/(["'])(?:\\.|(?!\1).)*\1/g, '""').replace(/#.*$/, "");
}

/**
 * The code lines a diff adds, with their file: only code files, not imports, comments or blank lines. `n` is the
 * line's number in the new file (from the hunk headers); none in a notebook, whose diff lines are JSON lines.
 */
export function addedCode(diff: string): { file: string; code: string; n?: number }[] {
  const out: { file: string; code: string; n?: number }[] = [];
  let file = "";
  let n = 0;
  // Inside a docstring, or inside the names of a long import: skipped. Not known at a hunk's start, so taken as no.
  let doc = false;
  let names = false;
  for (const line of diff.split("\n")) {
    const head = line.match(/^\+\+\+ b\/(.+)$/);
    if (head) {
      file = diffPriority(head[1]) === 0 ? head[1] : "";
      continue;
    }
    const hunk = line.match(/^@@ -\d+(?:,\d+)? \+(\d+)/);
    if (hunk) {
      n = Number(hunk[1]);
      doc = names = false;
      continue;
    }
    if (line.startsWith("-") || line.startsWith("\\")) continue; // a removed line, or "\ No newline at end of file"
    const at = n++;
    if (!file || !line.startsWith("+") || line.startsWith("+++")) continue;
    // A notebook's diff is JSON: the code is inside quotes ("    loss.backward()\n",).
    const notebook = file.endsWith(".ipynb");
    const code = notebook ? line.slice(1).replace(/^\s*"/, "").replace(/(\\n)?",?\s*$/, "") : line.slice(1);
    const inDoc = doc || /^\s*("""|\'\'\')/.test(code);
    if ((code.match(TRIPLE)?.length ?? 0) % 2) doc = !doc;
    const inNames = names;
    if (names ? code.includes(")") : IMPORT_OPEN.test(code)) names = !names;
    if (inDoc || inNames) continue;
    if (!SKIP_LINE.test(code)) out.push(notebook || !at ? { file, code } : { file, code, n: at });
  }
  return out;
}

/**
 * The ML parts in a diff, each once, in the order they first appear, with the file and line it was seen at, and the
 * first value Claude wrote for it in that file (liveValues.ts: `lr=` on the optimizer's card), if any.
 */
/** The code with the words in strings and a trailing comment blanked out, the same length (so columns still fit). */
function masked(code: string): string {
  const out = code.replace(/(["'])(?:\\.|(?!\1).)*\1/g, (m) => m[0] + "_".repeat(m.length - 2) + m[0]);
  const hash = out.indexOf("#");
  return hash < 0 ? out : out.slice(0, hash) + " ".repeat(out.length - hash);
}

/** Where on a line the words that make it this part are: 0-based columns, `to` not included. */
export type KeyWords = { from: number; to: number; text: string };

/**
 * The words on a code line that make it this part, for the blue box in VS Code and the card: what the rule matched,
 * without brackets or spaces round it, and with the name before a dot (`.backward(` is `loss.backward`).
 */
export function keyWordsIn(re: RegExp, code: string): KeyWords | null {
  const m = new RegExp(re.source, re.flags.replace("g", "")).exec(masked(code));
  if (!m) return null;
  let [from, to] = [m.index, m.index + m[0].length];
  while (from < to && /[\s(]/.test(code[from]!)) from++;
  while (to > from && /[\s()]/.test(code[to - 1]!)) to--;
  while (from > 0 && /[\w.]/.test(code[from - 1]!)) from--;
  // A rule that stops at a dot or inside a name (`transforms.`): on to the end of the name.
  while (to < code.length && (/\w/.test(code[to]!) || (code[to - 1] === "." && /\w/.test(code[to]!)))) to++;
  while (to > from && code[to - 1] === ".") to--;
  return to > from ? { from, to, text: code.slice(from, to) } : null;
}

export function partsIn(diff: string): { part: LivePart; file: string; line?: number; value?: LiveValue; words?: KeyWords; code: string }[] {
  const out: { part: LivePart; file: string; line?: number; value?: LiveValue; words?: KeyWords; code: string }[] = [];
  const seen = new Set<string>();
  const lines = addedCode(diff).map((l) => ({ ...l, raw: l.code, code: bare(l.code) }));
  const heldBack = lines.some((l) => TEST_DATA.test(l.code));
  for (const [i, { file, code, raw, n }] of lines.entries()) {
    const p = PATTERNS.find((x) => x.re.test(code) && !x.not?.test(code));
    if (p?.id === "test" && !(TEST_DATA.test(code) || (heldBack && TEST_MODE.test(code)))) continue;
    if (!p || seen.has(p.id)) continue;
    seen.add(p.id);
    const { re: _re, not: _not, ...kind } = p;
    // scikit-learn's `.fit(...)` learns in one call: there is no loop to name.
    const part = p.id === "train" && /\.fit\(/.test(code) ? { ...kind, what: "the training" } : kind;
    const value = valueFor(p.id, lines.filter((l) => l.file === file).map((l) => l.code));
    // The words to box: only with a line number (a notebook's diff lines are JSON, not the cell's own columns).
    const words = n ? keyWordsIn(p.re, raw) : null;
    out.push({ part, file, ...(n ? { line: n } : {}), ...(value ? { value } : {}), ...(words ? { words } : {}), code: wholeCall(lines, i) });
  }
  return out;
}

/**
 * The card's sentence: about the very line (lineWords.ts) when the table knows it, with its own names and numbers.
 * Otherwise the part's general sentence, with the value's card.
 */
/**
 * The line, and while its brackets are still open the lines after it (up to 8), as one: a call Claude spread over
 * several lines (`train_test_split(\n df["message"], ..., test_size=0.2\n)`) is read whole, so its numbers are right.
 */
export function wholeCall(lines: { file: string; raw: string; n?: number }[], i: number): string {
  let text = "";
  let depth = 0;
  for (let j = i; j < lines.length && j < i + 8; j++) {
    const l = lines[j]!;
    if (j > i && (l.file !== lines[i]!.file || (l.n && lines[j - 1]!.n && l.n !== lines[j - 1]!.n! + 1))) break;
    const bareLine = masked(l.raw);
    text += (j > i ? " " : "") + l.raw.trim();
    for (const ch of bareLine) depth += ch === "(" || ch === "[" || ch === "{" ? 1 : ch === ")" || ch === "]" || ch === "}" ? -1 : 0;
    if (depth <= 0) break;
  }
  return text;
}

export function liveSentence(p: LivePart, value?: LiveValue, code?: string): string {
  const own = code ? explainLine(p.id, code) : null;
  if (own) return own;
  return `Right now Claude is writing ${p.what}. It helps ${p.helps}, and it is for ${p.for}.${value ? ` ${value.text}` : ""}`;
}

export type LiveCard = LivePart & { file: string; line?: number; text: string; words?: KeyWords };

/** How long a card stays before the next one in line takes its place. */
export const LIVE_CARD_MS = 4000;
/** A card on screen less than this (the turn ended right after it came) wasn't read: no guess about it. */
export const READ_MS = 2500;

/**
 * The live cards of one turn: a part already shown in this turn makes no new card, and a new card waits until the
 * one on screen has been up for `minMs`.
 */
export class LiveCards {
  private seen = new Set<string>();
  private queue: LiveCard[] = [];
  /** The cards that came on screen this turn, with when each came and went (null: still there). */
  private onScreen: { card: LiveCard; from: number; to: number | null }[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly show: (c: LiveCard) => void;
  private readonly minMs: number;
  private readonly readMs: number;
  private readonly now: () => number;

  constructor(show: (c: LiveCard) => void, minMs = LIVE_CARD_MS, o: { readMs?: number; now?: () => number } = {}) {
    this.show = show;
    this.minMs = minMs;
    this.readMs = o.readMs ?? READ_MS;
    this.now = o.now ?? Date.now;
  }

  /** Claude's new turn: every part may be shown again. */
  newTurn() {
    this.seen.clear();
    this.queue = [];
    this.onScreen = [];
  }

  add(found: { part: LivePart; file: string; line?: number; value?: LiveValue; words?: KeyWords; code?: string }[]) {
    for (const { part, file, line, value, words, code } of found) {
      if (this.seen.has(part.id)) continue;
      this.seen.add(part.id);
      this.queue.push({ ...part, file, ...(line ? { line } : {}), ...(words ? { words } : {}), text: liveSentence(part, value, code) });
    }
    this.pump();
  }

  /**
   * The cards that were on screen long enough to read in this turn (READ_MS; not the ones still waiting in line, or
   * one the turn's end took away at once): the end-of-turn guess may only be about one of these. They stay known
   * after `stop()`, until the next turn.
   */
  shown(): LiveCard[] {
    const now = this.now();
    return this.onScreen.filter((s) => (s.to ?? now) - s.from >= this.readMs).map((s) => s.card);
  }

  private pump() {
    if (this.timer) return;
    const next = this.queue.shift();
    if (!next) return;
    const now = this.now();
    const last = this.onScreen.at(-1);
    if (last && last.to === null) last.to = now;
    this.onScreen.push({ card: next, from: now, to: null });
    this.show(next);
    this.timer = setTimeout(() => {
      this.timer = null;
      this.pump();
    }, this.minMs);
  }

  stop() {
    const last = this.onScreen.at(-1);
    if (last && last.to === null) last.to = this.now();
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.queue = [];
  }
}
