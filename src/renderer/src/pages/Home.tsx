// Home: continue where you left off, or start something new (PRD §5.1, §5.6).
import { useState } from "react";
import type { ProjectSummary } from "../../../shared/ipc.ts";
import { useHome, type Route } from "../hooks.ts";
import { Button, Confirm, Group, GuidePreview, MoreMenu, Notice, Page, Pie, Row, Toolbar } from "../ui.tsx";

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

export default function Home({ go }: { go: (r: Route | string) => void }) {
  const home = useHome();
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

  return (
    <>
      {toolbar}
      <Page className="max-w-[880px]">
        {!home.aiReady && (
          <div className="mb-6">
            <Notice
              action={
                <Button size="small" onClick={() => go("settings")}>
                  Open Settings
                </Button>
              }
            >
              Connect an AI in Settings to get project ideas and explanations of your code.
            </Notice>
          </div>
        )}

        {!hasProjects ? (
          <Empty go={go} />
        ) : (
          <div className="flex flex-col gap-7">
            <Group title="Continue">
              <Row className="gap-3.5 py-3.5">
                <Pie value={current.done} max={current.total} size={30} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-semibold">{current.title}</p>
                  <p className="mt-0.5 truncate text-[12px] text-label-2">
                    {current.currentStep ? (
                      <>
                        Next: <span className="text-label">{current.currentStep}</span>
                        {current.currentMilestone && <> · {current.currentMilestone}</>}
                      </>
                    ) : (
                      "Every step is done"
                    )}
                  </p>
                </div>
                <span className="shrink-0 text-[12px] text-label-2 tabular-nums">
                  {current.done} of {current.total}
                </span>
                <Button variant="primary" onClick={() => open(current)}>
                  Continue
                </Button>
              </Row>
            </Group>

            <Group title="All Projects">
              {home.projects.map((p) => (
                <Row key={p.id} className="cursor-default hover:bg-fill-2" role="button" tabIndex={0} onClick={() => open(p)} onKeyDown={(e) => e.key === "Enter" && open(p)}>
                  <Pie value={p.done} max={p.total} size={16} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px]">{p.title}</p>
                    <p className="truncate text-[11.5px] text-label-2" title={p.folder ?? undefined}>
                      {p.currentMilestone ?? "Done"}
                      {p.folder && <> · {folderName(p.folder)}</>}
                    </p>
                  </div>
                  <span className="w-[70px] shrink-0 text-right text-[12px] text-label-2 tabular-nums">
                    {p.done} of {p.total}
                  </span>
                  <span className="w-[86px] shrink-0 text-right text-[12px] text-label-3">{ago(p.updatedAt)}</span>
                  <MoreMenu label={`More for ${p.title}`} items={[{ label: "Remove from Gaide…", destructive: true, onSelect: () => setRemoving(p) }]} />
                </Row>
              ))}
            </Group>
          </div>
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

/** No projects yet: what Gaide does, in two sentences, and the two ways in. */
function Empty({ go }: { go: (r: Route | string) => void }) {
  return (
    <div className="mx-auto mt-14 flex max-w-[400px] flex-col items-center text-center">
      <GuidePreview />
      <h2 className="mt-6 text-[17px] font-semibold">No projects yet</h2>
      <p className="mt-2 text-[13px] leading-relaxed text-label-2">
        Tell Gaide what you’re into and it suggests three projects you could finish in a few weeks. While you build them with Claude Code, an
        arrow on your screen shows each next step.
      </p>
      <div className="mt-5 flex gap-2">
        <Button variant="primary" size="large" onClick={() => go("new")}>
          New Project
        </Button>
        <Button size="large" onClick={async () => go({ page: "project", id: await window.api.projects.startSetup(), tab: "now" })}>
          Set Up My Mac First
        </Button>
      </div>
      <p className="mt-3 text-[11.5px] leading-snug text-label-3">Setting up checks for Git, Node, VS Code, GitHub and Claude Code, and walks you through anything missing. It doesn’t need the AI.</p>
    </div>
  );
}
