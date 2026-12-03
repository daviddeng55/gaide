// The teaching layer (PRD §5.5): what the coding AI just changed, the prompt for this step, predict-before-you-run,
// the help ladder, and explain-it-back. Each is a grouped list, like the rest of the app.
import { X } from "lucide-react";
import { LossChart } from "../../guide/LossChart.tsx";
import { useState } from "react";
import type { CoachView, HintLevel, TeachView } from "../../../../shared/ipc.ts";
import { Button, CopyButton, cx, Group, IconButton, Input, Prose, Row, Spinner, Tag, Textarea, Typing } from "../../ui.tsx";
import { DECIDE_ASK, SETTING_QUESTION } from "../../../../shared/decideWords.ts";

const dismiss = (what: "explanation" | "hint" | "explainBack" | "stuck") => (
  <IconButton label="Dismiss" onClick={() => void window.api.teach.dismiss(what)}>
    <X size={13} />
  </IconButton>
);

/** What the coding AI (`ai`, its name) changed in its last turn: the files, then what it means. */
export function Explanation({ v, ai }: { v: NonNullable<TeachView["explanation"]>; ai: string }) {
  const shown = v.files.slice(0, 5);
  return (
    <Group title={`What ${ai} Changed`} action={dismiss("explanation")}>
      {shown.map((f) => (
        <Row key={f.path} className="min-h-[30px] gap-4 py-1.5 font-mono text-[13px]">
          <span className="min-w-0 flex-1 truncate" title={f.path}>
            {f.path}
          </span>
          <span className="text-green tabular-nums">+{f.added}</span>
          <span className="w-9 text-right text-red tabular-nums">−{f.removed}</span>
        </Row>
      ))}
      {v.files.length > shown.length && (
        <Row className="min-h-[30px] py-1.5 text-[13px] text-label-2">
          and {v.files.length - shown.length} more {v.files.length - shown.length === 1 ? "file" : "files"}
        </Row>
      )}
      <div className="px-3 py-3">
        {v.text ? <Prose text={v.text} /> : !v.error && <Typing />}
        {v.error && <p className="text-[13px] text-red">{v.error}</p>}
      </div>
    </Group>
  );
}

/**
 * While Claude writes: the ML part it is writing now, and the file. Show Me opens the file at the line; Follow Along
 * (their choice) has VS Code open each file by itself. The explanation after the turn replaces the card.
 */
export function LiveCard({ v, follow }: { v: NonNullable<TeachView["live"]>; follow: boolean }) {
  return (
    <Group title="Right Now" action={<Tag>Claude wrote this</Tag>}>
      <div className="px-3 py-3">
        <p className="text-[13px] leading-relaxed">{v.text}</p>
        <div className="mt-2 flex items-center gap-2">
          <p className="min-w-0 flex-1 truncate font-mono text-[13px] text-label-2" title={v.file}>
            {v.file}
            {v.line ? `:${v.line}` : ""}
          </p>
          <label className="flex shrink-0 items-center gap-1.5 text-[13px] text-label-2" title="VS Code opens each file Claude writes. Your keyboard stays where it is.">
            <input type="checkbox" checked={follow} onChange={(e) => void window.api.teach.setFollow(e.target.checked)} />
            Follow Along
          </label>
          <Button size="small" onClick={() => void window.api.teach.showMe("live")}>
            Show Me
          </Button>
        </div>
      </div>
    </Group>
  );
}

/**
 * After the coding AI's turn: a guess on one key line it wrote, about a part they saw on a live card. "Not sure yet" is
 * always a choice. The answer comes once they pick; the turn's explanation shows after that.
 */
export function TurnGuess({ v }: { v: NonNullable<TeachView["turnGuess"]> }) {
  const answered = v.picked !== null;
  const name = v.file.split("/").pop();
  return (
    <Group
      title={v.label ?? "Your Guess"}
      action={<Tag>Claude wrote this</Tag>}
      footer={
        answered && (
          <>
            <span className="font-semibold text-label">{v.picked === "not sure" ? "Here is the answer. " : v.picked === v.answer ? "Right. " : "Not quite. "}</span>
            {v.why}
          </>
        )
      }
    >
      <div className="px-3 pt-2.5">
        <div className="flex items-center gap-2">
          <p className="min-w-0 flex-1 truncate font-mono text-[13px] text-label-2" title={v.file}>
            {name}
          </p>
          <Button size="small" onClick={() => void window.api.teach.showMe("guess")}>
            Show Me
          </Button>
        </div>
        {v.line && <pre className="selectable mt-1 overflow-x-auto rounded-md bg-fill-2 px-2.5 py-1.5 font-mono text-[13px]">{v.line}</pre>}
      </div>
      <p className="px-3 py-2.5 text-[13px] leading-snug font-normal">{v.question}</p>
      {[...v.options, "Not sure yet"].map((o, i) => {
        const mine: number | "not sure" = i === v.options.length ? "not sure" : i;
        const state = !answered ? "open" : mine === v.answer ? "right" : mine === v.picked ? (mine === "not sure" ? "picked" : "wrong") : "other";
        return (
          <button
            key={i}
            disabled={answered}
            onClick={() => void window.api.teach.turnGuess(mine)}
            className={cx("flex w-full items-start gap-2.5 px-3 py-2 text-left text-[13px] leading-snug", !answered && "hover:bg-fill-2", state === "other" && "text-label-2", mine === "not sure" && !answered && "text-label-2")}
          >
            <ChoiceMark state={state} />
            <span className="min-w-0">{o}</span>
          </button>
        );
      })}
    </Group>
  );
}

/**
 * Decide (step 5): the learner makes the request. Level 1: pick each setting. Levels 2 and 3: the text, typed here
 * (the card can't take keys). Copy waits until every item on the list is there; "Show Gaide's Version" is the way out.
 */
export function Decide({ v }: { v: NonNullable<TeachView["decide"]> }) {
  const [text, setText] = useState(v.text);
  const [shown, setShown] = useState(v.text);
  // Gaide's version (or a new step) replaces the text from outside: take it.
  if (v.text !== shown) {
    setShown(v.text);
    setText(v.text);
  }
  return (
    <Group title="You Make the Request" action={<Tag>{v.level === "choices" ? "level 1 of 3" : v.level === "gaps" ? "level 2 of 3" : "level 3 of 3"}</Tag>}>
      <p className="px-3 pt-2.5 text-[13px] leading-snug">{DECIDE_ASK[v.level]}</p>
      {v.level === "choices" &&
        v.choices.map((c, r) => (
          <div key={c.name} className="px-3 pt-2.5">
            <p className="text-[13px] font-semibold">{SETTING_QUESTION[c.name] ?? c.name}</p>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {c.options.map((o, i) => (
                <Button key={i} size="small" variant={i === c.picked ? "primary" : undefined} onClick={() => void window.api.teach.decidePick(r, i)}>
                  {o}
                </Button>
              ))}
            </div>
            <p className="mt-1 text-[12.5px] leading-snug text-label-2">{c.why[c.picked]}</p>
          </div>
        ))}
      <div className="px-3 pt-2.5">
        {v.level === "choices" ? (
          <pre className="selectable overflow-x-auto rounded-md bg-fill-2 px-2.5 py-1.5 font-mono text-[12px] whitespace-pre-wrap">{v.text}</pre>
        ) : (
          <Textarea
            className="min-h-28 w-full font-mono text-[12px]"
            value={text}
            placeholder="Create … in this project: …"
            onChange={(e) => {
              setText(e.target.value);
              void window.api.teach.decideText(e.target.value);
            }}
          />
        )}
      </div>
      <p className="flex flex-wrap gap-x-3 gap-y-0.5 px-3 pt-2 text-[12.5px]">
        {v.checks.map((c) => (
          <span key={c.label} className={c.ok ? "text-green" : "text-label-3"}>
            {c.ok ? "✓" : "○"} {c.label}
          </span>
        ))}
      </p>
      <div className="flex gap-2 px-3 py-2.5">
        <Button size="small" variant="primary" disabled={!v.ok} onClick={() => void window.api.guide.copy(v.text)}>
          Copy Request
        </Button>
        {v.level !== "choices" && (
          <Button size="small" onClick={() => void window.api.teach.decideGaide()}>
            Show Gaide’s Version
          </Button>
        )}
      </div>
    </Group>
  );
}

/** The live loss chart (step 3): metrics.jsonl as the training writes it, with the overfitting alert. */
export function Metrics({ v }: { v: NonNullable<TeachView["metrics"]> }) {
  return (
    <Group title="Training Now" action={<Tag>epoch {v.points.at(-1)?.epoch}</Tag>} footer={v.overfit && <><span className="font-semibold text-orange">Overfitting. </span>{v.overfit.text}</>}>
      <div className="px-3 py-2.5 text-[13px]">
        <LossChart points={v.points} best={v.overfit?.best} />
      </div>
    </Group>
  );
}

/** A problem Gaide's plain-code review found in a line Claude added: what, why, the fix. "Got It" goes on. */
export function Review({ v }: { v: NonNullable<TeachView["review"]> }) {
  return (
    <Group title="Gaide Checked Claude’s Code" action={<Tag>Claude wrote this</Tag>} footer={<><span className="font-semibold text-label">Fix: </span>{v.fix}</>}>
      <div className="px-3 pt-2.5">
        <div className="flex items-center gap-2">
          <p className="min-w-0 flex-1 truncate font-mono text-[13px] text-label-2" title={v.file}>
            {v.file.split("/").pop()}:{v.line}
          </p>
          <Button size="small" onClick={() => void window.api.teach.showMe("review")}>
            Show Me
          </Button>
        </div>
        <pre className="selectable mt-1 overflow-x-auto rounded-md bg-fill-2 px-2.5 py-1.5 font-mono text-[13px]">{v.code}</pre>
      </div>
      <p className="px-3 pt-2.5 text-[13px] leading-snug font-semibold">{v.title}.</p>
      <p className="px-3 pt-1 pb-2.5 text-[13px] leading-snug">{v.why}</p>
      <div className="px-3 pb-2.5">
        <Button size="small" onClick={() => void window.api.teach.reviewOk()}>
          Got It
        </Button>
      </div>
    </Group>
  );
}

/** The prompt for the coding AI (`ai`, its name) for this step, ready to copy. */
export function PromptBox({ v, ai }: { v: NonNullable<TeachView["prompt"]>; ai: string }) {
  return (
    <Group title={`Prompt for ${ai}`} footer={v.prompt && v.tip ? `Why it’s worded like this: ${v.tip}` : undefined}>
      {v.prompt ? (
        <Row className="items-start py-2.5">
          <p className="selectable min-w-0 flex-1 text-[13px] leading-relaxed whitespace-pre-wrap">{v.prompt}</p>
          <CopyButton text={v.prompt} label="the prompt" />
        </Row>
      ) : v.loading ? (
        <Row className="text-[13px] text-label-2">
          <Spinner size={12} /> Writing the prompt for this step…
        </Row>
      ) : (
        <Row>
          <p className="min-w-0 flex-1 text-[13px] text-label-2">Gaide can write what to type into {ai} for this step.</p>
          <Button size="small" onClick={() => void window.api.teach.writePrompt()}>
            Write Prompt
          </Button>
        </Row>
      )}
      {v.error && <Row className="text-[13px] text-red">{v.error}</Row>}
    </Group>
  );
}

/** A choice mark: an empty circle, then a tick or a cross once answered. */
function ChoiceMark({ state }: { state: "open" | "right" | "wrong" | "other" | "picked" }) {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden className="mt-px shrink-0">
      {state === "picked" ? (
        <>
          <circle cx="8" cy="8" r="7" fill="none" stroke="var(--accent)" strokeWidth="1.2" />
          <circle cx="8" cy="8" r="4" fill="var(--accent)" />
        </>
      ) : state === "right" ? (
        <>
          <circle cx="8" cy="8" r="7.5" fill="var(--green)" />
          <path d="M4.8 8.3 L7 10.5 L11.2 5.9" fill="none" stroke="white" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </>
      ) : state === "wrong" ? (
        <>
          <circle cx="8" cy="8" r="7.5" fill="var(--red)" />
          <path d="M5.6 5.6 L10.4 10.4 M10.4 5.6 L5.6 10.4" stroke="white" strokeWidth="1.6" strokeLinecap="round" />
        </>
      ) : (
        <circle cx="8" cy="8" r="7" fill="none" stroke={state === "other" ? "var(--fill-3)" : "var(--label-3)"} strokeWidth="1.2" />
      )}
    </svg>
  );
}

/** Before a command runs: what do you think will happen? */
export function Predict({ v }: { v: NonNullable<TeachView["predict"]> }) {
  const answered = v.picked !== null;
  return (
    <Group
      title="Before You Run It"
      footer={
        answered && (
          <>
            <span className="font-semibold text-label">{v.picked === v.answer ? "Right. " : "Not quite. "}</span>
            {v.why}
          </>
        )
      }
    >
      <p className="px-3 py-2.5 text-[13px] leading-snug font-normal">{v.question}</p>
      {v.options.map((o, i) => {
        const state = !answered ? "open" : i === v.answer ? "right" : i === v.picked ? "wrong" : "other";
        return (
          <button
            key={i}
            disabled={answered}
            onClick={() => void window.api.teach.predict(i)}
            className={cx("flex w-full items-start gap-2.5 px-3 py-2 text-left text-[13px] leading-snug", !answered && "hover:bg-fill-2", state === "other" && "text-label-2")}
          >
            <ChoiceMark state={state} />
            <span className="min-w-0">{o}</span>
          </button>
        );
      })}
    </Group>
  );
}

/**
 * "Predict, then check" (pre-written, core/predict.ts): a guess before the step. The answer comes after the step,
 * from what really happened (the score in metrics.json), so nothing is marked right or wrong here.
 */
export function Guess({ v }: { v: NonNullable<CoachView["predict"]> }) {
  const answered = v.guess !== null;
  return (
    <Group title="Before You Start: Make a Guess" footer={answered ? "Gaide tells you after this step how your guess went." : "There is no wrong guess. It's how you learn what to expect."}>
      <p className="px-3 pt-2.5 text-[13px] leading-snug text-label-2">{v.about}</p>
      <p className="px-3 pt-1 pb-2.5 text-[13px] leading-snug font-normal">{v.question}</p>
      {v.options.map((o, i) => (
        <button
          key={i}
          disabled={answered}
          onClick={() => void window.api.guide.guess(i)}
          className={cx("flex w-full items-start gap-2.5 px-3 py-2 text-left text-[13px] leading-snug", !answered && "hover:bg-fill-2", answered && i !== v.guess && "text-label-2")}
        >
          <ChoiceMark state={!answered ? "open" : i === v.guess ? "picked" : "other"} />
          <span className="min-w-0">{o}</span>
        </button>
      ))}
    </Group>
  );
}

const LEVELS: { level: HintLevel; label: string; about: string }[] = [
  { level: "nudge", label: "Nudge", about: "A question that points you the right way" },
  { level: "hint", label: "Hint", about: "The idea behind it, and what to try" },
  { level: "show", label: "Show Me", about: "Exactly what to do next" },
];

/** Stuck? The ladder: a nudge, then a hint, then the answer. */
export function Help({ v }: { v: TeachView }) {
  const [q, setQ] = useState("");
  const h = v.hint;
  const nextIdx = h && h.done ? Math.min(LEVELS.findIndex((l) => l.level === h.level) + 1, LEVELS.length - 1) : 0;
  const ask = (level: HintLevel) => {
    void window.api.teach.hint(level, q);
    setQ("");
  };
  return (
    <Group
      title="Stuck?"
      footer={v.aiReady ? "Nudge asks you a question, Hint explains the idea, Show Me gives the exact next move." : undefined}
    >
      {v.stuck && (
        <Row className="items-start bg-accent-soft text-[13px] leading-snug">
          <p className="min-w-0 flex-1">{v.stuck}</p>
          {dismiss("stuck")}
        </Row>
      )}
      {/* Without an AI, buttons that can't work would only confuse: say where help is now, and how to get more. */}
      {!v.aiReady && (
        <Row className="flex-col items-start gap-1.5 py-2.5 text-[13px] leading-snug">
          <p>Read “Gaide checked” under the step: it says what is still missing. When a step has blanks, Show me on the card gives the answer.</p>
          <p className="text-label-2">
            For answers to your own questions,{" "}
            <button type="button" className="underline" onClick={() => (location.hash = "#/settings")}>
              add an AI in Settings
            </button>
            .
          </p>
        </Row>
      )}
      {h && (
        <div className="px-3 py-2.5">
          <div className="mb-1 flex items-center gap-2">
            <p className="flex-1 text-[13px] font-semibold text-label-2">{h.auto ? "About that error" : LEVELS.find((l) => l.level === h.level)!.label}</p>
            {dismiss("hint")}
          </div>
          {h.question && <p className="mb-1.5 text-[13px] text-label-2">“{h.question}”</p>}
          {h.text ? <Prose text={h.text} className="text-[13px]" /> : !h.error && <Typing />}
          {h.error && <p className="text-[13px] text-red">{h.error}</p>}
        </div>
      )}
      {v.aiReady && (
      <form
        className="flex flex-col gap-2 px-3 py-2.5"
        onSubmit={(e) => {
          e.preventDefault();
          ask(LEVELS[nextIdx].level);
        }}
      >
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask about this step (optional)" aria-label="Your question" />
        <div className="grid grid-cols-3 gap-1.5">
          {LEVELS.map((l, i) => (
            <Button
              key={l.level}
              type="button"
              size="small"
              variant={h?.done && i === nextIdx ? "primary" : "secondary"}
              disabled={!!h && !h.done}
              title={l.about}
              onClick={() => ask(l.level)}
            >
              {l.label}
            </Button>
          ))}
        </div>
      </form>
      )}
    </Group>
  );
}

/** At the end of a milestone: say what you built in your own words. */
export function ExplainBack({ v }: { v: NonNullable<TeachView["explainBack"]> }) {
  const [a, setA] = useState("");
  const tone = v.verdict === "solid" ? "text-green" : v.verdict === "partly" ? "text-orange" : "text-red";
  return (
    <Group title="Quick Question" action={dismiss("explainBack")}>
      <div className="px-3 py-3">
        <p className="text-[13px] text-label-2">You finished “{v.milestone}”.</p>
        {!v.question ? (
          v.loading && <Typing />
        ) : (
          <>
            <p className="mt-1 text-[13px] leading-snug font-normal">{v.question}</p>
            {v.verdict ? (
              <p className="selectable mt-2 text-[13px] leading-relaxed">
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
                <Input value={a} onChange={(e) => setA(e.target.value)} placeholder="In one sentence, in your own words" aria-label="Your answer" disabled={v.loading} />
                <Button type="submit" variant="primary" disabled={!a.trim()} busy={v.loading}>
                  Check
                </Button>
              </form>
            )}
          </>
        )}
        {v.error && <p className="mt-2 text-[13px] text-red">{v.error}</p>}
      </div>
    </Group>
  );
}
