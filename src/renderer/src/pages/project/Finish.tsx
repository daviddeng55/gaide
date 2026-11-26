// "Finish": the project's public link (PRD §5.7), the pictures its code drew, and what Gaide remembers about how
// you learned (PRD §5.6).
import { useEffect, useState } from "react";
import type { PlanView } from "../../../../shared/ipc.ts";
import { SHARE } from "../../../../shared/stacks.ts";
import { Button, Dot, EmptyState, Group, Input, Lead, Notice, Row } from "../../ui.tsx";
import { plansCodingAi } from "../../../../shared/codingAi.ts";
import Pictures from "./Pictures.tsx";
import { Scores } from "./Scores.tsx";

export default function Finish({ view }: { view: PlanView }) {
  const w = view.wrapup;
  const plan = view.plan!;
  const build = plan.milestones.filter((m) => m.kind === "build").flatMap((m) => m.steps);
  const [url, setUrl] = useState(w.liveUrl ?? "");
  const share = SHARE[plan.idea.stack];
  const usesAi = plansCodingAi(plan);
  const [checking, setChecking] = useState(false);
  useEffect(() => setUrl((u) => u || w.liveUrl || ""), [w.liveUrl]);

  if (!build.length)
    return (
      <EmptyState
        title="Nothing to wrap up yet"
        actions={
          <Button variant="primary" onClick={() => (location.hash = "#/pick")}>
            Choose a Project…
          </Button>
        }
      >
        Choose what to build first. When it’s done, this is where you see what you made and what Gaide remembers.
      </EmptyState>
    );

  // Every step, as the project's header counts them ("0 of 16 done").
  const all = plan.milestones.flatMap((m) => m.steps);
  const left = all.filter((s) => s.status === "todo").length;
  return (
    <div className="flex flex-col gap-7">
      {/* The page's goal: how far it is to the finish, and the way back to the next step. */}
      <div className="-mb-6">
        <Lead>
          {left
            ? `${left} of ${all.length} steps to go. When they’re done, this page shows what you made: ${share.host || usesAi ? "your link, " : ""}your scores, the pictures your code drew, and what you learned.`
            : `You finished ${plan.idea.title}. Here is what you made.`}
        </Lead>
        {left > 0 && (
          <div className="-mt-3 mb-6 px-1">
            <Button size="small" variant="primary" onClick={() => (location.hash = `#/project/${plan.id}/now`)}>
              Go to the Next Step
            </Button>
          </div>
        )}
      </div>
      {view.error && <Notice tone="bad">{view.error}</Notice>}

      {/* A typed-by-hand project (the starter) is kept on this Mac: there's no link to check. */}
      {(share.host || usesAi) && (
      <Group
        title={share.host ? "Live Link" : "Project Link"}
        footer={
          w.liveNote ? (
            <span className="flex items-center gap-1.5">
              {w.liveOk !== null && <Dot state={w.liveOk ? "good" : "warn"} />}
              {w.liveNote}
              {w.liveOk && w.liveUrl && (
                <a href={w.liveUrl} target="_blank" rel="noreferrer" className="text-accent hover:underline">
                  Open
                </a>
              )}
            </span>
          ) : (
            share.host
              ? `Paste the link ${share.host} gave you. Gaide checks that anyone can open it.`
              : "Paste your public GitHub repository's link. Gaide checks that anyone can open it."
          )
        }
      >
        <form
          className="flex gap-2 px-3 py-2.5"
          onSubmit={async (e) => {
            e.preventDefault();
            setChecking(true);
            await window.api.plan.setLiveUrl(url);
            setChecking(false);
          }}
        >
          <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder={share.example} aria-label="Your project's link" />
          <Button type="submit" busy={checking} disabled={!url.trim()}>
            Check
          </Button>
        </form>
      </Group>
      )}

      <Scores scores={view.scores} />
      <Pictures pictures={view.pictures} />
      {view.memory && <Remembered m={view.memory} />}

    </div>
  );
}

/** What Gaide remembers (PRD §5.6): shown, so it's never a secret. */
function Remembered({ m }: { m: NonNullable<PlanView["memory"]> }) {
  const hard = [...m.struggled, ...m.hardSteps].slice(0, 6);
  const empty = !m.understood.length && !hard.length && !m.predictions.total;
  return (
    <Group title="What Gaide Remembers" footer="Gaide includes this when it asks the AI for hints and explanations, so they fit what you already know.">
      {empty ? (
        <p className="px-3 py-2.5 text-[12.5px] leading-snug text-label-2">Nothing yet. As you answer Gaide’s questions and ask for help, it notes what clicks for you.</p>
      ) : (
        <>
          {m.understood.length > 0 && <Fact label="You answered right" items={m.understood} />}
          {hard.length > 0 && <Fact label="Worth another look" items={hard} />}
          {m.predictions.total > 0 && <Fact label="Predictions" items={[`${m.predictions.right} of ${m.predictions.total} right`]} />}
        </>
      )}
    </Group>
  );
}

function Fact({ label, items }: { label: string; items: string[] }) {
  return (
    <Row className="items-start py-2.5">
      <span className="w-[150px] shrink-0 text-[12.5px] text-label-2">{label}</span>
      <ul className="flex min-w-0 flex-1 flex-col gap-0.5 text-[12.5px] leading-snug">
        {items.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ul>
    </Row>
  );
}
