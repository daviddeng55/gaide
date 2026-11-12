// The project window: pick a project (PRD §5.1), then see and edit its plan (PRD §5.2).
import { useEffect, useState } from "react";
import type { NewStepInput, PlanEdit, PlanView, StepPatch } from "../../shared/ipc.ts";
import type { Check, IdeaMock, Milestone, Profile, ProjectIdea, Step } from "../../shared/plan.ts";

const edit = (e: PlanEdit) => void window.api.plan.edit(e);

export default function Plan() {
  const [view, setView] = useState<PlanView | null>(null);
  const [picking, setPicking] = useState(false);

  useEffect(() => {
    void window.api.plan.view().then(setView);
    return window.api.plan.onView(setView);
  }, []);
  // A new plan arrived: show it.
  useEffect(() => {
    if (view?.busy === null && view.ideas.length === 0 && view.picked) setPicking(false);
  }, [view?.busy, view?.ideas.length, view?.picked]);

  if (!view) return null;
  const showPicker = !view.picked || picking || view.ideas.length > 0;

  return (
    <div className="flex h-screen flex-col">
      <header className="drag flex h-12 shrink-0 items-center gap-3 border-b border-line pr-4 pl-20">
        <h1 className="text-[13px] font-semibold">{showPicker ? "Pick your project" : view.plan?.idea.title}</h1>
        {view.busy && <Busy kind={view.busy} />}
        <span className="flex-1" />
        {view.picked && (
          <button className="btn-ghost no-drag" onClick={() => (showPicker ? (setPicking(false), void window.api.plan.newIdeas()) : setPicking(true))}>
            {showPicker ? "Back to my plan" : "Pick a different project"}
          </button>
        )}
      </header>
      <main className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
        {view.error && <p className="mb-4 rounded-md bg-hover px-3 py-2 text-[12px] text-bad">{view.error}</p>}
        {!view.aiReady && (
          <p className="mb-4 rounded-md bg-hover px-3 py-2 text-[12px]">
            The AI isn't set up yet: add a Gemini key (or choose Ollama) in the menu bar → Settings.
          </p>
        )}
        {showPicker ? <Picker view={view} /> : view.plan && <Editor view={view} />}
      </main>
    </div>
  );
}

function Busy({ kind }: { kind: NonNullable<PlanView["busy"]> }) {
  const text = { ideas: "Thinking of 3 projects…", plan: "Writing your plan…", replan: "Re-planning…", wrapup: "Writing your README…" }[kind];
  return (
    <span className="flex items-center gap-2 text-[12px] text-muted">
      <span className="spinner" aria-hidden /> {text}
    </span>
  );
}

// ---------- picker ----------

const list = (s: string) =>
  s
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean)
    .slice(0, 10);

function Picker({ view }: { view: PlanView }) {
  const p = view.profile;
  const [interests, setInterests] = useState(p?.interests.join(", ") ?? "");
  const [apps, setApps] = useState(p?.dailyApps.join(", ") ?? "");
  const [hours, setHours] = useState(p?.hoursPerWeek ?? 5);
  const [tweak, setTweak] = useState("");
  // The saved answers arrive after the first render: fill in what's still empty.
  useEffect(() => {
    if (!p) return;
    setInterests((v) => v || p.interests.join(", "));
    setApps((v) => v || p.dailyApps.join(", "));
    setHours(p.hoursPerWeek);
  }, [p]);
  const profile: Profile = { interests: list(interests), dailyApps: list(apps), hoursPerWeek: hours };
  const ready = profile.interests.length > 0 && view.aiReady && !view.busy;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <form
        className="card grid grid-cols-[1fr_1fr_auto] items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) void window.api.plan.ideas(profile);
        }}
      >
        <label className="flex flex-col gap-1 text-[12px] text-muted">
          What are you into?
          <input className="field" value={interests} onChange={(e) => setInterests(e.target.value)} placeholder="climbing, film photos, F1" />
        </label>
        <label className="flex flex-col gap-1 text-[12px] text-muted">
          Apps you use every day
          <input className="field" value={apps} onChange={(e) => setApps(e.target.value)} placeholder="Strava, Spotify" />
        </label>
        <label className="flex flex-col gap-1 text-[12px] text-muted">
          Hours a week: {hours}
          <input type="range" min={1} max={20} value={hours} onChange={(e) => setHours(Number(e.target.value))} />
        </label>
        <button className="btn-primary col-span-3" disabled={!ready}>
          {view.ideas.length ? "Show me 3 new projects" : "Show me 3 projects"}
        </button>
      </form>

      {view.ideas.length > 0 && (
        <>
          <div className="grid grid-cols-3 gap-3">
            {view.ideas.map((idea, i) => (
              <IdeaCard key={idea.title} idea={idea} disabled={!!view.busy} onPick={() => void window.api.plan.pick(i)} />
            ))}
          </div>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (ready) void window.api.plan.ideas(profile, tweak);
            }}
          >
            <input className="field flex-1" value={tweak} onChange={(e) => setTweak(e.target.value)} placeholder="Not quite? e.g. “more about photos”, “something for my club”" />
            <button className="btn-secondary" disabled={!ready}>
              Regenerate
            </button>
          </form>
        </>
      )}
    </div>
  );
}

function IdeaCard({ idea, onPick, disabled }: { idea: ProjectIdea; onPick: () => void; disabled: boolean }) {
  return (
    <article className="card flex flex-col gap-2">
      {idea.mock && <Wireframe mock={idea.mock} />}
      <h2 className="text-[14px] leading-tight font-semibold">{idea.title}</h2>
      <p className="text-[12px] leading-snug">{idea.pitch}</p>
      <p className="text-[11px] leading-snug text-muted">{idea.whyItFits}</p>
      <div className="flex flex-wrap gap-1">
        {idea.skillsTaught.map((s) => (
          <span key={s} className="chip">
            {s}
          </span>
        ))}
      </div>
      <div className="mt-auto flex items-center pt-1">
        <span className="text-[11px] text-muted tabular-nums">about {idea.estimatedHours} h</span>
        <button className="btn-primary ml-auto" disabled={disabled} onClick={onPick}>
          Pick this
        </button>
      </div>
    </article>
  );
}

/** "A picture or mock of the finished thing": the AI's blocks, drawn as a tiny wireframe. */
function Wireframe({ mock }: { mock: IdeaMock }) {
  return (
    <div className="flex h-36 flex-col gap-1 overflow-hidden rounded-md bg-surface p-2" aria-label="Sketch of the finished app">
      {mock.blocks.map((b, i) => (
        <div key={i} className={`wf wf-${b.kind}`}>
          <span className="truncate">{b.label}</span>
          {b.kind === "chart" ? (
            <span className="ml-auto flex h-5 items-end gap-0.5" aria-hidden>
              {[5, 8, 4, 9, 6, 10, 7].map((h, j) => (
                <span key={j} className="w-1.5 rounded-sm bg-accent/60" style={{ height: `${h * 10}%` }} />
              ))}
            </span>
          ) : null}
        </div>
      ))}
    </div>
  );
}

// ---------- editor ----------

function Editor({ view }: { view: PlanView }) {
  const plan = view.plan!;
  const [newMilestone, setNewMilestone] = useState("");
  const minutes = plan.milestones.filter((m) => m.kind === "build").flatMap((m) => m.steps).reduce((t, s) => t + s.estimatedMinutes, 0);
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <p className="text-[13px] leading-snug text-muted">
        {plan.idea.pitch} About {Math.round(minutes / 60)} hours. Edit anything: reorder with the arrows, click a step to change it, or re-plan
        everything after a milestone.
      </p>
      {view.memory && <Remembered m={view.memory} />}
      {plan.milestones.map((m, i) => (
        <MilestoneCard key={m.id} m={m} index={i} count={plan.milestones.length} busy={!!view.busy} />
      ))}
      <WrapUp view={view} />
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (newMilestone.trim()) edit({ op: "addMilestone", title: newMilestone.trim() });
          setNewMilestone("");
        }}
      >
        <input className="field flex-1" value={newMilestone} onChange={(e) => setNewMilestone(e.target.value)} placeholder="New milestone" />
        <button className="btn-secondary" disabled={!newMilestone.trim()}>
          Add milestone
        </button>
      </form>
    </div>
  );
}

/** PRD §5.7: confirm it's live, then an honest README and resume bullet from what actually happened. */
function WrapUp({ view }: { view: PlanView }) {
  const w = view.wrapup;
  const plan = view.plan!;
  const build = plan.milestones.filter((m) => m.kind === "build").flatMap((m) => m.steps);
  const done = build.filter((s) => s.status !== "todo").length;
  const [url, setUrl] = useState(w.liveUrl ?? "");
  const [copied, setCopied] = useState(false);
  useEffect(() => setUrl((u) => u || w.liveUrl || ""), [w.liveUrl]);
  return (
    <section className="card flex flex-col gap-3">
      <div className="flex items-baseline">
        <p className="eyebrow flex-1">Finish line</p>
        <span className="text-[11px] text-muted tabular-nums">
          {done} of {build.length} build steps done
        </span>
      </div>
      <form
        className="flex flex-col gap-1"
        onSubmit={(e) => {
          e.preventDefault();
          void window.api.plan.setLiveUrl(url);
        }}
      >
        <label className="text-[12px] text-muted" htmlFor="live">
          Your live link (from Vercel)
        </label>
        <div className="flex gap-2">
          <input id="live" className="field flex-1" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://your-project.vercel.app" />
          <button className="btn-secondary" disabled={!url.trim()}>
            Check it
          </button>
        </div>
        {w.liveNote && <p className={`text-[12px] ${w.liveOk ? "text-good" : "text-muted"}`}>{w.liveNote}</p>}
      </form>
      <div className="flex items-center gap-2">
        <button className="btn-primary" disabled={!!view.busy || !view.aiReady || done === 0} onClick={() => void window.api.plan.draftWrapUp()}>
          {w.draft ? "Write it again" : "Write my README and resume bullet"}
        </button>
        <span className="text-[11px] text-muted">{done === 0 ? "Finish a build step first: it's written from what you did." : "Only from what you actually did here."}</span>
      </div>
      {w.draft && (
        <>
          <div className="flex flex-col gap-1">
            <p className="text-[12px] text-muted">Resume bullet</p>
            <div className="flex items-start gap-2 rounded-md bg-hover p-2">
              <p className="flex-1 text-[13px] leading-snug select-text">{w.draft.bullet}</p>
              <button
                className="btn-secondary shrink-0"
                onClick={() => {
                  void window.api.guide.copy(w.draft!.bullet);
                  setCopied(true);
                }}
              >
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
          </div>
          <div className="flex flex-col gap-1">
            <p className="text-[12px] text-muted">README.md</p>
            <pre className="max-h-64 overflow-y-auto rounded-md bg-hover p-2 text-[11px] leading-snug whitespace-pre-wrap select-text">{w.draft.readme}</pre>
            <div className="flex items-center gap-2">
              <button className="btn-secondary" onClick={() => void window.api.plan.saveReadme(false)}>
                Save to my project
              </button>
              {w.readmeExists && !w.saved && (
                <button className="btn-ghost text-[12px]" onClick={() => confirm("Replace the README.md in your project?") && void window.api.plan.saveReadme(true)}>
                  Replace it
                </button>
              )}
              {w.saved && <span className="text-[12px] text-good">Saved. Commit and push it so it shows on GitHub.</span>}
            </div>
          </div>
          {w.draft.note && <p className="text-[12px] text-muted">{w.draft.note}</p>}
        </>
      )}
    </section>
  );
}

/** What the guide remembers (PRD §5.6): shown so the learner can see it, and so it's never a secret. */
function Remembered({ m }: { m: NonNullable<PlanView["memory"]> }) {
  if (!m.understood.length && !m.struggled.length && !m.hardSteps.length) return null;
  return (
    <section className="card grid grid-cols-2 gap-x-4 gap-y-1 text-[12px]">
      <p className="eyebrow col-span-2">What the guide remembers</p>
      <div>
        <p className="text-muted">You've got</p>
        <ul className="list-disc pl-4">{m.understood.length ? m.understood.map((x) => <li key={x}>{x}</li>) : <li className="text-muted">nothing checked yet</li>}</ul>
      </div>
      <div>
        <p className="text-muted">Worth another look</p>
        <ul className="list-disc pl-4">{[...m.struggled, ...m.hardSteps].slice(0, 6).map((x) => <li key={x}>{x}</li>)}</ul>
      </div>
      {m.predictions.total > 0 && (
        <p className="col-span-2 text-muted">
          Predictions: {m.predictions.right} of {m.predictions.total} right
        </p>
      )}
    </section>
  );
}

function MilestoneCard({ m, index, count, busy }: { m: Milestone; index: number; count: number; busy: boolean }) {
  const setup = m.kind === "setup";
  const [open, setOpen] = useState(!setup);
  const [replanning, setReplanning] = useState(false);
  const [note, setNote] = useState("");
  const done = m.steps.filter((s) => s.status !== "todo").length;
  return (
    <section className="card flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <button className="btn-ghost px-1" onClick={() => setOpen(!open)} aria-label={open ? "Collapse" : "Expand"}>
          {open ? "▾" : "▸"}
        </button>
        {setup ? (
          <h2 className="flex-1 text-[14px] font-semibold">{m.title}</h2>
        ) : (
          <InlineText
            className="flex-1 text-[14px] font-semibold"
            value={m.title}
            onSave={(title) => edit({ op: "updateMilestone", milestoneId: m.id, patch: { title } })}
          />
        )}
        <span className="text-[11px] text-muted tabular-nums">
          {done}/{m.steps.length}
        </span>
        {!setup && (
          <>
            <button className="btn-ghost px-1" disabled={index <= 1} onClick={() => edit({ op: "moveMilestone", milestoneId: m.id, position: index - 1 })} aria-label="Move up">
              ↑
            </button>
            <button className="btn-ghost px-1" disabled={index >= count - 1} onClick={() => edit({ op: "moveMilestone", milestoneId: m.id, position: index + 1 })} aria-label="Move down">
              ↓
            </button>
            <button className="btn-ghost px-1" onClick={() => confirm(`Delete “${m.title}” and its steps?`) && edit({ op: "deleteMilestone", milestoneId: m.id })} aria-label="Delete milestone">
              ✕
            </button>
          </>
        )}
      </div>
      {open && (
        <>
          {m.goal && <p className="pl-8 text-[12px] text-muted">{m.goal}</p>}
          <ol className="flex flex-col">
            {m.steps.map((s, j) => (
              <StepRow key={s.id} s={s} m={m} index={j} readOnly={setup} />
            ))}
          </ol>
          {!setup && <AddStep milestoneId={m.id} />}
          {index < count - 1 && (
            <div className="pl-8">
              {replanning ? (
                <form
                  className="flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void window.api.plan.replanAfter(m.id, note);
                    setReplanning(false);
                    setNote("");
                  }}
                >
                  <input className="field flex-1" autoFocus value={note} onChange={(e) => setNote(e.target.value)} placeholder="What should change after this? (optional)" />
                  <button className="btn-primary" disabled={busy}>
                    Re-plan
                  </button>
                  <button type="button" className="btn-ghost" onClick={() => setReplanning(false)}>
                    Cancel
                  </button>
                </form>
              ) : (
                <button className="btn-ghost text-[12px]" disabled={busy} onClick={() => setReplanning(true)}>
                  Re-plan everything after this
                </button>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}

function StepRow({ s, m, index, readOnly }: { s: Step; m: Milestone; index: number; readOnly: boolean }) {
  const [open, setOpen] = useState(false);
  const save = (patch: StepPatch) => edit({ op: "updateStep", stepId: s.id, patch });
  return (
    <li className="flex flex-col">
      <div className="flex items-center gap-2 rounded-md py-1 pl-8 hover:bg-hover">
        <span className={`h-3 w-3 shrink-0 rounded-full ${s.status === "done" ? "bg-good" : "border border-line"}`} aria-label={s.status} />
        <button className={`flex-1 text-left text-[13px] ${s.status === "skipped" ? "text-muted line-through" : ""}`} onClick={() => setOpen(!open)}>
          {s.title}
        </button>
        <span className="text-[11px] text-muted tabular-nums">{s.estimatedMinutes} min</span>
        {!readOnly && (
          <>
            <button className="btn-ghost px-1" disabled={index === 0} onClick={() => edit({ op: "moveStep", stepId: s.id, milestoneId: m.id, position: index - 1 })} aria-label="Move up">
              ↑
            </button>
            <button className="btn-ghost px-1" disabled={index === m.steps.length - 1} onClick={() => edit({ op: "moveStep", stepId: s.id, milestoneId: m.id, position: index + 1 })} aria-label="Move down">
              ↓
            </button>
            <button className="btn-ghost px-1" onClick={() => edit({ op: "deleteStep", stepId: s.id })} aria-label="Delete step">
              ✕
            </button>
          </>
        )}
      </div>
      {open && (
        <div className="ml-8 flex flex-col gap-2 border-l border-line py-2 pl-4 text-[12px]">
          <Field label="Step" value={s.title} readOnly={readOnly} onSave={(title) => save({ title })} />
          <Field label="What to do" value={s.instructions} multiline readOnly={readOnly} onSave={(instructions) => save({ instructions })} />
          <Field label="Bubble next to the arrow" value={s.bubble} readOnly={readOnly} onSave={(bubble) => save({ bubble })} />
          <Field label="Done when" value={s.doneWhen} readOnly={readOnly} onSave={(doneWhen) => save({ doneWhen })} />
          <p className="text-muted">
            Checked by: {describeCheck(s.check)}
            {s.target && "name" in s.target ? ` · arrow: ${s.target.name}` : ""}
          </p>
        </div>
      )}
    </li>
  );
}

/** Adding a step: a title and how the guide knows it's done (every step needs a check). */
function AddStep({ milestoneId }: { milestoneId: string }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<"page" | "file" | "commit" | "push">("page");
  const [value, setValue] = useState("");
  const needsValue = kind === "page" || kind === "file";
  if (!open)
    return (
      <button className="btn-ghost ml-8 self-start text-[12px]" onClick={() => setOpen(true)}>
        + Add step
      </button>
    );
  const check: Check =
    kind === "page"
      ? { kind: "http", url: "http://localhost:3000", contains: escapeRegex(value.trim()) }
      : kind === "file"
        ? { kind: "file", path: `{project}/${value.trim().replace(/^\/+/, "")}` }
        : kind === "commit"
          ? { kind: "git", is: "clean" }
          : { kind: "git", is: "pushed" };
  const step: NewStepInput = {
    title: title.trim(),
    instructions: title.trim(),
    whyItMatters: "",
    doneWhen: describeCheck(check),
    estimatedMinutes: 15,
    searchTerms: [],
    check,
    bubble: title.trim().slice(0, 140),
  };
  return (
    <form
      className="ml-8 flex flex-col gap-2 rounded-md bg-hover p-2"
      onSubmit={(e) => {
        e.preventDefault();
        edit({ op: "addStep", milestoneId, step });
        setOpen(false);
        setTitle("");
        setValue("");
      }}
    >
      <input className="field" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What to do, e.g. Add a dark mode toggle" />
      <div className="flex items-center gap-2 text-[12px]">
        <span className="text-muted">Done when</span>
        <select className="field" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
          <option value="page">the page shows…</option>
          <option value="file">a file exists…</option>
          <option value="commit">everything is committed</option>
          <option value="push">it's pushed to GitHub</option>
        </select>
        {needsValue && (
          <input className="field flex-1" value={value} onChange={(e) => setValue(e.target.value)} placeholder={kind === "page" ? "Dark mode" : "app/settings/page.tsx"} />
        )}
      </div>
      <div className="flex gap-2">
        <button className="btn-primary" disabled={!title.trim() || (needsValue && !value.trim())}>
          Add
        </button>
        <button type="button" className="btn-ghost" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function Field({ label, value, onSave, multiline, readOnly }: { label: string; value: string; onSave: (v: string) => void; multiline?: boolean; readOnly?: boolean }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const commit = () => v.trim() && v !== value && onSave(v.trim());
  return (
    <label className="flex flex-col gap-0.5">
      <span className="text-[11px] text-muted">{label}</span>
      {readOnly ? (
        <span>{value}</span>
      ) : multiline ? (
        <textarea className="field min-h-16" value={v} onChange={(e) => setV(e.target.value)} onBlur={commit} />
      ) : (
        <input className="field" value={v} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && commit()} />
      )}
    </label>
  );
}

function InlineText({ value, onSave, className }: { value: string; onSave: (v: string) => void; className?: string }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const commit = () => v.trim() && v !== value && onSave(v.trim());
  return (
    <input
      className={`inline-edit ${className ?? ""}`}
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
    />
  );
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A check in words, for the editor. */
function describeCheck(c: Check): string {
  switch (c.kind) {
    case "command":
      return `\`${c.argv.join(" ")}\` works`;
    case "file":
      return `${c.path.replace("{project}/", "")} ${c.exists === false ? "is gone" : c.contains ? `contains “${c.contains}”` : "exists"}`;
    case "http":
      return `${c.url} ${c.contains ? `shows “${c.contains.replace(/\\(.)/g, "$1")}”` : "answers"}`;
    case "git":
      return { repo: "it's a Git repository", hasCommits: "there's a commit", hasRemote: "GitHub is connected", clean: "everything is committed", pushed: "it's pushed to GitHub" }[c.is];
    case "app":
      return `${c.names.join(" or ")} is installed`;
    case "all":
      return c.checks.map(describeCheck).join(" and ");
    case "any":
      return c.checks.map(describeCheck).join(" or ");
  }
}
