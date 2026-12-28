// A project: what to do now (with the guide and the teaching layer), the plan, and the finish line.
import { useEffect, useRef } from "react";
import { useHome, usePlan, type Route } from "../hooks.ts";
import { Button, EmptyState, Loading, Notice, Page, Pie, Segmented, Toolbar, Where } from "../ui.tsx";
import Finish from "./project/Finish.tsx";
import Now from "./project/Now.tsx";
import PlanEditor from "./project/PlanEditor.tsx";

type Tab = "now" | "plan" | "finish";

/** What each view is for, in one sentence, under the toolbar. */
const TAB_WORDS: Record<Tab, string> = {
  now: "",
  plan: "Every step of this project, part by part. Go back to a skipped step, or change one.",
  finish: "What you made: your pictures, your scores, and what to try next.",
};

const TABS: { value: Tab; label: string }[] = [
  { value: "now", label: "Now" },
  { value: "plan", label: "Plan" },
  { value: "finish", label: "Finish" },
];

/** The folder's own name ("send-log-2"). */
const folderName = (path: string) => path.split("/").filter(Boolean).at(-1) ?? path;

export default function Project({ id, tab, go }: { id: string; tab: Tab; go: (r: Route | string) => void }) {
  const home = useHome();
  const view = usePlan();
  const summary = home?.projects.find((p) => p.id === id);

  // Opening a project makes it the active one (the one the guide follows): once, when the page opens, not again
  // whenever something else changes the active project while this page happens to be showing.
  const opened = useRef<string | null>(null);
  useEffect(() => {
    if (!summary || opened.current === id) return;
    opened.current = id;
    if (!summary.active) void window.api.projects.open(id);
  }, [summary, id]);

  const plan = view?.plan;
  const ready = !!summary && !!view && plan?.id === id;
  const setTab = (t: Tab) => go({ page: "project", id, tab: t });

  const toolbar = (
    <Toolbar
      title={<span title={summary?.title}>{summary?.title ?? ""}</span>}
      meta={
        summary && (
          <>
            <Pie value={summary.done - summary.skipped} max={summary.total} size={10} />
            <span className="tabular-nums">
              {summary.done - summary.skipped} of {summary.total} done
              {summary.skipped > 0 && ` · ${summary.skipped} skipped`}
            </span>
            {summary.folder && (
              <>
                <span aria-hidden>·</span>
                <span title={summary.folder}>{folderName(summary.folder)}</span>
              </>
            )}
          </>
        )
      }
      center={ready && <Segmented as="tabs" label="Project views" value={tab} onChange={setTab} options={TABS} />}
    />
  );
  // On Now the step's own title says where you are: the bar would be one more thing to read.
  const where = summary && tab !== "now" && (
    <Where
      trail={[
        { label: summary.title, onClick: () => setTab("now") },
        { label: TABS.find((t) => t.value === tab)!.label },
      ]}
    >
      {TAB_WORDS[tab]}
    </Where>
  );

  if (home && !summary)
    return (
      <>
        <Toolbar title="Project" />
        <Page>
          <EmptyState title="This project isn’t in Gaide anymore" actions={<Button onClick={() => go("pick")}>Make a Project</Button>} />
        </Page>
      </>
    );

  // Another project became the active one while this page was open.
  if (summary && view && plan && plan.id !== id && opened.current === id && !summary.active)
    return (
      <>
        {toolbar}
        <Page>
          <EmptyState
            title="Gaide is following another project"
            actions={
              <Button variant="primary" onClick={() => void window.api.projects.open(id)}>
                Switch to This Project
              </Button>
            }
          >
            Switch to “{summary.title}” to see its steps and guide it.
          </EmptyState>
        </Page>
      </>
    );

  if (!ready)
    return (
      <>
        {toolbar}
        <Loading>Opening your project…</Loading>
      </>
    );
  const writing = view.writing?.projectId === id ? view.writing : null;

  return (
    <>
      {toolbar}
      {where}
      <Page className={tab === "now" ? "max-w-[1100px]" : "max-w-[800px]"} key={tab}>
        {writing && (
          <div className="mb-4" role="status">
            <Notice
              tone={writing.error ? "bad" : "neutral"}
              action={
                writing.error ? (
                  <Button variant="primary" onClick={() => void window.api.plan.resumeWriting()}>
                    Try Again
                  </Button>
                ) : undefined
              }
            >
              {writing.error
                ? `${writing.error} ${writing.done} of ${writing.total} parts are ready. Try again to write the rest.`
                : `Gaide is writing the rest of your course: part ${Math.min(writing.done + 1, writing.total)} of ${writing.total}. Start with the steps that are here. Each part shows up when it’s ready.`}
            </Notice>
          </div>
        )}
        {tab === "now" && <Now plan={plan} goTab={setTab} />}
        {tab === "plan" && <PlanEditor view={view} />}
        {tab === "finish" && <Finish view={view} />}
      </Page>
    </>
  );
}
