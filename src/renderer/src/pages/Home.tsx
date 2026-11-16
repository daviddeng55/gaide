// Home: continue where you left off, or start something new (PRD §5.1, §5.6). The page is a workshop lit by a
// hologram. Gaide's name and what it does are on top. In the middle the project you're on floats over a projector,
// taken apart: each milestone is a plate, each step is a peg on it. A glass screen on the left takes you back to it
// (Continue); the screen on the right is the plan.
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import type { ProjectSummary, RunnerView } from "../../../shared/ipc.ts";
import { useGuide, useHome, type Route } from "../hooks.ts";
import { Button, Confirm, cx, Dot, MoreMenu, Toolbar } from "../ui.tsx";

type Go = (r: Route | string) => void;

const ago = (iso: string) => {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 90) return "Just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  const d = Math.round(s / 86400);
  return d === 1 ? "Yesterday" : `${d} days ago`;
};

/** The folder's own name ("send-log-2"): the part that tells two projects apart. */
const folderName = (path: string) =>
  path.split("/").filter(Boolean).at(-1) ?? path;

const reducedMotion = () =>
  document.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches;

export default function Home({ go }: { go: Go }) {
  const home = useHome();
  const guide = useGuide();
  const [removing, setRemoving] = useState<ProjectSummary | null>(null);
  const hasProjects = !!home?.projects.length;
  const toolbar = (
    <Toolbar
      title="Home"
      actions={
        hasProjects && <Button onClick={() => go("new")}>New Project</Button>
      }
    />
  );
  if (!home) return <div className="sheet">{toolbar}</div>;

  const open = (p: ProjectSummary) =>
    go({ page: "project", id: p.id, tab: "now" });
  const current = home.projects.find((p) => p.active) ?? home.projects[0];
  // The step list is the active project's: it's only the path of the project shown here when that's the same one.
  const run =
    guide?.run && guide.run.projectId === current?.id ? guide.run : null;
  const guiding = !!guide?.started && !!run && !run.paused && !run.finished;

  return (
    <div className="sheet">
      {toolbar}
      {!home.aiReady && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-center gap-x-1.5 border-b border-sep px-6 py-2.5 text-center text-[12.5px] text-label-2"
        >
          Connect an AI to get project ideas and explanations of your code.
          <button className="sheet-link" onClick={() => go("settings")}>
            Open Settings
          </button>
        </div>
      )}
      <div className="sheet-body">
        <Backdrop />
        {!hasProjects ? (
          <Welcome go={go} />
        ) : (
          <Sheet
            project={current}
            parts={partsOf(current, run)}
            guiding={guiding}
            onOpen={open}
            onPlan={() => go({ page: "project", id: current.id, tab: "plan" })}
            onRemove={setRemoving}
          />
        )}
      </div>

      <Confirm
        open={!!removing}
        title={`Remove “${removing?.title}”?`}
        confirmLabel="Remove"
        danger
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          if (removing) void window.api.projects.remove(removing.id);
          setRemoving(null);
        }}
      >
        Its plan and progress in Gaide are deleted. The project folder and your
        code stay where they are.
      </Confirm>
    </div>
  );
}

// ---------- the plan as parts ----------

type Seg = "done" | "skipped" | "now" | "todo";
/** One milestone: a plate in the figure, a row in the parts list. A step's title is null when only the counts are known. */
type Part = { title: string; steps: { title: string | null; seg: Seg }[] };

/** The plan, milestone by milestone: from the guide's live step list when it runs this project, else from the saved plan. */
function partsOf(p: ProjectSummary, run: RunnerView | null): Part[] {
  const live = run?.steps.length ? run.steps : null;
  const steps = live ?? p.steps;
  const at =
    live && run?.current ? live.findIndex((s) => s.id === run.current!.id) : -1;
  const now = at >= 0 ? at : steps.findIndex((s) => s.status === "todo");
  const parts: Part[] = [];
  steps.forEach((s, i) => {
    if (parts.at(-1)?.title !== s.milestone)
      parts.push({ title: s.milestone, steps: [] });
    parts
      .at(-1)!
      .steps.push({ title: s.title, seg: i === now ? "now" : s.status });
  });
  return parts;
}

const isBuilt = (p: Part) =>
  p.steps.every((s) => s.seg === "done" || s.seg === "skipped");
const isCurrent = (p: Part) => p.steps.some((s) => s.seg === "now");
/** Nothing done on it yet: drawn in broken lines. */
const isNext = (p: Part) => p.steps.every((s) => s.seg === "todo");
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

// ---------- the sheet ----------

function Sheet({
  project,
  parts,
  guiding,
  onOpen,
  onPlan,
  onRemove,
}: {
  project: ProjectSummary;
  parts: Part[];
  guiding: boolean;
  onOpen: (p: ProjectSummary) => void;
  onPlan: () => void;
  onRemove: (p: ProjectSummary) => void;
}) {
  const finished = !project.currentStep;
  const total = parts.reduce((n, m) => n + m.steps.length, 0);
  const at = parts.findIndex(isCurrent);
  const before =
    at < 0
      ? 0
      : parts.slice(0, at).reduce((n, m) => n + m.steps.length, 0) +
        parts[at].steps.findIndex((s) => s.seg === "now");
  const pct =
    project.total > 0
      ? Math.round(
          (Math.min(project.done, project.total) / project.total) * 100,
        )
      : 0;
  const shownPct = useCountUp(pct);
  const size =
    project.title.length <= 14
      ? "sheet-title-l"
      : project.title.length <= 26
        ? "sheet-title-m"
        : "sheet-title-s";
  return (
    <div className="holo">
      <Brand />

      {/* Left screen: the project you were on, to go back to. */}
      <section
        className="holo-panel holo-left"
        aria-label="Continue your project"
      >
        <header className="holo-panel-bar">
          <span className="caps">
            {guiding && <Dot state="live" />}
            {guiding
              ? "Guiding now"
              : finished
                ? "Finished"
                : project.done
                  ? "Continue your project"
                  : "Ready to start"}
          </span>
          <MoreMenu
            label={`More for ${project.title}`}
            items={[
              {
                label: "Remove from Gaide…",
                destructive: true,
                onSelect: () => onRemove(project),
              },
            ]}
          />
        </header>
        <h2 className={cx("sheet-title", size)}>{project.title}</h2>
        {project.pitch && <p className="holo-pitch">{project.pitch}</p>}

        <div className="holo-meter">
          <b>{shownPct}%</b>
          <span className="sheet-num">
            {project.done} of {project.total} steps
          </span>
        </div>
        {project.total > 0 && (
          <div
            className="holo-bar"
            role="progressbar"
            aria-valuenow={pct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Progress"
          >
            <i style={{ width: `${pct}%` }} />
          </div>
        )}

        <div className="holo-next">
          <p className="caps">
            {finished
              ? "Done"
              : at >= 0 && total > 0
                ? `Next · step ${before + 1} of ${total}`
                : "Next"}
          </p>
          <p className="sheet-step">
            {project.currentStep ?? "Every step is done."}
          </p>
          {at >= 0 && parts.length > 1 && (
            <p className="sheet-where">
              Part {at + 1}, {parts[at].title}
            </p>
          )}
        </div>

        <button className="sheet-go holo-go" onClick={() => onOpen(project)}>
          {finished
            ? "Open Project"
            : project.done
              ? "Continue Project"
              : "Start Project"}
          <ArrowRight size={16} strokeWidth={2.25} aria-hidden />
        </button>
        <p className="holo-meta">
          {ago(project.updatedAt)}
          {project.folder && <> · {folderName(project.folder)}</>}
          {" · "}
          <button className="sheet-link" onClick={onPlan}>
            See the plan
          </button>
        </p>
      </section>

      {/* The middle: the project as a hologram, taken apart. */}
      <div className="holo-stage">
        <Figure
          parts={parts}
          label={`${project.title}: ${project.done} of ${project.total} steps done`}
        />
      </div>

      {/* Right screen: the plan. */}
      <section className="holo-panel holo-right" aria-label="The plan">
        <PartsList parts={parts} />
      </section>
    </div>
  );
}

/** The name of the app and what it does: the top of the page. */
function Brand() {
  return (
    <header className="holo-brand">
      <h1>Gaide</h1>
      <p>
        Build a real project, one step at a time. Gaide shows you the next step
        on your screen, from the first idea to a live link.
      </p>
    </header>
  );
}

/** No projects yet: what Gaide does, the two ways in, and how it goes from there. */
function Welcome({ go }: { go: Go }) {
  const todo = (n: number) =>
    Array.from({ length: n }, () => ({ title: null, seg: "todo" as Seg }));
  const stages = [
    {
      title: "Pick",
      steps: todo(3),
      what: "Tell Gaide what you like. It suggests three projects you can finish in a few weeks.",
    },
    {
      title: "Build",
      steps: todo(5),
      what: "You build with an AI coding tool (Claude Code or Codex). The guide points at each next step on your screen.",
    },
    {
      title: "Finish",
      steps: todo(2),
      what: "It goes online. You get a live link, a README and a line for your resume.",
    },
  ];
  return (
    <div className="holo">
      <Brand />

      <section className="holo-panel holo-left" aria-label="Start here">
        <header className="holo-panel-bar">
          <span className="caps">Start here</span>
        </header>
        <h2 className="sheet-title sheet-title-m">Your first project</h2>
        <p className="holo-pitch">
          Pick a project you like. Gaide shows you each step until it is online.
        </p>
        <button className="sheet-go holo-go" onClick={() => go("new")}>
          New Project
          <ArrowRight size={16} strokeWidth={2.25} aria-hidden />
        </button>
        <button
          className="sheet-go sheet-go-2 holo-go"
          onClick={async () =>
            go({
              page: "project",
              id: await window.api.projects.startSetup(),
              tab: "now",
            })
          }
        >
          Set Up My Mac First
        </button>
        <p className="holo-meta">
          Setup checks for Git, Node, VS Code, GitHub and your coding AI, and
          helps you add what is missing. It does not need the AI.
        </p>
      </section>

      <div className="holo-stage">
        <Figure
          parts={stages}
          label="A project in three parts: pick, build, finish"
        />
      </div>

      <section className="holo-panel holo-right" aria-label="How it goes">
        <div className="sheet-parts">
          <h3 className="caps">How it goes</h3>
          <table>
            <thead>
              <tr>
                <th>No.</th>
                <th>Part</th>
              </tr>
            </thead>
            <tbody>
              {stages.map((s, i) => (
                <tr key={s.title}>
                  <td>{i + 1}</td>
                  <td>
                    <span className="font-semibold">{s.title}</span>
                    <span className="mt-0.5 block text-[12.5px] text-label-2">
                      {s.what}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

// ---------- the parts list ----------

/** The plan as a table: one row for each milestone, and every step of the one you're on, with its full name. */
function PartsList({ parts }: { parts: Part[] }) {
  let n = 0;
  return (
    <section className="sheet-parts">
      <h3 className="caps">The plan</h3>
      <table>
        <thead>
          <tr>
            <th>No.</th>
            <th>Part</th>
            <th>Steps</th>
          </tr>
        </thead>
        <tbody>
          {parts.map((m, i) => {
            const from = n;
            n += m.steps.length;
            const done = m.steps.filter(
              (s) => s.seg === "done" || s.seg === "skipped",
            ).length;
            const cur = isCurrent(m);
            const named = cur
              ? m.steps
                  .map((s, k) => ({ ...s, no: from + k + 1 }))
                  .filter((s) => s.title)
              : [];
            return [
              <tr
                key={i}
                data-s={cur ? "now" : isBuilt(m) ? "done" : "todo"}
                data-open={named.length ? "" : undefined}
              >
                <td>{i + 1}</td>
                <td>{m.title}</td>
                <td>
                  {isBuilt(m)
                    ? "done"
                    : done
                      ? `${done} of ${m.steps.length}`
                      : plural(m.steps.length, "step")}
                </td>
              </tr>,
              ...named.map((s, k) => (
                <tr
                  key={`${i}-${s.no}`}
                  className="sheet-sub"
                  data-s={s.seg}
                  data-last={k === named.length - 1 ? "" : undefined}
                >
                  <td>{s.no}</td>
                  <td>{s.title}</td>
                  <td>
                    {s.seg === "done" && (
                      <Check
                        size={12}
                        strokeWidth={2.25}
                        aria-label="Done"
                        className="ml-auto"
                      />
                    )}
                    {s.seg === "skipped" && "skipped"}
                    {s.seg === "now" && (
                      <span className="inline-flex items-center gap-1">
                        <ArrowLeft size={11} strokeWidth={2.5} aria-hidden />
                        here
                      </span>
                    )}
                  </td>
                </tr>
              )),
            ];
          })}
        </tbody>
      </table>
    </section>
  );
}

// ---------- the figure ----------

// The figure is drawn in a box 420 wide. Plates are squares seen from above at an angle (isometric).
const FIG_W = 420;
const CX = 196; // the axis the plates sit on
const PW = 114; // half the width of a plate
const PT = 10; // how thick a plate is
const MIN_PLATES = 4; // a shorter plan gets faint empty plates on top, so the tower never looks bare

/** Where everything is for a stack of `n` plates. Plate 0 (the first milestone) is at the bottom. */
function figureLayout(n: number) {
  const ph = n > 6 ? 40 : 52; // half the height of a plate
  const gap = n > 1 ? Math.min(108, 448 / (n - 1)) : 0;
  const top = 64;
  const bottom = 34;
  const height = top + ph * 2 + PT + (n - 1) * gap + bottom;
  const cy = (i: number) => height - bottom - PT - ph - i * gap;
  /** A point on plate `i`: u and v run from -1 to 1 along its two edges. */
  const at = (i: number, u: number, v: number): [number, number] => [
    CX + ((u - v) * PW) / 2,
    cy(i) + ((u + v) * ph) / 2,
  ];
  return { ph, gap, height, cy, at };
}

/** Where the pegs (steps) stand on a plate: rows of up to seven. */
function pegSpots(count: number): [number, number][] {
  const rows = Math.ceil(count / 7) || 1;
  const per = Math.ceil(count / rows);
  return Array.from({ length: count }, (_, k) => {
    const row = Math.floor(k / per);
    const inRow = Math.min(per, count - row * per);
    const col = k % per;
    return [
      inRow === 1 ? 0 : -0.64 + (1.28 * col) / (inRow - 1),
      (row - (rows - 1) / 2) * 0.44,
    ];
  });
}

/**
 * The project, taken apart: a plate for each milestone, a peg for each step. Built parts are solid, the step you're on
 * is in the accent colour with its flag, and parts not started are broken lines. When the page opens the stack comes
 * apart once (CSS, `.fig-part`). After that it floats a little, and a band of light sweeps up the beam (CSS).
 */
function Figure({
  parts,
  label,
  note,
}: {
  parts: Part[];
  label: string;
  note?: string;
}) {
  // A short plan still draws a full tower: faint empty plates above the real ones, up to MIN_PLATES. They have no
  // pegs and no numbers, so they read as room to grow, not as more steps.
  const ghosts = Math.max(0, MIN_PLATES - parts.length);
  const plates = parts.length + ghosts;
  const L = figureLayout(plates);
  const mid = L.height / 2;
  const radius = Math.min(196, mid - 8);
  const topY = L.cy(plates - 1) - L.ph - 20;
  let flag: ReactNode = null;
  return (
    <div
      className="fig"
      style={
        {
          aspectRatio: `${FIG_W} / ${L.height}`,
          "--ar": FIG_W / L.height,
        } as CSSProperties
      }
    >
      <Stipple
        weights={[
          ...parts.map((m) => (isBuilt(m) ? 1 : isNext(m) ? 0.35 : 0.8)),
          ...Array<number>(ghosts).fill(0.12),
        ]}
      />
      <svg viewBox={`0 0 ${FIG_W} ${L.height}`} role="img" aria-label={label}>
        {/* the projector: a disc under the stack and a beam of light up through it */}
        <defs>
          <linearGradient id="holo-beam" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" stopColor="currentColor" stopOpacity="0.32" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="holo-scan" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="currentColor" stopOpacity="0" />
            <stop offset="0.85" stopColor="currentColor" stopOpacity="0.16" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0.5" />
          </linearGradient>
          <clipPath id="holo-beam-clip">
            <path
              d={`M${CX - 46} ${L.height - 12} L${CX - PW - 26} ${topY} H${CX + PW + 26} L${CX + 46} ${L.height - 12} Z`}
            />
          </clipPath>
        </defs>
        <g className="fig-projector">
          <path
            className="fig-beam"
            d={`M${CX - 46} ${L.height - 12} L${CX - PW - 26} ${topY} H${CX + PW + 26} L${CX + 46} ${L.height - 12} Z`}
          />
          <ellipse cx={CX} cy={L.height - 12} rx={PW + 30} ry={12} />
          <ellipse
            cx={CX}
            cy={L.height - 12}
            rx={PW + 12}
            ry={8}
            className="fig-ring"
          />
          <ellipse
            cx={CX}
            cy={L.height - 12}
            rx={54}
            ry={5.5}
            className="fig-lens"
          />
        </g>
        {/* a band of light that sweeps up through the beam, as a projector scans */}
        <g clipPath="url(#holo-beam-clip)">
          <rect
            className="fig-scan"
            x={CX - PW - 30}
            y={L.height - 40}
            width={PW * 2 + 60}
            height={40}
            fill="url(#holo-scan)"
            style={{ "--rise": `${topY - L.height + 40}px` } as CSSProperties}
          />
        </g>
        {/* construction lines: faint, behind the parts */}
        <g className="fig-faint">
          <circle cx={CX} cy={mid} r={radius} />
          <circle cx={CX} cy={mid} r={radius * 0.72} strokeDasharray="3 5" />
          <path d={`M${CX - radius - 14} ${mid} H${CX + radius + 14}`} />
          {plates > 1 && (
            <path
              d={`M${CX - PW} ${L.cy(plates - 1)} V${L.cy(0)} M${CX + PW} ${L.cy(plates - 1)} V${L.cy(0)}`}
              strokeDasharray="2 3"
            />
          )}
          <path
            d={`M22 ${L.cy(plates - 1) - L.ph} V${L.cy(0) + L.ph + PT} M17 ${L.cy(plates - 1) - L.ph} h10 M17 ${L.cy(0) + L.ph + PT} h10`}
          />
          {note && (
            <text
              transform={`translate(15 ${mid}) rotate(-90)`}
              textAnchor="middle"
            >
              {note}
            </text>
          )}
        </g>
        <path className="fig-axis" d={`M${CX} 22 V${L.height - 8}`} />

        <g className="fig-float">
          {Array.from({ length: ghosts }, (_, g) => {
            const i = parts.length + g;
            const y = L.cy(i);
            return (
              <g
                key={`ghost-${g}`}
                className="fig-part"
                data-s="ghost"
                style={{ "--from": `${i * L.gap * 0.86}px` } as CSSProperties}
              >
                <path
                  className="fig-plate"
                  d={`M${CX - PW} ${y} L${CX} ${y + L.ph} V${y + L.ph + PT} L${CX - PW} ${y + PT} Z`}
                />
                <path
                  className="fig-plate"
                  d={`M${CX + PW} ${y} L${CX} ${y + L.ph} V${y + L.ph + PT} L${CX + PW} ${y + PT} Z`}
                />
                <path
                  className="fig-plate"
                  d={`M${CX} ${y - L.ph} L${CX + PW} ${y} L${CX} ${y + L.ph} L${CX - PW} ${y} Z`}
                />
              </g>
            );
          })}
          {parts.map((m, i) => {
            const y = L.cy(i);
            const spots = pegSpots(m.steps.length);
            // A step is a small flat tile on the plate: half its width, and how thick it stands.
            const r = m.steps.length > 7 ? 5 : 6;
            const th = 2;
            return (
              <g
                key={i}
                className="fig-part"
                data-s={isNext(m) ? "next" : "built"}
                style={{ "--from": `${i * L.gap * 0.86}px` } as CSSProperties}
              >
                <path
                  className="fig-plate"
                  d={`M${CX - PW} ${y} L${CX} ${y + L.ph} V${y + L.ph + PT} L${CX - PW} ${y + PT} Z`}
                />
                <path
                  className="fig-plate"
                  d={`M${CX + PW} ${y} L${CX} ${y + L.ph} V${y + L.ph + PT} L${CX + PW} ${y + PT} Z`}
                />
                <path
                  className="fig-plate"
                  d={`M${CX} ${y - L.ph} L${CX + PW} ${y} L${CX} ${y + L.ph} L${CX - PW} ${y} Z`}
                />
                {m.steps.map((s, k) => {
                  const [px, py] = L.at(i, spots[k][0], spots[k][1]);
                  if (s.seg === "now")
                    flag = (
                      <g
                        className="fig-flag fig-mark"
                        style={
                          { "--from": `${i * L.gap * 0.86}px` } as CSSProperties
                        }
                      >
                        <path d={`M${px} ${py - 6} V${py - 40} H${px + 12}`} />
                        <circle cx={px} cy={py - 6} r={1.6} />
                        <rect x={px + 12} y={py - 48.5} width={92} height={17} rx={2} />
                        <text x={px + 20} y={py - 36.8}>
                          YOU ARE HERE
                        </text>
                      </g>
                    );
                  return (
                    <g key={k} className="fig-peg" data-s={s.seg}>
                      <path
                        className="fig-peg-side"
                        d={`M${px - r} ${py - th} L${px} ${py - th + r / 2} L${px + r} ${py - th} V${py} L${px} ${py + r / 2} L${px - r} ${py} Z`}
                      />
                      <path
                        d={`M${px} ${py - th - r / 2} L${px + r} ${py - th} L${px} ${py - th + r / 2} L${px - r} ${py - th} Z`}
                      />
                    </g>
                  );
                })}
              </g>
            );
          })}

          {/* the numbered callouts: one for each part */}
          {parts.map((m, i) => (
            <g
              key={i}
              className="fig-num fig-mark"
              data-s={isCurrent(m) ? "now" : undefined}
            >
              <path d={`M${CX + PW + 4} ${L.cy(i)} H${CX + PW + 32}`} />
              <circle cx={CX + PW + 42} cy={L.cy(i)} r={10} />
              <text x={CX + PW + 42} y={L.cy(i) + 3.6}>
                {i + 1}
              </text>
            </g>
          ))}
          {flag}
        </g>
      </svg>
    </div>
  );
}

// ---------- stippled shading (the dots are from Buildpath's StippleHero) ----------

const TAU = Math.PI * 2;
const ALPHA_LEVELS = [0.16, 0.28, 0.42, 0.58, 0.74, 0.9];
const RADII = [0.5, 0.72, 0.95]; // in CSS pixels, so dots are 1 to 2 px wide
const SETTLE_MS = 1500;
const STAGGER = 0.45; // how much later the top plate's dots start than the bottom plate's
const WANDER_SPEED = 0.7; // radians a second: one slow loop takes about 9 s
const SPECKS = 90; // specks of light that rise up the beam
const RISE_S = 7; // seconds a speck takes from the lens to the top of the beam
const FRAME_MS = 1000 / 30; // the dots are redrawn 30 times a second, which is enough for slow motion

/** A seeded random number generator: the same sequence every time, so the picture is the same on every visit. */
function makeRandom(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** A random number from a bell curve (mostly near 0, rarely far). */
function gaussian(random: () => number) {
  return (
    Math.sqrt(-2 * Math.log(Math.max(random(), 1e-9))) *
    Math.cos(TAU * random())
  );
}
const smootherstep = (x: number) => x * x * x * (x * (x * 6 - 15) + 10);

/**
 * The shading under the figure, in dots: the shadow each plate throws, its darker left face, and a loose cloud where
 * the parts aren't built yet. `weights` has one number for each plate (1 = built, less = fainter). When the page opens
 * the dots drift into place (about 1.5 s). After that each dot wanders slowly around its own spot, on its own path
 * (two slow waves, as the dots in Buildpath do), so the shading is alive but keeps its shape. Drawn about 30 times a
 * second. No frames are drawn while the window is hidden or the figure is scrolled out of view, and with "reduce
 * motion" on the picture is still.
 */
function Stipple({ weights }: { weights: number[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const key = weights.join(",");
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const L = figureLayout(weights.length);
    const random = makeRandom(7);
    // For each dot (11 numbers): where it rests (x, y), where it starts, its opacity, its radius, how late it starts
    // (0..1), and its wander: how far (px), how fast (radians a second) and two phases.
    const N = 11;
    const dots: number[] = [];
    const add = (
      x: number,
      y: number,
      strength: number,
      late: number,
      wander: number,
    ) =>
      dots.push(
        x,
        y,
        x + gaussian(random) * 80,
        y + gaussian(random) * 80,
        ALPHA_LEVELS[Math.floor(random() * 6)] * strength,
        RADII[Math.floor(random() * 3)],
        late,
        wander * (0.5 + random()),
        WANDER_SPEED * (0.5 + random()),
        random() * TAU,
        random() * TAU,
      );
    weights.forEach((w, i) => {
      const late = weights.length > 1 ? i / (weights.length - 1) : 0;
      for (let n = 0; n < 1500 * w; n++) {
        const u = random() * 2 - 1;
        const v = random() * 2 - 1;
        if (random() > Math.pow((v - u + 2) / 4, 1.6)) continue; // more dots toward the left corner
        const [x, y] = L.at(i, u, v);
        add(x - 6, y + L.ph * 0.78 + gaussian(random) * 3, 0.55, late, 6);
      }
      for (let n = 0; n < 260 * w; n++) {
        const a = random();
        add(
          CX - PW + a * PW,
          L.cy(i) + a * L.ph + random() * PT,
          0.6,
          late,
          2.5,
        );
      }
    });
    const open = weights
      .map((w, i) => (w < 0.5 && w > 0.2 ? i : -1))
      .filter((i) => i >= 0); // not the empty plates on top
    if (open.length) {
      const centre = open.reduce((sum, i) => sum + L.cy(i), 0) / open.length;
      for (let n = 0; n < 220 * open.length; n++)
        add(
          CX + gaussian(random) * 120,
          centre + gaussian(random) * (40 + open.length * 22),
          0.28,
          1,
          18,
        );
    }

    // Specks of light in the beam (4 numbers each): where across the beam (-1..1), when it starts (0..1 of a rise),
    // how bright and how big. Each one rises from the lens to the top, fading in and out, then starts again.
    const lensY = L.height - 12;
    const beamTop = L.cy(weights.length - 1) - L.ph - 20;
    const specks: number[] = [];
    for (let n = 0; n < SPECKS; n++)
      specks.push(
        gaussian(random) * 0.45,
        random(),
        0.25 + random() * 0.5,
        RADII[Math.floor(random() * 3)],
      );

    /** `p`: how far the dots are on their way in (0..1). `time`: seconds, for the wander. */
    const draw = (p: number, time: number) => {
      const scale = (canvas.clientWidth / FIG_W) * devicePixelRatio;
      const w = Math.round(FIG_W * scale);
      const h = Math.round(L.height * scale);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.clearRect(0, 0, FIG_W, L.height);
      ctx.fillStyle = getComputedStyle(canvas).color;
      for (let d = 0; d < dots.length; d += N) {
        const e = smootherstep(
          Math.min(1, Math.max(0, p * (1 + STAGGER) - dots[d + 6] * STAGGER)),
        );
        const far = dots[d + 7];
        const a = time * dots[d + 8];
        const x =
          dots[d + 2] +
          (dots[d] - dots[d + 2]) * e +
          far *
            (Math.sin(a + dots[d + 9]) +
              0.5 * Math.sin(a * 2.3 + dots[d + 10]));
        const y =
          dots[d + 3] +
          (dots[d + 1] - dots[d + 3]) * e +
          far *
            (Math.cos(a * 0.8 + dots[d + 10]) +
              0.5 * Math.cos(a * 1.7 + dots[d + 9]));
        ctx.globalAlpha = dots[d + 4] * e;
        ctx.beginPath();
        ctx.arc(x, y, dots[d + 5], 0, TAU);
        ctx.fill();
      }
      for (let s = 0; s < specks.length; s += 4) {
        const t = (time / RISE_S + specks[s + 1]) % 1;
        const y = lensY + (beamTop - lensY) * t;
        const half = 46 + (PW + 26 - 46) * t; // the beam widens as it rises
        const x = CX + specks[s] * half + Math.sin(time * 1.3 + s) * 3;
        ctx.globalAlpha = specks[s + 2] * Math.sin(Math.PI * t) * p;
        ctx.beginPath();
        ctx.arc(x, y, specks[s + 3], 0, TAU);
        ctx.fill();
      }
    };

    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    let running = false;
    let inView = true;
    let clock = 0; // milliseconds of motion so far (it stops while the loop is stopped, so nothing jumps)
    let last = 0;
    let drawn = -FRAME_MS;
    const tick = (now: number) => {
      clock += Math.min(100, now - last);
      last = now;
      if (clock - drawn >= FRAME_MS) {
        drawn = clock;
        draw(Math.min(1, clock / SETTLE_MS), clock / 1000);
      }
      frame = requestAnimationFrame(tick);
    };
    /** Runs the loop only while there is something to see. */
    const sync = () => {
      const want = !still && inView && !document.hidden;
      if (want === running) return;
      running = want;
      cancelAnimationFrame(frame);
      if (!want) return;
      last = performance.now();
      frame = requestAnimationFrame(tick);
    };
    if (still) draw(1, 0);
    sync();
    document.addEventListener("visibilitychange", sync);
    const seen = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      sync();
    });
    seen.observe(canvas);
    // A new size: draw again at once (the loop would do it, but it may be stopped).
    const resize = new ResizeObserver(() =>
      draw(still ? 1 : Math.min(1, clock / SETTLE_MS), clock / 1000),
    );
    resize.observe(canvas);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", sync);
      seen.disconnect();
      resize.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return <canvas ref={ref} aria-hidden />;
}

/** A number that counts up to its value once (0.8 s) when the page opens, like a meter settling. */
function useCountUp(to: number) {
  const [shown, setShown] = useState(to);
  useEffect(() => {
    if (reducedMotion() || to <= 0) return setShown(to);
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / 800);
      setShown(Math.round(to * (1 - Math.pow(1 - p, 3))));
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [to]);
  return shown;
}

// ---------- the background ----------

/** The room behind everything: a glow where the hologram stands and a floor grid that runs away from you. Decoration only. */
function Backdrop() {
  return (
    <div className="sheet-bg" aria-hidden>
      <div className="holo-glow" />
      <div className="holo-floor" />
    </div>
  );
}
