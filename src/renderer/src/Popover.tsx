// The menu bar popover: start setup, see the current step (with its command to copy), and the checklist.
// The arrow and bubble on screen do the guiding; this is where the details live.
import { useEffect, useState, type ReactNode } from "react";
import type { AppStatus, GuideView, RunnerView, TeachView } from "../../shared/ipc.ts";
import Settings from "./Settings.tsx";
import { ExplainBackCard, Explanation, HelpCard, PredictCard, PromptCard, useTeach } from "./Teach.tsx";

export default function Popover() {
  const [status, setStatus] = useState<AppStatus | null>(null);
  const [view, setView] = useState<GuideView | null>(null);
  const teach = useTeach();
  const [tab, setTab] = useState<"guide" | "settings">(location.hash.includes("settings") ? "settings" : "guide");

  useEffect(() => {
    void window.api.getStatus().then(setStatus);
    void window.api.guide.view().then(setView);
    const off = window.api.guide.onView(setView);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") void window.api.closeWindow();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      off();
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  const run = view?.run;
  const done = run?.steps.filter((s) => s.status !== "todo").length ?? 0;

  return (
    <div className="flex h-screen flex-col text-ink">
      <header className="flex items-center gap-2 px-4 pt-4 pb-3">
        <span className={`h-2 w-2 rounded-full ${run && view?.started && !run.paused && !run.finished ? "bg-accent" : "bg-good"}`} aria-hidden />
        <span className="text-[13px] font-semibold">{status?.appName ?? "…"}</span>
        {tab === "settings" ? (
          <span className="ml-auto text-[11px] text-muted">Settings</span>
        ) : (
          run && (
            <span className="ml-auto text-[11px] text-muted tabular-nums">
              {done} of {run.steps.length} done
            </span>
          )
        )}
      </header>

      <main className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-3">
        {view && !view.accessibility && view.started && (
          <Note>
            To point at buttons, the guide needs Accessibility access.{" "}
            <button className="link" onClick={() => void window.api.guide.openAccessibilitySettings()}>
              Open Settings
            </button>
          </Note>
        )}
        {tab === "settings" ? (
          <Settings />
        ) : !view ? null : !run ? (
          <Start projectsDir={view.projectsDir} />
        ) : run.finished ? (
          <>
            <Finished run={run} projectDir={view.projectDir} />
            {teach?.explainBack && <ExplainBackCard v={teach.explainBack} />}
            {teach?.explanation ? <Explanation v={teach.explanation} /> : view.lastChange && <LastChange change={view.lastChange} />}
            {view.claudeConnected && <p className="text-[11px] text-muted"><span className="text-good">●</span> Connected to Claude Code in this project</p>}
          </>
        ) : (
          <>
            {teach?.explainBack && <ExplainBackCard v={teach.explainBack} />}
            {teach?.explanation && <Explanation v={teach.explanation} />}
            {run.current && <Current run={run} view={view} prompt={teach?.prompt ?? null} />}
            {teach?.predict && <PredictCard v={teach.predict} />}
            {teach && run.current && view.started && <HelpCard v={teach} />}
            {!teach?.explanation && view.lastChange && <LastChange change={view.lastChange} />}
            <Checklist run={run} />
            {view.claudeConnected && <p className="text-[11px] text-muted"><span className="text-good">●</span> Connected to Claude Code in this project</p>}
          </>
        )}
      </main>

      <footer className="flex items-center justify-between border-t border-line px-4 py-2 text-[11px] text-muted">
        <span>{status ? `v${status.version} · ${status.model}` : ""}</span>
        <span className="flex gap-1">
          <button className="btn-ghost" onClick={() => setTab(tab === "settings" ? "guide" : "settings")}>
            {tab === "settings" ? "Done" : "Settings"}
          </button>
          {run && tab === "guide" && (
            <button className="btn-ghost" onClick={() => void window.api.guide.reset()} title="Forget this setup and start again">
              Start over
            </button>
          )}
          <button className="btn-ghost" onClick={() => void window.api.quit()}>
            Quit
          </button>
        </span>
      </footer>
    </div>
  );
}

function Start({ projectsDir }: { projectsDir: string }) {
  const [name, setName] = useState("my-first-project");
  const [busy, setBusy] = useState(false);
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "my-first-project";
  return (
    <section className="card flex flex-col gap-3">
      <h2 className="text-[15px] font-semibold">Get your Mac ready</h2>
      <p className="text-[13px] leading-snug text-muted">
        Nine quick steps: Git, Node, VS Code, GitHub, Claude Code and a project folder. The arrow shows you where to click. Anything already
        installed is ticked off by itself.
      </p>
      <label className="flex flex-col gap-1 text-[12px] text-muted">
        Project name
        <input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
      </label>
      <p className="text-[11px] text-muted">
        Folder: {projectsDir.replace(/^\/Users\/[^/]+/, "~")}/{slug}
      </p>
      <button
        className="btn-primary"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          void window.api.guide.startSetup(name).finally(() => setBusy(false));
        }}
      >
        {busy ? "Checking what's installed…" : "Start setup"}
      </button>
    </section>
  );
}

function Current({ run, view, prompt }: { run: RunnerView; view: GuideView; prompt: TeachView["prompt"] }) {
  const cur = run.current!;
  const [copied, setCopied] = useState(false);
  useEffect(() => setCopied(false), [cur.id]);
  return (
    <section className="card flex flex-col gap-2" key={cur.id}>
      <p className="eyebrow">Now</p>
      <h2 className="text-[15px] font-semibold leading-tight">{cur.title}</h2>
      <p className="text-[13px] leading-snug">{inline(cur.instructions)}</p>
      {cur.copyText && (
        <div className="flex items-start gap-2 rounded-md bg-hover p-2">
          <code className="min-w-0 flex-1 text-[12px] leading-snug break-all whitespace-pre-wrap select-text">{cur.copyText}</code>
          <button
            className="btn-secondary shrink-0"
            onClick={() => {
              void window.api.guide.copy(cur.copyText!);
              setCopied(true);
            }}
          >
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      )}
      {prompt && <PromptCard v={prompt} />}
      {cur.needs === "githubUser" && <GithubUser initial={view.githubUser ?? ""} />}
      {cur.needs === "liveUrl" && <LiveUrl initial={view.liveUrl ?? ""} />}
      {cur.detail && !cur.needs && <p className="text-[11px] text-muted">Waiting: {cur.detail}</p>}
      <div className="mt-1 flex gap-2">
        {!view.started || run.paused ? (
          <button className="btn-primary" onClick={() => void window.api.guide.resume()}>
            {view.started ? "Resume" : "Continue where I left off"}
          </button>
        ) : (
          <button className="btn-secondary" onClick={() => void window.api.guide.pause()}>
            Pause
          </button>
        )}
        <button className="btn-ghost ml-auto" onClick={() => void window.api.guide.skip()} title="I've done this another way">
          Skip step
        </button>
      </div>
    </section>
  );
}

function GithubUser({ initial }: { initial: string }) {
  const [name, setName] = useState(initial);
  const [bad, setBad] = useState(false);
  return (
    <form
      className="flex flex-col gap-1"
      onSubmit={(e) => {
        e.preventDefault();
        void window.api.guide.setGithubUser(name).then((ok) => setBad(!ok));
      }}
    >
      <label className="text-[12px] text-muted" htmlFor="gh">
        Your GitHub username
      </label>
      <div className="flex gap-2">
        <input id="gh" className="field flex-1" value={name} onChange={(e) => setName(e.target.value)} placeholder="username" autoFocus />
        <button className="btn-primary">Check</button>
      </div>
      {bad && <p className="text-[11px] text-bad">That isn't a GitHub username (letters, numbers and hyphens).</p>}
    </form>
  );
}

/** When a step checks the live site, the guide needs its address (once per project). */
function LiveUrl({ initial }: { initial: string }) {
  const [url, setUrl] = useState(initial);
  const [ok, setOk] = useState<boolean | null>(null);
  return (
    <form
      className="flex flex-col gap-1"
      onSubmit={(e) => {
        e.preventDefault();
        void window.api.plan.setLiveUrl(url).then(setOk);
      }}
    >
      <label className="text-[12px] text-muted" htmlFor="live">
        Your live link (Vercel shows it after deploying)
      </label>
      <div className="flex gap-2">
        <input id="live" className="field flex-1" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://your-project.vercel.app" />
        <button className="btn-primary">Check</button>
      </div>
      {ok === false && <p className="text-[11px] text-muted">Saved; it didn't load yet. Vercel can take a minute.</p>}
    </form>
  );
}

function Checklist({ run }: { run: RunnerView }) {
  return (
    <ol className="flex flex-col">
      {run.steps.map((s) => {
        const isCurrent = s.id === run.current?.id;
        return (
          <li key={s.id} className={`flex items-center gap-2 py-1 text-[12px] ${isCurrent ? "font-medium text-ink" : "text-muted"}`}>
            <Mark status={isCurrent ? "current" : s.status} />
            <span className={s.status === "skipped" ? "line-through" : ""}>{s.title}</span>
          </li>
        );
      })}
    </ol>
  );
}

function Mark({ status }: { status: "todo" | "done" | "skipped" | "current" }) {
  if (status === "done")
    return (
      <span className="flex h-4 w-4 items-center justify-center rounded-full bg-good text-[10px] text-white" aria-label="done">
        ✓
      </span>
    );
  if (status === "current") return <span className="h-4 w-4 rounded-full border-2 border-accent" aria-label="current" />;
  return <span className="h-4 w-4 rounded-full border border-line" aria-label={status} />;
}

function Finished({ run, projectDir }: { run: RunnerView; projectDir: string | null }) {
  const skipped = run.steps.filter((s) => s.status === "skipped");
  if (run.hasBuild)
    return (
      <section className="card flex flex-col gap-2">
        <h2 className="text-[15px] font-semibold">Every step is done</h2>
        <p className="text-[13px] leading-snug text-muted">{run.title}: the whole plan is ticked off.</p>
        <button className="btn-primary self-start" onClick={() => void window.api.plan.open()}>
          Wrap up: live link, README, resume bullet
        </button>
      </section>
    );
  return (
    <section className="card flex flex-col gap-2">
      <h2 className="text-[15px] font-semibold">Your Mac is ready</h2>
      <p className="text-[13px] leading-snug text-muted">
        Everything is installed{projectDir ? ` and ${projectDir.replace(/^\/Users\/[^/]+/, "~")} is a Git repository` : ""}. Next comes picking
        your project.
      </p>
      <button className="btn-primary self-start" onClick={() => void window.api.plan.open()}>
        Pick your project
      </button>
      {skipped.length > 0 && <p className="text-[12px] text-muted">Skipped: {skipped.map((s) => s.title).join(", ")}</p>}
    </section>
  );
}

/** What Claude Code changed in its last turn. (The plain-words explanation comes with the teaching layer.) */
function LastChange({ change }: { change: NonNullable<GuideView["lastChange"]> }) {
  const shown = change.files.slice(0, 5);
  return (
    <section className="card flex flex-col gap-1">
      <p className="eyebrow">Claude Code just changed</p>
      <ul className="flex flex-col gap-0.5">
        {shown.map((f) => (
          <li key={f.path} className="flex items-center gap-2 text-[12px]">
            <span className="min-w-0 flex-1 truncate font-mono text-[11px]">{f.path}</span>
            <span className="text-[11px] text-good tabular-nums">+{f.added}</span>
            <span className="text-[11px] text-bad tabular-nums">−{f.removed}</span>
          </li>
        ))}
      </ul>
      {change.files.length > shown.length && <p className="text-[11px] text-muted">and {change.files.length - shown.length} more</p>}
    </section>
  );
}

function Note({ children }: { children: ReactNode }) {
  return <p className="rounded-md bg-hover px-3 py-2 text-[12px] leading-snug">{children}</p>;
}

/** `code` and **bold** in step text. */
function inline(text: string): ReactNode[] {
  return text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith("`") ? (
      <code key={i} className="rounded bg-hover px-1 text-[12px]">
        {part.slice(1, -1)}
      </code>
    ) : part.startsWith("**") ? (
      <strong key={i}>{part.slice(2, -2)}</strong>
    ) : (
      part
    ),
  );
}
