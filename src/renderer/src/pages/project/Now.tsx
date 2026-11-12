// "Now": the step you're on (the arrow on your screen points at it), plus the teaching layer beside it.
import { CircleCheck, Eye, EyeOff, Pause, Play, SkipForward, TerminalSquare } from "lucide-react";
import { useState } from "react";
import type { GuideView, RunnerView } from "../../../../shared/ipc.ts";
import type { Plan } from "../../../../shared/plan.ts";
import { useGuide, useTeach } from "../../hooks.ts";
import { Banner, Button, Card, CopyBox, Dot, Input, inline, SectionTitle, Skeleton } from "../../ui.tsx";
import { ExplainBackCard, Explanation, HelpCard, PredictCard, PromptBox } from "./Teach.tsx";

export default function Now({ plan, goTab }: { plan: Plan; goTab: (t: "now" | "plan" | "finish") => void }) {
  const guide = useGuide();
  const teach = useTeach();
  const run = guide?.run;
  if (!guide || !run || run.projectId !== plan.id) return <Skeleton className="h-64 w-full" />;
  const guiding = guide.started && !run.paused;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)_320px] items-start gap-6 max-[1000px]:grid-cols-1">
      <div className="flex min-w-0 flex-col gap-4">
        {guide.started && !guide.accessibility && (
          <Banner
            tone="warn"
            title="Gaide can’t point at things yet"
            action={
              <Button size="sm" onClick={() => void window.api.guide.openAccessibilitySettings()}>
                Open Settings
              </Button>
            }
          >
            Allow Gaide in System Settings → Privacy &amp; Security → Accessibility. Until then you’ll see the bubble without the arrow.
          </Banner>
        )}
        {run.finished && !run.hasBuild ? (
          <MacReady />
        ) : run.finished ? (
          <AllDone goTab={goTab} />
        ) : (
          <>
            {!guiding && <StartCard started={guide.started} />}
            {run.current && <StepCard run={run} guide={guide} guiding={guiding} />}
          </>
        )}
        {teach?.explainBack && <ExplainBackCard v={teach.explainBack} />}
        {teach?.explanation && <Explanation v={teach.explanation} />}
      </div>

      <aside className="flex min-w-0 flex-col gap-5">
        {teach?.predict && <PredictCard v={teach.predict} />}
        {teach && run.current && guide.started && <HelpCard v={teach} />}
        <UpNext run={run} />
        <ClaudeStatus guide={guide} />
      </aside>
    </div>
  );
}

/** Before guiding starts (or while paused): what will happen, and one button. */
function StartCard({ started }: { started: boolean }) {
  return (
    <Card className="flex items-center gap-6 overflow-hidden p-6">
      <div className="min-w-0 flex-1">
        <h2 className="text-[16px] font-semibold">{started ? "Guiding is paused" : "Ready when you are"}</h2>
        <p className="mt-1.5 max-w-md text-[13.5px] leading-relaxed text-muted">
          {started
            ? "Nothing on your screen until you resume. Your progress is saved."
            : "Gaide puts a small arrow on your screen pointing at each next step, and notices the moment it’s done. Keep this window beside your work, or hide it."}
        </p>
        <Button variant="primary" size="lg" className="mt-4" icon={<Play size={15} />} onClick={() => void window.api.guide.start()}>
          {started ? "Resume guiding" : "Start guiding"}
        </Button>
      </div>
      {/* A small preview of what appears on screen. */}
      <div className="relative h-[104px] w-[200px] shrink-0 rounded-xl bg-well" aria-hidden>
        <div className="absolute top-5 left-6 h-6 w-24 rounded-md bg-surface shadow-card" />
        <svg width="22" height="22" viewBox="0 0 22 22" className="absolute top-[38px] left-[66px] drop-shadow">
          <path d="M2 2 L20 9.2 L12.2 11.9 L9.4 19.8 Z" fill="var(--accent)" stroke="white" strokeWidth="1.6" strokeLinejoin="round" />
        </svg>
        <div className="absolute top-[58px] left-[84px] rounded-lg bg-surface px-2.5 py-1 text-[11px] whitespace-nowrap shadow-pop">Click here next</div>
      </div>
    </Card>
  );
}

function StepCard({ run, guide, guiding }: { run: RunnerView; guide: GuideView; guiding: boolean }) {
  const cur = run.current!;
  const teach = useTeach();
  const step = run.steps.find((s) => s.id === cur.id);
  const index = run.steps.findIndex((s) => s.id === cur.id);
  return (
    <Card className="p-6" key={cur.id}>
      <p className="flex items-center gap-2 text-[12px] font-medium text-muted">
        <span className="text-accent">Step {index + 1}</span>
        <span>·</span>
        <span className="truncate">{step?.milestone}</span>
      </p>
      <h2 className="mt-1.5 text-[19px] leading-snug font-semibold tracking-[-0.01em]">{cur.title}</h2>
      <p className="selectable mt-2 text-[14px] leading-relaxed text-ink-2">{inline(cur.instructions)}</p>

      {cur.copyText && (
        <div className="mt-4">
          <CopyBox text={cur.copyText} label="the command" />
        </div>
      )}
      {teach?.prompt && teach.prompt.stepId === cur.id && (
        <div className="mt-4">
          <PromptBox v={teach.prompt} />
        </div>
      )}
      {cur.needs === "githubUser" && <GithubUser initial={guide.githubUser ?? ""} />}
      {cur.needs === "liveUrl" && <LiveUrl initial={guide.liveUrl ?? ""} />}

      <div className="mt-5 flex items-center gap-3 border-t border-line pt-4">
        <p className="flex min-w-0 flex-1 items-start gap-2 text-[12.5px] leading-snug text-muted">
          <span className="mt-[5px]">{guiding ? <Dot state="live" /> : <Dot state="off" />}</span>
          <span className="selectable min-w-0 break-words" title={guiding && cur.detail ? `Latest check: ${cur.detail}` : undefined}>
            {guiding ? `Waiting for: ${lowerFirst(cur.doneWhen)}` : "Paused"}
          </span>
          {guiding && (
            <span
              className="mt-px shrink-0 text-faint"
              title={cur.targetFound ? "The arrow is pointing at it on your screen" : "No arrow: the bubble is showing by your cursor"}
              aria-label={cur.targetFound ? "Arrow on screen" : "Bubble by your cursor"}
            >
              {cur.targetFound ? <Eye size={13} /> : <EyeOff size={13} />}
            </span>
          )}
        </p>
        {guiding && (
          <Button variant="ghost" size="sm" icon={<Pause size={13} />} onClick={() => void window.api.guide.pause()}>
            Pause
          </Button>
        )}
        <Button variant="ghost" size="sm" icon={<SkipForward size={13} />} onClick={() => void window.api.guide.skip()} title="You did it another way, or don't need it">
          Skip step
        </Button>
      </div>
    </Card>
  );
}

const lowerFirst = (s: string) => (s ? s[0].toLowerCase() + s.slice(1) : s).replace(/\.$/, "");

function GithubUser({ initial }: { initial: string }) {
  const [name, setName] = useState(initial);
  const [bad, setBad] = useState(false);
  return (
    <form
      className="mt-4 flex flex-col gap-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        void window.api.guide.setGithubUser(name).then((ok) => setBad(!ok));
      }}
    >
      <label className="text-[12.5px] font-medium text-ink-2" htmlFor="gh">
        Your GitHub username
      </label>
      <div className="flex gap-2">
        <Input id="gh" value={name} onChange={(e) => setName(e.target.value)} placeholder="username" className="max-w-xs" autoFocus />
        <Button type="submit" variant="primary">
          Check
        </Button>
      </div>
      {bad && <p className="text-[12px] text-bad">That isn’t a GitHub username (letters, numbers and single hyphens).</p>}
    </form>
  );
}

function LiveUrl({ initial }: { initial: string }) {
  const [url, setUrl] = useState(initial);
  const [ok, setOk] = useState<boolean | null>(null);
  return (
    <form
      className="mt-4 flex flex-col gap-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        void window.api.plan.setLiveUrl(url).then(setOk);
      }}
    >
      <label className="text-[12.5px] font-medium text-ink-2" htmlFor="live">
        Your live link (Vercel shows it after deploying)
      </label>
      <div className="flex gap-2">
        <Input id="live" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://your-project.vercel.app" className="max-w-md" />
        <Button type="submit" variant="primary">
          Check
        </Button>
      </div>
      {ok === false && <p className="text-[12px] text-muted">Saved, but it didn’t load yet. Vercel can take a minute.</p>}
    </form>
  );
}

function AllDone({ goTab }: { goTab: (t: "now" | "plan" | "finish") => void }) {
  return (
    <Card className="flex items-center gap-5 p-6">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-good-soft text-good">
        <CircleCheck size={22} />
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="text-[16px] font-semibold">Every step is done</h2>
        <p className="mt-1 text-[13.5px] text-muted">Check your live link, then let Gaide write your README and resume line from what you did.</p>
      </div>
      <Button variant="primary" onClick={() => goTab("finish")}>
        Wrap it up
      </Button>
    </Card>
  );
}

/** Setup done, nothing picked yet: on to choosing what to build. */
function MacReady() {
  return (
    <Card className="flex items-center gap-5 p-6">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-good-soft text-good">
        <CircleCheck size={22} />
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="text-[16px] font-semibold">Your Mac is ready</h2>
        <p className="mt-1 text-[13.5px] text-muted">Everything’s installed and your project folder is set up. Now pick what to build: it goes into this same project.</p>
      </div>
      <Button variant="primary" onClick={() => (location.hash = "#/new")}>
        Pick a project
      </Button>
    </Card>
  );
}

function UpNext({ run }: { run: RunnerView }) {
  const i = run.steps.findIndex((s) => s.id === run.current?.id);
  const next = run.steps.slice(i + 1).filter((s) => s.status === "todo").slice(0, 4);
  if (i < 0 || !next.length) return null;
  return (
    <section>
      <SectionTitle>Up next</SectionTitle>
      <ol className="flex flex-col">
        {next.map((s) => (
          <li key={s.id} className="flex items-start gap-2.5 py-1.5 text-[13px] text-ink-2">
            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-line-strong" />
            <span className="min-w-0">{s.title}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function ClaudeStatus({ guide }: { guide: GuideView }) {
  if (!guide.started) return null;
  return (
    <p className="flex items-center gap-2 text-[12px] text-muted">
      <TerminalSquare size={13} />
      {guide.claudeConnected ? "Connected to Claude Code in this project" : "Connects to Claude Code once the project folder is a Git repo"}
    </p>
  );
}
