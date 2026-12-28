// The app window: a sidebar (where you are, your projects, the guide's status) and the page.
import { Award, Lightbulb, Pause, Play, House, Settings as SettingsIcon, Trash2 } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { routeHash, useGuide, useHome, useRoute, type Route } from "./hooks.ts";
// Home.tsx (the design page with the orb and the course shelf) stays in the repo for the website later; the app
// opens straight on your work instead (Start, below).
import Ideas from "./pages/Ideas.tsx";
import NewProject from "./pages/NewProject.tsx";
import Pick from "./pages/Pick.tsx";
import Project from "./pages/Project.tsx";
import Settings from "./pages/Settings.tsx";
import Skills from "./pages/Skills.tsx";
import { Button, Confirm, cx, Dot, IconButton, Notice, Pie } from "./ui.tsx";

export default function App() {
  const [route, go] = useRoute();
  // Leaving the project for a new one puts the guide back to idle.
  useEffect(() => {
    if (route.page === "new" || route.page === "pick") void window.api.guide.pause();
  }, [route.page]);
  return (
    // `app`: the app window's own colours, the drafting table (index.css).
    <div className="app relative flex h-screen">
      <Sidebar route={route} go={go} />
      <ClickError page={routeHash(route)} />
      <main className="app-main flex min-w-0 flex-1 flex-col bg-bg">
        <div className="min-h-0 flex-1 overflow-y-auto" key={route.page === "project" ? `project-${route.id}` : route.page}>
          {route.page === "home" && <Start go={go} />}
          {route.page === "pick" && <Pick key={route.course ?? ""} go={go} course={route.course} />}
          {route.page === "new" && <NewProject go={go} />}
          {route.page === "project" && <Project id={route.id} tab={route.tab} go={go} />}
          {route.page === "settings" && <Settings />}
          {route.page === "ideas" && <Ideas idea={route.idea} />}
          {route.page === "skills" && <Skills go={go} />}
        </div>
      </main>
    </div>
  );
}

/** A click whose work failed in the main process says so (it did nothing before, with no word). It goes with the page, or on Close. */
function ClickError({ page }: { page: string }) {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    const failed = (e: PromiseRejectionEvent) => {
      const said = e.reason instanceof Error ? e.reason.message : String(e.reason);
      // Electron puts its own words before the message.
      setText(said.replace(/^Error invoking remote method '[^']*': (?:\w*Error: )?/, "").slice(0, 200));
    };
    window.addEventListener("unhandledrejection", failed);
    return () => window.removeEventListener("unhandledrejection", failed);
  }, []);
  useEffect(() => setText(null), [page]);
  if (!text) return null;
  return (
    <div className="app-error">
      <Notice tone="bad" action={<Button onClick={() => setText(null)}>Close</Button>}>
        That didn’t work. Try again. ({text})
      </Notice>
    </div>
  );
}

/** The app opens here: straight to the project you're on (or your last one), else to picking your first. */
function Start({ go }: { go: (r: Route | string) => void }) {
  const home = useHome();
  useEffect(() => {
    if (!home) return;
    const p = home.projects.find((x) => x.active) ?? home.projects[0];
    go(p ? { page: "project", id: p.id, tab: "now" } : "pick");
  }, [home, go]);
  return null;
}

function SidebarItem({ active, icon, children, onClick, trailing }: { active: boolean; icon: ReactNode; children: ReactNode; onClick: () => void; trailing?: ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={cx(
        "flex h-9 w-full items-center gap-2.5 rounded-[10px] border-[1.5px] px-2.5 text-left text-[13px]",
        active ? "border-[1.5px] border-field-border bg-elevated shadow-[0_1px_2px_rgb(0_0_0/0.06)] font-semibold" : "border-transparent text-label-2 hover:bg-fill-2 hover:text-label",
      )}
    >
      <span className="flex w-4 shrink-0 justify-center">{icon}</span>
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {trailing}
    </button>
  );
}

/**
 * The sidebar, in three bands: an action (Home: the start page), where you can go (your projects), and the guide's status
 * with its one button, then Ideas and Settings. Selected rows are a white card on the grey, like the tabs.
 */
function Sidebar({ route, go }: { route: Route; go: (r: Route | string) => void }) {
  const home = useHome();
  const guide = useGuide();
  const run = guide?.run;
  const guiding = !!guide?.started && !!run && !run.paused && !run.finished;
  const active = home?.projects.find((p) => p.active);
  // The project to delete, once picked in its row's menu (or by a right-click): asked in a confirm box first.
  const [removing, setRemoving] = useState<{ id: string; title: string } | null>(null);
  const skipped = run?.steps.filter((s) => s.status === "skipped").length ?? 0;
  const status = guiding
    ? "Guiding"
    : run?.finished
      ? run.hasBuild
        ? skipped
          ? "At the end of the plan"
          : "All steps done"
        : "Your Mac is ready"
      : guide?.started
        ? "Paused"
        : "Not guiding";
  return (
    <aside className="flex w-[232px] shrink-0 flex-col bg-sidebar">
      {/* Room for the window buttons, and somewhere to drag the window from. */}
      <div className="drag h-[52px] shrink-0" />
      <div className="px-3">
        <Button className="w-full rounded-[10px] border-[1.5px] border-field-border bg-elevated shadow-[0_1px_2px_rgb(0_0_0/0.06)] font-semibold hover:bg-fill" size="large" onClick={() => go("pick")} aria-current={route.page === "pick" || route.page === "new" ? "page" : undefined}>
          <House size={15} strokeWidth={2} />
          Home
        </Button>
      </div>

      <div className="mt-6 flex min-h-0 flex-1 flex-col">
        {!!home?.projects.length && (
          <>
            <p className="px-[22px] pb-1.5 text-[13px] text-label-2">Projects</p>
            <nav className="flex min-h-0 flex-col gap-0.5 overflow-y-auto px-3" aria-label="Projects">
              {home.projects.map((p) => (
                // A trash button on the row while the pointer is on it (it stays inside the row: nothing opens over the
                // next one); a right-click asks the same. Both open the confirm box.
                <div key={p.id} className="group relative" onContextMenu={(e) => (e.preventDefault(), setRemoving(p))}>
                  <SidebarItem
                    active={route.page === "project" && route.id === p.id}
                    icon={<Pie value={p.done - p.skipped} max={p.total} size={14} />}
                    onClick={() => go({ page: "project", id: p.id, tab: "now" })}
                    trailing={p.active && guiding ? <span className="group-hover:invisible"><Dot state="live" /></span> : <span className="w-5 shrink-0" />}
                  >
                    {p.title}
                  </SidebarItem>
                  <div className="absolute inset-y-0 right-1.5 flex items-center opacity-0 group-hover:opacity-100 focus-within:opacity-100">
                    <IconButton label={`Delete ${p.title}…`} className="hover:text-red" onClick={() => setRemoving(p)}>
                      <Trash2 size={13} strokeWidth={1.75} />
                    </IconButton>
                  </div>
                </div>
              ))}
            </nav>
          </>
        )}
      </div>

      <div className="flex flex-col gap-0.5 px-3 pb-3">
        {active && run && run.projectId === active.id && (
          <div className="mb-3 rounded-[12px] p-3 border-[1.5px] border-field-border bg-elevated shadow-[0_1px_2px_rgb(0_0_0/0.06)]">
            <div className="flex items-center gap-2">
              <Dot state={guiding ? "live" : run.finished ? "good" : "off"} />
              <p className="text-[13px] font-semibold">{status}</p>
            </div>
            {/* A skipped step isn't a done one: say so, and where to go back to it. */}
            {run.finished && skipped > 0 && <p className="mt-1 text-[13px] text-label-2">{skipped} skipped: see the Plan</p>}
            {run.current && <p className="mt-1 line-clamp-2 text-[13px] leading-snug text-label-2">{run.current.title}</p>}
            {!run.finished && (
              <Button className="mt-2.5 w-full border-[1.5px] border-field-border bg-elevated shadow-[0_1px_2px_rgb(0_0_0/0.06)] hover:bg-fill" onClick={() => void (guiding ? window.api.guide.pause() : window.api.guide.start())}>
                {guiding ? <Pause size={11} fill="currentColor" strokeWidth={1} /> : <Play size={11} fill="currentColor" strokeWidth={1} />}
                {guiding ? "Pause" : guide?.started ? "Resume" : "Start"}
              </Button>
            )}
          </div>
        )}
        <SidebarItem active={route.page === "ideas"} icon={<Lightbulb size={16} strokeWidth={1.75} />} onClick={() => go("ideas")}>
          Ideas
        </SidebarItem>
        <SidebarItem active={route.page === "skills"} icon={<Award size={16} strokeWidth={1.75} />} onClick={() => go("skills")}>
          Skills
        </SidebarItem>
        <SidebarItem active={route.page === "settings"} icon={<SettingsIcon size={16} strokeWidth={1.75} />} onClick={() => go("settings")}>
          Settings
        </SidebarItem>
      </div>
      <Confirm
        open={!!removing}
        title={`Delete “${removing?.title}”?`}
        confirmLabel="Delete"
        danger
        onCancel={() => setRemoving(null)}
        onConfirm={async () => {
          if (!removing) return;
          const id = removing.id;
          setRemoving(null);
          await window.api.projects.remove(id);
          // Was it the page on screen? Once it is gone, go where the app opens (another project, or the start page).
          if (route.page === "project" && route.id === id) go("home");
        }}
      >
        Its plan and progress in Gaide are deleted. The project folder and your code stay where they are.
      </Confirm>
    </aside>
  );
}
