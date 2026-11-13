// Home: continue where you left off, or start something new (PRD §5.1, §5.6). The page borrows from apple.com:
// a big headline with round buttons, then flat rounded tiles. The path tile is the picture: the whole plan as a row
// of steps, with Gaide's arrow at the one you're on.
import { ChevronRight, Plus } from "lucide-react";
import { useId, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import type { ProjectSummary, RunnerView } from "../../../shared/ipc.ts";
import { useGuide, useHome, type Route } from "../hooks.ts";
import { Button, Confirm, cx, DoneMark, Dot, MoreMenu, Page, Pie, Toolbar } from "../ui.tsx";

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

/** The parts of the page come in one after the other: `i` is the place in that order (`.home-rise`, index.css). */
const rise = (i: number) => ({ "--i": i }) as CSSProperties;

/** Makes a tile work as a button: a click, Return or Space. Keys pressed on a control inside it are left alone. */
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

// The type scale. Sizes follow the page's width (cqw), so the page holds together from the smallest window to full screen.
const HEADLINE = "text-[length:clamp(34px,5.6cqw,56px)] leading-[1.06] font-semibold tracking-[-0.028em] text-balance";
/** A long project name: smaller, so it stays at two lines. */
const HEADLINE_LONG = "text-[length:clamp(27px,4.2cqw,40px)] leading-[1.1] font-semibold tracking-[-0.022em] text-balance";
const SUBHEAD = "text-[length:clamp(15px,2.1cqw,19px)] leading-snug text-balance text-label-2";
const STATEMENT = "text-[length:clamp(17px,2.4cqw,21px)] leading-tight font-semibold tracking-[-0.015em]";
const LINE = "mt-2 text-[12.5px] leading-snug text-label-2";
const CAPTION = "text-[12.5px] font-semibold text-label-2";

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
          <Button variant="primary" onClick={() => go("new")}>
            New Project
          </Button>
        )
      }
    />
  );
  if (!home) return toolbar;

  const open = (p: ProjectSummary) => go({ page: "project", id: p.id, tab: "now" });
  const current = home.projects.find((p) => p.active) ?? home.projects[0];
  // The step list is the active project's: it's only the path of the project shown here when that's the same one.
  const run = guide?.run && guide.run.projectId === current?.id ? guide.run : null;
  const guiding = !!guide?.started && !!run && !run.paused && !run.finished;

  return (
    <>
      {toolbar}
      {!home.aiReady && (
        <div role="status" className="flex flex-wrap items-center justify-center gap-x-1.5 bg-fill px-6 py-2.5 text-center text-[12.5px] text-label-2">
          Connect an AI to get project ideas and explanations of your code.
          <TextLink small onClick={() => go("settings")}>
            Open Settings
          </TextLink>
        </div>
      )}
      <Page className="@container max-w-[1044px]">
        {!hasProjects ? (
          <Welcome go={go} />
        ) : (
          <>
            <Hero project={current} guiding={guiding} onOpen={() => open(current)} onPlan={() => go({ page: "project", id: current.id, tab: "plan" })} />
            <Path project={current} run={run} onOpen={() => open(current)} />

            <div className="mt-3 grid grid-cols-3 gap-3">
              <Tile caption="Progress" art={<Ring value={current.done} max={current.total} />} i={5}>
                <p className="home-ink w-fit text-[length:clamp(40px,6.2cqw,56px)] leading-none font-semibold tracking-[-0.035em]">
                  {current.total > 0 ? Math.round((Math.min(current.done, current.total) / current.total) * 100) : 0}
                  <span className="text-[0.55em] tracking-normal">%</span>
                </p>
                <p className={LINE}>
                  {current.done} of {current.total} steps done
                </p>
              </Tile>
              <Tile caption="Ask Gaide" i={6}>
                <div className="flex gap-1.5">
                  <Key>⌥</Key>
                  <Key>G</Key>
                </div>
                <p className={LINE}>Stuck? Press ⌥G in any app and ask about what is on your screen.</p>
              </Tile>
              <Tile
                caption="New project"
                art={
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-accent text-white">
                    <Plus size={16} strokeWidth={2.25} aria-hidden />
                  </span>
                }
                onPress={() => go("new")}
                i={7}
              >
                <p className={STATEMENT}>Start something new.</p>
                <p className={LINE}>Tell Gaide what you like. It suggests three projects.</p>
              </Tile>
            </div>

            <section className="mt-14">
              <h2 className="home-rise text-[length:clamp(21px,3cqw,28px)] leading-tight font-semibold tracking-[-0.02em]" style={rise(8)}>
                All projects. <span className="text-label-2">Everything you are building.</span>
              </h2>
              <div className="mt-5 grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-3">
                {home.projects.map((p, i) => (
                  <Card key={p.id} project={p} onOpen={() => open(p)} onRemove={() => setRemoving(p)} i={Math.min(9 + i, 14)} />
                ))}
              </div>
            </section>
          </>
        )}
      </Page>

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
    </>
  );
}

// ---------- the top of the page ----------

/** The project you're on, big: its name, its one-line pitch, and the way back in. */
function Hero({ project, guiding, onOpen, onPlan }: { project: ProjectSummary; guiding: boolean; onOpen: () => void; onPlan: () => void }) {
  const finished = !project.currentStep;
  return (
    <section className="flex flex-col items-center pt-8 pb-10 text-center">
      <p className="home-rise flex items-center gap-1.5 text-[13px] font-semibold text-accent" style={rise(0)}>
        {guiding && <Dot state="live" />}
        {guiding ? "Guiding now" : finished ? "Finished" : project.done ? "Continue your project" : "Ready to start"}
      </p>
      <h2 className={cx("home-rise mt-2 max-w-[22ch]", project.title.length > 26 ? HEADLINE_LONG : HEADLINE)} style={rise(1)}>
        {project.title}
      </h2>
      {project.pitch && (
        <p className={cx("home-rise mt-3 max-w-[46ch]", SUBHEAD)} style={rise(2)}>
          {project.pitch}
        </p>
      )}
      <div className="home-rise mt-6 flex items-center gap-5" style={rise(3)}>
        <Button variant="primary" size="pill" onClick={onOpen}>
          {finished ? "Open Project" : "Continue"}
        </Button>
        <TextLink onClick={onPlan}>See the plan</TextLink>
      </div>
    </section>
  );
}

/** No projects yet: what Gaide does, the two ways in, and how it goes from there. */
function Welcome({ go }: { go: Go }) {
  return (
    <>
      <section className="flex flex-col items-center pt-8 pb-10 text-center">
        <p className="home-rise text-[13px] font-semibold text-accent" style={rise(0)}>
          Welcome to Gaide
        </p>
        <h2 className={cx("home-rise mt-2 max-w-[15ch]", HEADLINE)} style={rise(1)}>
          Your first project starts here.
        </h2>
        <p className={cx("home-rise mt-3 max-w-[44ch]", SUBHEAD)} style={rise(2)}>
          Pick a project you like. A guide on your screen shows you each step until it is online.
        </p>
        <div className="home-rise mt-6 flex gap-2.5" style={rise(3)}>
          <Button variant="primary" size="pill" onClick={() => go("new")}>
            New Project
          </Button>
          <Button size="pill" onClick={async () => go({ page: "project", id: await window.api.projects.startSetup(), tab: "now" })}>
            Set Up My Mac First
          </Button>
        </div>
        <p className="home-rise mt-4 max-w-[62ch] text-[11.5px] leading-snug text-label-3" style={rise(3)}>
          Setting up checks for Git, Node, VS Code, GitHub and Claude Code, and walks you through anything missing. It doesn’t need the AI.
        </p>
      </section>

      <Scene />

      <div className="mt-3 grid grid-cols-3 gap-3">
        <Tile
          caption="1. Pick"
          art={
            <div className="flex gap-[5px]">
              {[0, 1, 2].map((n) => (
                <span key={n} className={cx("flex h-[34px] w-[26px] flex-col gap-[3px] rounded-[6px] bg-elevated p-[5px]", n === 1 ? "outline-[1.5px] outline-accent" : "shadow-control")}>
                  <span className={cx("h-[3px] w-full rounded-full", n === 1 ? "bg-accent" : "bg-fill-3")} />
                  <span className="h-[3px] w-2/3 rounded-full bg-fill-3" />
                </span>
              ))}
            </div>
          }
          i={5}
        >
          <p className={STATEMENT}>Three ideas, made for you.</p>
          <p className={LINE}>Tell Gaide what you like. It suggests projects you can finish in a few weeks.</p>
        </Tile>
        <Tile
          caption="2. Build"
          art={
            <div className="flex items-center gap-[3px] pt-3.5">
              {(["done", "done", "now", "todo", "todo"] as const).map((seg, n) => (
                <span key={n} className={cx("relative h-[5px] w-[15px] rounded-full", seg === "todo" ? "bg-fill-3" : "bg-accent")}>
                  {seg === "now" && <Arrow size={13} className="absolute bottom-full left-1/2 mb-px" style={{ transform: "rotate(-90deg)", "--bob": "1px -1px" } as CSSProperties} />}
                </span>
              ))}
            </div>
          }
          i={6}
        >
          <p className={STATEMENT}>One step at a time.</p>
          <p className={LINE}>You build with Claude Code. The guide points at each next step on your screen.</p>
        </Tile>
        <Tile
          caption="3. Finish"
          art={
            <span className="flex h-[26px] items-center gap-1.5 rounded-full bg-elevated px-2.5 text-[11.5px] font-medium shadow-control">
              <Dot state="good" />
              Live
            </span>
          }
          i={7}
        >
          <p className={STATEMENT}>Online, for all to see.</p>
          <p className={LINE}>You get a live link, a README and a line for your resume.</p>
        </Tile>
      </div>
    </>
  );
}

// ---------- the path ----------

type Seg = "done" | "skipped" | "now" | "todo";
type Stretch = { title: string; segs: Seg[] };

/** The plan as a row of steps, milestone by milestone. Without the step list (the guide follows another project): the counts alone. */
function pathOf(p: ProjectSummary, run: RunnerView | null): Stretch[] {
  if (!run?.steps.length) {
    const now = p.currentStep ? p.done : -1;
    return [{ title: "", segs: Array.from({ length: p.total }, (_, i): Seg => (i === now ? "now" : i < p.done ? "done" : "todo")) }];
  }
  const nowId = run.current?.id ?? run.steps.find((s) => s.status === "todo")?.id;
  const path: Stretch[] = [];
  for (const s of run.steps) {
    if (path.at(-1)?.title !== s.milestone) path.push({ title: s.milestone, segs: [] });
    path.at(-1)!.segs.push(s.id === nowId ? "now" : s.status);
  }
  return path;
}

/** The big tile: the next step, and where it is on the way from the first step to the last. Opens the project. */
function Path({ project, run, onOpen }: { project: ProjectSummary; run: RunnerView | null; onOpen: () => void }) {
  const path = pathOf(project, run);
  const total = path.reduce((n, m) => n + m.segs.length, 0);
  const at = path.findIndex((m) => m.segs.includes("now"));
  // How far along the row the current step is: the bubble opens toward the side with more room.
  const before = at < 0 ? 0 : path.slice(0, at).reduce((n, m) => n + m.segs.length, 0) + path[at].segs.indexOf("now");
  const flip = before > total * 0.55;
  const dense = total > 60;
  // A soft light in the accent colour under the current step (28 px is the tile's side padding).
  const glow = at < 0 ? undefined : `radial-gradient(ellipse 32% 90% at calc(28px + (100% - 56px) * ${((before + 0.5) / total).toFixed(3)}) 100%, color-mix(in srgb, var(--accent) 13%, transparent), transparent 75%)`;
  return (
    <div {...press(onOpen)} className="home-rise home-tile rounded-[22px] bg-fill px-7 py-6 transition-colors hover:bg-fill-2" style={{ ...rise(4), backgroundImage: glow }}>
      <div className={cx("flex items-baseline justify-between gap-4", CAPTION)}>
        <p>
          {project.currentStep ? "Next step" : "Your path"}
          {path.length < 2 && project.currentMilestone && project.currentMilestone !== project.title && <> · {project.currentMilestone}</>}
        </p>
        {total > 0 && <p className="shrink-0 font-normal tabular-nums">{at < 0 ? `${total} steps` : `Step ${before + 1} of ${total}`}</p>}
      </div>
      <p className="mt-1 flex items-center gap-2 text-[length:clamp(18px,2.6cqw,23px)] leading-tight font-semibold tracking-[-0.015em]">
        {!project.currentStep && <DoneMark size={20} />}
        {project.currentStep ?? "Every step is done"}
      </p>

      {total > 0 && (
        <div className={cx("flex", at < 0 ? "mt-7" : "mt-12")} style={{ gap: dense ? 6 : 10 }} aria-hidden>
          {path.map((m, mi) => (
            <div key={mi} className="flex min-w-0 flex-col gap-2.5" style={{ flex: `${m.segs.length} 1 0` }}>
              <div className="flex" style={{ gap: dense ? 1 : 3 }}>
                {m.segs.map((s, si) => (
                  <span key={si} className={cx("relative h-[6px] min-w-0 flex-1 rounded-full", s === "done" ? "bg-accent" : s === "skipped" ? "bg-label-3" : "bg-fill-3")}>
                    {s === "now" && (
                      <>
                        <span className="home-now absolute inset-0 rounded-full bg-accent" />
                        <Here flip={flip} />
                      </>
                    )}
                  </span>
                ))}
              </div>
              {path.length > 1 && (
                <p className={cx("truncate text-[11.5px]", mi === at ? "font-medium text-label" : "text-label-3")} title={m.title}>
                  {m.title}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Gaide's arrow, as it is on screen: its own blue with a white edge. The tip is the top left corner. */
function Arrow({ size, className, style }: { size: number; className?: string; style?: CSSProperties }) {
  return (
    <svg width={size} height={size} viewBox="0 0 22 22" className={cx("home-arrow shrink-0", className)} style={{ filter: "drop-shadow(0 1px 1.5px rgb(0 0 0 / 0.3))", ...style }}>
      <path d="M2 2 L20 9.2 L12.2 11.9 L9.4 19.8 Z" fill="var(--brand)" stroke="white" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}

/** "You are here": the arrow on the current step with its bubble, the way the guide points on screen. */
function Here({ flip }: { flip: boolean }) {
  return (
    <span className={cx("pointer-events-none absolute bottom-full mb-0.5 flex items-end", flip ? "right-1/2 flex-row-reverse" : "left-1/2")}>
      <Arrow size={18} style={{ transform: flip ? "scaleX(-1) rotate(-90deg)" : "rotate(-90deg)", "--bob": flip ? "-1.5px -1.5px" : "1.5px -1.5px" } as CSSProperties} />
      <span className="mb-3 rounded-[8px] bg-bubble px-2 py-0.5 text-[11.5px] whitespace-nowrap text-bubble-ink shadow-pop">You are here</span>
    </span>
  );
}

/**
 * What guiding looks like, big: an editor, a terminal in front of it, and the guide at the place where you type.
 * Shows the product, not decoration. Both windows are cut off by the tile's lower edge.
 */
function Scene() {
  const line = "h-[7px] rounded-full bg-fill-2";
  const lights = (dot: string) => (
    <div className="flex h-9 items-center gap-[7px] px-3.5">
      {[0, 1, 2].map((n) => (
        <span key={n} className={cx("h-[9px] w-[9px] rounded-full", dot)} />
      ))}
    </div>
  );
  return (
    <div aria-hidden className="home-rise home-tile relative h-[236px] overflow-hidden rounded-[22px] bg-fill" style={rise(4)}>
      <div className="absolute top-9 left-[9%] h-[240px] w-[58%] rounded-[12px] bg-elevated shadow-pop">
        {lights("bg-fill-3")}
        <div className="flex gap-7 px-6 pt-1.5">
          <div className="flex w-[22%] flex-col gap-3">
            {["w-4/5", "w-full", "w-3/5", "w-4/5", "w-2/3", "w-full"].map((w, n) => (
              <span key={n} className={cx(line, w)} />
            ))}
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <span className="h-[10px] w-2/5 rounded-full bg-fill-3" />
            {["w-full", "w-5/6", "w-full", "w-3/5"].map((w, n) => (
              <span key={n} className={cx(line, w)} />
            ))}
          </div>
        </div>
      </div>
      {/* The terminal is dark in light mode and in dark mode, as terminals are. */}
      <div className="absolute top-[86px] right-[8%] h-[200px] w-[46%] rounded-[12px] bg-[#1d1d1f] shadow-pop">
        {lights("bg-white/15")}
        <div className="px-4 font-mono text-[11.5px] leading-[19px] whitespace-nowrap text-white/90">
          <p>
            <span className="text-white/40">my-project %</span> claude
          </p>
          <p className="flex items-center gap-[7px]">
            <span className="text-white/40">&gt;</span>
            <span className="relative h-[14px] w-[7px] bg-accent">
              <Arrow size={24} className="absolute top-[9px] left-[4px]" />
              <span className="absolute top-[27px] left-[24px] rounded-[9px] bg-bubble px-2.5 py-1 font-sans text-[12.5px] text-bubble-ink shadow-pop">Type your prompt here</span>
            </span>
          </p>
        </div>
      </div>
    </div>
  );
}

// ---------- tiles ----------

/** One small tile: what it is (top left), a picture (top right), then the big thing and a line about it (bottom). */
function Tile({ caption, art, children, onPress, i }: { caption: string; art?: ReactNode; children: ReactNode; onPress?: () => void; i: number }) {
  return (
    <div
      {...(onPress ? press(onPress) : {})}
      className={cx("home-rise home-tile flex min-h-[184px] min-w-0 flex-col rounded-[22px] bg-fill p-5", onPress && "transition-colors hover:bg-fill-2")}
      style={rise(i)}
    >
      <div className="flex items-start justify-between gap-2">
        <p className={CAPTION}>{caption}</p>
        {art}
      </div>
      <div className="mt-auto pt-4">{children}</div>
    </div>
  );
}

/** One project: how far it is, where it stands, when it last moved. Opens the project. */
function Card({ project: p, onOpen, onRemove, i }: { project: ProjectSummary; onOpen: () => void; onRemove: () => void; i: number }) {
  return (
    <div {...press(onOpen)} className="home-rise flex min-w-0 flex-col rounded-[18px] bg-fill p-4 transition-colors hover:bg-fill-2" style={rise(i)}>
      <div className="flex items-center justify-between">
        <Pie value={p.done} max={p.total} size={22} />
        <MoreMenu label={`More for ${p.title}`} items={[{ label: "Remove from Gaide…", destructive: true, onSelect: onRemove }]} />
      </div>
      <p className="mt-5 truncate text-[15px] font-semibold tracking-[-0.01em]">{p.title}</p>
      <p className="mt-0.5 truncate text-[12px] text-label-2" title={p.folder ?? undefined}>
        {p.currentMilestone ?? "Done"}
        {p.folder && <> · {folderName(p.folder)}</>}
      </p>
      <div className="mt-4 flex items-center justify-between text-[11.5px] tabular-nums">
        <span className="text-label-2">
          {p.done} of {p.total}
        </span>
        <span className="text-label-3">{ago(p.updatedAt)}</span>
      </div>
    </div>
  );
}

/** Progress as a thick ring with round ends (the big form of `Pie`), in the page's one gradient. */
function Ring({ value, max, size = 52 }: { value: number; max: number; size?: number }) {
  const id = useId();
  const pct = max > 0 ? Math.min(1, value / max) : 0;
  const c = size / 2;
  const w = size * 0.135;
  const r = c - w / 2;
  const len = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0" aria-hidden>
      <defs>
        {/* The ring is drawn turned a quarter (it starts at the top), so this runs from its start, top right, to bottom left. */}
        <linearGradient id={id} x1="1" y1="1" x2="0" y2="0">
          <stop offset="0" style={{ stopColor: "var(--accent)" }} />
          <stop offset="1" style={{ stopColor: "var(--accent-2)" }} />
        </linearGradient>
      </defs>
      <circle cx={c} cy={c} r={r} fill="none" stroke="var(--fill-3)" strokeWidth={w} />
      {pct > 0 && <circle cx={c} cy={c} r={r} fill="none" stroke={`url(#${id})`} strokeWidth={w} strokeLinecap="round" strokeDasharray={`${pct * len} ${len}`} transform={`rotate(-90 ${c} ${c})`} />}
    </svg>
  );
}

/** A key cap, big enough to be the picture on a tile. */
function Key({ children }: { children: ReactNode }) {
  return <kbd className="flex h-10 w-10 items-center justify-center rounded-[10px] bg-elevated font-sans text-[19px] font-medium text-label shadow-control">{children}</kbd>;
}

/** A text link with a chevron, as on apple.com ("Learn more ›"). */
function TextLink({ children, onClick, small }: { children: ReactNode; onClick: () => void; small?: boolean }) {
  return (
    <button onClick={onClick} className={cx("group/link inline-flex items-center gap-px rounded-[4px] text-accent hover:underline", small ? "text-[12.5px]" : "text-[14px]")}>
      {children}
      <ChevronRight size={small ? 13 : 15} strokeWidth={2} aria-hidden className="transition-transform group-hover/link:translate-x-0.5" />
    </button>
  );
}
