// "Plan": every milestone and step, editable at any time (PRD §5.2). Editing a step changes it in place;
// "Re-plan after this" asks the AI to rewrite everything after a milestone, keeping finished work.
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, CircleCheck, CircleDashed, CircleSlash, Plus, RefreshCw, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import type { NewStepInput, PlanEdit, PlanView, StepPatch } from "../../../../shared/ipc.ts";
import { currentStep, type Check, type Milestone, type Step } from "../../../../shared/plan.ts";
import { Badge, Banner, Button, Card, Confirm, cx, Field, IconButton, Input, Textarea } from "../../ui.tsx";

const edit = (e: PlanEdit) => void window.api.plan.edit(e);

export default function PlanEditor({ view }: { view: PlanView }) {
  const plan = view.plan!;
  const nowId = currentStep(plan)?.step.id ?? null;
  const [newMilestone, setNewMilestone] = useState("");
  const build = plan.milestones.filter((m) => m.kind === "build").flatMap((m) => m.steps);
  const minutes = build.reduce((t, s) => t + s.estimatedMinutes, 0);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <p className="flex-1 text-[13px] text-muted">
          {plan.milestones.length} milestones · {build.length} build steps · about {Math.max(1, Math.round(minutes / 60))} hours. Change anything: Gaide checks
          each step the same way.
        </p>
        {view.busy === "replan" && <p className="text-[12.5px] text-muted">Re-planning…</p>}
      </div>
      {view.error && (
        <Banner tone="bad" title="Not saved">
          {view.error}
        </Banner>
      )}
      {plan.milestones.map((m, i) => (
        <MilestoneCard key={m.id} m={m} index={i} count={plan.milestones.length} busy={!!view.busy} nowId={nowId} />
      ))}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (newMilestone.trim()) edit({ op: "addMilestone", title: newMilestone.trim() });
          setNewMilestone("");
        }}
      >
        <Input value={newMilestone} onChange={(e) => setNewMilestone(e.target.value)} placeholder="Name a new milestone" />
        <Button type="submit" icon={<Plus size={14} />} disabled={!newMilestone.trim()}>
          Add milestone
        </Button>
      </form>
    </div>
  );
}

function MilestoneCard({ m, index, count, busy, nowId }: { m: Milestone; index: number; count: number; busy: boolean; nowId: string | null }) {
  const setup = m.kind === "setup";
  const done = m.steps.filter((s) => s.status !== "todo").length;
  const hasNow = m.steps.some((s) => s.id === nowId);
  const [open, setOpen] = useState(hasNow || (!setup && done < m.steps.length));
  const [replanning, setReplanning] = useState(false);
  const [note, setNote] = useState("");
  const [deleting, setDeleting] = useState(false);
  return (
    <Card>
      <div className="flex items-center gap-2 px-4 py-3">
        <IconButton label={open ? "Collapse" : "Expand"} onClick={() => setOpen(!open)}>
          {open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
        </IconButton>
        <span className="w-5 shrink-0 text-center text-[12px] font-semibold text-muted tabular-nums">{setup ? "0" : index}</span>
        {setup ? (
          <h3 className="min-w-0 flex-1 truncate text-[14px] font-semibold">{m.title}</h3>
        ) : (
          <InlineText className="min-w-0 flex-1 text-[14px] font-semibold" value={m.title} onSave={(title) => edit({ op: "updateMilestone", milestoneId: m.id, patch: { title } })} />
        )}
        <span className={cx("shrink-0 text-[12px] tabular-nums", done === m.steps.length && m.steps.length ? "text-good" : "text-muted")}>
          {done}/{m.steps.length}
        </span>
        {!setup && (
          <div className="flex shrink-0 items-center">
            <IconButton label="Move up" disabled={index <= 1} onClick={() => edit({ op: "moveMilestone", milestoneId: m.id, position: index - 1 })}>
              <ArrowUp size={14} />
            </IconButton>
            <IconButton label="Move down" disabled={index >= count - 1} onClick={() => edit({ op: "moveMilestone", milestoneId: m.id, position: index + 1 })}>
              <ArrowDown size={14} />
            </IconButton>
            <IconButton label="Delete milestone" onClick={() => setDeleting(true)}>
              <Trash2 size={14} />
            </IconButton>
          </div>
        )}
      </div>
      {open && (
        <div className="border-t border-line px-4 pt-2 pb-3">
          {m.goal && <p className="py-1.5 pl-[60px] text-[12.5px] text-muted">{m.goal}</p>}
          <ol>
            {m.steps.map((s, j) => (
              <StepRow key={s.id} s={s} m={m} index={j} readOnly={setup} isNow={s.id === nowId} />
            ))}
          </ol>
          {!setup && <AddStep milestoneId={m.id} />}
          {index < count - 1 && !setup && (
            <div className="mt-2 pl-[60px]">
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
                  <Input autoFocus value={note} onChange={(e) => setNote(e.target.value)} placeholder="What should change after this milestone? (optional)" />
                  <Button type="submit" variant="primary" disabled={busy}>
                    Re-plan
                  </Button>
                  <Button type="button" variant="ghost" onClick={() => setReplanning(false)}>
                    Cancel
                  </Button>
                </form>
              ) : (
                <Button variant="ghost" size="sm" icon={<RefreshCw size={13} />} disabled={busy} onClick={() => setReplanning(true)}>
                  Re-plan everything after this
                </Button>
              )}
            </div>
          )}
        </div>
      )}
      <Confirm
        open={deleting}
        title={`Delete “${m.title}”?`}
        confirmLabel="Delete milestone"
        danger
        onCancel={() => setDeleting(false)}
        onConfirm={() => {
          edit({ op: "deleteMilestone", milestoneId: m.id });
          setDeleting(false);
        }}
      >
        Its {m.steps.length} {m.steps.length === 1 ? "step goes" : "steps go"} too. Your code isn’t touched.
      </Confirm>
    </Card>
  );
}

function StatusIcon({ status }: { status: Step["status"] }) {
  if (status === "done") return <CircleCheck size={15} className="text-good" aria-label="Done" />;
  if (status === "skipped") return <CircleSlash size={15} className="text-faint" aria-label="Skipped" />;
  return <CircleDashed size={15} className="text-faint" aria-label="To do" />;
}

function StepRow({ s, m, index, readOnly, isNow }: { s: Step; m: Milestone; index: number; readOnly: boolean; isNow: boolean }) {
  const [open, setOpen] = useState(false);
  const save = (patch: StepPatch) => edit({ op: "updateStep", stepId: s.id, patch });
  return (
    <li>
      <div className={cx("group flex items-center gap-2 rounded-lg py-1 pr-1 pl-7", isNow ? "bg-accent-soft" : "hover:bg-hover")} aria-current={isNow ? "step" : undefined}>
        <span className="flex w-6 justify-center">
          <StatusIcon status={s.status} />
        </span>
        <button className={cx("min-w-0 flex-1 truncate py-1 text-left text-[13.5px]", s.status === "skipped" && "text-muted line-through")} onClick={() => setOpen(!open)}>
          {s.title}
        </button>
        {isNow && <Badge tone="accent">Now</Badge>}
        <span className="shrink-0 text-[12px] text-faint tabular-nums">{s.estimatedMinutes} min</span>
        {!readOnly && (
          <div className="flex shrink-0 items-center opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
            <IconButton label="Move up" disabled={index === 0} onClick={() => edit({ op: "moveStep", stepId: s.id, milestoneId: m.id, position: index - 1 })}>
              <ArrowUp size={13} />
            </IconButton>
            <IconButton label="Move down" disabled={index === m.steps.length - 1} onClick={() => edit({ op: "moveStep", stepId: s.id, milestoneId: m.id, position: index + 1 })}>
              <ArrowDown size={13} />
            </IconButton>
            <IconButton label="Delete step" onClick={() => edit({ op: "deleteStep", stepId: s.id })}>
              <Trash2 size={13} />
            </IconButton>
          </div>
        )}
      </div>
      {open && (
        <div className="my-2 ml-[60px] grid grid-cols-2 gap-3 rounded-lg bg-well p-4 appear">
          <TextField label="Step" value={s.title} readOnly={readOnly} onSave={(title) => save({ title })} />
          <TextField label="Bubble next to the arrow" value={s.bubble} readOnly={readOnly} onSave={(bubble) => save({ bubble })} />
          <TextField className="col-span-2" label="What to do" multiline value={s.instructions} readOnly={readOnly} onSave={(instructions) => save({ instructions })} />
          <TextField label="Done when" value={s.doneWhen} readOnly={readOnly} onSave={(doneWhen) => save({ doneWhen })} />
          <div className="flex flex-col gap-1.5">
            <span className="text-[12.5px] font-medium text-ink-2">Gaide checks</span>
            <p className="text-[13px] leading-snug text-muted">
              {describeCheck(s.check)}
              {s.target && "name" in s.target ? ` · the arrow points at ${s.target.name}` : ""}
            </p>
          </div>
        </div>
      )}
    </li>
  );
}

/** Adding a step: a title and how Gaide will know it's done (every step needs a check). */
function AddStep({ milestoneId }: { milestoneId: string }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<"page" | "file" | "commit" | "push">("page");
  const [value, setValue] = useState("");
  const needsValue = kind === "page" || kind === "file";
  if (!open)
    return (
      <Button variant="ghost" size="sm" className="mt-1 ml-[52px]" icon={<Plus size={13} />} onClick={() => setOpen(true)}>
        Add step
      </Button>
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
      className="my-2 ml-[60px] flex flex-col gap-3 rounded-lg bg-well p-4 appear"
      onSubmit={(e) => {
        e.preventDefault();
        edit({ op: "addStep", milestoneId, step });
        setOpen(false);
        setTitle("");
        setValue("");
      }}
    >
      <Field label="What to do">{(id) => <Input id={id} autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Add a dark mode toggle" />}</Field>
      <div className="flex items-end gap-2">
        <Field label="Done when" className="w-60">
          {(id) => (
            <select id={id} value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} className="h-9 rounded-lg bg-surface px-2.5 text-[13.5px] shadow-card">
              <option value="page">the page shows…</option>
              <option value="file">a file exists…</option>
              <option value="commit">everything is committed</option>
              <option value="push">it’s pushed to GitHub</option>
            </select>
          )}
        </Field>
        {needsValue && <Input value={value} onChange={(e) => setValue(e.target.value)} placeholder={kind === "page" ? "Dark mode" : "app/settings/page.tsx"} aria-label={kind === "page" ? "Text on the page" : "File path"} />}
      </div>
      <div className="flex gap-2">
        <Button type="submit" variant="primary" disabled={!title.trim() || (needsValue && !value.trim())}>
          Add step
        </Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function TextField({ label, value, onSave, multiline, readOnly, className }: { label: string; value: string; onSave: (v: string) => void; multiline?: boolean; readOnly?: boolean; className?: string }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const commit = () => v.trim() && v !== value && onSave(v.trim());
  return (
    <Field label={label} className={className}>
      {(id) =>
        readOnly ? (
          <p id={id} className="selectable text-[13px] leading-snug text-ink-2">
            {value}
          </p>
        ) : multiline ? (
          <Textarea id={id} value={v} onChange={(e) => setV(e.target.value)} onBlur={commit} className="bg-surface" />
        ) : (
          <Input id={id} value={v} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && commit()} className="bg-surface" />
        )
      }
    </Field>
  );
}

function InlineText({ value, onSave, className }: { value: string; onSave: (v: string) => void; className?: string }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const commit = () => (v.trim() && v !== value ? onSave(v.trim()) : setV(value));
  return (
    <input
      aria-label="Milestone name"
      className={cx("-ml-1 rounded-md bg-transparent px-1 py-0.5 outline-none hover:bg-hover focus:bg-well focus:shadow-[inset_0_0_0_1.5px_var(--accent)]", className)}
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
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
    case "all":
      return c.checks.map(describeCheck).join(" and ");
    case "any":
      return c.checks.map(describeCheck).join(" or ");
  }
}
