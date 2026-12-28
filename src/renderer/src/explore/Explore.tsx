// Interactive pictures for hard ideas (shared/concepts.ts): move a slider or click, and see the idea happen. Each one
// computes live, in plain code, from a small example: no AI, no network.
import { Fragment, useMemo, useState, type CSSProperties } from "react";
import type { ConceptId } from "../../../shared/concepts.ts";
import { assign, BLOBS, bendNet, cosine, NEXT_AFTER, withTemperature, BOOT, CARS, convAt, convolve, FILTERS, KMEANS_START, knnAt, knnErrors, moveCentres, SPAM_LINES, SPAM_TOTAL, SPLIT, spreadOf, type FilterId } from "../../../shared/explore.ts";
import { Button } from "../ui.tsx";

export function Explore({ id }: { id: ConceptId }) {
  if (id === "overfit") return <Overfit />;
  if (id === "learning-rate") return <LearningRate />;
  if (id === "fit-line") return <FitLine />;
  if (id === "network") return <Bends />;
  if (id === "conv") return <Filter />;
  if (id === "split") return <KeepBack />;
  if (id === "kmeans") return <KMeansSteps />;
  if (id === "threshold") return <Threshold />;
  if (id === "cosine") return <Alike />;
  if (id === "temperature") return <Temperature />;
  return <Confusion />;
}

const W = 520;
const H = 220;
const PAD = 28;

function Slider({ label, min, max, step, value, onChange, show }: { label: string; min: number; max: number; step: number; value: number; onChange: (v: number) => void; show: string }) {
  return (
    <label className="mt-3 flex items-center gap-3 text-[13px] text-label-2">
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
      <p className="text-[13px] leading-snug text-label-2">
        Filled dots train the model; hollow dots are kept back to test it. Move the slider to let the curve bend more, like a deeper tree or a bigger network.
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 w-full max-w-[520px]" role="img" aria-label="A curve fitted to points">
        <path d={curve} fill="none" stroke="var(--accent)" strokeWidth={2} />
        {POINTS.map((p, i) => (
          <circle key={i} cx={sx(p.x)} cy={sy(p.y)} r={4} fill={p.test ? "var(--bg, white)" : "currentColor"} stroke="currentColor" strokeWidth={1.5} className="text-label" />
        ))}
      </svg>
      <Slider label="How much it can bend" min={1} max={9} step={1} value={degree} onChange={setDegree} show={`level ${degree}`} />
      <div className="mt-3 grid max-w-[520px] grid-cols-[110px_1fr_56px] items-center gap-x-3 gap-y-1.5 text-[13px]">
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
      <p className="text-[13px] leading-snug text-label-2">
        Each dot is a real car: its weight, and how far it goes on a gallon. The long line is a guess for every weight; each short orange line is how far one guess is off. The error is the average of those distances. Height moves the line up and down; tilt turns it. Try to make the error small.
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 w-full max-w-[520px]" role="img" aria-label="Real cars, weight against mpg, with a line through them">
        <text x={PAD + 8} y={12} className="fill-current text-label-2" fontSize={13}>
          mpg
        </text>
        <text x={W - PAD} y={12} textAnchor="end" className="fill-current text-label-2" fontSize={13}>
          weight (1,000 pounds) →
        </text>
        {/* Numbers on both axes, so a line's height in mpg can be read off the picture. */}
        {[10, 20, 30, 40, 50].map((v) => (
          <g key={`y${v}`}>
            <line x1={PAD + 6} x2={W - PAD} y1={sy(v)} y2={sy(v)} stroke="currentColor" className="text-label-3" strokeWidth={0.5} opacity={0.35} />
            <text x={PAD + 2} y={sy(v) + 4} textAnchor="end" className="fill-current text-label-3" fontSize={11}>
              {v}
            </text>
          </g>
        ))}
        {[2, 3, 4].map((v) => (
          <text key={`x${v}`} x={sx(v)} y={H - 4} textAnchor="middle" className="fill-current text-label-3" fontSize={11}>
            {v}
          </text>
        ))}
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
      <div className="mt-3 grid max-w-[520px] grid-cols-[150px_1fr_70px] items-center gap-x-3 gap-y-1.5 text-[13px]">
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
      <p className="mt-2 text-[13px] leading-snug text-label-2">These are 40 of the course’s cars, so the numbers differ a little from your runs.</p>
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
      <p className="text-[13px] leading-snug text-label-2">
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
      <p className="text-[13px] leading-snug text-label-2">
        Each row is what a song really is; each column is the model's guess. Right guesses sit on the diagonal. Click a square. (These are the numbers from the Spotify course.)
      </p>
      <div className="mt-3 inline-grid grid-cols-[auto_repeat(3,64px)] gap-1 text-[13px]">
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

// ---------- a network: each ReLU unit adds one bend ----------

/** The cars' weights on the x axis and mpg on the y axis, as in FitLine. */
const carX = (x: number) => PAD + 8 + ((x - 1.7) / (4.7 - 1.7)) * (W - 2 * PAD - 8);
const carY = (y: number) => H - 20 - ((Math.max(5, Math.min(52, y)) - 5) / 47) * (H - 34);

function CarAxes() {
  return (
    <>
      <text x={PAD + 8} y={12} className="fill-current text-label-2" fontSize={13}>
        mpg
      </text>
      <text x={W - PAD} y={H - 4} textAnchor="end" className="fill-current text-label-2" fontSize={13}>
        weight (1,000 pounds)
      </text>
    </>
  );
}

function Bends() {
  const [units, setUnits] = useState(1);
  const [each, setEach] = useState(false);
  const net = useMemo(() => bendNet(units), [units]);
  const line = useMemo(() => bendNet(1).error, []);
  const flat = useMemo(() => bendNet(0).error, []);
  const xs = Array.from({ length: 121 }, (_, i) => 1.7 + i * 0.025);
  const path = (f: (x: number) => number) => xs.map((x, i) => `${i ? "L" : "M"}${carX(x).toFixed(1)},${carY(f(x)).toFixed(1)}`).join(" ");
  const verdict =
    units === 0
      ? "No hidden units: the network can only give one number, the average, for every car."
      : units === 1
        ? "One unit: one straight line. This is what a network with no hidden layer can do, the same as the line you trained."
        : net.error < line - 0.2
          ? `${units} units: the line can bend. Light cars lose mpg fast, heavy ones slowly, and now the network can follow that.`
          : `${units} units: it bends a little more, but the error hardly moves. The cars don't need more bends than that.`;
  const bar = (v: number) => `${Math.min(100, (v / 8) * 100)}%`;
  return (
    <div>
      <p className="text-[13px] leading-snug text-label-2">
        A ReLU unit gives 0 until the weight passes its own point, then grows in a straight line. The network adds its units up, so each unit is one bend. Add units and watch the line bend to the cars.
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 w-full max-w-[520px]" role="img" aria-label="Real cars, weight against mpg, with the network's curve">
        <CarAxes />
        {CARS.map(([x, y], i) => (
          <circle key={i} cx={carX(x)} cy={carY(y)} r={3.5} className="fill-current text-label" />
        ))}
        {each &&
          net.bends.map((b, j) => (
            <path key={`u${j}`} d={path((x) => net.bias + net.unit(j, x))} fill="none" stroke="var(--violet, var(--accent))" strokeWidth={1} strokeDasharray="3 3" opacity={0.75} />
          ))}
        <path d={path(net.at)} fill="none" stroke="var(--accent)" strokeWidth={2.2} />
        {net.bends.map((b, j) => b >= 1.7 && <circle key={`b${j}`} cx={carX(b)} cy={carY(net.at(b))} r={4} fill="var(--orange)" />)}
      </svg>
      <Slider label="Hidden units" min={0} max={8} step={1} value={units} onChange={setUnits} show={`${units} unit${units === 1 ? "" : "s"}`} />
      <label className="mt-2 flex items-center gap-2 text-[13px] text-label-2">
        <input type="checkbox" checked={each} onChange={(e) => setEach(e.target.checked)} />
        Show what each unit adds (dashed)
      </label>
      <div className="mt-3 grid max-w-[520px] grid-cols-[150px_1fr_70px] items-center gap-x-3 gap-y-1.5 text-[13px]">
        <span className="text-label-2">This network is off by</span>
        <span className="h-2 rounded-full bg-fill">
          <span className="block h-2 rounded-full" style={{ width: bar(net.error), background: "var(--accent)" }} />
        </span>
        <span className="tabular-nums">{net.error.toFixed(2)} mpg</span>
        <span className="text-label-2">A straight line</span>
        <span className="h-2 rounded-full bg-fill">
          <span className="block h-2 rounded-full" style={{ width: bar(line), background: "var(--green)" }} />
        </span>
        <span className="tabular-nums">{line.toFixed(2)} mpg</span>
        <span className="text-label-2">Guessing the average</span>
        <span className="h-2 rounded-full bg-fill">
          <span className="block h-2 rounded-full" style={{ width: bar(flat), background: "var(--orange)" }} />
        </span>
        <span className="tabular-nums">{flat.toFixed(2)} mpg</span>
      </div>
      <p className="mt-2 text-[13px] leading-snug" aria-live="polite">
        {verdict}
      </p>
      <p className="mt-2 text-[13px] leading-snug text-label-2">The orange dots are where units bend. In your code, nn.Linear(…, 32) makes 32 units, and training also moves where each one bends.</p>
    </div>
  );
}

// ---------- a filter sliding over a picture (convolution) ----------

const PX = 15;

function Filter() {
  const [id, setId] = useState<FilterId>("vertical");
  const [at, setAt] = useState<[number, number]>([5, 3]);
  const f = FILTERS[id];
  const out = useMemo(() => convolve(BOOT, f.k), [f]);
  const max = Math.max(...out.flat().map(Math.abs), 1e-9);
  const [r, c] = at;
  const v = convAt(BOOT, f.k, r, c);
  const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2));
  return (
    <div>
      <p className="text-[13px] leading-snug text-label-2">
        A filter is a 3 × 3 grid of numbers. It slides over the picture; at each place it multiplies the 9 pixels under it by its numbers and adds them up. That sum is one pixel of the output. Click the output to see where it came from.
      </p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {(Object.keys(FILTERS) as FilterId[]).map((k) => (
          <Button key={k} size="small" variant={k === id ? "primary" : undefined} onClick={() => setId(k)}>
            {FILTERS[k].label}
          </Button>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-start gap-5">
        <figure>
          <svg width={BOOT.length * PX} height={BOOT.length * PX} role="img" aria-label="The picture, a boot">
            {BOOT.map((row, i) => row.map((p, j) => <rect key={`${i}-${j}`} x={j * PX} y={i * PX} width={PX} height={PX} fill={`rgb(${Math.round(p * 255)},${Math.round(p * 255)},${Math.round(p * 255)})`} />))}
            <rect x={c * PX} y={r * PX} width={3 * PX} height={3 * PX} fill="none" stroke="var(--accent)" strokeWidth={2.5} />
          </svg>
          <figcaption className="mt-1 text-center text-[12px] text-label-2">The picture</figcaption>
        </figure>
        <figure>
          <div className="grid grid-cols-3 gap-0.5 text-[12px] tabular-nums">
            {f.k.flat().map((n, i) => (
              <span key={i} className="flex h-9 w-9 items-center justify-center rounded bg-fill">
                {n === 1 / 9 ? "1/9" : n}
              </span>
            ))}
          </div>
          <figcaption className="mt-1 text-center text-[12px] text-label-2">The filter</figcaption>
        </figure>
        <figure>
          <svg width={out.length * PX} height={out.length * PX} role="img" aria-label="The filter's output">
            {out.map((row, i) =>
              row.map((o, j) => (
                <rect
                  key={`${i}-${j}`}
                  x={j * PX}
                  y={i * PX}
                  width={PX}
                  height={PX}
                  onClick={() => setAt([i, j])}
                  style={{ cursor: "pointer", fill: `color-mix(in srgb, ${o >= 0 ? "var(--accent)" : "var(--orange)"} ${Math.round((Math.abs(o) / max) * 100)}%, var(--bg, white))` }}
                />
              )),
            )}
            <rect x={c * PX} y={r * PX} width={PX} height={PX} fill="none" stroke="currentColor" strokeWidth={2} className="text-label" />
          </svg>
          <figcaption className="mt-1 text-center text-[12px] text-label-2">The output (orange is minus)</figcaption>
        </figure>
      </div>
      <p className="mt-2 text-[13px] leading-snug tabular-nums">
        Here: {BOOT.slice(r, r + 3).flatMap((row, i) => row.slice(c, c + 3).map((p, j) => `${fmt(Math.round(p * 100) / 100)}×${f.k[i]![j]! === 1 / 9 ? "1/9" : f.k[i]![j]}`)).join(" + ")} = <b>{v.toFixed(2)}</b>
      </p>
      <p className="mt-2 text-[13px] leading-snug" aria-live="polite">
        {f.says}
      </p>
      <p className="mt-2 text-[13px] leading-snug text-label-2">You don't choose the numbers: nn.Conv2d(1, 16, 3) starts 16 filters at random, and training finds numbers that help it tell the clothes apart.</p>
    </div>
  );
}

// ---------- keeping cars back for the test ----------

function KeepBack() {
  const [k, setK] = useState(1);
  const e = useMemo(() => knnErrors(k), [k]);
  const best = useMemo(() => {
    let b = 1;
    for (let i = 1; i <= 30; i++) if (knnErrors(i).test < knnErrors(b).test) b = i;
    return b;
  }, []);
  const xs = Array.from({ length: 241 }, (_, i) => 1.7 + i * 0.0125);
  const path = xs.map((x, i) => `${i ? "L" : "M"}${carX(x).toFixed(1)},${carY(knnAt(x, k)).toFixed(1)}`).join(" ");
  const verdict =
    k === 1
      ? "It remembers every training car, so on those cars it is never wrong: 0.00. On new cars it is the worst of all. A score on cars it saw tells you nothing."
      : e.test < e.train
        ? "So smooth it misses the pattern: now it is bad on both."
        : k === best
          ? `The best on new cars. Note the training error is higher than at 1 neighbour: a good model doesn't remember, it learns the pattern.`
          : "The training error goes up, but the test error goes down. The test cars are the honest score.";
  const bar = (v: number) => `${Math.min(100, (v / 8) * 100)}%`;
  return (
    <div>
      <p className="text-[13px] leading-snug text-label-2">
        This model guesses a car's mpg from the training cars closest in weight. Filled dots train it; hollow dots are kept back for the test, and it never sees them. With 1 neighbour, it simply remembers.
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 w-full max-w-[520px]" role="img" aria-label="Training and test cars, with the model's guesses">
        <CarAxes />
        <path d={path} fill="none" stroke="var(--accent)" strokeWidth={1.8} />
        {SPLIT.map((p, i) => (
          <circle key={i} cx={carX(p.x)} cy={carY(p.y)} r={4} fill={p.test ? "var(--bg, white)" : "currentColor"} stroke={p.test ? "var(--orange)" : "currentColor"} strokeWidth={1.8} className="text-label" />
        ))}
      </svg>
      <Slider label="Neighbours it averages" min={1} max={30} step={1} value={k} onChange={setK} show={`${k}`} />
      <div className="mt-3 grid max-w-[520px] grid-cols-[150px_1fr_70px] items-center gap-x-3 gap-y-1.5 text-[13px]">
        <span className="text-label-2">On the 30 it learned from</span>
        <span className="h-2 rounded-full bg-fill">
          <span className="block h-2 rounded-full" style={{ width: bar(e.train), background: "var(--green)" }} />
        </span>
        <span className="tabular-nums">{e.train.toFixed(2)} mpg</span>
        <span className="text-label-2">On the 10 kept back</span>
        <span className="h-2 rounded-full bg-fill">
          <span className="block h-2 rounded-full" style={{ width: bar(e.test), background: "var(--orange)" }} />
        </span>
        <span className="tabular-nums">{e.test.toFixed(2)} mpg</span>
      </div>
      <p className="mt-2 text-[13px] leading-snug" aria-live="polite">
        {verdict}
      </p>
    </div>
  );
}

// ---------- k-means, one step at a time ----------

const GROUP_COLOURS = ["var(--accent)", "var(--orange)", "var(--green)"];

function KMeansSteps() {
  // `phase`: what the next click does. Each click is one half of a round: give the dots to centres, or move the centres.
  const [state, setState] = useState(() => ({ centres: KMEANS_START, labels: null as number[] | null, rounds: 0, phase: "assign" as "assign" | "move" }));
  const { centres, labels, rounds, phase } = state;
  const sx = (x: number) => PAD + ((x + 3) / 6) * (W - 2 * PAD);
  const sy = (y: number) => H / 2 - (y / 3) * (H / 2 - 12);
  const spread = labels ? spreadOf(BLOBS, labels, centres) : null;
  const settled = labels !== null && phase === "assign" && assign(BLOBS, centres).every((l, i) => l === labels[i]);
  const step = () =>
    setState((s) =>
      s.phase === "assign"
        ? { ...s, labels: assign(BLOBS, s.centres), phase: "move" }
        : { ...s, centres: moveCentres(BLOBS, s.labels!, s.centres), phase: "assign", rounds: s.rounds + 1 },
    );
  const said =
    labels === null
      ? "Three centres (the crosses) start in the top left. No dot belongs to any group yet. Click Step."
      : settled
        ? `Done after ${rounds} rounds: a new round would change nothing. Each cloud is one group, and no one told k-means where the clouds were.`
        : phase === "move"
          ? "Each dot took the colour of its nearest centre. Next: each centre moves to the middle of its dots."
          : "The centres moved to the middle of their dots. Next: each dot picks its nearest centre again.";
  return (
    <div>
      <p className="text-[13px] leading-snug text-label-2">
        K-means repeats two steps: give each dot to its nearest centre, then move each centre to the middle of its dots. Watch the groups find the three clouds by themselves.
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 w-full max-w-[520px]" role="img" aria-label="Dots in three clouds, and three group centres">
        {BLOBS.map((p, i) => (
          <circle key={i} cx={sx(p.x)} cy={sy(p.y)} r={4} fill={labels ? GROUP_COLOURS[labels[i]!] : "currentColor"} className="text-label-2" opacity={0.85} />
        ))}
        {centres.map((c, i) => (
          <g key={`c${i}`} stroke={GROUP_COLOURS[i]} strokeWidth={3.5} strokeLinecap="round">
            <line x1={sx(c.x) - 8} y1={sy(c.y) - 8} x2={sx(c.x) + 8} y2={sy(c.y) + 8} />
            <line x1={sx(c.x) - 8} y1={sy(c.y) + 8} x2={sx(c.x) + 8} y2={sy(c.y) - 8} />
          </g>
        ))}
      </svg>
      <p className="mt-2 text-[13px] leading-snug" aria-live="polite">
        {said} {spread !== null && <span className="text-label-2 tabular-nums">Spread: {spread.toFixed(1)}.</span>}
      </p>
      <div className="mt-3 flex gap-2">
        <Button size="small" variant="primary" onClick={step} disabled={settled}>
          Step
        </Button>
        <Button size="small" onClick={() => setState({ centres: KMEANS_START, labels: null, rounds: 0, phase: "assign" })}>
          Start Again
        </Button>
      </div>
    </div>
  );
}

// ---------- where to draw the line: spam caught against messages lost ----------

function Threshold() {
  const [i, setI] = useState(SPAM_LINES.findIndex((l) => l[0] === 0.5));
  const [line, caught, blocked] = SPAM_LINES[i]!;
  const missed = SPAM_TOTAL - caught;
  const bar = (v: number, of: number) => `${Math.min(100, (v / of) * 100)}%`;
  const said =
    blocked === 0
      ? `No message from a friend is lost. The price: ${missed} spam texts get through.`
      : caught >= 155
        ? `It catches almost all spam, and blocks ${blocked} normal messages: on a real phone, ${blocked} texts you never see.`
        : `A middle way: ${missed} spam texts get through, and ${blocked} normal message${blocked === 1 ? " is" : "s are"} lost.`;
  return (
    <div>
      <p className="text-[13px] leading-snug text-label-2">
        The filter gives each message a chance of being spam. You choose the line: above it, the message is blocked. These are the Spam Catcher course's real test messages, 163 of them spam.
      </p>
      <Slider label="Block when the chance is over" min={0} max={SPAM_LINES.length - 1} step={1} value={i} onChange={setI} show={String(line)} />
      <div className="mt-3 grid max-w-[520px] grid-cols-[170px_1fr_70px] items-center gap-x-3 gap-y-1.5 text-[13px]">
        <span className="text-label-2">Spam caught</span>
        <span className="h-2 rounded-full bg-fill">
          <span className="block h-2 rounded-full" style={{ width: bar(caught, SPAM_TOTAL), background: "var(--green)" }} />
        </span>
        <span className="tabular-nums">{caught} of {SPAM_TOTAL}</span>
        <span className="text-label-2">Normal messages blocked</span>
        <span className="h-2 rounded-full bg-fill">
          <span className="block h-2 rounded-full" style={{ width: bar(blocked, 94), background: "var(--orange)" }} />
        </span>
        <span className="tabular-nums">{blocked}</span>
      </div>
      <p className="mt-2 text-[13px] leading-snug" aria-live="polite">
        {said}
      </p>
      <p className="mt-2 text-[13px] leading-snug text-label-2">No line is right for everyone. For a phone, a lost text from a friend is often worse than one more spam.</p>
    </div>
  );
}

// ---------- how alike two texts are ----------

function Alike() {
  const [a, setA] = useState([2, 1]);
  const [b, setB] = useState([1, 2]);
  const c = cosine(a, b);
  const size = 200, o = 24, unit = (size - 2 * o) / 3;
  const tip = (v: number[]) => ({ x: o + v[0]! * unit, y: size - o - v[1]! * unit });
  const angle = c === null ? null : Math.round((Math.acos(Math.min(1, c)) * 180) / Math.PI);
  const said =
    c === null
      ? "A text with no words has no direction: give it a count."
      : c > 0.999
        ? "1.00: the same direction. Same words in the same mix, even if one text is longer."
        : c < 0.001
          ? "0.00: no word in common. The arrows are at a right angle."
          : c > 0.8
            ? "Very alike: mostly the same words, in a similar mix."
            : "Somewhat alike: they share a word, in a different mix.";
  const arrow = (v: number[], colour: string, label: string) => {
    const t = tip(v);
    return (
      <g>
        <line x1={o} y1={size - o} x2={t.x} y2={t.y} stroke={colour} strokeWidth={3} strokeLinecap="round" />
        <circle cx={t.x} cy={t.y} r={4.5} fill={colour} />
        <text x={t.x + 6} y={t.y - 6} fontSize={13} fill={colour}>
          {label}
        </text>
      </g>
    );
  };
  return (
    <div>
      <p className="text-[13px] leading-snug text-label-2">
        Each text is an arrow: how many times it says &ldquo;dragon&rdquo; (across) and &ldquo;detective&rdquo; (up). Cosine similarity is about the angle between two arrows, not their length: a long text and a short one with the same words point the same way.
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-5">
        <svg width={size} height={size} role="img" aria-label="Two texts as arrows">
          <line x1={o} y1={size - o} x2={size - 8} y2={size - o} stroke="currentColor" className="text-label-2" />
          <line x1={o} y1={size - o} x2={o} y2={8} stroke="currentColor" className="text-label-2" />
          <text x={size - 8} y={size - 8} textAnchor="end" fontSize={12} className="fill-current text-label-2">dragon</text>
          <text x={o + 4} y={14} fontSize={12} className="fill-current text-label-2">detective</text>
          {arrow(a, "var(--accent)", "A")}
          {arrow(b, "var(--orange)", "B")}
        </svg>
        <div className="min-w-[240px] flex-1">
          <Slider label="A: dragon" min={0} max={3} step={1} value={a[0]!} onChange={(v) => setA([v, a[1]!])} show={String(a[0])} />
          <Slider label="A: detective" min={0} max={3} step={1} value={a[1]!} onChange={(v) => setA([a[0]!, v])} show={String(a[1])} />
          <Slider label="B: dragon" min={0} max={3} step={1} value={b[0]!} onChange={(v) => setB([v, b[1]!])} show={String(b[0])} />
          <Slider label="B: detective" min={0} max={3} step={1} value={b[1]!} onChange={(v) => setB([b[0]!, v])} show={String(b[1])} />
        </div>
      </div>
      <p className="mt-2 text-[13px] leading-snug tabular-nums" aria-live="polite">
        {c !== null && <b>{c.toFixed(2)}</b>} {angle !== null && <span className="text-label-2">(an angle of {angle}°) </span>}
        {said}
      </p>
    </div>
  );
}

// ---------- temperature: careful or bold ----------

function Temperature() {
  const [t, setT] = useState(1);
  const chances = withTemperature(NEXT_AFTER.map(([, c]) => c), t);
  const said =
    t < 0.4
      ? "Very careful: c almost always wins. Safe, and it will say the same things again and again."
      : t <= 1.05
        ? t < 0.95 ? "Careful: the likely letters get likelier." : "1.0: the chances the model learned, as they are."
        : t < 2
          ? "Bold: unlikely letters get more of a chance. More surprises, more mistakes."
          : "Very bold: almost a coin toss between letters. Wild, made-up words.";
  return (
    <div>
      <p className="text-[13px] leading-snug text-label-2">
        The model has written &ldquo;the dete&rdquo;. These are its chances for the next character. Temperature changes them just before the pick, without training again.
      </p>
      <div className="mt-3 flex max-w-[520px] flex-col gap-1.5 text-[13px]">
        {NEXT_AFTER.map(([ch], i) => (
          <div key={ch} className="grid grid-cols-[24px_1fr_56px] items-center gap-3">
            <span className="font-mono font-semibold">{ch}</span>
            <span className="h-3 rounded-full bg-fill">
              <span className="block h-3 rounded-full" style={{ width: `${chances[i]! * 100}%`, background: i === 0 ? "var(--accent)" : "var(--orange)" }} />
            </span>
            <span className="tabular-nums">{(chances[i]! * 100).toFixed(0)}%</span>
          </div>
        ))}
      </div>
      <Slider label="Temperature" min={0.2} max={3} step={0.1} value={t} onChange={setT} show={t.toFixed(1)} />
      <p className="mt-2 text-[13px] leading-snug" aria-live="polite">
        {said}
      </p>
    </div>
  );
}
