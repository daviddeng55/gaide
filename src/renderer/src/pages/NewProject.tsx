// New project (PRD §5.1): two or three quick inputs → three project cards → a plan.
import { ArrowLeft, Clock, RefreshCw, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { isSetupOnly, type IdeaMock, type ProjectIdea } from "../../../shared/plan.ts";
import { usePlan, type Route } from "../hooks.ts";
import { Badge, Banner, Button, Card, Field, Input, PageHeader, Skeleton, Spinner, TagInput } from "../ui.tsx";

export default function NewProject({ go }: { go: (r: Route | string) => void }) {
  const view = usePlan();
  const [interests, setInterests] = useState<string[]>([]);
  const [apps, setApps] = useState<string[]>([]);
  const [hours, setHours] = useState(5);
  const [tweak, setTweak] = useState("");
  const [picking, setPicking] = useState<number | null>(null);

  // Fill in last time's answers once they arrive.
  const saved = view?.profile;
  useEffect(() => {
    if (!saved) return;
    setInterests((v) => (v.length ? v : saved.interests.filter((i) => i !== "(not chosen yet)")));
    setApps((v) => (v.length ? v : saved.dailyApps));
    setHours(saved.hoursPerWeek);
  }, [saved]);

  if (!view) return <Skeleton className="h-64 w-full" />;

  const profile = { interests, dailyApps: apps, hoursPerWeek: hours };
  const canAsk = interests.length > 0 && view.aiReady && !view.busy;

  if (view.busy === "plan")
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-4 pt-24 text-center appear">
        <Spinner size={22} />
        <h1 className="text-[20px] font-semibold">Writing your plan</h1>
        <p className="text-[13.5px] leading-relaxed text-muted">
          Milestones that each end in something you can see working, every step with a way for Gaide to check it’s done. This can take a minute.
        </p>
      </div>
    );

  return (
    <>
      <PageHeader
        title="New project"
        subtitle="A few quick answers, and Gaide suggests three projects you could actually finish."
        actions={
          <Button variant="ghost" icon={<ArrowLeft size={15} />} onClick={() => go("home")}>
            Back
          </Button>
        }
      />
      {!view.aiReady && (
        <div className="mb-5">
          <Banner title="The AI isn’t connected yet" action={<Button size="sm" onClick={() => go("settings")}>Open Settings</Button>}>
            Add a Gemini key (or choose a model on this Mac) to get project ideas.
          </Banner>
        </div>
      )}
      {view.plan && isSetupOnly(view.plan) && (
        <div className="mb-5">
          <Banner title="This goes into the project you’ve been setting up">
            The idea you pick becomes “{view.plan.idea.title}”’s plan, after the setup steps, in the same folder.
          </Banner>
        </div>
      )}
      {view.error && (
        <div className="mb-5">
          <Banner tone="bad" title="That didn’t work">
            {view.error}
          </Banner>
        </div>
      )}

      <Card className="p-6">
        <form
          className="grid grid-cols-2 gap-x-5 gap-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (canAsk) void window.api.plan.ideas(profile);
          }}
        >
          <Field label="What are you into?" hint="Hobbies, sports, music, anything. Press Return after each.">
            {(id) => <TagInput id={id} value={interests} onChange={setInterests} placeholder="climbing, film photos, F1" />}
          </Field>
          <Field label="Apps you use every day" hint="Gaide can suggest something like them, made yours.">
            {(id) => <TagInput id={id} value={apps} onChange={setApps} placeholder="Strava, Spotify" />}
          </Field>
          <Field label={`About ${hours} ${hours === 1 ? "hour" : "hours"} a week`} hint="Projects are sized to fit two or three weeks of that.">
            {(id) => (
              <input id={id} type="range" min={1} max={20} value={hours} onChange={(e) => setHours(Number(e.target.value))} className="h-9 w-full accent-[var(--accent)]" />
            )}
          </Field>
          <div className="flex items-end justify-end">
            <Button type="submit" variant="primary" size="lg" disabled={!canAsk} busy={view.busy === "ideas"} icon={<Sparkles size={15} />}>
              {view.ideas.length ? "Show me 3 new ideas" : "Show me 3 projects"}
            </Button>
          </div>
        </form>
      </Card>

      {view.busy === "ideas" && !view.ideas.length && (
        <div className="mt-6 grid grid-cols-3 gap-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-[380px]" />
          ))}
        </div>
      )}

      {view.ideas.length > 0 && (
        <div className="mt-8 appear">
          <h2 className="mb-3 text-[15px] font-semibold">Pick one</h2>
          <div className="grid grid-cols-3 gap-3">
            {view.ideas.map((idea, i) => (
              <IdeaCard
                key={idea.title}
                idea={idea}
                disabled={!!view.busy}
                picking={picking === i}
                onPick={async () => {
                  setPicking(i);
                  const id = await window.api.plan.pick(i);
                  setPicking(null);
                  if (id) go({ page: "project", id, tab: "now" });
                }}
              />
            ))}
          </div>
          <form
            className="mt-4 flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (canAsk) void window.api.plan.ideas(profile, tweak);
            }}
          >
            <Input value={tweak} onChange={(e) => setTweak(e.target.value)} placeholder="Not quite right? Say what to change: “more about photos”, “something for my club”…" />
            <Button type="submit" disabled={!canAsk} busy={view.busy === "ideas"} icon={<RefreshCw size={14} />}>
              New ideas
            </Button>
          </form>
        </div>
      )}
    </>
  );
}

function IdeaCard({ idea, onPick, disabled, picking }: { idea: ProjectIdea; onPick: () => void; disabled: boolean; picking: boolean }) {
  return (
    <Card className="flex flex-col overflow-hidden">
      {idea.mock && <Wireframe mock={idea.mock} />}
      <div className="flex flex-1 flex-col gap-2 p-4">
        <h3 className="text-[15px] leading-snug font-semibold">{idea.title}</h3>
        <p className="text-[13px] leading-relaxed text-ink-2">{idea.pitch}</p>
        <p className="text-[12.5px] leading-relaxed text-muted">{idea.whyItFits}</p>
        <div className="mt-1 flex flex-wrap gap-1">
          {idea.skillsTaught.map((s) => (
            <Badge key={s}>{s}</Badge>
          ))}
        </div>
        <div className="mt-auto flex items-center gap-3 pt-4">
          <span className="flex items-center gap-1 text-[12px] text-muted tabular-nums">
            <Clock size={12} /> ~{idea.estimatedHours} h
          </span>
          <Button variant="primary" className="ml-auto" disabled={disabled} busy={picking} onClick={onPick}>
            Pick this
          </Button>
        </div>
      </div>
    </Card>
  );
}

/** "A picture or mock of the finished thing": the AI's blocks, drawn as a small browser-window sketch. */
function Wireframe({ mock }: { mock: IdeaMock }) {
  return (
    <div className="border-b border-line bg-well p-3" aria-label="Sketch of the finished app">
      <div className="overflow-hidden rounded-lg bg-surface shadow-card">
        <div className="flex items-center gap-1 border-b border-line px-2 py-1.5">
          {[0, 1, 2].map((i) => (
            <span key={i} className="h-1.5 w-1.5 rounded-full bg-line-strong" />
          ))}
          <span className="ml-2 h-2.5 flex-1 rounded-sm bg-well" />
        </div>
        <div className="flex h-[132px] flex-col gap-1.5 overflow-hidden p-2.5">
          {mock.blocks.map((b, i) => (
            <div key={i} className={`wf wf-${b.kind}`}>
              <span className="truncate">{b.label}</span>
              {b.kind === "chart" && (
                <span className="ml-auto flex h-5 items-end gap-0.5" aria-hidden>
                  {[5, 8, 4, 9, 6, 10, 7].map((h, j) => (
                    <span key={j} className="w-1.5 rounded-sm bg-accent opacity-70" style={{ height: `${h * 10}%` }} />
                  ))}
                </span>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
