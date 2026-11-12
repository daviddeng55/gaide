// The app window: a sidebar (where you are, your projects, the guide's status) and the page.
import { FolderPlus, House, Pause, Play, Settings as SettingsIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useGuide, useHome, useRoute, type Route } from "./hooks.ts";
import Home from "./pages/Home.tsx";
import NewProject from "./pages/NewProject.tsx";
import Project from "./pages/Project.tsx";
import Settings from "./pages/Settings.tsx";
import { Button, cx, Dot } from "./ui.tsx";

export function Logo({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <rect width="24" height="24" rx="6.5" fill="var(--accent)" />
      <path d="M7 6.2 L18.3 10.7 L13.4 12.4 L11.6 17.4 Z" fill="white" stroke="white" strokeWidth="1.1" strokeLinejoin="round" />
    </svg>
  );
}

export default function App() {
  const [route, go] = useRoute();
  return (
    <div className="flex h-screen">
      <Sidebar route={route} go={go} />
      <main className="relative flex min-w-0 flex-1 flex-col bg-bg">
        {/* The title bar strip: drag to move the window. */}
        <div className="drag absolute inset-x-0 top-0 z-10 h-11" />
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div key={route.page === "project" ? `project-${route.id}` : route.page} className="mx-auto w-full max-w-[1080px] px-10 pt-12 pb-16 appear">
            {route.page === "home" && <Home go={go} />}
            {route.page === "new" && <NewProject go={go} />}
            {route.page === "project" && <Project id={route.id} tab={route.tab} go={go} />}
            {route.page === "settings" && <Settings />}
          </div>
        </div>
      </main>
    </div>
  );
}

function NavItem({ active, icon, children, onClick }: { active: boolean; icon: ReactNode; children: ReactNode; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={cx(
        "flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] transition-colors",
        active ? "bg-[var(--line-strong)] font-medium text-ink" : "text-ink-2 hover:bg-hover",
      )}
    >
      <span className={cx("shrink-0", active ? "text-ink" : "text-muted")}>{icon}</span>
      <span className="min-w-0 flex-1 truncate">{children}</span>
    </button>
  );
}

function Sidebar({ route, go }: { route: Route; go: (r: Route | string) => void }) {
  const home = useHome();
  const guide = useGuide();
  const run = guide?.run;
  const guiding = !!guide?.started && !!run && !run.paused && !run.finished;
  const activeProject = home?.projects.find((p) => p.active);
  return (
    <aside className="flex w-[232px] shrink-0 flex-col border-r border-line bg-sidebar">
      <div className="drag h-12 shrink-0" />
      <div className="flex items-center gap-2.5 px-4 pb-4">
        <Logo />
        <span className="text-[15px] font-semibold tracking-[-0.01em]">Gaide</span>
      </div>
      <nav className="flex flex-col gap-0.5 px-2.5" aria-label="Main">
        <NavItem active={route.page === "home"} icon={<House size={15} />} onClick={() => go("home")}>
          Home
        </NavItem>
        <NavItem active={route.page === "new"} icon={<FolderPlus size={15} />} onClick={() => go("new")}>
          New project
        </NavItem>
      </nav>

      {!!home?.projects.length && (
        <div className="mt-5 flex min-h-0 flex-1 flex-col">
          <p className="px-5 pb-1.5 text-[11px] font-semibold tracking-[0.05em] text-muted uppercase">Projects</p>
          <div className="flex min-h-0 flex-col gap-0.5 overflow-y-auto px-2.5">
            {home.projects.map((p) => (
              <button
                key={p.id}
                onClick={() => go({ page: "project", id: p.id, tab: "now" })}
                aria-current={route.page === "project" && route.id === p.id ? "page" : undefined}
                className={cx(
                  "flex w-full flex-col gap-1 rounded-md px-2.5 py-1.5 text-left transition-colors",
                  route.page === "project" && route.id === p.id ? "bg-[var(--line-strong)]" : "hover:bg-hover",
                )}
              >
                <span className="flex items-center gap-2 text-[13px]">
                  <span className="min-w-0 flex-1 truncate">{p.title}</span>
                  {p.active && guiding && <Dot state="live" />}
                </span>
                <span className="h-1 overflow-hidden rounded-full bg-[var(--line-strong)]">
                  <span className="block h-full rounded-full bg-accent" style={{ width: `${p.total ? (p.done / p.total) * 100 : 0}%` }} />
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
      {!home?.projects.length && <div className="flex-1" />}

      <div className="flex flex-col gap-2 p-2.5">
        {activeProject && run && (
          <div className="rounded-lg bg-[var(--hover)] p-3">
            <p className="flex items-center gap-2 text-[12px] font-medium">
              <Dot state={guiding ? "live" : run.finished ? "good" : "off"} />
              {guiding ? "Guiding" : run.finished ? (run.hasBuild ? "All steps done" : "Your Mac is ready") : "Paused"}
            </p>
            {run.current && <p className="mt-1 line-clamp-2 text-[12px] leading-snug text-muted">{run.current.title}</p>}
            {!run.finished && (
              <Button
                size="sm"
                variant={guiding ? "secondary" : "primary"}
                className="mt-2.5 w-full"
                icon={guiding ? <Pause size={12} /> : <Play size={12} />}
                onClick={() => void (guiding ? window.api.guide.pause() : window.api.guide.start())}
              >
                {guiding ? "Pause" : guide?.started ? "Resume" : "Start guiding"}
              </Button>
            )}
          </div>
        )}
        <NavItem active={route.page === "settings"} icon={<SettingsIcon size={15} />} onClick={() => go("settings")}>
          Settings
        </NavItem>
      </div>
    </aside>
  );
}
