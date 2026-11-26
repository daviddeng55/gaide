// The plain-code math behind the interactive pictures (renderer/src/explore/Explore.tsx): small, fixed examples that
// compute live, with no AI and no network. Kept here so tests can check that each picture shows what its words say.

/** 40 real cars from the car course's data (every 10th of the 392 clean ones): weight in 1,000 pounds, and mpg. */
export const CARS: [number, number][] = [[3.50, 18], [3.56, 15], [2.67, 25], [2.26, 28], [4.10, 14], [2.07, 30], [2.23, 21], [2.33, 19], [2.29, 28], [4.46, 13], [2.90, 23], [2.12, 18], [3.40, 15], [2.54, 25], [1.96, 26], [3.26, 19], [3.73, 15], [2.22, 25], [2.46, 28], [3.35, 22], [3.19, 17.5], [4.38, 16.5], [4.06, 17], [4.33, 16], [2.60, 21.5], [3.54, 19.2], [3.42, 19.2], [2.85, 23.8], [2.89, 22.3], [3.94, 18.5], [2.15, 34.5], [2.02, 37.2], [2.11, 46.6], [2.91, 32.7], [1.88, 39], [2.21, 33.7], [3.06, 20.2], [2.02, 37], [2.94, 25], [2.62, 28]];

/** Least squares: the weights `w` that make `rows · w` closest to `y` (normal equations, a tiny ridge so they always solve). */
export function leastSquares(rows: number[][], y: number[], ridge = 1e-9): number[] {
  const n = rows[0]?.length ?? 0;
  const A = Array.from({ length: n }, () => new Array<number>(n + 1).fill(0));
  rows.forEach((r, i) => {
    for (let a = 0; a < n; a++) {
      for (let b = 0; b < n; b++) A[a]![b]! += r[a]! * r[b]!;
      A[a]![n]! += r[a]! * y[i]!;
    }
  });
  for (let a = 0; a < n; a++) A[a]![a]! += ridge;
  for (let c = 0; c < n; c++) {
    let best = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r]![c]!) > Math.abs(A[best]![c]!)) best = r;
    [A[c], A[best]] = [A[best]!, A[c]!];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = A[r]![c]! / A[c]![c]!;
      for (let k = c; k <= n; k++) A[r]![k]! -= f * A[c]![k]!;
    }
  }
  return A.map((row, i) => row[n]! / row[i]!);
}

// ---------- a network of ReLU units: each unit adds one bend ----------

const relu = (v: number) => Math.max(0, v);

/**
 * A network with one hidden layer of `units` ReLU units, fitted to the cars. Each unit is 0 until the weight passes its
 * own point (`bend`), then rises in a straight line; the output adds them up (with a bias). The bends are spread over
 * the cars' weights, and only the output weights are fitted (least squares), so the result is the same every time.
 * The first unit bends before the lightest car, so one unit is already a straight line.
 */
export function bendNet(units: number) {
  const xs = CARS.map((c) => c[0]);
  const lo = Math.min(...xs), hi = Math.max(...xs);
  const bends = Array.from({ length: units }, (_, j) => (j === 0 ? lo - 0.1 : lo + ((hi - lo) * j) / units));
  const feats = (x: number) => [1, ...bends.map((b) => relu(x - b))];
  const w = leastSquares(CARS.map(([x]) => feats(x)), CARS.map((c) => c[1]), 1e-4);
  const at = (x: number) => feats(x).reduce((s, f, i) => s + f * w[i]!, 0);
  /** What unit `j` adds at weight `x` (its output times its weight). */
  const unit = (j: number, x: number) => w[j + 1]! * relu(x - bends[j]!);
  const error = CARS.reduce((s, [x, y]) => s + Math.abs(at(x) - y), 0) / CARS.length;
  return { bends, bias: w[0]!, at, unit, error };
}

// ---------- a filter (convolution) sliding over a small picture ----------

/** A 14 × 14 ankle boot, like the clothes course's pictures (0 = background, 9 = brightest). */
export const BOOT: number[][] = [
  "00000000000000",
  "00000000000000",
  "00000777700000",
  "00000799700000",
  "00000799700000",
  "00000799700000",
  "00000799700000",
  "00000799970000",
  "00000799997700",
  "00007999999970",
  "00079999999990",
  "00799999999990",
  "00777777777770",
  "00000000000000",
].map((r) => [...r].map((c) => Number(c) / 9));

export type FilterId = "vertical" | "horizontal" | "outline" | "blur";
export const FILTERS: Record<FilterId, { label: string; k: number[][]; says: string }> = {
  vertical: {
    label: "Up-and-down edges",
    k: [[-1, 0, 1], [-1, 0, 1], [-1, 0, 1]],
    says: "It lights up where the picture gets brighter from left to right: the boot's left side. The right side, where it gets darker, comes out negative.",
  },
  horizontal: {
    label: "Side-to-side edges",
    k: [[-1, -1, -1], [0, 0, 0], [1, 1, 1]],
    says: "It lights up where the picture gets brighter from top to bottom: the top of the boot and the top of the toe. The sole, where it gets darker, comes out negative.",
  },
  outline: {
    label: "Outline",
    k: [[-1, -1, -1], [-1, 8, -1], [-1, -1, -1]],
    says: "It is 0 where the picture is flat (all background or all boot) and strong at every edge: an outline of the boot.",
  },
  blur: {
    label: "Blur",
    k: [[1 / 9, 1 / 9, 1 / 9], [1 / 9, 1 / 9, 1 / 9], [1 / 9, 1 / 9, 1 / 9]],
    says: "Each output is the average of 9 pixels: the boot gets soft. A network rarely learns this one: it hides the edges it needs.",
  },
};

/** The filter's output at (row, col): the 3 × 3 patch whose top left is there, times the filter, added up. */
export function convAt(img: number[][], k: number[][], row: number, col: number): number {
  let s = 0;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) s += img[row + i]![col + j]! * k[i]![j]!;
  return s;
}

/** The whole output (no padding, as nn.Conv2d with padding=0): 2 smaller each way. */
export function convolve(img: number[][], k: number[][]): number[][] {
  return Array.from({ length: img.length - 2 }, (_, r) => Array.from({ length: img[0]!.length - 2 }, (_, c) => convAt(img, k, r, c)));
}

// ---------- keeping data back: a model that memorises looks perfect on what it saw ----------

/** Every 4th car is kept back for the test; the model learns from the other 30. */
export const SPLIT = CARS.map(([x, y], i) => ({ x, y, test: i % 4 === 3 }));

/** k nearest neighbours: the average mpg of the `k` training cars closest in weight (k = 1 just remembers). */
export function knnAt(x: number, k: number): number {
  const train = SPLIT.filter((p) => !p.test);
  const near = [...train].sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x) || a.y - b.y).slice(0, k);
  return near.reduce((s, p) => s + p.y, 0) / near.length;
}

/** The average error (mpg) on the training cars and on the test cars, for `k` neighbours. */
export function knnErrors(k: number): { train: number; test: number } {
  const err = (pts: typeof SPLIT) => pts.reduce((s, p) => s + Math.abs(knnAt(p.x, k) - p.y), 0) / pts.length;
  return { train: err(SPLIT.filter((p) => !p.test)), test: err(SPLIT.filter((p) => p.test)) };
}
