// The teaching layer in the popover (PRD §5.5): what Claude just changed (explained), the prompt for this step,
// predict-before-you-run, the hint ladder, and explain-it-back.
import { useEffect, useState } from "react";
import type { HintLevel, TeachView } from "../../shared/ipc.ts";

export function useTeach(): TeachView | null {
  const [view, setView] = useState<TeachView | null>(null);
  useEffect(() => {
    void window.api.teach.view().then(setView);
    return window.api.teach.onView(setView);
  }, []);
  return view;
}

/** Text that may hold "- " bullets (the line-by-line dial). */
function Prose({ text }: { text: string }) {
  const lines = text.split("\n").filter((l) => l.trim());
  const bullets = lines.filter((l) => /^\s*[-•]\s/.test(l));
  if (bullets.length >= 2)
    return (
      <ul className="flex list-disc flex-col gap-1 pl-4 text-[13px] leading-snug">
        {lines.map((l, i) => (
          <li key={i}>{l.replace(/^\s*[-•]\s/, "")}</li>
        ))}
      </ul>
    );
  return <p className="text-[13px] leading-snug whitespace-pre-wrap">{text}</p>;
}

const Dots = () => <span className="typing" aria-label="Writing" />;

export function Explanation({ v }: { v: NonNullable<TeachView["explanation"]> }) {
  const shown = v.files.slice(0, 4);
  return (
    <section className="card flex flex-col gap-2">
      <div className="flex items-center">
        <p className="eyebrow flex-1">Claude Code just changed</p>
        <button className="btn-ghost px-1 text-[11px]" onClick={() => void window.api.teach.dismiss("explanation")} aria-label="Dismiss">
          ✕
        </button>
      </div>
      <ul className="flex flex-col gap-0.5">
        {shown.map((f) => (
          <li key={f.path} className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate font-mono text-[11px]">{f.path}</span>
            <span className="text-[11px] text-good tabular-nums">+{f.added}</span>
            <span className="text-[11px] text-bad tabular-nums">−{f.removed}</span>
          </li>
        ))}
        {v.files.length > shown.length && <li className="text-[11px] text-muted">and {v.files.length - shown.length} more</li>}
      </ul>
      {v.text ? <Prose text={v.text} /> : !v.error && <Dots />}
      {v.error && <p className="text-[12px] text-bad">{v.error}</p>}
    </section>
  );
}

export function PromptCard({ v }: { v: NonNullable<TeachView["prompt"]> }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => setCopied(false), [v.stepId, v.prompt]);
  return (
    <section className="flex flex-col gap-1.5">
      <p className="eyebrow">Ask Claude Code</p>
      {v.prompt ? (
        <>
          <div className="flex items-start gap-2 rounded-md bg-hover p-2">
            <p className="min-w-0 flex-1 text-[12px] leading-snug select-text">{v.prompt}</p>
            <button
              className="btn-secondary shrink-0"
              onClick={() => {
                void window.api.guide.copy(v.prompt!);
                setCopied(true);
              }}
            >
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
          {v.tip && <p className="text-[11px] leading-snug text-muted">Why it's worded like this: {v.tip}</p>}
        </>
      ) : v.loading ? (
        <p className="flex items-center gap-2 text-[12px] text-muted">
          <Dots /> Writing the prompt for this step
        </p>
      ) : (
        <button className="btn-secondary self-start" onClick={() => void window.api.teach.writePrompt()}>
          Write the prompt for this step
        </button>
      )}
      {v.error && <p className="text-[11px] text-bad">{v.error}</p>}
    </section>
  );
}

export function PredictCard({ v }: { v: NonNullable<TeachView["predict"]> }) {
  const answered = v.picked !== null;
  return (
    <section className="card flex flex-col gap-2">
      <p className="eyebrow">Before you run it</p>
      <p className="text-[13px] font-medium leading-snug">{v.question}</p>
      <div className="flex flex-col gap-1">
        {v.options.map((o, i) => {
          const right = answered && i === v.answer;
          const wrong = answered && i === v.picked && i !== v.answer;
          return (
            <button
              key={i}
              disabled={answered}
              onClick={() => void window.api.teach.predict(i)}
              className={`rounded-md px-2 py-1 text-left text-[12px] ${right ? "bg-good/15 text-good" : wrong ? "bg-bad/15 text-bad" : "bg-hover hover:bg-line"}`}
            >
              {o}
            </button>
          );
        })}
      </div>
      {answered && <p className="text-[12px] leading-snug text-muted">{v.picked === v.answer ? "Right. " : "Not quite. "}{v.why}</p>}
    </section>
  );
}

const LEVELS: { level: HintLevel; label: string }[] = [
  { level: "nudge", label: "Nudge" },
  { level: "hint", label: "Hint" },
  { level: "show", label: "Show me" },
];

export function HelpCard({ v }: { v: TeachView }) {
  const [q, setQ] = useState("");
  const h = v.hint;
  // The ladder: offer the next rung after each answer.
  const next = h && h.done ? LEVELS[Math.min(LEVELS.findIndex((l) => l.level === h.level) + 1, LEVELS.length - 1)] : null;
  return (
    <section className="flex flex-col gap-2">
      {v.stuck && (
        <p className="flex items-start gap-2 rounded-md bg-accent/10 px-2 py-1.5 text-[12px] leading-snug">
          <span className="flex-1">{v.stuck}</span>
          <button className="btn-ghost px-1 text-[11px]" onClick={() => void window.api.teach.dismiss("stuck")} aria-label="Dismiss">
            ✕
          </button>
        </p>
      )}
      {h && (
        <div className="card flex flex-col gap-1.5">
          <div className="flex items-center">
            <p className="eyebrow flex-1">{h.auto ? "About that error" : LEVELS.find((l) => l.level === h.level)!.label}</p>
            <button className="btn-ghost px-1 text-[11px]" onClick={() => void window.api.teach.dismiss("hint")} aria-label="Dismiss">
              ✕
            </button>
          </div>
          {h.question && <p className="text-[11px] text-muted">“{h.question}”</p>}
          {h.text ? <Prose text={h.text} /> : !h.error && <Dots />}
          {h.error && <p className="text-[12px] text-bad">{h.error}</p>}
        </div>
      )}
      <form
        className="flex items-center gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          void window.api.teach.hint(next?.level ?? "nudge", q);
          setQ("");
        }}
      >
        <input className="field min-w-0 flex-1 text-[12px]" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Stuck? Ask, or pick:" disabled={!v.aiReady} />
        {LEVELS.map((l) => (
          <button
            key={l.level}
            type="button"
            disabled={!v.aiReady || (!!h && !h.done)}
            className={l.level === next?.level ? "btn-primary px-2 py-1 text-[12px]" : "btn-secondary"}
            onClick={() => {
              void window.api.teach.hint(l.level, q);
              setQ("");
            }}
          >
            {l.label}
          </button>
        ))}
      </form>
    </section>
  );
}

export function ExplainBackCard({ v }: { v: NonNullable<TeachView["explainBack"]> }) {
  const [a, setA] = useState("");
  const tone = v.verdict === "solid" ? "text-good" : v.verdict === "partly" ? "text-accent" : "text-bad";
  return (
    <section className="card flex flex-col gap-2">
      <div className="flex items-center">
        <p className="eyebrow flex-1">{v.milestone} is done</p>
        <button className="btn-ghost px-1 text-[11px]" onClick={() => void window.api.teach.dismiss("explainBack")} aria-label="Dismiss">
          ✕
        </button>
      </div>
      {!v.question ? (
        v.loading && <Dots />
      ) : (
        <>
          <p className="text-[13px] font-medium leading-snug">{v.question}</p>
          {v.verdict ? (
            <p className="text-[12px] leading-snug">
              <span className={`font-medium ${tone}`}>{v.verdict === "solid" ? "Spot on." : v.verdict === "partly" ? "Nearly." : "Not yet."}</span> {v.reply}
            </p>
          ) : (
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void window.api.teach.explainBack(a);
              }}
            >
              <input className="field min-w-0 flex-1" value={a} onChange={(e) => setA(e.target.value)} placeholder="In one sentence…" disabled={v.loading} />
              <button className="btn-primary" disabled={!a.trim() || v.loading}>
                {v.loading ? "…" : "Check"}
              </button>
            </form>
          )}
        </>
      )}
      {v.error && <p className="text-[11px] text-bad">{v.error}</p>}
    </section>
  );
}
