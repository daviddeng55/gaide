// Home: continue where you left off, or start something new (PRD §5.1, §5.6).
import { ArrowRight, FolderPlus, Hammer, MoreHorizontal, Rocket, Sparkles, Trash2, Wrench } from "lucide-react";
import { useState } from "react";
import type { ProjectSummary } from "../../../shared/ipc.ts";
import { useHome, type Route } from "../hooks.ts";
import { Banner, Button, Card, Confirm, IconButton, PageHeader, Progress, SectionTitle, Skeleton } from "../ui.tsx";

const greeting = () => {
  const h = new Date().getHours();
  return h < 5 ? "Hi there" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
};

/** The folder's own name ("send-log-2"): the part that tells two projects apart. */
const folderName = (path: string) => path.split("/").filter(Boolean).at(-1) ?? path;

const ago = (iso: string) => {
  const d = (Date.now() - new Date(iso).getTime()) / 1000;
  if (d < 90) return "just now";
  if (d < 3600) return `${Math.round(d / 60)} min ago`;
  if (d < 86400) return `${Math.round(d / 3600)} h ago`;
  const days = Math.round(d / 86400);
  return days === 1 ? "yesterday" : `${days} days ago`;
};

export default function Home({ go }: { go: (r: Route | string) => void }) {
  const home = useHome();
  const [removing, setRemoving] = useState<ProjectSummary | null>(null);

  if (!home)
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-36 w-full" />
      </div>
    );

  const open = (p: ProjectSummary) => go({ page: "project", id: p.id, tab: "now" });
  const continueWith = home.projects.find((p) => p.active) ?? home.projects[0];

  return (
    <>
      <PageHeader
        title={home.projects.length ? greeting() : "Welcome to Gaide"}
        subtitle={home.projects.length ? "Pick up where you left off, or start something new." : "Go from “I’m into…” to a real project you built, understand and can show people."}
        actions={
          home.projects.length > 0 && (
            <Button variant="primary" icon={<FolderPlus size={15} />} onClick={() => go("new")}>
              New project
            </Button>
          )
        }
      />

      {!home.aiReady && (
        <div className="mb-6">
          <Banner
            title="Connect the AI to get project ideas"
            action={
              <Button size="sm" onClick={() => go("settings")}>
                Open Settings
              </Button>
            }
          >
            Gaide uses Gemini (or a model on this Mac) to suggest projects, write plans and explain your code.
          </Banner>
        </div>
      )}

      {home.projects.length === 0 ? (
        <FirstRun go={go} />
      ) : (
        <>
          <Card className="mb-9 overflow-hidden">
            <div className="flex items-stretch">
              <div className="min-w-0 flex-1 p-6">
                <p className="mb-1.5 text-[12px] font-semibold tracking-[0.04em] text-accent uppercase">Continue</p>
                <h2 className="text-[20px] font-semibold tracking-[-0.01em]">{continueWith.title}</h2>
                {continueWith.folder && (
                  <p className="mt-0.5 font-mono text-[11.5px] text-faint" title={continueWith.folder}>
                    {folderName(continueWith.folder)}
                  </p>
                )}
                <p className="mt-1 line-clamp-2 max-w-xl text-[13.5px] text-muted">{continueWith.pitch}</p>
                <div className="mt-5 flex max-w-md items-center gap-3">
                  <Progress value={continueWith.done} max={continueWith.total} label="Progress" />
                  <span className="shrink-0 text-[12px] text-muted tabular-nums">
                    {continueWith.done}/{continueWith.total} steps
                  </span>
                </div>
                {continueWith.currentStep ? (
                  <p className="mt-3 text-[13px] text-ink-2">
                    <span className="text-muted">Next: </span>
                    {continueWith.currentStep}
                    {continueWith.currentMilestone && <span className="text-muted"> · {continueWith.currentMilestone}</span>}
                  </p>
                ) : (
                  <p className="mt-3 text-[13px] text-good">Every step is done. Time to wrap it up.</p>
                )}
              </div>
              <div className="flex items-center border-l border-line bg-[var(--hover)] px-6">
                <Button variant="primary" size="lg" icon={<ArrowRight size={16} />} onClick={() => open(continueWith)}>
                  Continue
                </Button>
              </div>
            </div>
          </Card>

          <SectionTitle>All projects</SectionTitle>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-3">
            {home.projects.map((p) => (
              <ProjectCard key={p.id} p={p} onOpen={() => open(p)} onRemove={() => setRemoving(p)} />
            ))}
            <button
              onClick={() => go("new")}
              className="flex min-h-[132px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line-strong text-[13px] text-muted transition-colors hover:border-accent hover:bg-accent-soft hover:text-accent-ink"
            >
              <FolderPlus size={18} />
              New project
            </button>
          </div>
        </>
      )}

      <Confirm
        open={!!removing}
        title={`Remove “${removing?.title}” from Gaide?`}
        confirmLabel="Remove"
        danger
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          if (removing) void window.api.projects.remove(removing.id);
          setRemoving(null);
        }}
      >
        Its plan and progress in Gaide are deleted. The project folder and your code stay exactly where they are.
      </Confirm>
    </>
  );
}

function ProjectCard({ p, onOpen, onRemove }: { p: ProjectSummary; onOpen: () => void; onRemove: () => void }) {
  const [menu, setMenu] = useState(false);
  return (
    <Card className="group relative flex min-h-[132px] flex-col p-4 transition-shadow hover:shadow-pop">
      <button className="absolute inset-0 rounded-xl" aria-label={`Open ${p.title}`} onClick={onOpen} />
      <div className="pointer-events-none relative flex items-start gap-2">
        <h3 className="min-w-0 flex-1 text-[14px] leading-snug font-semibold">{p.title}</h3>
        <div className="pointer-events-auto -mt-1 -mr-1">
          <IconButton label="More" onClick={() => setMenu(!menu)}>
            <MoreHorizontal size={15} />
          </IconButton>
          {menu && (
            <div className="absolute top-7 right-0 z-20 w-44 rounded-lg bg-surface p-1 shadow-pop appear" onMouseLeave={() => setMenu(false)}>
              <button
                className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[13px] text-bad hover:bg-bad-soft"
                onClick={() => {
                  setMenu(false);
                  onRemove();
                }}
              >
                <Trash2 size={13} /> Remove from Gaide
              </button>
            </div>
          )}
        </div>
      </div>
      <p className="pointer-events-none relative mt-1 line-clamp-2 text-[12.5px] text-muted">{p.pitch}</p>
      <div className="pointer-events-none relative mt-auto flex items-center gap-2.5 pt-4">
        <Progress value={p.done} max={p.total} />
        <span className="shrink-0 text-[11.5px] text-muted tabular-nums">{p.total ? Math.round((p.done / p.total) * 100) : 0}%</span>
      </div>
      <p className="pointer-events-none relative mt-1.5 truncate text-[11.5px] text-faint" title={p.folder ?? undefined}>
        Updated {ago(p.updatedAt)}
        {p.folder && <> · {folderName(p.folder)}</>}
      </p>
    </Card>
  );
}

/** The very first visit: what Gaide does, in three steps, and one button. */
function FirstRun({ go }: { go: (r: Route | string) => void }) {
  const steps = [
    { icon: <Sparkles size={18} />, title: "Pick a project", text: "Tell Gaide what you’re into. It suggests three projects you could finish, and writes a plan." },
    { icon: <Hammer size={18} />, title: "Build it with Claude Code", text: "An arrow on your screen shows each next step. Gaide explains every change, so you understand it." },
    { icon: <Rocket size={18} />, title: "Ship it", text: "Deploy it live, then get an honest README and a resume line from what you actually did." },
  ];
  return (
    <Card className="p-8">
      <div className="grid grid-cols-3 gap-6">
        {steps.map((s, i) => (
          <div key={s.title} className="flex flex-col gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent-soft text-accent">{s.icon}</span>
            <p className="text-[12px] font-semibold text-muted">Step {i + 1}</p>
            <h3 className="text-[15px] font-semibold">{s.title}</h3>
            <p className="text-[13px] leading-relaxed text-muted">{s.text}</p>
          </div>
        ))}
      </div>
      <div className="mt-8 flex flex-wrap items-center gap-3 border-t border-line pt-6">
        <Button variant="primary" size="lg" icon={<ArrowRight size={16} />} onClick={() => go("new")}>
          Start your first project
        </Button>
        <Button
          size="lg"
          icon={<Wrench size={15} />}
          onClick={async () => go({ page: "project", id: await window.api.projects.startSetup(), tab: "now" })}
          title="Git, Node, VS Code, GitHub and Claude Code, checked and installed step by step. No AI needed."
        >
          Get my Mac ready first
        </Button>
        <p className="w-full text-[12.5px] text-muted">
          Either way, Gaide checks your Mac has Git, Node, VS Code, GitHub and Claude Code, and walks you through anything missing.
        </p>
      </div>
    </Card>
  );
}
