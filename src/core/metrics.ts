// The live loss chart (docs/log/PLAN.md "You lead, Claude types", step 3). Claude's request asks its training loop to add one
// line per epoch to metrics.jsonl; Gaide reads the file while it grows and draws train and test loss on the card.
// Plain code only: the overfitting alert is a fixed rule, not an AI's opinion.

export const METRICS_FILE = "metrics.jsonl";

/** The sentence in Claude's request for a piece with a training loop. */
export const METRICS_ASK = `After each epoch, add one line to ${METRICS_FILE} in the project folder, like {"epoch": 1, "train_loss": 0.52, "test_loss": 0.61} (json.dumps, opened with "a"; empty the file once before the first epoch), so Gaide can draw the loss as it trains.`;

/** A training loop in a piece of code: then its request asks for the metrics line. */
export const HAS_EPOCHS = /^\s*for\s+epoch\b/m;

export type LossPoint = { epoch: number; train?: number; test?: number };

/** Most points kept: a long run is drawn from its last ones. */
const MAX_POINTS = 500;

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

/**
 * The points in metrics.jsonl: one per line with an `epoch` and a train or test loss (`val_loss` counts as test, a
 * plain `loss` as train). Other lines, and a half-written last line, are skipped.
 */
export function readMetrics(text: string): LossPoint[] {
  const out: LossPoint[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    let o: Record<string, unknown>;
    try {
      o = JSON.parse(line);
    } catch {
      continue;
    }
    if (!o || typeof o !== "object") continue;
    const epoch = num(o.epoch);
    const train = num(o.train_loss) ?? num(o.loss);
    const test = num(o.test_loss) ?? num(o.val_loss);
    if (epoch === undefined || (train === undefined && test === undefined)) continue;
    out.push({ epoch, ...(train !== undefined ? { train } : {}), ...(test !== undefined ? { test } : {}) });
  }
  return out.slice(-MAX_POINTS);
}

/** Overfitting: the test loss went up 2 epochs in a row while the train loss went down. `best`: the epoch to stop near. */
export type Overfit = { at: number; best: number };

export function overfitting(points: LossPoint[]): Overfit | null {
  const p = points.filter((x) => x.train !== undefined && x.test !== undefined) as Required<LossPoint>[];
  for (let i = 2; i < p.length; i++) {
    const [a, b, c] = [p[i - 2]!, p[i - 1]!, p[i]!];
    if (b.test > a.test && c.test > b.test && b.train < a.train && c.train < b.train) {
      const best = p.slice(0, i + 1).reduce((m, x) => (x.test < m.test ? x : m));
      return { at: c.epoch, best: best.epoch };
    }
  }
  return null;
}

/** The alert's words. */
export function overfitWords(o: Overfit): string {
  return `The test loss went up 2 epochs in a row while the training loss went down: the model starts to learn the training data by heart (overfitting). The test loss was lowest at epoch ${o.best}: stop near there, or train fewer epochs.`;
}
