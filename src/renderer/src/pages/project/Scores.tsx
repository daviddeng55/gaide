// The learner's own scores, run by run (core/scores.ts): one row per run, its bar and its number. An error is better
// when lower, an accuracy when higher. Scores in different units (mpg, then taste points on new data) get a section
// each, with its own scale and its own best: they are never compared. A score far off the others (a learning rate 100
// times too small: 22.10 mpg against about 2) is cut at the edge, with its real number, so the others still show their
// differences.
import type { PlanView } from "../../../../shared/ipc.ts";
import { Group } from "../../ui.tsx";

type Row = PlanView["scores"][number];

export function Scores({ scores: all, last }: { scores: PlanView["scores"]; last?: number }) {
  if (!all.length) return null;
  // One kind per chart: errors, or accuracies (the kind the project saved first).
  const lower = all[0]!.lowerIsBetter;
  const kept = all.filter((s) => s.lowerIsBetter === lower);
  const shown = last ? kept.slice(-last) : kept;
  // A run that saved two scores (a baseline and a network): each row says which.
  const twice = new Set(shown.filter((s, i) => shown.findIndex((x) => x.step === s.step) !== i).map((s) => s.step));
  const units = [...new Set(shown.map((s) => s.unit ?? ""))];
  return (
    <Group
      title="Your Scores, Run by Run"
      footer={lower ? "Each run’s error on data the model never saw. Lower is better." : "Each run’s accuracy on data the model never saw. Higher is better."}
    >
      <div className="flex flex-col gap-3 px-3.5 py-3">
        {units.map((u) => (
          <Section key={u} rows={shown.filter((s) => (s.unit ?? "") === u)} unit={u} heading={units.length > 1} lower={lower} twice={twice} />
        ))}
      </div>
    </Group>
  );
}

function Section({ rows, unit, heading, lower, twice }: { rows: Row[]; unit: string; heading: boolean; lower: boolean; twice: Set<string> }) {
  const values = rows.map((s) => s.value);
  const best = lower ? Math.min(...values) : Math.max(...values);
  // The scale: the largest score, unless one is more than 3 times the middle one (then it is cut at the edge).
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted[Math.floor(sorted.length / 2)]!;
  const top = Math.max(...values.filter((v) => !(middle > 0 && v > middle * 3)), middle) || 1;
  const what = (s: Row) => (twice.has(s.step) ? `${s.step} · ${s.label.replace(/\s*(error|accuracy)$/, "").replace(/^net$/, "network")}` : s.step);
  return (
    <div>
      {heading && unit && <p className="mb-1.5 text-[12px] font-semibold text-label-2">In {unit}</p>}
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(80px,1.2fr)_auto] items-center gap-x-3 gap-y-1.5 text-[12.5px]">
        {rows.map((s, i) => {
          const cut = s.value > top;
          const isBest = rows.length > 1 && s.value === best;
          return (
            <div key={i} className="contents" title={`${what(s)}: ${s.value.toFixed(2)}${unit ? ` ${unit}` : ""}${cut ? " (off the scale)" : ""}`}>
              <span className="truncate text-label-2">{what(s)}</span>
              <span className="relative h-2 rounded-full bg-fill">
                <span
                  className="absolute inset-y-0 left-0 rounded-full"
                  style={{ width: `${Math.max(2, (Math.min(s.value, top) / top) * 100)}%`, background: "var(--accent)", opacity: isBest ? 1 : 0.55 }}
                />
                {/* Off the scale: a break in the bar, so its length isn't read as the real size. */}
                {cut && <span className="absolute inset-y-[-2px] right-3 w-[3px] -skew-x-12 bg-[var(--bg,white)]" />}
              </span>
              <span className="flex items-center gap-1.5 whitespace-nowrap tabular-nums">
                {s.value.toFixed(2)}
                {isBest && (
                  <span className="flex items-center gap-1 text-label-2">
                    <span className="h-1.5 w-1.5 rounded-full" style={{ background: "var(--green)" }} aria-hidden />
                    best
                  </span>
                )}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
