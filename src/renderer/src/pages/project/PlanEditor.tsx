// "Plan": every milestone and step, editable at any time (PRD §5.2). Editing a step changes it in place;
// "Re-plan Everything After This" asks the AI to rewrite everything after a milestone, keeping finished work.
import { ChevronRight, Plus } from "lucide-react";
import { useEffect, useId, useState, type ReactNode } from "react";
import type { ChapterView, NewStepInput, PlanEdit, PlanView, StepPatch } from "../../../../shared/ipc.ts";
import { currentStep, type Check, type Milestone, type Plan, type Step } from "../../../../shared/plan.ts";
import { plansCodingAi } from "../../../../shared/codingAi.ts";
import { Button, Confirm, cx, inline, Input, MoreMenu, Notice, Spinner, StepMark, Textarea } from "../../ui.tsx";
import ProjectSettings from "./ProjectSettings.tsx";

const edit = (e: PlanEdit) => void window.api.plan.edit(e);

export default function PlanEditor({ view }: { view: PlanView }) {
  const plan = view.plan!;
  const nowId = currentStep(plan)?.step.id ?? null;
  // The same counts as the header and the list below (setup included); the time is for the steps still to do.
  const steps = plan.milestones.flatMap((m) => m.steps);
  const left = steps.filter((s) => s.status === "todo");
  const minutes = left.reduce((t, s) => t + s.estimatedMinutes, 0);
  const time = minutes < 60 ? `about ${Math.max(5, Math.round(minutes / 5) * 5)} minutes` : `about ${Math.round(minutes / 60)} ${Math.round(minutes / 60) === 1 ? "hour" : "hours"}`;
  const hasBuild = plan.milestones.some((m) => m.kind === "build");
  // The starter is written out step by step, with checks made for each line: it isn't edited, only followed.
  const scripted = !plansCodingAi(plan);
  const skipped = steps.filter((s) => s.status === "skipped").length;
  return (
    <div className="flex flex-col gap-7">
      <div>
        <p className="selectable max-w-[640px] text-[13px] leading-relaxed">{plan.idea.pitch}</p>
        <p className="mt-1 flex items-center gap-2 text-[13px] text-label-2">
          {hasBuild && (
            <span>
              {plan.milestones.length} parts · {steps.length} steps · {left.length ? `${time} to go` : skipped ? "at the end" : "all done"}
              {skipped > 0 && ` · ${skipped} skipped: click one, then Do This Step`}
            </span>
          )}
          {view.busy === "replan" && (
            <span className="flex items-center gap-1.5">
              <Spinner size={11} /> Re-planning…
            </span>
          )}
        </p>
      </div>
      {view.error && <Notice tone="bad">{view.error}</Notice>}
      <ProjectSettings plan={plan} />
      {plan.milestones.map((m, i) => {
        // A course in chapters: a chapter's heading goes before its first part.
        const at = view.chapters?.findIndex((c) => c.milestoneIds[0] === m.id) ?? -1;
        const group = <MilestoneGroup key={m.id} m={m} index={i} count={plan.milestones.length} busy={!!view.busy} nowId={nowId} scripted={scripted} />;
        return at < 0 ? group : [<ChapterHead key={`chapter-${at}`} at={at} chapter={view.chapters![at]!} plan={plan} />, group];
      })}
      {!scripted && <AddMilestone />}
      {view.chapters?.some((c) => !c.added) && (
        <section aria-label="Chapters still to come">
          <h2 className="mb-1.5 text-[13px] font-semibold text-label-2">Still to come</h2>
          <div className={BOX}>
            {view.chapters.map((c, i) =>
              c.added ? null : (
                <div key={c.title} className="flex items-start gap-2.5 px-3 py-2.5 text-[13px]">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-fill text-[11px] font-semibold text-label-2">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-label-2">{c.title}</p>
                    <p className="leading-snug text-label-3">{c.goal}</p>
                  </div>
                  <span className="shrink-0 text-label-3">{c.written ? `about ${c.hours} h` : "coming"}</span>
                </div>
              ),
            )}
          </div>
          <p className="mt-1.5 text-[13px] text-label-2">Each chapter opens when you finish the one before. It goes on in this same project.</p>
        </section>
      )}
    </div>
  );
}

/** A chapter's heading in the plan: its number, title and goal, and done when all its steps are. */
function ChapterHead({ at, chapter, plan }: { at: number; chapter: ChapterView; plan: Plan }) {
  const steps = plan.milestones.filter((m) => chapter.milestoneIds.includes(m.id)).flatMap((m) => m.steps);
  const done = steps.length > 0 && steps.every((s) => s.status !== "todo");
  return (
    <header className="-mb-3 border-t border-sep pt-5">
      <p className="text-[13px] font-semibold text-label-2">Chapter {at + 1}</p>
      <h2 className="text-[17px] font-semibold">{chapter.title}</h2>
      <p className={cx("mt-0.5 text-[13px] leading-snug", done ? "text-green" : "text-label-2")}>{done ? `Done · ${chapter.goal}` : chapter.goal}</p>
    </header>
  );
}

/** A grouped list's box (the same look as Group, for lists with their own header). */
const BOX = "glass overflow-hidden rounded-[9px] [&>*+*]:border-t [&>*+*]:border-sep";

function MilestoneGroup({ m, index, count, busy, nowId, scripted }: { m: Milestone; index: number; count: number; busy: boolean; nowId: string | null; scripted: boolean }) {
  const setup = m.kind === "setup" || scripted;
  const done = m.steps.filter((s) => s.status === "done").length;
  const skipped = m.steps.filter((s) => s.status === "skipped").length;
  const finished = m.steps.length > 0 && done + skipped === m.steps.length;
  const hasNow = m.steps.some((s) => s.id === nowId);
  const [open, setOpen] = useState(hasNow || !finished || skipped > 0);
  const [replanning, setReplanning] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const last = index >= count - 1;
  return (
    <section aria-label={m.title}>
      <header className="mb-1.5 flex min-h-6 items-center gap-1.5 pr-1">
        <button
          aria-expanded={open}
          aria-label={open ? `Hide the steps in ${m.title}` : `Show the steps in ${m.title}`}
          className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[4px] text-label-2 hover:bg-fill-2"
          onClick={() => setOpen(!open)}
        >
          <ChevronRight size={12} strokeWidth={2.25} className={cx("transition-transform duration-150", open && "rotate-90")} />
        </button>
        {setup ? (
          <h2 className="min-w-0 flex-1 truncate text-[13px] font-semibold">{m.title}</h2>
        ) : (
          <InlineText className="min-w-0 flex-1 text-[13px] font-semibold" value={m.title} onSave={(title) => edit({ op: "updateMilestone", milestoneId: m.id, patch: { title } })} />
        )}
        <span className={cx("shrink-0 text-[13px] tabular-nums", finished && !skipped ? "text-green" : "text-label-2")}>
          {done} of {m.steps.length}
          {skipped > 0 && <span className="text-label-2"> · {skipped} skipped</span>}
        </span>
        {setup ? (
          <span className="w-6 shrink-0" />
        ) : (
          <MoreMenu
            label={`More for ${m.title}`}
            items={[
              { label: "Move Up", disabled: index <= 1, onSelect: () => edit({ op: "moveMilestone", milestoneId: m.id, position: index - 1 }) },
              { label: "Move Down", disabled: last, onSelect: () => edit({ op: "moveMilestone", milestoneId: m.id, position: index + 1 }) },
              { label: "Re-plan Everything After This…", disabled: last || busy, onSelect: () => setReplanning(true) },
              { label: "Delete Part…", destructive: true, onSelect: () => setDeleting(true) },
            ]}
          />
        )}
      </header>
      {m.goal && open && <p className="-mt-0.5 mb-2 pl-[26px] text-[13px] leading-snug text-label-2">{m.goal}</p>}

      {open ? (
        <div className={BOX}>
          {m.steps.map((s, j) => (
            <StepRow key={s.id} s={s} m={m} index={j} readOnly={setup} isNow={s.id === nowId} />
          ))}
          {!setup && <AddStep milestoneId={m.id} />}
          {replanning && <Replan milestone={m} busy={busy} onClose={() => setReplanning(false)} />}
        </div>
      ) : (
        <button className="flex h-[34px] w-full items-center rounded-[9px] bg-fill px-3 text-left text-[13px] text-label-2 hover:bg-fill-2" onClick={() => setOpen(true)}>
          {m.steps.length === 1 ? (skipped ? "The step was skipped" : finished ? "The step is done" : "1 step") : finished && !skipped ? `All ${m.steps.length} steps done` : skipped ? `${done} done, ${skipped} skipped` : `${m.steps.length} steps`}
        </button>
      )}

      <Confirm
        open={deleting}
        title={`Delete “${m.title}”?`}
        confirmLabel="Delete"
        danger
        onCancel={() => setDeleting(false)}
        onConfirm={() => {
          edit({ op: "deleteMilestone", milestoneId: m.id });
          setDeleting(false);
        }}
      >
        Its {m.steps.length} {m.steps.length === 1 ? "step goes" : "steps go"} too. Your code isn’t touched.
      </Confirm>
    </section>
  );
}

function StepRow({ s, m, index, readOnly, isNow }: { s: Step; m: Milestone; index: number; readOnly: boolean; isNow: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div data-step={s.id}>
      <div className={cx("group flex min-h-[34px] items-center gap-2.5 pr-1.5 pl-3", isNow && "bg-accent-soft")} aria-current={isNow ? "step" : undefined}>
        <StepMark status={s.status} now={isNow} />
        <button
          aria-expanded={open}
          className={cx("min-w-0 flex-1 truncate py-2 text-left text-[13px]", s.status === "skipped" && "text-label-2 line-through", isNow && "font-normal")}
          onClick={() => setOpen(!open)}
        >
          {s.title}
        </button>
        {isNow && <span className="shrink-0 text-[13px] font-semibold text-accent">Now</span>}
        {s.status === "skipped" && (
          <button
            type="button"
            className="shrink-0 rounded-[5px] px-1.5 py-0.5 text-[13px] font-normal text-accent hover:bg-fill-2"
            title="Takes this step off the skipped list. Gaide guides it next if it's the first step still to do."
            onClick={() => edit({ op: "reopenStep", stepId: s.id })}
          >
            Do This Step
          </button>
        )}
        <span className="w-[52px] shrink-0 text-right text-[13px] text-label-3 tabular-nums">{s.estimatedMinutes} min</span>
        {readOnly ? (
          <span className="w-6 shrink-0" />
        ) : (
          <div className="shrink-0 opacity-0 group-hover:opacity-100 focus-within:opacity-100 has-[[aria-expanded=true]]:opacity-100">
            <MoreMenu
              label={`More for ${s.title}`}
              items={[
                { label: "Move Up", disabled: index === 0, onSelect: () => edit({ op: "moveStep", stepId: s.id, milestoneId: m.id, position: index - 1 }) },
                { label: "Move Down", disabled: index === m.steps.length - 1, onSelect: () => edit({ op: "moveStep", stepId: s.id, milestoneId: m.id, position: index + 1 }) },
                { label: "Delete Step", destructive: true, onSelect: () => edit({ op: "deleteStep", stepId: s.id }) },
              ]}
            />
          </div>
        )}
      </div>
      {open && <StepDetail s={s} readOnly={readOnly} />}
    </div>
  );
}

/** A step opened up: label on the left, the words on the right; edits save when you leave the field. */
function StepDetail({ s, readOnly }: { s: Step; readOnly: boolean }) {
  const save = (patch: StepPatch) => edit({ op: "updateStep", stepId: s.id, patch });
  return (
    <div className="grid grid-cols-[112px_minmax(0,1fr)] items-start gap-x-3 gap-y-2.5 border-t border-sep py-3 pr-3 pl-[37px]">
      <Detail label="Step" value={s.title} readOnly={readOnly} onSave={(title) => save({ title })} />
      <Detail label="What to do" value={s.instructions} readOnly={readOnly} multiline onSave={(instructions) => save({ instructions })} />
      {(s.expect || !readOnly) && <Detail label="You should see" value={s.expect ?? ""} readOnly={readOnly} multiline onSave={(expect) => save({ expect })} />}
      <Detail label="Bubble text" value={s.bubble} readOnly={readOnly} onSave={(bubble) => save({ bubble })} />
      <Detail label="Done when" value={s.doneWhen} readOnly={readOnly} onSave={(doneWhen) => save({ doneWhen })} />
      <span className="pt-px text-[13px] text-label-2">Gaide checks</span>
      <p className="text-[13px] leading-snug text-label-2">
        {inline(describeCheck(s.check))}
        {s.target && "name" in s.target ? `. The arrow points at ${s.target.name}.` : "."}
      </p>
    </div>
  );
}

function Detail({ label, value, onSave, multiline, readOnly }: { label: string; value: string; onSave: (v: string) => void; multiline?: boolean; readOnly: boolean }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const commit = () => v.trim() && v !== value && onSave(v.trim());
  const id = useId();
  return (
    <>
      <label htmlFor={id} className={cx("text-[13px] text-label-2", readOnly ? "pt-px" : "pt-[5px]")}>
        {label}
      </label>
      {readOnly ? (
        <p id={id} className="selectable text-[13px] leading-snug">
          {value}
        </p>
      ) : multiline ? (
        <Textarea id={id} value={v} onChange={(e) => setV(e.target.value)} onBlur={commit} />
      ) : (
        <Input id={id} value={v} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && commit()} />
      )}
    </>
  );
}

/** The last row of a milestone: add a step, with how Gaide will know it's done (every step needs a check). */
function AddStep({ milestoneId }: { milestoneId: string }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<"page" | "file" | "commit" | "push">("page");
  const [value, setValue] = useState("");
  const needsValue = kind === "page" || kind === "file";
  if (!open)
    return (
      <button className="flex h-[34px] w-full items-center gap-2.5 pl-3 text-left text-[13px] text-accent hover:bg-fill-2" onClick={() => setOpen(true)}>
        <Plus size={15} strokeWidth={1.75} /> Add Step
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
  const close = () => {
    setOpen(false);
    setTitle("");
    setValue("");
  };
  return (
    <form
      className="grid grid-cols-[112px_minmax(0,1fr)] items-center gap-x-3 gap-y-2.5 py-3 pr-3 pl-[37px]"
      onSubmit={(e) => {
        e.preventDefault();
        edit({ op: "addStep", milestoneId, step });
        close();
      }}
    >
      <Label htmlFor={`new-${milestoneId}`}>New step</Label>
      <Input id={`new-${milestoneId}`} autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Add a dark mode switch" />
      <Label htmlFor={`kind-${milestoneId}`}>Done when</Label>
      <div className="flex gap-2">
        <select
          id={`kind-${milestoneId}`}
          value={kind}
          onChange={(e) => setKind(e.target.value as typeof kind)}
          className="h-7 shrink-0 rounded-[6px] border border-field-border bg-field px-1.5 text-[13px]"
        >
          <option value="page">the page shows…</option>
          <option value="file">a file exists…</option>
          <option value="commit">everything is committed</option>
          <option value="push">it’s pushed to GitHub</option>
        </select>
        {needsValue && (
          <Input
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={kind === "page" ? "Dark mode" : "app/settings/page.tsx"}
            aria-label={kind === "page" ? "Text on the page" : "File path"}
          />
        )}
      </div>
      <div className="col-start-2 flex justify-end gap-2 pt-0.5">
        <Button type="button" onClick={close}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" disabled={!title.trim() || (needsValue && !value.trim())}>
          Add Step
        </Button>
      </div>
    </form>
  );
}

const Label = ({ htmlFor, children }: { htmlFor: string; children: ReactNode }) => (
  <label htmlFor={htmlFor} className="text-[13px] text-label-2">
    {children}
  </label>
);

/** Re-plan everything after a milestone, with an optional note on what should change. */
function Replan({ milestone, busy, onClose }: { milestone: Milestone; busy: boolean; onClose: () => void }) {
  const [note, setNote] = useState("");
  return (
    <form
      className="flex flex-col gap-2 px-3 py-3"
      onSubmit={(e) => {
        e.preventDefault();
        void window.api.plan.replanAfter(milestone.id, note);
        onClose();
      }}
    >
      <p className="text-[13px] text-label-2">Gaide rewrites every part after “{milestone.title}”. Finished steps stay as they are.</p>
      <div className="flex gap-2">
        <Input autoFocus value={note} onChange={(e) => setNote(e.target.value)} placeholder="What should change? (optional)" aria-label="What should change" />
        <Button type="button" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" disabled={busy}>
          Re-plan
        </Button>
      </div>
    </form>
  );
}

function AddMilestone() {
  const [title, setTitle] = useState("");
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (title.trim()) edit({ op: "addMilestone", title: title.trim() });
        setTitle("");
      }}
    >
      <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Name a new part" aria-label="New part name" />
      <Button type="submit" disabled={!title.trim()}>
        Add Part
      </Button>
    </form>
  );
}

function InlineText({ value, onSave, className }: { value: string; onSave: (v: string) => void; className?: string }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const commit = () => (v.trim() && v !== value ? onSave(v.trim()) : setV(value));
  return (
    <input
      aria-label="Part name"
      className={cx("-ml-1 rounded-[5px] bg-transparent px-1 py-px hover:bg-fill-2 focus:bg-field", className)}
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") {
          setV(value);
          requestAnimationFrame(() => (e.target as HTMLInputElement).blur());
        }
      }}
    />
  );
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A check in words. */
export function describeCheck(c: Check): string {
  switch (c.kind) {
    case "command":
      return `\`${c.argv.join(" ")}\` works`;
    case "file":
      return `${c.path.replace("{project}/", "")} ${c.exists === false ? "is gone" : c.contains ? `contains “${c.contains.replace(/\\(.)/g, "$1")}”` : "exists"}`;
    case "http":
      return `${c.url.replace("{liveUrl}", "your live site")} ${c.contains ? `shows “${c.contains.replace(/\\(.)/g, "$1")}”` : "loads"}`;
    case "git":
      return { repo: "it's a Git repository", hasCommits: "there's a commit", hasRemote: "GitHub is connected", clean: "everything is committed", pushed: "it's pushed to GitHub" }[c.is];
    case "app":
      return `${c.names.join(" or ")} is installed`;
    case "download":
      return "the download is in your Downloads folder";
    case "window": {
      const app = { browser: "the browser", editor: "VS Code", terminal: "Terminal", python: "Python", simulator: "the Simulator", docker: "Docker Desktop", xcode: "Xcode", finder: "Finder" }[c.app];
      const plain = (p: string) => p.replace("{projectName}", "your project").replace(/\\(.)/g, "$1");
      if (c.url) return `${app} is at ${plain(c.url)}`;
      return c.title ? `${app} shows “${plain(c.title)}”` : `${app} has a window open`;
    }
    case "codingAi":
      return c.open === "project" ? "your coding AI is open in the project" : c.open === "idle" ? "your coding AI has stopped" : "your coding AI is closed";
    case "confirm":
      return "you click Done";
    case "all":
      return c.checks.map(describeCheck).join(" and ");
    case "any":
      return c.checks.map(describeCheck).join(" or ");
  }
}
