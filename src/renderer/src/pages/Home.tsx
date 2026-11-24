// Home: continue where you left off, or start something new (PRD §5.1, §5.6). The page is a workshop lit by a
// hologram. Gaide's name and what it does are on top. In the middle the project you're on floats over a projector as
// a core in a shell of rings: each step is a spoke, finished steps glow warm and the core grows as you go. A glass
// screen on the left takes you back to it (Continue); the screen on the right is the plan.
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { useEffect, useState } from "react";
import type { ProjectSummary, RunnerView } from "../../../shared/ipc.ts";
import { useGuide, useHome, usePlan, type Route } from "../hooks.ts";
import { Button, Confirm, cx, Dot, MoreMenu, Toolbar } from "../ui.tsx";
import { CoreFigure } from "./CoreFigure.tsx";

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
        hasProjects && (
          <>
            <Button
              onClick={async () =>
                go({ page: "project", id: await window.api.projects.startStarter(), tab: "now" })
              }
            >
              Starter Project
            </Button>
            <Button onClick={() => go("new")}>New Project</Button>
          </>
        )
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
          The tested courses need no AI to start. The free AI helps when you’re stuck, and plans projects around what you like.
          <button className="sheet-link" onClick={() => go("new")}>
            Connect It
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
  // Skipped steps aren't done: the meter counts done ones only, and says how many were skipped.
  const doneOnly = Math.max(0, project.done - project.skipped);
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
          (Math.min(doneOnly, project.total) / project.total) * 100,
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
                ? project.skipped
                  ? "End of the plan"
                  : "Finished"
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
            {doneOnly} of {project.total} done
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
              ? project.skipped
                ? "Skipped steps"
                : "Done"
              : at >= 0 && total > 0
                ? `Next · step ${before + 1} of ${total}`
                : "Next"}
          </p>
          <p className="sheet-step">
            {project.currentStep ??
              (project.skipped
                ? `${project.skipped} ${project.skipped === 1 ? "step was" : "steps were"} skipped. Open the plan to go back to one.`
                : "Every step is done.")}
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
          label={`${project.title}: ${doneOnly} of ${project.total} steps done`}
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
        Learn machine learning by building, one step at a time. Gaide shows you{" "}
        <b>the next step on your screen</b>, and checks your code as you go.
      </p>
    </header>
  );
}

/** The tested courses, each with its Start (By Hand, or the way the learner picked last on New Project). */
function Courses({ go }: { go: Go }) {
  const plan = usePlan();
  const [starting, setStarting] = useState<string | null>(null);
  if (!plan?.courses.length) return null;
  const start = async (id: string) => {
    if (starting) return;
    setStarting(id);
    let mode: "hand" | "claude" = "hand";
    try {
      mode = localStorage.getItem("gaide.mode") === "claude" ? "claude" : "hand";
    } catch {
      /* By Hand */
    }
    const project = await window.api.plan.pickCourse(id, mode).finally(() => setStarting(null));
    if (project) go({ page: "project", id: project, tab: "now" });
  };
  return (
    <ul className="holo-courses">
      {plan.courses.map((c) => (
        <li key={c.id}>
          <button onClick={() => void start(c.id)} disabled={!!starting} title={c.pitch}>
            <span className="min-w-0 flex-1">
              <b>{c.title}</b>
              <span>
                {c.parts} parts · about {c.hours} hours
              </span>
            </span>
            {starting === c.id ? "Starting…" : <ArrowRight size={15} strokeWidth={2.25} aria-hidden />}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** No projects yet: what Gaide does, the two ways in, and how it goes from there. */
function Welcome({ go }: { go: Go }) {
  const todo = (n: number) =>
    Array.from({ length: n }, () => ({ title: null, seg: "todo" as Seg }));
  const stages = [
    {
      title: "Set up",
      steps: todo(3),
      what: "Click Always Do Setup for Me: Gaide installs VS Code, Python and the ML tools. No password.",
    },
    {
      title: "Your course",
      steps: todo(5),
      what: "Real data, from a first look to a neural network. You type every line; Gaide says what to type and checks it.",
    },
    {
      title: "Next",
      steps: todo(2),
      what: "Another course, or a project Gaide plans around what you like (with the free AI).",
    },
  ];
  return (
    <div className="holo">
      <Brand />

      <section className="holo-panel holo-left" aria-label="Start here">
        <header className="holo-panel-bar">
          <span className="caps">Start here</span>
        </header>
        <h2 className="sheet-title sheet-title-m">Pick a course</h2>
        <p className="holo-pitch">
          Every step was run with real data. Stop after any part: Gaide remembers.
        </p>
        <Courses go={go} />
        <button className="sheet-go sheet-go-2 holo-go" onClick={() => go("new")}>
          Your Own Idea
        </button>
        <p className="holo-meta">
          New to code? Try the{" "}
          <button
            className="sheet-link"
            onClick={async () => go({ page: "project", id: await window.api.projects.startStarter(), tab: "now" })}
          >
            one-hour starter
          </button>{" "}
          first: handwritten digits, every line given.
        </p>
      </section>

      <div className="holo-stage">
        <Figure
          parts={stages}
          label="Three parts: set up, your course, your next project"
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
                    ? m.steps.some((s) => s.seg === "skipped")
                      ? `${m.steps.filter((s) => s.seg === "skipped").length} skipped`
                      : "done"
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

/** The plan as a hologram: a spoke for each step around a core that grows as you finish (CoreFigure.tsx). */
function Figure({ parts, label }: { parts: Part[]; label: string }) {
  return (
    <CoreFigure
      segs={parts.flatMap((p) => p.steps.map((s) => s.seg))}
      label={label}
    />
  );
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
