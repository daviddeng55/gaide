// What Claude's line does, in one short sentence about that very line: its file names, its variable names, its numbers.
// Plain code, no AI: a fixed table of the calls an ML project uses, read from the line. A line the table doesn't know
// gets null, and the card falls back to the part's general sentence (liveSentence).

/** The line without a trailing comment. */
const code = (line: string) => line.replace(/\s+#.*$/, "").trim();

/** The name a line gives its result: `df = pd.read_csv(...)` → df; `X_train, X_test, ... = ` → null (several). */
function target(line: string): string | null {
  const m = /^\s*([A-Za-z_]\w*)\s*=[^=]/.exec(line);
  return m ? m[1]! : null;
}

/** The first string in the line (a file name, often): `"clean_messages.csv"`. */
function firstString(line: string): string | null {
  const m = /["']([^"']+)["']/.exec(line);
  return m ? m[1]! : null;
}

/** The arguments of the first call to `name(` on the line, split at top-level commas. */
function args(line: string, name: RegExp): string[] | null {
  const m = new RegExp(`${name.source}\\(`).exec(line);
  if (!m) return null;
  let depth = 0;
  let cur = "";
  const out: string[] = [];
  let closed = false;
  for (const ch of line.slice(m.index + m[0].length)) {
    if (ch === "(" || ch === "[" || ch === "{") depth++;
    if (ch === ")" || ch === "]" || ch === "}") {
      if (depth === 0) {
        closed = true;
        break;
      }
      depth--;
    }
    if (ch === "," && depth === 0) {
      out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  // Not closed: part of the call is missing, so a setting that isn't there may still be in it. Say nothing.
  return closed ? out : null;
}

const kw = (a: string[], key: string) => a.find((x) => x.startsWith(`${key}=`))?.slice(key.length + 1).trim() ?? null;
const pos = (a: string[]) => a.filter((x) => !/^\w+=/.test(x));
const pct = (v: string) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 && n < 1 ? Math.round(n * 100) : null;
};

/** What each kind of model does, in a sentence a beginner can picture. */
const MODELS: [RegExp, string][] = [
  [/DecisionTree(Classifier|Regressor)/, "a decision tree. It learns a chain of yes-or-no questions about the inputs, like \"is this word in the text?\""],
  [/RandomForest\w*/, "a random forest: many decision trees, each trained on a random part of the data. They vote."],
  [/GradientBoosting\w*|XGB\w*|LGBM\w*/, "gradient boosting: small trees built one after another, each one fixing the last one's mistakes."],
  [/LogisticRegression/, "logistic regression. It gives each input a weight, adds them up, and turns the sum into a chance from 0 to 1."],
  [/LinearRegression/, "a straight line: one weight per input, plus a starting value."],
  [/Ridge|Lasso/, "a straight line that is kept from leaning too hard on any one input."],
  [/MultinomialNB|BernoulliNB|ComplementNB/, "Naive Bayes. It counts how often each word shows up in each class, then compares the counts for a new text."],
  [/GaussianNB/, "Naive Bayes. It learns the usual range of each input in each class, then compares."],
  [/KNeighbors\w*/, "k nearest neighbours. It finds the most alike training examples and copies their answer."],
  [/SVC|SVR|LinearSVC/, "a support vector machine. It draws the widest border it can between the classes."],
  [/KMeans/, "k-means. It puts the rows into groups of alike rows, with no answers to learn from."],
];

/** One sentence about this line, or null when the table doesn't know it. `part` is the live part's id. */
export function explainLine(part: string, line: string): string | null {
  const c = code(line);
  const name = target(c);
  switch (part) {
    case "load": {
      const file = firstString(c);
      if (/read_csv|read_table|read_excel|read_json|read_parquet/.test(c))
        return `Reads ${file ? `${file.split("/").pop()}` : "the data file"} into a table${name ? ` called ${name}` : ""}: one row per example.`;
      if (/load_dataset\(/.test(c)) return `Downloads ${file ? `the ${file} dataset` : "a dataset"} from Hugging Face${name ? ` into ${name}` : ""}.`;
      return null;
    }
    case "split": {
      const a = args(c, /train_test_split/);
      if (a) {
        const t = pct(kw(a, "test_size") ?? "") ?? (kw(a, "train_size") ? 100 - (pct(kw(a, "train_size")!) ?? 75) : 25);
        const strat = kw(a, "stratify") ? " stratify keeps the same share of each answer in both piles." : "";
        return `Cuts the rows in two: ${100 - t}% to learn from, ${t}% kept back to test it on rows it didn't learn from.${strat}`;
      }
      if (/random_split/.test(c)) return "Cuts the data in two piles at random: one to learn from, one kept back for the test.";
      if (/KFold|cross_val/.test(c)) return "Tests the model several times, each time on a different slice of the data, so one lucky split can't fool you.";
      return null;
    }
    case "train": {
      const a = args(c, /\.fit/);
      if (a) {
        const [x, y] = pos(a);
        // Learning from the rows kept for the test: say so plainly (the review card explains the fix).
        if (x && y && /test/i.test(x)) return `The model learns from ${x}: the rows that were kept back for the test. Then the test can't be fair.`;
        if (x && y) return `This is where the model learns: from the inputs in ${x}, with the right answers in ${y}.`;
        if (x) return `The model learns from ${x}. There are no answers to copy: it finds the patterns by itself.`;
      }
      if (/\.zero_grad\(/.test(c)) return "Wipes out the last step's weight changes, so each step starts clean.";
      if (/\.backward\(/.test(c)) return "Works out, for every weight, which way to move it to make the loss smaller.";
      if (/optimizer\.step\(|\.step\(\)/.test(c)) return "Moves every weight a small step that way. This is the moment the model changes.";
      const ep = /for\s+\w+\s+in\s+range\((\d+)\)/.exec(c);
      if (ep) return `Goes over all the training data ${ep[1]} times. Each pass is one epoch.`;
      if (/\btrainer\.train\(/i.test(c)) return "Starts the training: Hugging Face's Trainer runs the whole loop for you, epoch after epoch.";
      if (/\b(model|net|self)\w*\.train\(\)/.test(c)) return "Puts the network in training mode before it learns. Some layers, like dropout, act differently while training.";
      return null;
    }
    case "test": {
      const p = args(c, /\.predict(_proba)?/);
      if (p) {
        const x = pos(p)[0] ?? "the data";
        const held = /test|val/i.test(x);
        return `The model guesses an answer for each row of ${x}${held ? ", the rows kept back for the test" : ""}.${/_proba/.test(c) ? " It gives a chance from 0 to 1, not just yes or no." : ""}`;
      }
      if (/accuracy_score/.test(c)) return "Compares the guesses with the right answers. The score is the share it got right.";
      if (/confusion_matrix/.test(c)) return "Counts each kind of right and wrong answer, for example spam called ham.";
      if (/classification_report/.test(c)) return "Prints the score for each class on its own, so a rare class can't hide in the average.";
      const sc = args(c, /\.score/);
      if (sc && pos(sc)[0]) return `Scores the model on ${pos(sc)[0]} in one call: it guesses each row and compares with the right answers.`;
      if (/\b(model|net|self)\w*\.eval\(\)/.test(c)) return "Puts the network in test mode, so layers like dropout stop acting as in training.";
      if (/no_grad|inference_mode/.test(c)) return "Turns off the learning maths while testing: the model only guesses, it doesn't change.";
      return null;
    }
    case "model": {
      for (const [re, says] of MODELS) if (re.test(c)) return `The model is ${says}`;
      const lin = /nn\.Linear\((\d+),\s*(\d+)/.exec(c);
      if (lin) return `A layer: ${lin[1]} numbers in, ${lin[2]} out. Each number out is a weighted sum of the numbers in.`;
      if (/nn\.Conv2d/.test(c)) return "A layer of small filters that slide over the picture, each looking for one shape, like an edge.";
      if (/nn\.ReLU|F\.relu/.test(c)) return "ReLU keeps positive numbers and turns negative ones to 0. That bend is what lets a network learn curves.";
      if (/nn\.Dropout/.test(c)) return "Dropout switches off some numbers at random while training, so the network can't lean on any one of them.";
      if (/nn\.Embedding/.test(c)) return "Gives each word or letter its own list of numbers, which the network learns.";
      if (/\(nn\.Module\)/.test(c)) return `The network: its layers go below, and forward() says the order the data goes through them.`;
      if (/nn\.Sequential/.test(c)) return "The network's layers, in the order the data goes through them.";
      return null;
    }
    case "prep": {
      if (/[Vv]ectorizer\w*\.fit_transform|tfidf\w*\.fit_transform/i.test(c))
        return "Learns the word list from these texts, then turns each text into counts of those words. A model needs numbers, not words.";
      if (/[Ss]caler\w*\.fit_transform/.test(c)) return "Learns each column's average and spread from these rows, then rescales them to the same range.";
      if (/fillna/.test(c)) return "Fills the empty cells, so no row is lost.";
      if (/dropna/.test(c)) return "Drops the rows with empty cells.";
      if (/get_dummies|OneHotEncoder/.test(c)) return "Turns each word category into its own 0-or-1 column, because a model needs numbers.";
      return null;
    }
    case "loss": {
      if (/CrossEntropy|cross_entropy|nll_loss/.test(c)) return "The loss: how wrong the guesses are, when the answer is one class out of several. Lower is better.";
      if (/MSE|mse_loss/.test(c)) return "The loss: the average of the squared distance between each guess and the answer. Lower is better.";
      if (/BCE|binary_cross_entropy/.test(c)) return "The loss: how wrong a yes-or-no chance is. Lower is better.";
      return null;
    }
    case "optimizer": {
      const m = /optim\.(\w+)\(/.exec(c);
      const lr = /\blr\s*=\s*([^,)\s]+)/.exec(c)?.[1];
      if (m) return `${m[1]} changes the weights after each batch.${lr ? ` lr=${lr} is how big each change is: too big and training jumps around, too small and it crawls.` : ""}`;
      return null;
    }
    case "loader": {
      const bs = /batch_size\s*=\s*(\d+)/.exec(c)?.[1];
      if (/DataLoader\(/.test(c)) return `Feeds the data to the network ${bs ? `${bs} rows` : "a batch"} at a time${/shuffle\s*=\s*True/.test(c) ? ", in a new random order each pass" : ""}.`;
      return null;
    }
    default:
      return null;
  }
}
