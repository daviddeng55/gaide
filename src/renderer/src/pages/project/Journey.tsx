// The project as a path of parts (milestones), each with its own calm colour, and an icon for what kind of step it is.
// The colour is the part's identity: its segment on the path, the step's icon tile, and the tint behind the page.
import type { CSSProperties } from "react";
import { AppWindow, Download, FileCode2, GitBranch, Globe, Monitor, MousePointerClick, Sparkles, Terminal, type LucideIcon } from "lucide-react";
import type { RunnerView } from "../../../../shared/ipc.ts";
import type { Check, Step } from "../../../../shared/plan.ts";

/** Calm hues, one per part, in order. Each holds 3:1 against white for icons and the path. */
/** One look: every part in the same ink. The accent colour is kept for the main button. */
const HUES = ["#1d1d1f"];

type Part = { title: string; steps: RunnerView["steps"]; hue: string };

/** The steps grouped into their parts, in plan order. */
export function partsOf(steps: RunnerView["steps"]): Part[] {
  const parts: Part[] = [];
  for (const s of steps) {
    const last = parts.at(-1);
    if (last && last.title === s.milestone) last.steps.push(s);
    else parts.push({ title: s.milestone, steps: [s], hue: HUES[parts.length % HUES.length] });
  }
  return parts;
}

/** The part a step is in (its index), and that part's colour as a CSS variable for the page. */
export function partOf(steps: RunnerView["steps"], stepId: string | undefined) {
  const parts = partsOf(steps);
  const i = Math.max(0, parts.findIndex((p) => p.steps.some((s) => s.id === stepId)));
  return { parts, index: i, part: parts[i], style: { "--part": parts[i]?.hue ?? HUES[0] } as CSSProperties };
}

/**
 * The path: one segment per part, as wide as its share of the steps. Finished parts are filled with their colour,
 * the current one fills as its steps tick off (a dot marks where you are), the rest wait in a faint tint.
 */
export function Journey({ steps, currentId }: { steps: RunnerView["steps"]; currentId?: string }) {
  const { parts, index } = partOf(steps, currentId);
  const at = steps.findIndex((s) => s.id === currentId);
  const left = (p: Part) => p.steps.filter((s) => s.status === "todo").length;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-4 text-[13px]">
        <p className="min-w-0 truncate text-label-2">
          Part {index + 1} of {parts.length} · <span className="font-normal text-label">{parts[index]?.title}</span>
        </p>
        {at >= 0 && (
          <p className="shrink-0 text-label-2 tabular-nums">
            Step {at + 1} of {steps.length}
          </p>
        )}
      </div>
      <ol className="journey mt-2" aria-label={`Part ${index + 1} of ${parts.length}`}>
        {parts.map((p, i) => {
          const done = p.steps.length - left(p);
          const state = i < index || left(p) === 0 ? "done" : i === index ? "now" : "todo";
          const pct = state === "done" ? 100 : state === "now" ? (done / p.steps.length) * 100 : 0;
          return (
            <li
              key={`${i}-${p.title}`}
              className="journey-part"
              data-state={state}
              style={{ flexGrow: p.steps.length, "--part": p.hue, "--pct": `${pct}%` } as CSSProperties}
              title={`${p.title}: ${done} of ${p.steps.length} done`}
            >
              <span className="journey-fill" />
              {state === "now" && <span className="journey-dot" aria-hidden />}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

const ICONS: Record<Exclude<Check["kind"], "all" | "any">, LucideIcon> = {
  command: Terminal,
  file: FileCode2,
  http: Globe,
  git: GitBranch,
  app: AppWindow,
  download: Download,
  window: Monitor,
  codingAi: Sparkles,
  confirm: MousePointerClick,
};

function iconFor(check: Check): LucideIcon {
  if (check.kind === "all" || check.kind === "any") return check.checks[0] ? iconFor(check.checks[0]) : MousePointerClick;
  return ICONS[check.kind];
}

/** What kind of step this is (a command, a file, a page…), drawn in the part's colour. */
export function StepIcon({ step }: { step?: Step }) {
  const Icon = step ? (step.owner === "codingAi" ? Sparkles : iconFor(step.check)) : MousePointerClick;
  return (
    <span className="step-icon" aria-hidden>
      <Icon size={18} strokeWidth={1.75} />
    </span>
  );
}
