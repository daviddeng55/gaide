// The learner's own scores, run by run: what each script saved (baseline.json: {"baseline_mae": 5.88}), recorded when
// a run step passes, with the step's name. A course's files are overwritten by later runs (net.json holds only the last
// network), so the record is the only place that keeps the whole story: 5.88 → 2.50 → 3.46 → … → 1.68. Plain code.

/** One score a run gave. `key` is the file and the name in it ("net.json net_mae"). */
export type Score = { step: string; key: string; label: string; value: number; lowerIsBetter: boolean };

/** Score names a course's scripts save: an error (lower is better) or an accuracy (higher is better). */
const NAME = /^(\w*?)_?(mae|error|accuracy|acc)$/i;

/**
 * The scores in a project's .json files (the top level of each, numbers only), by "file name". Files that aren't JSON
 * objects, or have no score, give nothing.
 */
export function scoresIn(files: { name: string; text: string }[]): Map<string, { label: string; value: number; lowerIsBetter: boolean }> {
  const out = new Map<string, { label: string; value: number; lowerIsBetter: boolean }>();
  for (const f of files) {
    let data: unknown;
    try {
      data = JSON.parse(f.text);
    } catch {
      continue;
    }
    if (!data || typeof data !== "object" || Array.isArray(data)) continue;
    for (const [name, value] of Object.entries(data as Record<string, unknown>)) {
      const m = NAME.exec(name);
      if (!m || typeof value !== "number" || !Number.isFinite(value)) continue;
      const kind = m[2]!.toLowerCase();
      const lowerIsBetter = kind === "mae" || kind === "error";
      const what = m[1] ? m[1].replace(/_/g, " ") : f.name.replace(/\.json$/, "");
      out.set(`${f.name} ${name}`, { label: `${what} ${lowerIsBetter ? "error" : "accuracy"}`, value, lowerIsBetter });
    }
  }
  return out;
}

/** The scores this run changed (or made): each one new, or different from the last time it was seen. */
export function newScores(step: string, before: Map<string, { value: number }>, now: ReturnType<typeof scoresIn>): Score[] {
  return [...now].filter(([key, s]) => before.get(key)?.value !== s.value).map(([key, s]) => ({ step, key, ...s }));
}

/** Where a project's record is kept (GuideDb state), and the scores last seen in its files. */
export const scoresKey = (projectId: string) => `scores:${projectId}`;
export const seenKey = (projectId: string) => `scores-seen:${projectId}`;

/** The record, as saved (bad or missing state: none). */
export function readScores(raw: string | null): Score[] {
  try {
    const v = JSON.parse(raw ?? "[]") as unknown;
    return Array.isArray(v) ? (v as Score[]).filter((x) => x && typeof x.value === "number" && typeof x.step === "string") : [];
  } catch {
    return [];
  }
}
