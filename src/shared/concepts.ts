// Hard ideas that get an interactive picture (renderer/src/explore): plain code finds them in a step's words and
// code, the same way shared/terms.ts finds hard words. One picture per idea; a step gets at most one.

export type ConceptId = "confusion" | "overfit" | "learning-rate";

export const CONCEPTS: { id: ConceptId; label: string; re: RegExp }[] = [
  { id: "confusion", label: "a confusion matrix", re: /\bconfusion[ _]matri(?:x|ces)\b/i },
  { id: "overfit", label: "overfitting and underfitting", re: /\b(?:overfit\w*|underfit\w*|max_depth|tree depth|too (?:simple|complex))\b/i },
  { id: "learning-rate", label: "the learning rate", re: /\b(?:learning rate|lr\s*=|gradient descent)\b/i },
];

/** The idea a step is about, from its words and code (the first that matches, in CONCEPTS order), or null. */
export function conceptIn(...texts: (string | undefined)[]): (typeof CONCEPTS)[number] | null {
  const text = texts.filter(Boolean).join("\n");
  return CONCEPTS.find((c) => c.re.test(text)) ?? null;
}
