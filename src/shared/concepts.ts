// Hard ideas that get an interactive picture (renderer/src/explore): plain code finds them in a step's words and
// code, the same way shared/terms.ts finds hard words. One picture per idea; a step gets at most one.

export type ConceptId = "confusion" | "overfit" | "learning-rate" | "conv" | "network" | "fit-line" | "split" | "kmeans" | "threshold" | "cosine" | "temperature";

export const CONCEPTS: { id: ConceptId; label: string; re: RegExp }[] = [
  { id: "confusion", label: "a confusion matrix", re: /\bconfusion[ _]matri(?:x|ces)\b/i },
  { id: "overfit", label: "overfitting and underfitting", re: /\b(?:overfit\w*|underfit\w*|max_depth|tree depth|too (?:simple|complex))\b/i },
  { id: "kmeans", label: "k-means, one step at a time", re: /\bKMeans\s*\(|\bk-means\b/i },
  { id: "temperature", label: "temperature: careful or bold", re: /\btemperature\b/i },
  { id: "cosine", label: "how alike two texts are", re: /\bcosine_similarity\b/ },
  { id: "threshold", label: "where to draw the line", re: /\bthreshold\b/i },
  { id: "conv", label: "a filter sliding over a picture", re: /\b(?:nn\.Conv2d|convolution\w*|conv(?:olutional)? layers?|network with filters)\b/i },
  { id: "network", label: "how a network bends", re: /\b(?:nn\.ReLU|ReLU|hidden (?:layers?|units?))\b/i },
  { id: "learning-rate", label: "the learning rate", re: /\b(?:learning rate|lr\s*=|gradient descent)\b/i },
  // A later step that also names the learning rate or overfitting gets that picture instead.
  { id: "fit-line", label: "fitting a line, and its error", re: /\b(?:guess the average|linear model)\b/i },
  // Last, and from the step's words only (train_test_split is in many later steps' code): the split itself.
  { id: "split", label: "keeping data back for the test", re: /\b(?:keep some \w+ for the test|split (?:\w+ )?into train(?:ing)? and test)\b/i },
];

/** The Ideas page's order: the order a learner meets them (a line, then a network, and so on). */
export const LEARNING_ORDER: ConceptId[] = ["fit-line", "split", "threshold", "network", "learning-rate", "overfit", "conv", "confusion", "kmeans", "cosine", "temperature"];

/** The idea a step is about, from its words and code (the first that matches, in CONCEPTS order), or null. */
export function conceptIn(...texts: (string | undefined)[]): (typeof CONCEPTS)[number] | null {
  const text = texts.filter(Boolean).join("\n");
  return CONCEPTS.find((c) => c.re.test(text)) ?? null;
}

/**
 * The ideas with a picture for the card (step 6), found in the code Claude adds: a ReLU (how a network bends), a
 * Conv2d (a filter sliding), a split (keeping data back). `lines`: added code, strings and comments already out.
 */
const IN_CODE: { id: ConceptId; re: RegExp }[] = [
  { id: "conv", re: /\bnn\.Conv2d\(/ },
  { id: "network", re: /\bnn\.ReLU\b|\bF\.relu\(/ },
  { id: "split", re: /\btrain_test_split\(|\brandom_split\(/ },
];

export function pictureInCode(lines: string[]): (typeof CONCEPTS)[number] | null {
  for (const line of lines) {
    const hit = IN_CODE.find((c) => c.re.test(line));
    if (hit) return CONCEPTS.find((c) => c.id === hit.id)!;
  }
  return null;
}
