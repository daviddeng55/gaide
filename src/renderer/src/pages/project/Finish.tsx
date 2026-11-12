// "Finish": confirm it's live, then an honest README and resume bullet from what you actually did (PRD §5.7),
// and what Gaide remembers about how you learned (PRD §5.6).
import { CircleCheck, ExternalLink, FileText, Globe, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import type { PlanView } from "../../../../shared/ipc.ts";
import { Banner, Button, Card, Confirm, CopyBox, Input, SectionTitle } from "../../ui.tsx";

export default function Finish({ view }: { view: PlanView }) {
  const w = view.wrapup;
  const plan = view.plan!;
  const build = plan.milestones.filter((m) => m.kind === "build").flatMap((m) => m.steps);
  const done = build.filter((s) => s.status !== "todo").length;
  const [url, setUrl] = useState(w.liveUrl ?? "");
  const [checking, setChecking] = useState(false);
  const [replace, setReplace] = useState(false);
  useEffect(() => setUrl((u) => u || w.liveUrl || ""), [w.liveUrl]);

  if (!build.length)
    return (
      <Card className="flex items-center gap-5 p-6">
        <div className="min-w-0 flex-1">
          <h2 className="text-[16px] font-semibold">Nothing to wrap up yet</h2>
          <p className="mt-1 text-[13.5px] text-muted">Pick what to build first. The finish line is where it goes live and you get your README and resume line.</p>
        </div>
        <Button variant="primary" onClick={() => (location.hash = "#/new")}>
          Pick a project
        </Button>
      </Card>
    );

  return (
    <div className="grid grid-cols-[minmax(0,1fr)_300px] items-start gap-6 max-[1000px]:grid-cols-1">
      <div className="flex min-w-0 flex-col gap-4">
        {view.error && (
          <Banner tone="bad" title="Something needs attention">
            {view.error}
          </Banner>
        )}
        <Card className="p-6">
          <h2 className="flex items-center gap-2 text-[15px] font-semibold">
            <Globe size={16} className="text-accent" /> Is it live?
          </h2>
          <p className="mt-1 text-[13px] text-muted">Paste the link Vercel gave you. Gaide checks that anyone can open it.</p>
          <form
            className="mt-4 flex gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              setChecking(true);
              await window.api.plan.setLiveUrl(url);
              setChecking(false);
            }}
          >
            <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://your-project.vercel.app" aria-label="Your live link" />
            <Button type="submit" busy={checking} disabled={!url.trim()}>
              Check it
            </Button>
          </form>
          {w.liveNote && (
            <p className={`mt-2.5 flex items-center gap-1.5 text-[12.5px] ${w.liveOk ? "text-good" : "text-muted"}`}>
              {w.liveOk && <CircleCheck size={14} />}
              {w.liveNote}
              {w.liveOk && w.liveUrl && (
                <a href={w.liveUrl} target="_blank" rel="noreferrer" className="ml-1 inline-flex items-center gap-1 text-accent-ink hover:underline">
                  Open <ExternalLink size={11} />
                </a>
              )}
            </p>
          )}
        </Card>

        <Card className="p-6">
          <h2 className="flex items-center gap-2 text-[15px] font-semibold">
            <FileText size={16} className="text-accent" /> README and resume line
          </h2>
          <p className="mt-1 text-[13px] text-muted">
            Written only from what you actually did here: the steps you finished, the files that changed, what you learned. It says plainly that
            you built it with Claude Code.
          </p>
          <div className="mt-4 flex items-center gap-3">
            <Button variant="primary" icon={<Sparkles size={14} />} busy={view.busy === "wrapup"} disabled={!view.aiReady || done === 0 || (!!view.busy && view.busy !== "wrapup")} onClick={() => void window.api.plan.draftWrapUp()}>
              {w.draft ? "Write them again" : "Write them"}
            </Button>
            {done === 0 && <span className="text-[12.5px] text-muted">Finish a build step first.</span>}
          </div>
          {w.draft && (
            <div className="mt-5 flex flex-col gap-5 appear">
              <div>
                <SectionTitle>Resume line</SectionTitle>
                <CopyBox text={w.draft.bullet} mono={false} label="the resume line" />
              </div>
              <div>
                <SectionTitle
                  action={
                    <div className="flex items-center gap-2">
                      {w.saved && <span className="text-[12px] text-good">Saved. Commit and push it to show it on GitHub.</span>}
                      <Button size="sm" onClick={() => (w.readmeExists && !w.saved ? setReplace(true) : void window.api.plan.saveReadme(false))}>
                        {w.saved ? "Save again" : "Save to my project"}
                      </Button>
                    </div>
                  }
                >
                  README.md
                </SectionTitle>
                <pre className="selectable max-h-80 overflow-y-auto rounded-lg bg-well p-4 font-mono text-[12px] leading-relaxed whitespace-pre-wrap">{w.draft.readme}</pre>
              </div>
              {w.draft.note && <p className="text-[12.5px] text-muted">{w.draft.note}</p>}
            </div>
          )}
        </Card>
      </div>

      <aside className="flex flex-col gap-5">
        <section>
          <SectionTitle>Progress</SectionTitle>
          <p className="text-[13px] text-ink-2">
            <span className="text-[22px] font-semibold tabular-nums">{done}</span>
            <span className="text-muted"> of {build.length} build steps</span>
          </p>
        </section>
        {view.memory && <Remembered m={view.memory} />}
      </aside>

      <Confirm
        open={replace}
        title="Replace your README.md?"
        confirmLabel="Replace it"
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
  return (
    <section>
      <SectionTitle>What Gaide remembers</SectionTitle>
      {!m.understood.length && !hard.length ? (
        <p className="text-[12.5px] leading-relaxed text-muted">Nothing yet. As you answer Gaide’s quick questions and ask for help, it learns what clicks for you.</p>
      ) : (
        <div className="flex flex-col gap-3 text-[12.5px]">
          {m.understood.length > 0 && (
            <div>
              <p className="mb-1 font-medium text-good">You’ve got</p>
              <ul className="flex flex-col gap-1 text-ink-2">
                {m.understood.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </div>
          )}
          {hard.length > 0 && (
            <div>
              <p className="mb-1 font-medium text-warn">Worth another look</p>
              <ul className="flex flex-col gap-1 text-ink-2">
                {hard.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </div>
          )}
          {m.predictions.total > 0 && (
            <p className="text-muted">
              Predictions: {m.predictions.right} of {m.predictions.total} right
            </p>
          )}
        </div>
      )}
    </section>
  );
}
