// The teaching layer's cards (PRD §5.5): what Claude just changed, the prompt for this step, predict-before-you-run,
// the help ladder, and explain-it-back.
import { Lightbulb, MessageSquareText, Sparkles, Wand2, X } from "lucide-react";
import { useState } from "react";
import type { HintLevel, TeachView } from "../../../../shared/ipc.ts";
import { Button, Card, CopyBox, cx, IconButton, Input, Prose, SectionTitle, Spinner, Typing } from "../../ui.tsx";

export function Explanation({ v }: { v: NonNullable<TeachView["explanation"]> }) {
  const shown = v.files.slice(0, 5);
  return (
    <Card className="p-5 appear">
      <div className="mb-3 flex items-center gap-2">
        <Wand2 size={15} className="text-accent" />
        <h3 className="flex-1 text-[13.5px] font-semibold">Claude Code just changed</h3>
        <IconButton label="Dismiss" onClick={() => void window.api.teach.dismiss("explanation")}>
          <X size={14} />
        </IconButton>
      </div>
      <ul className="mb-3 flex flex-col gap-1 rounded-lg bg-well px-3 py-2">
        {shown.map((f) => (
          <li key={f.path} className="flex items-center gap-3 font-mono text-[12px]">
            <span className="min-w-0 flex-1 truncate">{f.path}</span>
            <span className="text-good tabular-nums">+{f.added}</span>
            <span className="text-bad tabular-nums">−{f.removed}</span>
          </li>
        ))}
        {v.files.length > shown.length && <li className="text-[12px] text-muted">and {v.files.length - shown.length} more</li>}
      </ul>
      {v.text ? <Prose text={v.text} /> : !v.error && <Typing />}
      {v.error && <p className="text-[12.5px] text-bad">{v.error}</p>}
    </Card>
  );
}

/** The Claude Code prompt for this step, ready to copy. */
export function PromptBox({ v }: { v: NonNullable<TeachView["prompt"]> }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="flex items-center gap-1.5 text-[12.5px] font-medium text-ink-2">
        <MessageSquareText size={13} className="text-accent" /> Ask Claude Code
      </p>
      {v.prompt ? (
        <>
          <CopyBox text={v.prompt} mono={false} label="the prompt" />
          {v.tip && <p className="text-[12px] leading-relaxed text-muted">Why it’s worded like this: {v.tip}</p>}
        </>
      ) : v.loading ? (
        <p className="flex items-center gap-2 rounded-lg bg-well px-3 py-2.5 text-[12.5px] text-muted">
          <Spinner size={12} /> Writing the prompt for this step…
        </p>
      ) : (
        <Button size="sm" className="self-start" icon={<Sparkles size={13} />} onClick={() => void window.api.teach.writePrompt()}>
          Write the prompt for me
        </Button>
      )}
      {v.error && <p className="text-[12px] text-bad">{v.error}</p>}
    </div>
  );
}

export function PredictCard({ v }: { v: NonNullable<TeachView["predict"]> }) {
  const answered = v.picked !== null;
  return (
    <Card className="p-4 appear">
      <SectionTitle>Before you run it</SectionTitle>
      <p className="text-[13.5px] leading-snug font-medium">{v.question}</p>
      <div className="mt-3 flex flex-col gap-1.5">
        {v.options.map((o, i) => {
          const right = answered && i === v.answer;
          const wrong = answered && i === v.picked && i !== v.answer;
          return (
            <button
              key={i}
              disabled={answered}
              onClick={() => void window.api.teach.predict(i)}
              className={cx(
                "rounded-lg px-3 py-2 text-left text-[13px] transition-colors",
                right ? "bg-good-soft font-medium text-good" : wrong ? "bg-bad-soft text-bad" : answered ? "bg-well text-muted" : "bg-well hover:bg-hover",
              )}
            >
              {o}
            </button>
          );
        })}
      </div>
      {answered && (
        <p className="mt-3 text-[12.5px] leading-relaxed text-ink-2">
          <span className="font-semibold">{v.picked === v.answer ? "Right. " : "Not quite. "}</span>
          {v.why}
        </p>
      )}
    </Card>
  );
}

const LEVELS: { level: HintLevel; label: string; about: string }[] = [
  { level: "nudge", label: "Nudge", about: "a question to point you the right way" },
  { level: "hint", label: "Hint", about: "the idea behind it and what to try" },
  { level: "show", label: "Show me", about: "exactly what to do next" },
];

/** Stuck? The ladder: nudge, then hint, then show. */
export function HelpCard({ v }: { v: TeachView }) {
  const [q, setQ] = useState("");
  const h = v.hint;
  const nextIdx = h && h.done ? Math.min(LEVELS.findIndex((l) => l.level === h.level) + 1, LEVELS.length - 1) : 0;
  const ask = (level: HintLevel) => {
    void window.api.teach.hint(level, q);
    setQ("");
  };
  return (
    <section>
      <SectionTitle>Stuck?</SectionTitle>
      {v.stuck && (
        <div className="mb-3 flex items-start gap-2 rounded-lg bg-accent-soft px-3 py-2 text-[12.5px] leading-snug">
          <Lightbulb size={14} className="mt-px shrink-0 text-accent" />
          <span className="flex-1">{v.stuck}</span>
          <button className="text-muted hover:text-ink" aria-label="Dismiss" onClick={() => void window.api.teach.dismiss("stuck")}>
            <X size={13} />
          </button>
        </div>
      )}
      {h && (
        <Card className="mb-3 p-4 appear">
          <div className="mb-2 flex items-center gap-2">
            <p className="flex-1 text-[12px] font-semibold text-accent">{h.auto ? "About that error" : LEVELS.find((l) => l.level === h.level)!.label}</p>
            <IconButton label="Dismiss" onClick={() => void window.api.teach.dismiss("hint")}>
              <X size={13} />
            </IconButton>
          </div>
          {h.question && <p className="mb-1.5 text-[12px] text-muted">“{h.question}”</p>}
          {h.text ? <Prose text={h.text} /> : !h.error && <Typing />}
          {h.error && <p className="text-[12.5px] text-bad">{h.error}</p>}
        </Card>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(LEVELS[nextIdx].level);
        }}
      >
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask about this step (optional)" disabled={!v.aiReady} />
      </form>
      <div className="mt-2 grid grid-cols-3 gap-1.5">
        {LEVELS.map((l, i) => (
          <Button
            key={l.level}
            size="sm"
            variant={h?.done && i === nextIdx ? "primary" : "secondary"}
            disabled={!v.aiReady || (!!h && !h.done)}
            title={`${l.label}: ${l.about}`}
            onClick={() => ask(l.level)}
          >
            {l.label}
          </Button>
        ))}
      </div>
    </section>
  );
}

export function ExplainBackCard({ v }: { v: NonNullable<TeachView["explainBack"]> }) {
  const [a, setA] = useState("");
  const tone = v.verdict === "solid" ? "text-good" : v.verdict === "partly" ? "text-accent" : "text-bad";
  return (
    <Card className="border-l-[3px] border-accent p-5 appear">
      <div className="mb-2 flex items-center gap-2">
        <p className="flex-1 text-[12px] font-semibold text-accent">{v.milestone} is done · one quick question</p>
        <IconButton label="Dismiss" onClick={() => void window.api.teach.dismiss("explainBack")}>
          <X size={13} />
        </IconButton>
      </div>
      {!v.question ? (
        v.loading && <Typing />
      ) : (
        <>
          <p className="text-[14px] leading-snug font-medium">{v.question}</p>
          {v.verdict ? (
            <p className="mt-2 text-[13px] leading-relaxed">
              <span className={cx("font-semibold", tone)}>{v.verdict === "solid" ? "Spot on." : v.verdict === "partly" ? "Nearly." : "Not yet."}</span> {v.reply}
            </p>
          ) : (
            <form
              className="mt-3 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void window.api.teach.explainBack(a);
              }}
            >
              <Input value={a} onChange={(e) => setA(e.target.value)} placeholder="In one sentence, in your own words…" disabled={v.loading} />
              <Button type="submit" variant="primary" disabled={!a.trim()} busy={v.loading}>
                Check
              </Button>
            </form>
          )}
        </>
      )}
      {v.error && <p className="mt-2 text-[12px] text-bad">{v.error}</p>}
    </Card>
  );
}
