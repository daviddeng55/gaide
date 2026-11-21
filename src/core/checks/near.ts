// "The line x isn't there yet", when the learner typed it with a slip: find their line that is almost it, and say the
// one word that differs ("Line 6: you typed `possesion`, Gaide expects `possession`."). Plain code: words compared as
// tokens, the smallest number of changes between them (an edit distance), never an AI.

const TOKEN = /[A-Za-z_]\w*|\d+(?:\.\d+)?|"[^"]*"|'[^']*'|\S/g;
/** Quotes of either kind are the same to Python (and to Gaide's line checks). */
export const tokens = (line: string) => (line.match(TOKEN) ?? []).map((t) => t.replace(/^'(.*)'$/, '"$1"'));

export type Edit = { kind: "swap"; typed: string; want: string } | { kind: "extra"; typed: string } | { kind: "missing"; want: string; after?: string };

/** The fewest changes from `a` (typed) to `b` (wanted), and the first of them. */
export function diff(a: string[], b: string[]): { cost: number; first: Edit | null } {
  const d = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
  // Walk back to the start; the last edit found on the way back is the first one in the line.
  let [i, j] = [a.length, b.length];
  let first: Edit | null = null;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && a[i - 1] === b[j - 1] && d[i]![j] === d[i - 1]![j - 1]) [i, j] = [i - 1, j - 1];
    else if (i > 0 && j > 0 && d[i]![j] === d[i - 1]![j - 1]! + 1) (first = { kind: "swap", typed: a[i - 1]!, want: b[j - 1]! }), ([i, j] = [i - 1, j - 1]);
    else if (i > 0 && d[i]![j] === d[i - 1]![j]! + 1) (first = { kind: "extra", typed: a[i - 1]! }), (i -= 1);
    else (first = { kind: "missing", want: b[j - 1]!, ...(j > 1 ? { after: b[j - 2] } : {}) }), (j -= 1);
  }
  return { cost: d[a.length]![b.length]!, first };
}

/**
 * The learner's line that is almost `want`, and what differs, said for a beginner. Null when no line is close (then
 * the line really isn't there). Close: at most 2 changes, and at most a quarter of the line's words.
 */
export function nearLine(text: string, want: string): string | null {
  const w = tokens(want.trim());
  if (w.length < 2 || want.includes("___")) return null;
  let best: { n: number; cost: number; first: Edit } | null = null;
  text.split("\n").forEach((line, i) => {
    const t = tokens(line.replace(/#.*$/, "").trim());
    if (!t.length) return;
    const r = diff(t, w);
    if (r.first && r.cost > 0 && r.cost <= Math.min(2, Math.max(1, Math.floor(w.length / 4))) && (!best || r.cost < best.cost)) best = { n: i + 1, cost: r.cost, first: r.first };
  });
  if (!best) return null;
  const { n, first: e } = best as { n: number; first: Edit };
  if (e.kind === "swap") {
    const caps = e.typed.toLowerCase() === e.want.toLowerCase() ? " Capital letters matter in Python." : "";
    return `Line ${n} is almost right: you typed \`${e.typed}\`, and it should be \`${e.want}\`.${caps}`;
  }
  if (e.kind === "extra") return `Line ${n} is almost right: it has an extra \`${e.typed}\`.`;
  return `Line ${n} is almost right: it's missing \`${e.want}\`${e.after ? ` after \`${e.after}\`` : ""}.`;
}

/** The line a hint is about: "The line x isn't there yet." → x. */
export function hintedLine(hint: string): string | null {
  return /^The line (.+?) isn't there yet\.?$/.exec(hint.trim())?.[1] ?? null;
}
