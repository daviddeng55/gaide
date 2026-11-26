// The app window: a sidebar (where you are, your projects, the guide's status) and the page.
import { Lightbulb, Pause, Play, Plus, Settings as SettingsIcon } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { useGuide, useHome, useRoute, useSystemAccent, type Route } from "./hooks.ts";
// Home.tsx (the design page with the orb and the course shelf) stays in the repo for the website later; the app
// opens straight on your work instead (Start, below).
import Ideas from "./pages/Ideas.tsx";
import NewProject from "./pages/NewProject.tsx";
import Pick from "./pages/Pick.tsx";
import Project from "./pages/Project.tsx";
import Settings from "./pages/Settings.tsx";
import { cx, Dot, IconButton, Pie } from "./ui.tsx";

export default function App() {
  const [route, go] = useRoute();
  useSystemAccent();
  // Leaving the project for a new one puts the guide back to idle.
  useEffect(() => {
    if (route.page === "new" || route.page === "pick") void window.api.guide.pause();
  }, [route.page]);
  return (
    // `app`: the app window's own colours, the drafting table (index.css).
    <div className="app flex h-screen">
      <Sidebar route={route} go={go} />
      <main className="app-main flex min-w-0 flex-1 flex-col bg-bg">
        <div className="min-h-0 flex-1 overflow-y-auto" key={route.page === "project" ? `project-${route.id}` : route.page}>
          {route.page === "home" && <Start go={go} />}
          {route.page === "pick" && <Pick go={go} />}
          {route.page === "new" && <NewProject go={go} />}
          {route.page === "project" && <Project id={route.id} tab={route.tab} go={go} />}
          {route.page === "settings" && <Settings />}
          {route.page === "ideas" && <Ideas />}
        </div>
      </main>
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
      className={cx("flex h-7 w-full items-center gap-2 rounded-[6px] px-2 text-left text-[13px]", active ? "bg-fill-3" : "hover:bg-fill-2")}
    >
      <span className="flex w-4 shrink-0 justify-center text-accent">{icon}</span>
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {trailing}
    </button>
  );
}

function Sidebar({ route, go }: { route: Route; go: (r: Route | string) => void }) {
  const home = useHome();
  const guide = useGuide();
  const run = guide?.run;
  const guiding = !!guide?.started && !!run && !run.paused && !run.finished;
  const active = home?.projects.find((p) => p.active);
  const skipped = run?.steps.filter((s) => s.status === "skipped").length ?? 0;
  return (
    <aside className="flex w-[216px] shrink-0 flex-col bg-sidebar">
      {/* Room for the window buttons, and somewhere to drag the window from. */}
      <div className="drag h-[52px] shrink-0" />
      <nav className="flex flex-col gap-px px-2.5" aria-label="Main">
        <SidebarItem active={route.page === "pick" || route.page === "new"} icon={<Plus size={15} strokeWidth={1.75} />} onClick={() => go("pick")}>
          New Project
        </SidebarItem>
      </nav>

      <div className="mt-4 flex min-h-0 flex-1 flex-col">
        {!!home?.projects.length && (
          <>
            <p className="px-[18px] pb-1 text-[13px] font-semibold text-label-3">Projects</p>
            <div className="flex min-h-0 flex-col gap-px overflow-y-auto px-2.5">
              {home.projects.map((p) => (
                <SidebarItem
                  key={p.id}
                  active={route.page === "project" && route.id === p.id}
                  icon={<Pie value={p.done} max={p.total} size={13} />}
                  onClick={() => go({ page: "project", id: p.id, tab: "now" })}
                  trailing={p.active && guiding ? <Dot state="live" /> : undefined}
                >
                  {p.title}
                </SidebarItem>
              ))}
            </div>
          </>
        )}
      </div>

      <div className="px-2.5 pb-2.5">
        {active && run && run.projectId === active.id && (
          <div className="mb-1.5 flex items-center gap-2 border-t border-sep px-2 pt-2.5 pb-1">
            <Dot state={guiding ? "live" : run.finished ? "good" : "off"} />
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-normal">
                {guiding ? "Guiding" : run.finished ? (run.hasBuild ? (skipped ? "At the end of the plan" : "All steps done") : "Your Mac is ready") : guide?.started ? "Paused" : "Not guiding"}
              </p>
              {/* A skipped step isn't a done one: say so, and where to go back to it. */}
              {run.finished && skipped > 0 && (
                <p className="truncate text-[13px] text-label-2">
                  {skipped} skipped: see the Plan
                </p>
              )}
              {run.current && <p className="truncate text-[13px] text-label-2">{run.current.title}</p>}
            </div>
            {!run.finished && (
              <IconButton label={guiding ? "Pause guiding" : "Start guiding"} onClick={() => void (guiding ? window.api.guide.pause() : window.api.guide.start())}>
                {guiding ? <Pause size={12} fill="currentColor" strokeWidth={1} /> : <Play size={12} fill="currentColor" strokeWidth={1} />}
              </IconButton>
            )}
          </div>
        )}
        <SidebarItem active={route.page === "ideas"} icon={<Lightbulb size={14} strokeWidth={1.75} />} onClick={() => go("ideas")}>
          Ideas
        </SidebarItem>
        <SidebarItem active={route.page === "settings"} icon={<SettingsIcon size={14} strokeWidth={1.75} />} onClick={() => go("settings")}>
          Settings
        </SidebarItem>
      </div>
    </aside>
  );
}
