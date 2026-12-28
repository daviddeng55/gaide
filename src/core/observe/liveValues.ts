// Deeper live cards (docs/log/PLAN.md "You lead, Claude types", step 4): the real values Claude wrote (lr=, epochs, batch_size,
// test_size, layer sizes, dropout), what each does, and what a much bigger or smaller one does. A fixed table, no AI.
// Only a number written in the code counts (not a name like LR), and only on the card of its own part: lr on the
// optimizer's card, epochs on the training loop's, so the note is about what the card shows.

export type LiveValue = { name: string; value: string; text: string };

type Row = {
  /** The part whose card it goes on (liveParts.ts ids). */
  part: string;
  re: RegExp;
  name: string;
  what: string;
  bigger: string;
  smaller: string;
  /** "10×" fits a rate or a count; a share (0.2) can't be 10× bigger, so it says "Much". */
  much?: boolean;
  /** For a layer: the first sentence, from its numbers (a layer isn't "set", it is made). */
  lead?: (m: RegExpMatchArray) => string;
};

const NUM = String.raw`(\d+(?:\.\d+)?(?:[eE][-+]?\d+)?|\.\d+)`;

const ROWS: Row[] = [
  {
    part: "optimizer",
    re: new RegExp(String.raw`\b(?:lr|learning_rate)\s*=\s*${NUM}`),
    name: "lr",
    what: "the learning rate: how big a step the optimizer takes each time it changes the weights.",
    bigger: "the steps are too big, and the loss can jump around or blow up.",
    smaller: "the steps are tiny, and it learns very slowly.",
  },
  {
    part: "train",
    // range(N) and range(1, N + 1) are N epochs; range(1, N) is N - 1, so it says nothing (exact or nothing).
    re: new RegExp(String.raw`^\s*(?:epochs|num_epochs|n_epochs)\s*=\s*(\d+)\s*$|^\s*for\s+epoch\s+in\s+range\(\s*(\d+)\s*\)|^\s*for\s+epoch\s+in\s+range\(\s*1\s*,\s*(\d+)\s*\+\s*1\s*\)`),
    name: "epochs",
    what: "how many times training goes over all the training data.",
    bigger: "it trains longer, and after a point it learns the training data by heart (overfitting).",
    smaller: "too few passes: the model hasn't learned enough yet (underfitting).",
  },
  {
    part: "loader",
    re: /\bbatch_size\s*=\s*(\d+)\b/,
    name: "batch_size",
    what: "how many examples go in at once before each step.",
    bigger: "fewer, smoother steps, and it needs more memory.",
    smaller: "many small, noisy steps, and each pass takes longer.",
  },
  {
    part: "split",
    re: /\btest_size\s*=\s*(0?\.\d+)\b/,
    name: "test_size",
    what: "the share of the rows kept back for the test (0.2 is 20%).",
    bigger: "less data to learn from.",
    smaller: "so few test rows that the test score is less sure.",
    much: true,
  },
  {
    part: "model",
    re: /\bnn\.Dropout\(\s*(?:p\s*=\s*)?(0?\.\d+)\s*\)/,
    name: "dropout",
    what: "the share of the neurons turned off at random in each training step (0.2 is 20%), so the model can't rely on any one of them.",
    bigger: "so much is turned off that it learns badly.",
    smaller: "almost none: the model can overfit more easily.",
    much: true,
  },
  {
    part: "model",
    re: /\bnn\.Linear\(\s*(\d+)\s*,\s*(\d+)\s*\)/,
    name: "nn.Linear",
    what: "",
    bigger: "it can learn more, but it is slower and overfits more easily.",
    smaller: "it may be too small to learn the pattern.",
    lead: (m) => `Claude made a layer, nn.Linear(${m[1]}, ${m[2]}): ${m[1]} numbers go in and ${m[2]} come out.`,
  },
];

/** The code with the words in strings and a trailing comment taken out. */
const bare = (code: string) => code.replace(/(["'])(?:\\.|(?!\1).)*\1/g, '""').replace(/#.*$/, "");

/** The first value on these lines for a card of `part`, with its words; null when none is written as a number. */
export function valueFor(part: string, lines: string[]): LiveValue | null {
  for (const row of ROWS.filter((r) => r.part === part)) {
    for (const line of lines) {
      const m = bare(line).match(row.re);
      if (!m) continue;
      const value = row.lead ? `(${m[1]}, ${m[2]})` : m.slice(1).find((x) => x !== undefined)!;
      const size = row.much ? "Much" : "10×";
      const [up, down] = row.lead ? ["10× more out", "10× fewer"] : [`${size} bigger`, `${size} smaller`];
      const lead = row.lead?.(m) ?? `Claude set ${row.name} = ${value}: ${row.what}`;
      return { name: row.name, value, text: `${lead} ${up}: ${row.bigger} ${down}: ${row.smaller}` };
    }
  }
  return null;
}

/** A setting in a piece of code, with its line and the table's words (for Decide: shared/decide.ts). */
export type Setting = { name: string; value: string; line: string; what: string; bigger: string; smaller: string };

/** The settings written as numbers in this code, each once (not layer sizes: those are the model's shape). */
export function settingsIn(code: string): Setting[] {
  const out: Setting[] = [];
  for (const row of ROWS.filter((r) => !r.lead)) {
    if (out.some((s) => s.name === row.name)) continue;
    for (const line of code.split("\n")) {
      const m = bare(line).match(row.re);
      if (!m) continue;
      out.push({ name: row.name, value: m.slice(1).find((x) => x !== undefined)!, line, what: row.what, bigger: row.bigger, smaller: row.smaller });
      break;
    }
  }
  return out;
}

/** The table's words for a setting, by its name ("lr"), or null for a name the table doesn't have. */
export function settingWords(name: string): { what: string; bigger: string; smaller: string } | null {
  const row = ROWS.find((r) => r.name === name && !r.lead);
  return row ? { what: row.what, bigger: row.bigger, smaller: row.smaller } : null;
}
