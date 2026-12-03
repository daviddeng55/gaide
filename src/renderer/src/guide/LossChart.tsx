// The live loss chart (step 3): training and test loss for each epoch, drawn as metrics.jsonl grows. Used on the card
// and in Gaide's window. With an overfitting alert, a dashed line marks the epoch with the lowest test loss.
type Point = { epoch: number; train?: number; test?: number };

const W = 312;
const H = 140;
const LEFT = 30;
const RIGHT = 6;
const TOP = 8;
const BOTTOM = 18;

export function LossChart({ points, best }: { points: Point[]; best?: number }) {
  const epochs = points.map((p) => p.epoch);
  const losses = points.flatMap((p) => [p.train, p.test]).filter((v): v is number => v !== undefined);
  const [e0, e1] = [Math.min(...epochs), Math.max(...epochs)];
  const top = Math.max(...losses) * 1.05;
  const bottom = Math.min(0, Math.min(...losses));
  const x = (e: number) => LEFT + (e1 === e0 ? 0 : ((e - e0) / (e1 - e0)) * (W - LEFT - RIGHT));
  const y = (v: number) => TOP + (1 - (v - bottom) / (top - bottom || 1)) * (H - TOP - BOTTOM);
  const line = (key: "train" | "test") =>
    points
      .filter((p) => p[key] !== undefined)
      .map((p) => `${x(p.epoch).toFixed(1)},${y(p[key]!).toFixed(1)}`)
      .join(" ");
  // currentColor: readable on the dark card and in the light window.
  const label = { fontSize: 10, fill: "currentColor", fillOpacity: 0.5 };
  return (
    <div>
      <svg width="100%" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Loss for epochs ${e0} to ${e1}: training loss and test loss`}>
        <line x1={LEFT} y1={H - BOTTOM} x2={W - RIGHT} y2={H - BOTTOM} stroke="currentColor" strokeOpacity={0.18} />
        <line x1={LEFT} y1={TOP} x2={LEFT} y2={H - BOTTOM} stroke="currentColor" strokeOpacity={0.18} />
        <text x={0} y={TOP + 6} {...label}>
          {top.toPrecision(2)}
        </text>
        <text x={0} y={H - BOTTOM} {...label}>
          {bottom.toPrecision(2)}
        </text>
        <text x={LEFT} y={H - 4} {...label}>
          epoch {e0}
        </text>
        <text x={W - RIGHT} y={H - 4} textAnchor="end" {...label}>
          {e1}
        </text>
        {best !== undefined && (
          <>
            <line x1={x(best)} y1={TOP} x2={x(best)} y2={H - BOTTOM} stroke="var(--green)" strokeDasharray="3 3" />
            <text x={x(best) + 4} y={TOP + 9} fontSize={10} fill="var(--green)">
              lowest test loss: {best}
            </text>
          </>
        )}
        <polyline fill="none" stroke="var(--accent)" strokeWidth={2.2} strokeLinejoin="round" points={line("train")} />
        <polyline fill="none" stroke="var(--orange)" strokeWidth={2.2} strokeLinejoin="round" points={line("test")} />
      </svg>
      <div style={{ display: "flex", gap: 12, fontSize: 12, marginTop: 2 }}>
        <span>
          <i style={{ display: "inline-block", width: 14, height: 3, borderRadius: 2, background: "var(--accent)", verticalAlign: "middle", marginRight: 4 }} />
          training loss
        </span>
        <span>
          <i style={{ display: "inline-block", width: 14, height: 3, borderRadius: 2, background: "var(--orange)", verticalAlign: "middle", marginRight: 4 }} />
          test loss
        </span>
      </div>
    </div>
  );
}
