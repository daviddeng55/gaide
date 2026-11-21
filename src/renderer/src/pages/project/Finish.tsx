// "Finish": confirm it's live, then an honest README and resume line from what you actually did (PRD §5.7),
// and what Gaide remembers about how you learned (PRD §5.6).
import { useEffect, useState } from "react";
import type { PlanView } from "../../../../shared/ipc.ts";
import { ML_ONLY } from "../../../../shared/focus.ts";
import { SHARE } from "../../../../shared/stacks.ts";
import { Button, Confirm, CopyButton, Dot, EmptyState, Group, Input, Notice, Row } from "../../ui.tsx";
import { CODING_AIS, plansCodingAi } from "../../../../shared/codingAi.ts";
import Pictures from "./Pictures.tsx";

export default function Finish({ view }: { view: PlanView }) {
  const w = view.wrapup;
  const plan = view.plan!;
  const build = plan.milestones.filter((m) => m.kind === "build").flatMap((m) => m.steps);
  // Skipped steps aren't done: a README or resume line is written only from what was done.
  const done = build.filter((s) => s.status === "done").length;
  const skipped = build.filter((s) => s.status === "skipped").length;
  const [url, setUrl] = useState(w.liveUrl ?? "");
  const share = SHARE[plan.idea.stack];
  const usesAi = plansCodingAi(plan);
  const [checking, setChecking] = useState(false);
  const [replace, setReplace] = useState(false);
  useEffect(() => setUrl((u) => u || w.liveUrl || ""), [w.liveUrl]);

  if (!build.length)
    return (
      <EmptyState
        title="Nothing to wrap up yet"
        actions={
          <Button variant="primary" onClick={() => (location.hash = "#/new")}>
            Choose a Project…
          </Button>
        }
      >
        {ML_ONLY
          ? "Choose what to build first. When it’s done, this is where you see what you made and what Gaide remembers."
          : "Choose what to build first. When it’s done, this is where you check it’s live and get a README and a resume line."}
      </EmptyState>
    );

  return (
    <div className="flex flex-col gap-7">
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

      {!ML_ONLY && <Group
        title="README and Resume Line"
        footer={
          view.aiReady
            ? `Written only from what you did here: the steps you finished, the files that changed and what you learned.${usesAi ? ` It says plainly that you built it with ${CODING_AIS[plan.codingAi].name}.` : ""}`
            : "Writing them needs an AI: add one in Settings → AI. They’re written only from what you did here."
        }
      >
        <Row>
          <p className="min-w-0 flex-1 text-[12.5px] text-label-2 tabular-nums">
            {done === 0 ? "Finish a build step first." : `${done} of ${build.length} build steps done${skipped ? `, ${skipped} skipped` : ""}.`}
          </p>
          <Button
            variant={w.draft ? "secondary" : "primary"}
            busy={view.busy === "wrapup"}
            disabled={!view.aiReady || done === 0 || (!!view.busy && view.busy !== "wrapup")}
            onClick={() => void window.api.plan.draftWrapUp()}
          >
            {w.draft ? "Write Again" : "Write Them"}
          </Button>
        </Row>
        {w.draft && (
          <>
            <div className="px-3 py-3">
              <div className="mb-1.5 flex items-center gap-2">
                <p className="flex-1 text-[12px] font-semibold text-label-2">Resume line</p>
                <CopyButton text={w.draft.bullet} label="the resume line" />
              </div>
              <p className="selectable text-[13px] leading-relaxed">{w.draft.bullet}</p>
            </div>
            <div className="px-3 py-3">
              <div className="mb-2 flex items-center gap-2">
                <p className="flex-1 text-[12px] font-semibold text-label-2">README.md</p>
                {w.saved && <span className="text-[12px] text-label-2">Saved. Commit and push it to show it on GitHub.</span>}
                <Button size="small" onClick={() => (w.readmeExists && !w.saved ? setReplace(true) : void window.api.plan.saveReadme(false))}>
                  {w.saved ? "Save Again" : "Save to Project"}
                </Button>
              </div>
              <pre className="selectable max-h-80 overflow-y-auto rounded-[6px] bg-bg px-3 py-2.5 font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap shadow-[inset_0_0_0_0.5px_var(--sep)]">
                {w.draft.readme}
              </pre>
            </div>
            {w.draft.note && <p className="px-3 py-2.5 text-[12px] leading-snug text-label-2">{w.draft.note}</p>}
          </>
        )}
      </Group>}

      <Pictures pictures={view.pictures} />
      {view.memory && <Remembered m={view.memory} />}

      <Confirm
        open={replace}
        title="Replace your README.md?"
        confirmLabel="Replace"
        onCancel={() => setReplace(false)}
        onConfirm={() => {
          void window.api.plan.saveReadme(true);
          setReplace(false);
        }}
      >
        There’s already a README.md in the project folder. Gaide’s version would take its place.
      </Confirm>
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
