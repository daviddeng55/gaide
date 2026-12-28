// Hard words on the card, found in plain code (no AI): each one gets a short meaning in plain words. The card
// underlines the word; a click shows what it means (CursorCard.tsx).

/** The forms of a word to find (case is ignored), and what it means. Longer forms first where they overlap. */
const LIST: { forms: string[]; means: string }[] = [
  {
    forms: ["epochs", "epoch"],
    means: "One full pass over all the training examples. 5 epochs: the model sees every example 5 times.",
  },
  {
    forms: ["loss"],
    means: "A number that says how wrong the model's guesses are. Training tries to make it smaller.",
  },
  {
    forms: ["loss function"],
    means: "The rule that turns the model's mistakes into one number, the loss.",
  },
  {
    forms: ["optimizer", "optimiser"],
    means: "The part that changes the model's numbers a little after each try, to make the loss smaller.",
  },
  {
    forms: ["learning rate"],
    means: "How big each change to the model's numbers is. Too big: it jumps around. Too small: it learns slowly.",
  },
  {
    forms: ["gradients", "gradient"],
    means: "For each of the model's numbers: which way to move it, and how much, to make the loss smaller.",
  },
  {
    forms: ["backpropagation", "backward pass"],
    means: "The step that works out the gradients: how each of the model's numbers made the loss go up or down.",
  },
  {
    forms: ["forward pass"],
    means: "Giving the model an input and getting its guess out.",
  },
  {
    forms: ["tensors", "tensor"],
    means: "PyTorch's name for a grid of numbers (a list, a table, or more). Models take tensors in and give tensors out.",
  },
  {
    forms: ["batches", "batch size", "batch"],
    means: "A small group of examples the model looks at together, before it changes its numbers.",
  },
  {
    forms: ["weights", "parameters"],
    means: "The numbers inside a model. Training changes them so the guesses get better.",
  },
  {
    forms: ["bias"],
    means: "An extra number a layer adds to its result, so it can shift its guess up or down.",
  },
  {
    forms: ["neural network", "neural net"],
    means: "A model made of layers of simple maths steps. Each layer passes numbers to the next.",
  },
  {
    forms: ["layers", "layer"],
    means: "One step in a neural network: it takes numbers in, does simple maths with its weights, and passes new numbers on.",
  },
  {
    forms: ["neurons", "neuron"],
    means: "One small unit in a layer. It adds up its inputs, each times a weight, and gives one number out.",
  },
  {
    forms: ["activation function", "activation", "relu"],
    means: "A small rule after a layer (ReLU: keep positive numbers, turn negative ones into 0). It lets the network learn curves, not only straight lines.",
  },
  {
    forms: ["softmax"],
    means: "Turns a model's raw scores into chances that add up to 100%.",
  },
  {
    forms: ["logits"],
    means: "The model's raw scores for each answer, before they are turned into chances.",
  },
  {
    forms: ["overfitting", "overfit"],
    means: "The model learns the training examples by heart, but does badly on new ones.",
  },
  {
    forms: ["underfitting", "underfit"],
    means: "The model is too simple, or has not trained enough, so it does badly even on the training examples.",
  },
  {
    forms: ["training set", "training data"],
    means: "The examples the model learns from.",
  },
  {
    forms: ["test set", "test data"],
    means: "Examples kept aside. The model never learns from them, so they show how it does on new data.",
  },
  {
    forms: ["validation set"],
    means: "Examples kept aside to check the model during training, before the final test.",
  },
  {
    forms: ["accuracy"],
    means: "How many of the model's guesses were right, as a percent.",
  },
  {
    forms: ["features"],
    means: "The facts about each example that the model looks at (for a house: size, rooms, age).",
  },
  {
    forms: ["labels", "targets"],
    means: "The right answers the model learns to guess (for a house: its price).",
  },
  {
    forms: ["classifier", "classification"],
    means: "A model that picks one group for each example (cat or dog, spam or not).",
  },
  {
    forms: ["regression"],
    means: "A model that guesses a number (a price, a temperature), not a group.",
  },
  {
    forms: ["inference"],
    means: "Using a trained model to make guesses on new data.",
  },
  { forms: ["dataset"], means: "The collection of examples you work with." },
  {
    forms: ["dataframe"],
    means: "pandas' table: rows of examples and named columns.",
  },
  {
    forms: ["arrays", "array"],
    means: "A grid of numbers, all of one kind (NumPy's main type).",
  },
  { forms: ["matrix"], means: "A table of numbers, in rows and columns." },
  { forms: ["vector"], means: "A list of numbers." },
  {
    forms: ["shape"],
    means: "How many numbers a grid has on each side. (64, 10): 64 rows of 10.",
  },
  {
    forms: ["normalize", "normalise", "normalization"],
    means: "Changing numbers so they are on a similar scale (often 0 to 1), so the model learns more easily.",
  },
  {
    forms: ["pixels", "pixel"],
    means: "One small dot of a picture. In code, each pixel is a number (how bright it is).",
  },
  {
    forms: ["seed", "random seed"],
    means: "A starting number for random choices, so each run makes the same choices again.",
  },
  {
    forms: ["hyperparameters", "hyperparameter"],
    means: "Settings you choose before training (like the learning rate or number of epochs). The model does not learn them.",
  },
  {
    forms: ["confusion matrix"],
    means: "A table of which answers the model mixed up with which.",
  },
  {
    forms: ["library", "libraries", "package"],
    means: "Code other people wrote that you can use in your own (like PyTorch or pandas).",
  },
  {
    forms: ["import"],
    means: "A line that loads a library, so your file can use it.",
  },
  {
    forms: ["function"],
    means: "A named group of lines you can run again by its name.",
  },
  {
    forms: ["variable"],
    means: "A name that holds a value, so you can use it later.",
  },
  {
    forms: ["argument"],
    means: "A value you give a function inside its brackets.",
  },
  {
    forms: ["loop"],
    means: "Lines that run again and again, once for each item or each round.",
  },
  {
    forms: ["terminal"],
    means: "The window where you type commands to your Mac, instead of clicking.",
  },
  {
    forms: ["virtual environment", "venv"],
    means: "A private folder of Python libraries for one project, so projects don't mix.",
  },
  {
    forms: ["csv"],
    means: "A plain text file that holds a table: one row per line, values split by commas.",
  },
];

export type TermPart = { kind: "text"; text: string } | { kind: "term"; text: string; means: string };

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const MEANS = new Map<string, string>();
for (const t of LIST) for (const f of t.forms) MEANS.set(f.toLowerCase(), t.means);
// Longest first, so "loss function" wins over "loss". Letters on either side: part of another word, not a match.
// Joined by a dot: part of a file name or of code (features.py, raw_cars.csv, loss.item), not a match either.
const FIND = new RegExp(
  `(?<![\\w-]|\\w\\.)(${[...MEANS.keys()]
    .sort((a, b) => b.length - a.length)
    .map(esc)
    .join("|")})(?![\\w-]|\\.\\w)`,
  "gi",
);

/** What a word on the card means, or undefined (not in the list). */
export function meaningOf(word: string): string | undefined {
  return MEANS.get(word.toLowerCase());
}

/**
 * Words split into plain text and hard words. `seen`: the meanings already marked on this card (shared between its
 * blocks), so each word is underlined once, where it first shows, not every time.
 */
export function termParts(text: string, seen: Set<string> = new Set()): TermPart[] {
  const out: TermPart[] = [];
  let at = 0;
  for (const m of text.matchAll(FIND)) {
    const means = MEANS.get(m[1].toLowerCase())!;
    if (seen.has(means)) continue;
    seen.add(means);
    if (m.index > at) out.push({ kind: "text", text: text.slice(at, m.index) });
    out.push({ kind: "term", text: m[1], means });
    at = m.index + m[1].length;
  }
  if (at < text.length) out.push({ kind: "text", text: text.slice(at) });
  return out;
}
