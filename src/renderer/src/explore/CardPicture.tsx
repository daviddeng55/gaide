// The picture on the card (step 6): a still version of an Ideas picture (Explore.tsx), drawn from the same tested
// data (shared/explore.ts). The overlay card takes no slider or drag, so it shows two states side by side; "Try It"
// opens the moving one in Gaide's window.
import type { ConceptId } from "../../../shared/concepts.ts";
import { BOOT, bendNet, CARS, convolve, FILTERS, SPLIT } from "../../../shared/explore.ts";

const W = 235;
const H = 140;
const carX = (x: number) => 14 + ((x - 1.7) / (4.7 - 1.7)) * (W - 28);
const carY = (y: number) => H - 14 - ((Math.max(5, Math.min(52, y)) - 5) / 47) * (H - 40);

function Panel({ title, children, x = 0 }: { title: string; children: React.ReactNode; x?: number }) {
  return (
    <g transform={`translate(${x} 0)`}>
      <rect width={W} height={H} rx={10} fill="rgb(0 0 0 / 0.035)" />
      <text x={12} y={19} fontSize={11.5} fontWeight={600} fill="rgb(0 0 0 / 0.6)">
        {title}
      </text>
      {children}
    </g>
  );
}

/** The cars, each a dot: `test` ones orange; `only` leaves the others out. */
function Cars({ test, only }: { test?: (i: number) => boolean; only?: (i: number) => boolean }) {
  return CARS.map(([x, y], i) => (only && !only(i) ? null : <circle key={i} cx={carX(x)} cy={carY(y)} r={3} fill={test?.(i) ? "var(--orange)" : "rgb(0 0 0 / 0.55)"} />));
}

function curve(f: (x: number) => number) {
  return Array.from({ length: 81 }, (_, i) => 1.7 + i * 0.0375)
    .map((x, i) => `${i ? "L" : "M"}${carX(x).toFixed(1)},${carY(f(x)).toFixed(1)}`)
    .join(" ");
}

function Bends() {
  const straight = bendNet(1);
  const bent = bendNet(4);
  return (
    <svg width="100%" viewBox={`0 0 ${2 * W + 20} ${H}`} role="img" aria-label="Real cars, weight against mpg: a straight line without ReLU, a bending line with it">
      <Panel title="Without ReLU: one straight line">
        <Cars />
        <path d={curve(straight.at)} fill="none" stroke="var(--accent)" strokeWidth={2.4} />
      </Panel>
      <Panel title="With ReLU: it bends to fit" x={W + 20}>
        <Cars />
        <path d={curve(bent.at)} fill="none" stroke="var(--accent)" strokeWidth={2.4} />
      </Panel>
    </svg>
  );
}

function Filter() {
  const px = 8;
  const out = convolve(BOOT, FILTERS.vertical.k);
  const peak = Math.max(...out.flat().map(Math.abs)) || 1;
  const [r0, c0] = [5, 3];
  return (
    <svg width="100%" viewBox={`0 0 ${2 * W + 20} ${H}`} role="img" aria-label="A 3 by 3 filter on a picture of a boot, and the map of up-and-down edges it makes">
      <Panel title="A 3×3 filter on the picture">
        {BOOT.map((row, r) => row.map((v, c) => <rect key={`${r}-${c}`} x={62 + c * px} y={26 + r * px} width={px - 0.5} height={px - 0.5} fill={`rgb(0 0 0 / ${0.06 + v * 0.8})`} />))}
        <rect x={62 + c0 * px - 1} y={26 + r0 * px - 1} width={3 * px + 1.5} height={3 * px + 1.5} fill="none" stroke="var(--orange)" strokeWidth={2} />
      </Panel>
      <Panel title="What it finds: up-and-down edges" x={W + 20}>
        {out.map((row, r) => row.map((v, c) => <rect key={`${r}-${c}`} x={70 + c * px} y={34 + r * px} width={px - 0.5} height={px - 0.5} fill={v >= 0 ? `color-mix(in srgb, var(--accent) ${Math.round((v / peak) * 90)}%, transparent)` : `color-mix(in srgb, var(--orange) ${Math.round((-v / peak) * 90)}%, transparent)`} />))}
        <rect x={70 + c0 * px - 1} y={34 + r0 * px - 1} width={px + 1.5} height={px + 1.5} fill="none" stroke="var(--orange)" strokeWidth={2} />
      </Panel>
    </svg>
  );
}

function KeepBack() {
  const test = SPLIT.filter((s) => s.test).length;
  return (
    <svg width="100%" viewBox={`0 0 ${2 * W + 20} ${H}`} role="img" aria-label="Cars split into training cars and test cars kept back">
      <Panel title={`Train: ${SPLIT.length - test} cars the model learns from`}>
        <Cars only={(i) => !SPLIT[i]!.test} />
      </Panel>
      <Panel title={`All ${SPLIT.length}: the ${test} test cars in orange`} x={W + 20}>
        <Cars test={(i) => SPLIT[i]!.test} />
      </Panel>
    </svg>
  );
}

/** The words over the picture: what it shows, in one or two sentences. */
export const CARD_PICTURE_SAYS: Partial<Record<ConceptId, string>> = {
  network: "Claude added a ReLU. It lets the network bend: without it, all the layers together are still one straight line.",
  conv: "Claude added a Conv2d layer. Each filter slides over the picture and lights up where it finds its pattern, here an up-and-down edge.",
  split: "Claude split the data. The test rows stay away from training, so the test shows how the model does on data it never saw.",
};

export function CardPicture({ id }: { id: ConceptId }) {
  if (id === "network") return <Bends />;
  if (id === "conv") return <Filter />;
  return <KeepBack />;
}
