// A project: what to do now (with the guide and the teaching layer), the plan, and the finish line.
import { ArrowLeft, Flag, ListChecks, Navigation } from "lucide-react";
import { useEffect, useRef } from "react";
import { useHome, usePlan, type Route } from "../hooks.ts";
import { Button, Progress, Skeleton, Tabs } from "../ui.tsx";
import Finish from "./project/Finish.tsx";
import Now from "./project/Now.tsx";
import PlanEditor from "./project/PlanEditor.tsx";

export default function Project({ id, tab, go }: { id: string; tab: "now" | "plan" | "finish"; go: (r: Route | string) => void }) {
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

  if (home && !summary)
    return (
      <div className="pt-20 text-center">
        <p className="text-[15px] font-semibold">This project isn’t in Gaide anymore.</p>
        <Button className="mt-4" icon={<ArrowLeft size={15} />} onClick={() => go("home")}>
          Home
        </Button>
      </div>
    );
  const plan = view?.plan;
  // Another project became the active one while this page was open.
  if (summary && view && plan && plan.id !== id && opened.current === id && !summary.active)
    return (
      <div className="mx-auto max-w-md pt-20 text-center">
        <p className="text-[15px] font-semibold">Gaide is following another project right now.</p>
        <p className="mt-1.5 text-[13px] text-muted">Switch to “{summary.title}” to see it and guide it.</p>
        <Button variant="primary" className="mt-4" onClick={() => void window.api.projects.open(id)}>
          Switch to this project
        </Button>
      </div>
    );
  if (!summary || !view || plan?.id !== id)
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-8 w-80" />
        <Skeleton className="h-4 w-[28rem]" />
        <Skeleton className="mt-6 h-56 w-full" />
      </div>
    );

  const setTab = (t: "now" | "plan" | "finish") => go({ page: "project", id, tab: t });
  return (
    <>
      <header className="mb-5">
        <h1 className="text-[26px] leading-tight font-semibold tracking-[-0.02em]">{plan.idea.title}</h1>
        <p className="mt-1.5 max-w-2xl text-[14px] leading-relaxed text-muted">{plan.idea.pitch}</p>
        <div className="mt-4 flex max-w-lg items-center gap-3">
          <Progress value={summary.done} max={summary.total} label="Progress" />
          <span className="shrink-0 text-[12px] text-muted tabular-nums">
            {summary.done} of {summary.total} steps
          </span>
        </div>
      </header>
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: "now", label: <><Navigation size={13} /> Now</> },
          { value: "plan", label: <><ListChecks size={13} /> Plan</> },
          { value: "finish", label: <><Flag size={13} /> Finish</> },
        ]}
      />
      <div className="pt-6" key={tab}>
        {tab === "now" && <Now plan={plan} goTab={setTab} />}
        {tab === "plan" && <PlanEditor view={view} />}
        {tab === "finish" && <Finish view={view} />}
      </div>
    </>
  );
}
