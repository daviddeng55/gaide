// Interactive pictures for hard ideas (shared/concepts.ts): move a slider or click, and see the idea happen. Each one
// computes live, in plain code, from a small example: no AI, no network.
import { Fragment, useMemo, useState, type CSSProperties } from "react";
import type { ConceptId } from "../../../shared/concepts.ts";
import { Button } from "../ui.tsx";

export function Explore({ id }: { id: ConceptId }) {
  if (id === "overfit") return <Overfit />;
  if (id === "learning-rate") return <LearningRate />;
  if (id === "fit-line") return <FitLine />;
  return <Confusion />;
}

const W = 520;
const H = 220;
const PAD = 28;

function Slider({ label, min, max, step, value, onChange, show }: { label: string; min: number; max: number; step: number; value: number; onChange: (v: number) => void; show: string }) {
  return (
    <label className="mt-3 flex items-center gap-3 text-[12.5px] text-label-2">
      <span className="w-[150px] shrink-0">{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="slider w-full max-w-[260px]"
        style={{ "--pct": `${((value - min) / (max - min)) * 100}%` } as CSSProperties}
      />
      <span className="w-[70px] text-label tabular-nums">{show}</span>
    </label>
  );
}

// ---------- overfitting: a curve through noisy points, more or less bendy ----------

/** A fixed, noisy example: y = sin(x) plus noise. Every other point is kept back for the test. */
const POINTS = (() => {
  const noise = [0.18, -0.25, 0.1, 0.3, -0.15, 0.22, -0.3, 0.05, 0.27, -0.2, 0.12, -0.08, 0.24, -0.28, 0.15, -0.1];
  return noise.map((e, i) => {
    const x = -1 + (2 * i) / (noise.length - 1);
    return { x, y: Math.sin(2.6 * x) + e, test: i % 2 === 1 };
  });
})();

/** Least squares for a polynomial of `degree` (normal equations, a tiny ridge so they always solve). */
function polyFit(pts: { x: number; y: number }[], degree: number): number[] {
  const n = degree + 1;
  const A = Array.from({ length: n }, () => new Array<number>(n + 1).fill(0));
  for (const p of pts)
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) A[r]![c]! += p.x ** (r + c);
      A[r]![n]! += p.y * p.x ** r;
    }
  for (let r = 0; r < n; r++) A[r]![r]! += 1e-9;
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
const polyAt = (w: number[], x: number) => w.reduce((s, c, i) => s + c * x ** i, 0);
const mse = (w: number[], pts: { x: number; y: number }[]) => pts.reduce((s, p) => s + (polyAt(w, p.x) - p.y) ** 2, 0) / pts.length;

function Overfit() {
  const [degree, setDegree] = useState(3);
  const train = POINTS.filter((p) => !p.test);
  const test = POINTS.filter((p) => p.test);
  const w = useMemo(() => polyFit(train, degree), [degree]);
  const trainErr = mse(w, train);
  const testErr = mse(w, test);
  const sx = (x: number) => PAD + ((x + 1) / 2) * (W - 2 * PAD);
  const sy = (y: number) => H / 2 - Math.max(-1.9, Math.min(1.9, y)) * ((H / 2 - 14) / 1.9);
  const curve = Array.from({ length: 121 }, (_, i) => -1 + i / 60)
    .map((x, i) => `${i ? "L" : "M"}${sx(x).toFixed(1)},${sy(polyAt(w, x)).toFixed(1)}`)
    .join(" ");
  // Matched to this example's own errors (train / test): 1-2 both high, 3-4 both low, 5-6 test rising, 7+ test far off.
  const verdict =
    degree <= 2
      ? "Too simple: it misses the pattern, so both errors are high (underfitting)."
      : degree <= 4
        ? "About right: it follows the pattern, not the noise. Both errors are low."
        : degree <= 6
          ? "Starting to overfit: the training error keeps falling, but the test error goes up. It is learning the noise."
          : "Too complex: it bends through every training point, noise and all. Training error is 0, and the test points are far off (overfitting).";
  const bar = (v: number) => `${Math.min(100, (v / 0.6) * 100)}%`;
  return (
    <div>
      <p className="text-[12.5px] leading-snug text-label-2">
        Filled dots train the model; hollow dots are kept back to test it. Move the slider to let the curve bend more, like a deeper tree or a bigger network.
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 w-full max-w-[520px]" role="img" aria-label="A curve fitted to points">
        <path d={curve} fill="none" stroke="var(--accent)" strokeWidth={2} />
        {POINTS.map((p, i) => (
          <circle key={i} cx={sx(p.x)} cy={sy(p.y)} r={4} fill={p.test ? "var(--bg, white)" : "currentColor"} stroke="currentColor" strokeWidth={1.5} className="text-label" />
        ))}
      </svg>
      <Slider label="How much it can bend" min={1} max={9} step={1} value={degree} onChange={setDegree} show={`level ${degree}`} />
      <div className="mt-3 grid max-w-[520px] grid-cols-[110px_1fr_56px] items-center gap-x-3 gap-y-1.5 text-[12.5px]">
        <span className="text-label-2">Training error</span>
        <span className="h-2 rounded-full bg-fill">
          <span className="block h-2 rounded-full" style={{ width: bar(trainErr), background: "var(--green)" }} />
        </span>
        <span className="tabular-nums">{trainErr.toFixed(3)}</span>
        <span className="text-label-2">Test error</span>
        <span className="h-2 rounded-full bg-fill">
          <span className="block h-2 rounded-full" style={{ width: bar(testErr), background: "var(--orange)" }} />
        </span>
        <span className="tabular-nums">{testErr.toFixed(3)}</span>
      </div>
      <p className="mt-2 text-[13px] leading-snug">{verdict}</p>
    </div>
  );
}

// ---------- fitting a line: the baseline, your own line, and the computer's ----------

/** 40 real cars from the car course's data (every 10th of the 392 clean ones): weight in 1,000 pounds, and mpg. */
const CARS: [number, number][] = [[3.50, 18], [3.56, 15], [2.67, 25], [2.26, 28], [4.10, 14], [2.07, 30], [2.23, 21], [2.33, 19], [2.29, 28], [4.46, 13], [2.90, 23], [2.12, 18], [3.40, 15], [2.54, 25], [1.96, 26], [3.26, 19], [3.73, 15], [2.22, 25], [2.46, 28], [3.35, 22], [3.19, 17.5], [4.38, 16.5], [4.06, 17], [4.33, 16], [2.60, 21.5], [3.54, 19.2], [3.42, 19.2], [2.85, 23.8], [2.89, 22.3], [3.94, 18.5], [2.15, 34.5], [2.02, 37.2], [2.11, 46.6], [2.91, 32.7], [1.88, 39], [2.21, 33.7], [3.06, 20.2], [2.02, 37], [2.94, 25], [2.62, 28]];
/** The line is set by its height at 3,000 pounds and its slope: two sliders that each do one thing. */
const MID = 3;
const AVG = CARS.reduce((s, c) => s + c[1], 0) / CARS.length;
const maeOf = (mid: number, slope: number) => CARS.reduce((s, [x, y]) => s + Math.abs(mid + slope * (x - MID) - y), 0) / CARS.length;
/** The computer's line: least squares, as LinearRegression's fit finds it. */
const BEST = (() => {
  const [a, b] = polyFit(CARS.map(([x, y]) => ({ x: x - MID, y })), 1);
  return { mid: a!, slope: b! };
})();

function FitLine() {
  const [mid, setMid] = useState(AVG);
  const [slope, setSlope] = useState(0);
  const [fitted, setFitted] = useState(false);
  const mae = maeOf(mid, slope);
  const flat = maeOf(AVG, 0);
  const best = maeOf(BEST.mid, BEST.slope);
  const sx = (x: number) => PAD + 8 + ((x - 1.7) / (4.7 - 1.7)) * (W - 2 * PAD - 8);
  const sy = (y: number) => H - 20 - ((Math.max(5, Math.min(52, y)) - 5) / 47) * (H - 34);
  const lineY = (x: number) => mid + slope * (x - MID);
  const verdict =
    Math.abs(slope) < 0.05 && Math.abs(mid - AVG) < 0.15
      ? "A flat line at the average: the same guess for every car. This is the baseline. Now tilt it."
      : mae <= best + 0.05
        ? "As good as the computer's line. That is all training does: it finds the line with the smallest error."
        : mae < flat
          ? "Better than guessing the average. Can you get closer to the dots?"
          : "Worse than guessing the average. Hint: heavy cars go fewer miles on a gallon.";
  const bar = (v: number) => `${Math.min(100, (v / 10) * 100)}%`;
  const set = (m: number, s: number) => {
    setMid(m);
    setSlope(s);
  };
  return (
    <div>
      <p className="text-[12.5px] leading-snug text-label-2">
        Each dot is a real car: its weight, and how far it goes on a gallon. The blue line is a guess for every weight; each orange line is how far one guess is off. The error is the average of those distances. Height moves the line up and down; tilt turns it. Try to make the error small.
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 w-full max-w-[520px]" role="img" aria-label="Real cars, weight against mpg, with a line through them">
        <text x={PAD + 8} y={12} className="fill-current text-label-2" fontSize={10}>
          mpg
        </text>
        <text x={W - PAD} y={H - 4} textAnchor="end" className="fill-current text-label-2" fontSize={10}>
          weight (1,000 pounds)
        </text>
        {CARS.map(([x, y], i) => (
          <line key={`e${i}`} x1={sx(x)} x2={sx(x)} y1={sy(y)} y2={sy(lineY(x))} stroke="var(--orange)" strokeWidth={1} opacity={0.7} />
        ))}
        <line x1={sx(1.7)} x2={sx(4.7)} y1={sy(lineY(1.7))} y2={sy(lineY(4.7))} stroke="var(--accent)" strokeWidth={2} />
        {CARS.map(([x, y], i) => (
          <circle key={i} cx={sx(x)} cy={sy(y)} r={3.5} className="fill-current text-label" />
        ))}
      </svg>
      <Slider label="Height" min={10} max={40} step={0.1} value={mid} onChange={(v) => (setMid(v), setFitted(false))} show={`${mid.toFixed(1)} mpg`} />
      <Slider label="Tilt" min={-15} max={5} step={0.1} value={slope} onChange={(v) => (setSlope(v), setFitted(false))} show={slope.toFixed(1)} />
      <div className="mt-3 grid max-w-[520px] grid-cols-[150px_1fr_70px] items-center gap-x-3 gap-y-1.5 text-[12.5px]">
        <span className="text-label-2">Your line is off by</span>
        <span className="h-2 rounded-full bg-fill">
          <span className="block h-2 rounded-full" style={{ width: bar(mae), background: "var(--accent)" }} />
        </span>
        <span className="tabular-nums">{mae.toFixed(2)} mpg</span>
        <span className="text-label-2">Guessing the average</span>
        <span className="h-2 rounded-full bg-fill">
          <span className="block h-2 rounded-full" style={{ width: bar(flat), background: "var(--orange)" }} />
        </span>
        <span className="tabular-nums">{flat.toFixed(2)} mpg</span>
        {fitted && (
          <>
            <span className="text-label-2">The computer’s line</span>
            <span className="h-2 rounded-full bg-fill">
              <span className="block h-2 rounded-full" style={{ width: bar(best), background: "var(--green)" }} />
            </span>
            <span className="tabular-nums">{best.toFixed(2)} mpg</span>
          </>
        )}
      </div>
      <p className="mt-2 text-[13px] leading-snug" aria-live="polite">
        {verdict}
      </p>
      <div className="mt-3 flex gap-2">
        <Button size="small" onClick={() => (set(BEST.mid, BEST.slope), setFitted(true))}>
          Let the Computer Fit It
        </Button>
        <Button size="small" onClick={() => (set(AVG, 0), setFitted(false))}>
          Start Again
        </Button>
      </div>
      <p className="mt-2 text-[12px] leading-snug text-label-2">These are 40 of the course’s cars, so the numbers differ a little from your runs.</p>
    </div>
  );
}

// ---------- the learning rate: steps down a loss curve ----------

function LearningRate() {
  const [lr, setLr] = useState(0.15);
  const target = 3;
  const loss = (w: number) => (w - target) ** 2;
  const path = useMemo(() => {
    const ws = [-3];
    for (let i = 0; i < 12; i++) ws.push(ws.at(-1)! - lr * 2 * (ws.at(-1)! - target));
    return ws;
  }, [lr]);
  const sx = (w: number) => PAD + ((Math.max(-6, Math.min(12, w)) + 6) / 18) * (W - 2 * PAD);
  const sy = (l: number) => H - 16 - (Math.min(l, 81) / 81) * (H - 30);
  const bowl = Array.from({ length: 91 }, (_, i) => -6 + i * 0.2)
    .map((w, i) => `${i ? "L" : "M"}${sx(w).toFixed(1)},${sy(loss(w)).toFixed(1)}`)
    .join(" ");
  const end = loss(path.at(-1)!);
  // From what the 12 steps really did, not from fixed ranges (at 1.00 exactly, it bounces between two points forever).
  const start = loss(path[0]!);
  const verdict =
    end > start
      ? "Too big: each step jumps past the bottom, further every time. The loss grows: training falls apart."
      : end < 0.05
        ? lr > 0.5
          ? "Big: it jumps from side to side, but each jump is smaller, so it gets to the bottom."
          : "About right: big steps at first, smaller ones as the slope flattens. It reaches the bottom."
        : lr > 0.5
          ? "Too big to settle: it jumps from side to side and is still far from the bottom after 12 steps."
          : "Too small: every step is tiny. After 12 steps it is still far from the bottom.";
  return (
    <div>
      <p className="text-[12.5px] leading-snug text-label-2">
        The curve is the loss: how wrong the model is for each value of one weight. Each dot is one training step, downhill. The learning rate is how far each step goes.
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 w-full max-w-[520px]" role="img" aria-label="Training steps on a loss curve">
        <path d={bowl} fill="none" stroke="currentColor" strokeWidth={1.5} className="text-label-2" />
        <path d={path.map((w, i) => `${i ? "L" : "M"}${sx(w).toFixed(1)},${sy(loss(w)).toFixed(1)}`).join(" ")} fill="none" stroke="var(--accent)" strokeWidth={1.5} strokeDasharray="3 3" />
        {path.map((w, i) => (
          <circle key={i} cx={sx(w)} cy={sy(loss(w))} r={i === 0 ? 5 : 3.5} fill={i === 0 ? "var(--orange)" : "var(--accent)"} />
        ))}
      </svg>
      <Slider label="Learning rate" min={0.01} max={1.1} step={0.01} value={lr} onChange={setLr} show={lr.toFixed(2)} />
      <p className="mt-2 text-[13px] leading-snug">
        {verdict} <span className="text-label-2 tabular-nums">Loss after 12 steps: {end > 999 ? "over 999" : end.toFixed(2)}.</span>
      </p>
    </div>
  );
}

// ---------- a confusion matrix: click a square to read it ----------

/** The Spotify course's own numbers (logistic regression on its test songs). */
const LABELS = ["classical", "hip-hop", "metal"];
const MATRIX = [
  [170, 3, 1],
  [7, 157, 3],
  [0, 10, 38],
];

function Confusion() {
  const [at, setAt] = useState<[number, number]>([2, 1]);
  const [r, c] = at;
  const n = MATRIX[r]![c]!;
  const rowTotal = MATRIX[r]!.reduce((a, b) => a + b, 0);
  const max = Math.max(...MATRIX.flat());
  const said =
    r === c
      ? `${n} of the ${rowTotal} songs that really are ${LABELS[r]} were guessed right: ${Math.round((n / rowTotal) * 100)}%.`
      : `${n} song${n === 1 ? "" : "s"} that really ${n === 1 ? "is" : "are"} ${LABELS[r]} ${n === 1 ? "was" : "were"} guessed as ${LABELS[c]}. That is ${Math.round((n / rowTotal) * 100)}% of all ${LABELS[r]} songs.`;
  return (
    <div>
      <p className="text-[12.5px] leading-snug text-label-2">
        Each row is what a song really is; each column is the model's guess. Right guesses sit on the diagonal. Click a square. (These are the numbers from the Spotify course.)
      </p>
      <div className="mt-3 inline-grid grid-cols-[auto_repeat(3,64px)] gap-1 text-[12px]">
        <span />
        {LABELS.map((l) => (
          <span key={l} className="pb-1 text-center text-label-2">
            guessed {l}
          </span>
        ))}
        {MATRIX.map((row, i) => (
          <Fragment key={i}>
            <span className="pr-2 text-right leading-[44px] text-label-2">
              really {LABELS[i]}
            </span>
            {row.map((v, j) => (
              <button
                key={`${i}-${j}`}
                type="button"
                onClick={() => setAt([i, j])}
                aria-pressed={r === i && c === j}
                className="h-11 rounded-md text-[13px] font-semibold tabular-nums outline-offset-2"
                style={{
                  background: `color-mix(in srgb, ${i === j ? "var(--green)" : "var(--orange)"} ${Math.round(12 + (v / max) * 60)}%, transparent)`,
                  outline: r === i && c === j ? "2px solid var(--accent)" : undefined,
                }}
              >
                {v}
              </button>
            ))}
          </Fragment>
        ))}
      </div>
      <p className="mt-3 max-w-[520px] text-[13px] leading-snug">{said}</p>
    </div>
  );
}
