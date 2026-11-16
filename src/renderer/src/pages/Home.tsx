// Home: continue where you left off, or start something new (PRD §5.1, §5.6). The page is a drawing sheet on a dark
// drafting table. The project you're on is the figure: each milestone is a plate, each step is a peg on it, and the
// stack is drawn taken apart. The plan beside it is the parts list. Two layers: a faint, dense background (grid,
// dimension lines, small notes, stippled shading) and a plain foreground (the name, the step, one Continue button).
import { ArrowLeft, ArrowRight, Check, Plus } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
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
const folderName = (path: string) => path.split("/").filter(Boolean).at(-1) ?? path;

/** Makes a row work as a button: a click, Return or Space. Keys pressed on a control inside it are left alone. */
const press = (run: () => void) => ({
  role: "button",
  tabIndex: 0,
  onClick: run,
  onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
    if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
    e.preventDefault();
    run();
  },
});

const reducedMotion = () => document.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches;

export default function Home({ go }: { go: Go }) {
  const home = useHome();
  const guide = useGuide();
  const [removing, setRemoving] = useState<ProjectSummary | null>(null);
  const hasProjects = !!home?.projects.length;
  const toolbar = <Toolbar title="Home" actions={hasProjects && <Button onClick={() => go("new")}>New Project</Button>} />;
  if (!home) return <div className="sheet">{toolbar}</div>;

  const open = (p: ProjectSummary) => go({ page: "project", id: p.id, tab: "now" });
  const current = home.projects.find((p) => p.active) ?? home.projects[0];
  // The step list is the active project's: it's only the path of the project shown here when that's the same one.
  const run = guide?.run && guide.run.projectId === current?.id ? guide.run : null;
  const guiding = !!guide?.started && !!run && !run.paused && !run.finished;

  return (
    <div className="sheet">
      {toolbar}
      {!home.aiReady && (
        <div role="status" className="flex flex-wrap items-center justify-center gap-x-1.5 border-b border-sep px-6 py-2.5 text-center text-[12.5px] text-label-2">
          Connect an AI to get project ideas and explanations of your code.
          <button className="sheet-link" onClick={() => go("settings")}>
            Open Settings
          </button>
        </div>
      )}
      <div className="sheet-body">
        <Backdrop sheets={home.projects.length} rev={current?.done ?? 0} />
        {!hasProjects ? (
          <Welcome go={go} />
        ) : (
          <Sheet
            project={current}
            projects={home.projects}
            parts={partsOf(current, run)}
            guiding={guiding}
            onOpen={open}
            onPlan={() => go({ page: "project", id: current.id, tab: "plan" })}
            onNew={() => go("new")}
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
        Its plan and progress in Gaide are deleted. The project folder and your code stay where they are.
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
  const at = live && run?.current ? live.findIndex((s) => s.id === run.current!.id) : -1;
  const now = at >= 0 ? at : steps.findIndex((s) => s.status === "todo");
  const parts: Part[] = [];
  steps.forEach((s, i) => {
    if (parts.at(-1)?.title !== s.milestone) parts.push({ title: s.milestone, steps: [] });
    parts.at(-1)!.steps.push({ title: s.title, seg: i === now ? "now" : s.status });
  });
  return parts;
}

const isBuilt = (p: Part) => p.steps.every((s) => s.seg === "done" || s.seg === "skipped");
const isCurrent = (p: Part) => p.steps.some((s) => s.seg === "now");
/** Nothing done on it yet: drawn in broken lines. */
const isNext = (p: Part) => p.steps.every((s) => s.seg === "todo");
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

// ---------- the sheet ----------

function Sheet({
  project,
  projects,
  parts,
  guiding,
  onOpen,
  onPlan,
  onNew,
  onRemove,
}: {
  project: ProjectSummary;
  projects: ProjectSummary[];
  parts: Part[];
  guiding: boolean;
  onOpen: (p: ProjectSummary) => void;
  onPlan: () => void;
  onNew: () => void;
  onRemove: (p: ProjectSummary) => void;
}) {
  const finished = !project.currentStep;
  const total = parts.reduce((n, m) => n + m.steps.length, 0);
  const at = parts.findIndex(isCurrent);
  const before = at < 0 ? 0 : parts.slice(0, at).reduce((n, m) => n + m.steps.length, 0) + parts[at].steps.findIndex((s) => s.seg === "now");
  const pct = project.total > 0 ? Math.round((Math.min(project.done, project.total) / project.total) * 100) : 0;
  const shownPct = useCountUp(pct);
  const shownDone = useCountUp(project.done);
  const size = project.title.length <= 12 ? "sheet-title-l" : project.title.length <= 26 ? "sheet-title-m" : "sheet-title-s";
  const others = projects.filter((p) => p.id !== project.id);
  return (
    <>
      <div className="sheet-main">
        <section className="sheet-lead">
          <Brand />

          {/* The project you were on: a card, so it reads as "go back to it", not "start something". */}
          <div className="sheet-card">
            <span className="sheet-card-more">
              <MoreMenu label={`More for ${project.title}`} items={[{ label: "Remove from Gaide…", destructive: true, onSelect: () => onRemove(project) }]} />
            </span>
            <p className="caps sheet-here-tag">
              {guiding && <Dot state="live" />}
              {guiding ? "Guiding now" : finished ? "Finished" : project.done ? "Continue your project" : "Ready to start"}
            </p>
            <h2 className={cx("sheet-title", size)}>{project.title}</h2>
            {project.pitch && <p className="sheet-card-pitch">{project.pitch}</p>}
            {project.total > 0 && (
              <div className="sheet-card-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Progress">
                <i style={{ width: `${pct}%` }} />
              </div>
            )}
            <p className="sheet-num mt-2">
              {project.done} of {project.total} steps done · {shownPct}%
            </p>
            <div className="sheet-card-next">
              <p className="caps">{finished ? "Done" : at >= 0 && total > 0 ? `Next · step ${before + 1} of ${total}` : "Next"}</p>
              <p className="sheet-step">{project.currentStep ?? "Every step is done."}</p>
              {at >= 0 && parts.length > 1 && (
                <p className="sheet-where">
                  Part {at + 1}, {parts[at].title}
                </p>
              )}
            </div>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-3">
              <button className="sheet-go" onClick={() => onOpen(project)}>
                {finished ? "Open Project" : project.done ? "Continue Project" : "Start Project"}
                <ArrowRight size={16} strokeWidth={2.25} aria-hidden />
              </button>
              <button className="sheet-link" onClick={onPlan}>
                See the plan
              </button>
            </div>
          </div>
          <p className="sheet-card-meta">
            Last worked on {ago(project.updatedAt).toLowerCase()}
            {project.folder && <> · {folderName(project.folder)}</>}
          </p>
        </section>

        <div className="sheet-fig">
          <Figure parts={parts} label={`${project.title}: ${project.done} of ${project.total} steps done`} note={`${plural(total, "step")}, start to finish`} />
          <p className="caps sheet-figcap">Fig. 1 · {project.title}, taken apart. Solid parts are built.</p>
        </div>

        <PartsList parts={parts} />

        <section className="sheet-list">
          {others.length > 0 && <h3 className="caps">Your other projects</h3>}
          <ul>
            {others.map((p, i) => (
              <li key={p.id} {...press(() => onOpen(p))}>
                <span className="caps">Sheet {i + 2}</span>
                <span className="min-w-0">
                  <span className="block truncate text-[13.5px]" title={p.title}>
                    {p.title}
                  </span>
                  <span className="block truncate text-[11.5px] text-label-2" title={p.folder ?? undefined}>
                    {p.currentMilestone ?? "Done"}
                    {p.folder && <> · {folderName(p.folder)}</>}
                  </span>
                </span>
                <span className="sheet-num text-right">
                  {p.done} of {p.total}
                  <span className="block text-label-3">{ago(p.updatedAt)}</span>
                </span>
                <MoreMenu label={`More for ${p.title}`} items={[{ label: "Remove from Gaide…", destructive: true, onSelect: () => onRemove(p) }]} />
              </li>
            ))}
            <li {...press(onNew)} className="text-label-2">
              <Plus size={14} strokeWidth={2} aria-hidden />
              <span className="text-[13.5px]">Start a new project</span>
            </li>
          </ul>
        </section>
      </div>

      {/* The title block of the drawing: progress, as a spec sheet. */}
      <footer className="sheet-block">
        <div>
          <p className="caps">Progress</p>
          <div className="flex items-center gap-3">
            <b>{shownPct}%</b>
            {project.total > 0 && project.total <= 80 && (
              <span className="sheet-ticks" aria-hidden>
                {Array.from({ length: project.total }, (_, i) => (
                  <i key={i} data-s={i < project.done ? "done" : i === project.done && !finished ? "now" : undefined} />
                ))}
              </span>
            )}
          </div>
        </div>
        <div>
          <p className="caps">Steps done</p>
          <b>
            {shownDone} <small>of {project.total}</small>
          </b>
        </div>
        <div>
          <p className="caps">Folder</p>
          <b className="truncate text-[13px]!" title={project.folder ?? undefined}>
            {project.folder ?? "Not made yet"}
          </b>
        </div>
        <div>
          <p className="caps">Last worked on</p>
          <b className="text-[13px]!">{ago(project.updatedAt)}</b>
        </div>
        <div>
          <p className="caps">Stuck?</p>
          <p className="mt-[5px] text-[12.5px] leading-snug">
            Press <kbd>⌥</kbd> <kbd>G</kbd> in any app and ask.
          </p>
        </div>
      </footer>
    </>
  );
}

/** The name of the app and what it does: the top of the page. */
function Brand() {
  return (
    <header className="sheet-brand">
      <h1>Gaide</h1>
      <p>Build a real project, one step at a time. Gaide shows you the next step on your screen, from the first idea to a live link.</p>
    </header>
  );
}

/** No projects yet: what Gaide does, the two ways in, and how it goes from there. */
function Welcome({ go }: { go: Go }) {
  const todo = (n: number) => Array.from({ length: n }, () => ({ title: null, seg: "todo" as Seg }));
  const stages = [
    { title: "Pick", steps: todo(3), what: "Tell Gaide what you like. It suggests three projects you can finish in a few weeks." },
    { title: "Build", steps: todo(5), what: "You build with an AI coding tool (Claude Code or Codex). The guide points at each next step on your screen." },
    { title: "Finish", steps: todo(2), what: "It goes online. You get a live link, a README and a line for your resume." },
  ];
  return (
    <div className="sheet-main">
      <section className="sheet-lead">
        <Brand />
        <div className="sheet-card">
          <p className="caps sheet-here-tag">Start here</p>
          <h2 className="sheet-title sheet-title-m">Your first project</h2>
          <p className="sheet-card-pitch">Pick a project you like. Gaide shows you each step until it is online.</p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button className="sheet-go" onClick={() => go("new")}>
            New Project
            <ArrowRight size={16} strokeWidth={2.25} aria-hidden />
          </button>
          <button className="sheet-go sheet-go-2" onClick={async () => go({ page: "project", id: await window.api.projects.startSetup(), tab: "now" })}>
            Set Up My Mac First
          </button>
        </div>
        <p className="mx-auto mt-4 max-w-[44ch] text-[12px] leading-snug text-label-2">
          Setting up checks for Git, Node, VS Code, GitHub and your coding AI (Claude Code or Codex), and walks you through anything missing. It doesn’t need the AI.
        </p>
        </div>
      </section>

      <div className="sheet-fig">
        <Figure parts={stages} label="A project in three parts: pick, build, finish" />
        <p className="caps sheet-figcap">Fig. 1 · A project, before you start. Broken lines are not built yet.</p>
      </div>

      <section className="sheet-parts">
        <h3 className="caps">Parts list · how it goes</h3>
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
                  <span className="mt-0.5 block text-[12.5px] text-label-2">{s.what}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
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
      <h3 className="caps">Parts list · the plan</h3>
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
            const done = m.steps.filter((s) => s.seg === "done" || s.seg === "skipped").length;
            const cur = isCurrent(m);
            const named = cur ? m.steps.map((s, k) => ({ ...s, no: from + k + 1 })).filter((s) => s.title) : [];
            return [
              <tr key={i} data-s={cur ? "now" : isBuilt(m) ? "done" : "todo"} data-open={named.length ? "" : undefined}>
                <td>{i + 1}</td>
                <td>{m.title}</td>
                <td>{isBuilt(m) ? "done" : done ? `${done} of ${m.steps.length}` : plural(m.steps.length, "step")}</td>
              </tr>,
              ...named.map((s, k) => (
                <tr key={`${i}-${s.no}`} className="sheet-sub" data-s={s.seg} data-last={k === named.length - 1 ? "" : undefined}>
                  <td>{s.no}</td>
                  <td>{s.title}</td>
                  <td>
                    {s.seg === "done" && <Check size={12} strokeWidth={2.25} aria-label="Done" className="ml-auto" />}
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
      <p className="sheet-note" aria-hidden>
        {"Notes\n1. One step at a time.\n2. Parts fit in order, from 1 up.\n3. Broken lines: not built yet."}
      </p>
    </section>
  );
}

// ---------- the figure ----------

// The figure is drawn in a box 420 wide. Plates are squares seen from above at an angle (isometric).
const FIG_W = 420;
const CX = 196; // the axis the plates sit on
const PW = 114; // half the width of a plate
const PT = 10; // how thick a plate is

/** Where everything is for a stack of `n` plates. Plate 0 (the first milestone) is at the bottom. */
function figureLayout(n: number) {
  const ph = n > 6 ? 40 : 52; // half the height of a plate
  const gap = n > 1 ? Math.min(108, 448 / (n - 1)) : 0;
  const top = 64;
  const bottom = 34;
  const height = top + ph * 2 + PT + (n - 1) * gap + bottom;
  const cy = (i: number) => height - bottom - PT - ph - i * gap;
  /** A point on plate `i`: u and v run from -1 to 1 along its two edges. */
  const at = (i: number, u: number, v: number): [number, number] => [CX + ((u - v) * PW) / 2, cy(i) + ((u + v) * ph) / 2];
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
    return [inRow === 1 ? 0 : -0.64 + (1.28 * col) / (inRow - 1), (row - (rows - 1) / 2) * 0.44];
  });
}

/**
 * The project, taken apart: a plate for each milestone, a peg for each step. Built parts are solid, the step you're on
 * is in the accent colour with its flag, and parts not started are broken lines. When the page opens the stack comes
 * apart once (CSS, `.fig-part`), and then nothing moves.
 */
function Figure({ parts, label, note }: { parts: Part[]; label: string; note?: string }) {
  const L = figureLayout(parts.length);
  const mid = L.height / 2;
  const radius = Math.min(196, mid - 8);
  let flag: ReactNode = null;
  return (
    <div className="fig" style={{ aspectRatio: `${FIG_W} / ${L.height}` }}>
      <Stipple weights={parts.map((m) => (isBuilt(m) ? 1 : isNext(m) ? 0.35 : 0.8))} />
      <svg viewBox={`0 0 ${FIG_W} ${L.height}`} role="img" aria-label={label}>
        {/* construction lines: faint, behind the parts */}
        <g className="fig-faint">
          <circle cx={CX} cy={mid} r={radius} />
          <circle cx={CX} cy={mid} r={radius * 0.72} strokeDasharray="3 5" />
          <path d={`M${CX - radius - 14} ${mid} H${CX + radius + 14}`} />
          {parts.length > 1 && <path d={`M${CX - PW} ${L.cy(parts.length - 1)} V${L.cy(0)} M${CX + PW} ${L.cy(parts.length - 1)} V${L.cy(0)}`} strokeDasharray="2 3" />}
          <path d={`M22 ${L.cy(parts.length - 1) - L.ph} V${L.cy(0) + L.ph + PT} M17 ${L.cy(parts.length - 1) - L.ph} h10 M17 ${L.cy(0) + L.ph + PT} h10`} />
          {note && (
            <text transform={`translate(15 ${mid}) rotate(-90)`} textAnchor="middle">
              {note}
            </text>
          )}
        </g>
        <path className="fig-axis" d={`M${CX} 22 V${L.height - 8}`} />

        {parts.map((m, i) => {
          const y = L.cy(i);
          const spots = pegSpots(m.steps.length);
          const r = spots.length > 6 && m.steps.length <= 7 ? 6 : m.steps.length > 7 ? 5.5 : 7;
          return (
            <g key={i} className="fig-part" data-s={isNext(m) ? "next" : "built"} style={{ "--from": `${i * L.gap * 0.86}px` } as CSSProperties}>
              <path className="fig-plate" d={`M${CX - PW} ${y} L${CX} ${y + L.ph} V${y + L.ph + PT} L${CX - PW} ${y + PT} Z`} />
              <path className="fig-plate" d={`M${CX + PW} ${y} L${CX} ${y + L.ph} V${y + L.ph + PT} L${CX + PW} ${y + PT} Z`} />
              <path className="fig-plate" d={`M${CX} ${y - L.ph} L${CX + PW} ${y} L${CX} ${y + L.ph} L${CX - PW} ${y} Z`} />
              {m.steps.map((s, k) => {
                const [px, py] = L.at(i, spots[k][0], spots[k][1]);
                if (s.seg === "now")
                  flag = (
                    <g className="fig-flag fig-mark" style={{ "--from": `${i * L.gap * 0.86}px` } as CSSProperties}>
                      <path d={`M${px} ${py - 12} V${py - 44} H${px + 14}`} />
                      <rect x={px + 14} y={py - 54} width={104} height={20} />
                      <text x={px + 23} y={py - 40.5}>
                        YOU ARE HERE
                      </text>
                    </g>
                  );
                return (
                  <g key={k} className="fig-peg" data-s={s.seg}>
                    <path d={`M${px - r} ${py - 8} v8 a${r} ${r * 0.46} 0 0 0 ${r * 2} 0 v-8`} />
                    <ellipse cx={px} cy={py - 8} rx={r} ry={r * 0.46} />
                  </g>
                );
              })}
            </g>
          );
        })}

        {/* the numbered callouts: one for each part */}
        {parts.map((m, i) => (
          <g key={i} className="fig-num fig-mark" data-s={isCurrent(m) ? "now" : undefined}>
            <path d={`M${CX + PW} ${L.cy(i)} H${CX + PW + 30}`} />
            <circle cx={CX + PW + 42} cy={L.cy(i)} r={12} />
            <text x={CX + PW + 42} y={L.cy(i) + 4}>
              {i + 1}
            </text>
          </g>
        ))}
        {flag}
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
const WANDER_SPEED = 0.45; // radians a second: one slow loop takes about 14 s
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
  return Math.sqrt(-2 * Math.log(Math.max(random(), 1e-9))) * Math.cos(TAU * random());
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
    const add = (x: number, y: number, strength: number, late: number, wander: number) =>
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
        add(x - 6, y + L.ph * 0.78 + gaussian(random) * 3, 0.55, late, 4);
      }
      for (let n = 0; n < 260 * w; n++) {
        const a = random();
        add(CX - PW + a * PW, L.cy(i) + a * L.ph + random() * PT, 0.6, late, 1.5);
      }
    });
    const open = weights.map((w, i) => (w < 0.5 ? i : -1)).filter((i) => i >= 0);
    if (open.length) {
      const centre = open.reduce((sum, i) => sum + L.cy(i), 0) / open.length;
      for (let n = 0; n < 220 * open.length; n++) add(CX + gaussian(random) * 120, centre + gaussian(random) * (40 + open.length * 22), 0.28, 1, 14);
    }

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
        const e = smootherstep(Math.min(1, Math.max(0, p * (1 + STAGGER) - dots[d + 6] * STAGGER)));
        const far = dots[d + 7];
        const a = time * dots[d + 8];
        const x = dots[d + 2] + (dots[d] - dots[d + 2]) * e + far * (Math.sin(a + dots[d + 9]) + 0.5 * Math.sin(a * 2.3 + dots[d + 10]));
        const y = dots[d + 3] + (dots[d + 1] - dots[d + 3]) * e + far * (Math.cos(a * 0.8 + dots[d + 10]) + 0.5 * Math.cos(a * 1.7 + dots[d + 9]));
        ctx.globalAlpha = dots[d + 4] * e;
        ctx.beginPath();
        ctx.arc(x, y, dots[d + 5], 0, TAU);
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
    const resize = new ResizeObserver(() => draw(still ? 1 : Math.min(1, clock / SETTLE_MS), clock / 1000));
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

/**
 * The faint layer under everything: a fine grid, the sheet's border with its zone letters and numbers, dimension
 * lines and small notes. Decoration only (hidden from screen readers). The lines draw in once; nothing loops.
 */
function Backdrop({ sheets, rev }: { sheets: number; rev: number }) {
  return (
    <div className="sheet-bg" aria-hidden>
      <div className="sheet-grid" />
      <div className="sheet-border" />
      {"ABCDEFGH".split("").map((c, i) => (
        <span key={c} className="sheet-zone" style={{ left: `${6 + i * 12.5}%`, top: 5 }}>
          {c}
        </span>
      ))}
      {[1, 2, 3, 4, 5].map((n) => (
        <span key={n} className="sheet-zone" style={{ left: 6, top: `${n * 18 - 6}%` }}>
          {n}
        </span>
      ))}
      <span className="sheet-anno" style={{ left: 34, top: 26 }}>
        Gaide / Home / Sheet 1 of {Math.max(1, sheets)}
      </span>
      <span className="sheet-anno" style={{ right: 34, top: 26 }}>
        Dwg GD-0001 · Rev {rev}
      </span>
      <span className="sheet-dim" style={{ left: 56, top: 44, width: "min(330px, 30%)" }} />
      <span className="sheet-dim" style={{ right: 44, top: 44, width: "min(280px, 24%)", "--i": 1 } as CSSProperties} />
      <span className="sheet-cross" style={{ right: 70, bottom: 150 }} />
      <span className="sheet-anno" style={{ right: 60, bottom: 104 }}>
        {"Detail B\nScale 4 : 1"}
      </span>
    </div>
  );
}
