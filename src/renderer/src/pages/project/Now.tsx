// "Now": the step you're on (the arrow on your screen points at it) and its one action, with the teaching layer under it.
import { conceptIn } from "../../../../shared/concepts.ts";
import { Explore } from "../../explore/Explore.tsx";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { Check, Play } from "lucide-react";
import { Art } from "../Shelf.tsx";
import { Journey, partOf, partsOf, StepIcon } from "./Journey.tsx";
import { codeSplit, codeSplitSentence } from "../../../../shared/codeSplit.ts";
import AccessibilityHelp from "../../AccessibilityHelp.tsx";
import type { CoachView, GuideView, RunnerView } from "../../../../shared/ipc.ts";
import { CODING_AIS, plansCodingAi } from "../../../../shared/codingAi.ts";
import type { Plan, Step } from "../../../../shared/plan.ts";
import { SHARE, type StackId } from "../../../../shared/stacks.ts";
import { useGuide, usePlan, useTeach } from "../../hooks.ts";
import { Button, CopyBox, CopyButton, DoneMark, Dot, FormRow, Group, inline, Input, Notice, Row, Spinner, StepMark } from "../../ui.tsx";
import Pictures from "./Pictures.tsx";
import { Decide, ExplainBack, Explanation, Guess, Help, LiveCard, Metrics, Predict, PromptBox, Review, TurnGuess } from "./Teach.tsx";

type Tab = "now" | "plan" | "finish";

export default function Now({ plan, goTab }: { plan: Plan; goTab: (t: Tab) => void }) {
  const guide = useGuide();
  const teach = useTeach();
  const planView = usePlan();
  const pictures = planView?.pictures ?? [];
  // Help is one button under the step; it opens by itself when Gaide sees the learner is stuck, or a hint is showing.
  // The learner's own open or close wins, for this step.
  const [helpToggle, setHelpToggle] = useState<{ id: string; open: boolean } | null>(null);
  const run = guide?.run;
  if (!guide || !run || run.projectId !== plan.id) return null;
  const guiding = guide.started && !run.paused;
  const ai = CODING_AIS[plan.codingAi];
  const cur = run.current;
  // A course in chapters, at the end of a chapter with another after it: say so, and start it (or say it's coming).
  const chapters = planView?.plan?.id === plan.id ? planView.chapters : null;
  const added = chapters?.filter((c) => c.added) ?? [];
  const nextChapter = chapters?.[added.length];
  const chapterEnd = added.length && nextChapter ? { at: added.length, done: added.at(-1)!, next: nextChapter } : null;
  const helpOpen = guide.started && !!cur && (helpToggle?.id === cur.id ? helpToggle.open : guiding && (!!teach?.stuck || !!teach?.hint));
  // The current part's colour tints the page; a part finished just now gets its moment above the next step.
  const { style: partStyle } = partOf(run.steps, cur?.id);
  const at = run.steps.findIndex((s) => s.id === cur?.id);
  const prev = at > 0 ? run.steps[at - 1] : null;
  const partDone = prev && prev.status === "done" && prev.milestone !== run.steps[at].milestone ? partOf(run.steps, prev.id) : null;
  // A new project, before its first start: one page, one button. Once a step is done, Now opens on the step itself.
  if (!guide.started && !run.finished && run.steps.every((s) => s.status === "todo"))
    return (
      <div className="now" style={partStyle}>
        <div className="now-wash" />
        <StartPage
          title={plan.idea.title}
          steps={run.steps}
          art={planView?.courses.find((c) => c.title === plan.idea.title)?.id}
          chapter={added.length && chapters ? `Chapter ${added.length} of ${chapters.length}` : null}
        />
      </div>
    );

  const main = (
    <div className="flex min-w-0 flex-col gap-7">
      {guide.started && <AccessibilityHelp allowed={guide.accessibility} />}
      {run.finished ? (
        run.hasBuild ? (
          (() => {
            // A skipped step isn't done: say how many, and where to go back to one.
            const skipped = run.steps.filter((x) => x.status === "skipped").length;
            const split = codeSplitSentence(codeSplit(plan));
            const next = `${split ? `${split} ` : ""}${
              !plansCodingAi(plan)
                ? "See what Gaide remembers about how you learned on Finish."
                : "Add your project’s link on Finish, and see what Gaide remembers about how you learned."
            }`;
            return skipped ? (
              <Finished
                title="You reached the end of the plan"
                action={
                  <Button variant="primary" onClick={() => goTab("plan")}>
                    See Skipped Steps
                  </Button>
                }
              >
                {`You skipped ${skipped} ${skipped === 1 ? "step" : "steps"}. In the Plan, click a skipped step and choose Do This Step to go back to it. Or go on: ${next}`}
              </Finished>
            ) : chapterEnd ? (
              <Finished
                title={`Chapter ${chapterEnd.at} is done: ${chapterEnd.done.title}`}
                action={
                  chapterEnd.next.written ? (
                    <Button variant="primary" onClick={() => void window.api.plan.startChapter()}>
                      Start Chapter {chapterEnd.at + 1}
                    </Button>
                  ) : (
                    <Button onClick={() => goTab("plan")}>See the Chapters</Button>
                  )
                }
              >
                {chapterEnd.next.written
                  ? `Next is chapter ${chapterEnd.at + 1}, “${chapterEnd.next.title}”. ${chapterEnd.next.goal} It goes on in this same project, with your files from this chapter.`
                  : `Chapter ${chapterEnd.at + 1}, “${chapterEnd.next.title}”, is coming soon. ${chapterEnd.next.goal} When it is ready, it goes on in this same project, with your files from this chapter.`}
              </Finished>
            ) : (
              <Finished
                title="Every step is done"
                action={
                  <Button variant="primary" onClick={() => goTab("finish")}>
                    Go to Finish
                  </Button>
                }
              >
                {next}
              </Finished>
            );
          })()
        ) : (
          <Finished
            title="Your Mac is ready"
            action={
              <Button variant="primary" onClick={() => (location.hash = "#/pick")}>
                Choose a Project…
              </Button>
            }
          >
            Everything Gaide needs is installed and your project folder is set up. Next, choose what to build. It goes into this same project.
          </Finished>
        )
      ) : (
        <>
          {cur && <Journey steps={run.steps} currentId={cur.id} />}
          {/* Not guiding and no step in view (the runner finds it once guiding starts): the one thing to do is start. */}
          {!cur && !guiding && (
            <Finished
              title="Pick up where you left off"
              action={
                <Button variant="primary" size="pill" onClick={() => void window.api.guide.start()}>
                  Start Guiding
                </Button>
              }
            >
              Gaide checks what you did since last time and opens the next step.
            </Finished>
          )}
          {/* Guiding started past step 1: say why, until the learner moves on from the step it landed on. */}
          {guide.alreadyDone && guide.alreadyDone.projectId === run.projectId && guide.alreadyDone.stepId === run.current?.id && (
            <p className="-mb-3 flex items-start gap-2 text-[13px] leading-snug text-label-2">
              <StepMark status="done" />
              <span className="min-w-0 flex-1">
                <span className="font-semibold text-label">
                  {guide.alreadyDone.count} {guide.alreadyDone.count === 1 ? "step was" : "steps were"} already done on your Mac.
                </span>{" "}
                Gaide checked {guide.alreadyDone.count === 1 ? "it" : "them"} and ticked {guide.alreadyDone.count === 1 ? "it" : "them"} off. You can see {guide.alreadyDone.count === 1 ? "it" : "them"} in the Plan.
              </span>
            </p>
          )}
          {guiding && partDone && !guide.alreadyDone?.count && <PartDone title={partDone.part.title} index={partDone.index} count={partDone.parts.length} style={partDone.style} />}
          {guiding && guide.coach.lastWin && !partDone && (
            <p key={`${cur?.id}-${guide.coach.lastWin.title}`} className="-mb-3 flex items-start gap-2 text-[13px] leading-snug text-label-2">
              <span className="win-mark inline-flex">
                <StepMark status="done" />
              </span>
              <span className="win-words min-w-0 flex-1">
                <span className="font-semibold text-label">{guide.coach.lastWin.title}.</span> {guide.coach.lastWin.text}
              </span>
            </p>
          )}
          {guiding && guide.coach.lastGuess && (
            <p className="-mb-3 flex items-start gap-2 text-[13px] leading-snug text-label-2">
              <StepMark status="done" />
              <span className="selectable min-w-0 flex-1">
                <span className="font-semibold text-label">Your guess.</span> {guide.coach.lastGuess.text}
              </span>
            </p>
          )}
          {run.current && (
            <CurrentStep
              run={run}
              guide={guide}
              guiding={guiding}
              stack={plan.idea.stack}
              ai={ai.name}
              step={plan.milestones.flatMap((m) => m.steps).find((s) => s.id === run.current?.id)}
              helpOpen={helpOpen}
              onHelp={teach && guide.started ? () => setHelpToggle({ id: run.current!.id, open: !helpOpen }) : undefined}
            />
          )}
          {teach?.predict && <Predict v={teach.predict} />}
          {helpOpen && teach && <Help v={teach} />}
          <UpNext run={run} goTab={goTab} />
        </>
      )}
      {teach?.explainBack && <ExplainBack v={teach.explainBack} />}
      {teach?.live && <LiveCard v={teach.live} follow={teach.follow} />}
      {teach?.decide && <Decide v={teach.decide} />}
      {teach?.metrics && <Metrics v={teach.metrics} />}
      {teach?.review && <Review v={teach.review} />}
      {teach?.turnGuess && <TurnGuess v={teach.turnGuess} />}
      {/* The explanation would give the guess away: it shows once they've picked. */}
      {teach?.explanation && teach.turnGuess?.picked !== null && <Explanation v={teach.explanation} ai={ai.name} />}
      {/* The last picture the learner's code drew, with its earlier runs to compare. All of them are on Finish. */}
      <Pictures pictures={pictures} latest />
    </div>
  );

  // One column: the step and its one action. Settings and the skills record are on the Plan tab; scores on Finish.
  return (
    <div className="now mx-auto max-w-[680px]" style={partStyle}>
      <div className="now-wash" />
      {main}
    </div>
  );
}

/** A part was just finished: its name, in its colour, with a little confetti. Shows until the next step is done. */
function PartDone({ title, index, count, style }: { title: string; index: number; count: number; style: CSSProperties }) {
  const bits = ["#7a6ae6", "#2f6fed", "#0f8f84", "#d4573c", "#b87500", "#b8458a", "#2f8f4a"];
  return (
    <section className="part-done flex items-center gap-4 px-5 py-4" style={style} aria-label="Part finished">
      {bits.concat(bits).map((c, i) => (
        <span
          key={i}
          className="confetti"
          aria-hidden
          style={{ left: `${6 + i * 6.5}%`, background: c, animationDelay: `${(i % 5) * 70}ms`, "--dx": `${((i * 37) % 30) - 15}px`, "--rot": `${(i % 2 ? 1 : -1) * (120 + i * 20)}deg` } as CSSProperties}
        />
      ))}
      <span className="part-done-medal" aria-hidden>
        <Check size={22} strokeWidth={2.5} />
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="text-[13px] font-semibold">You finished “{title}”</h2>
        <p className="mt-0.5 text-[13px] text-label-2">
          Part {index + 1} of {count} is done. {index + 1 < count ? "On to the next part." : ""}
        </p>
      </div>
    </section>
  );
}

/** The first page of a project: what guiding does, and one button to start. */
function StartPage({ title, steps, art, chapter }: { title: string; steps: RunnerView["steps"]; art?: string; chapter: string | null }) {
  const parts = partsOf(steps);
  const first = steps[0];
  return (
    <section className="mx-auto flex max-w-[680px] flex-col pt-6">
      {/* The course's own card art, wide: the same picture you clicked on the start page. */}
      <div className="now-banner" data-art={art}>
        {art && <Art id={art} />}
        <div className="now-banner-text">
          <h2>{title}</h2>
          <p>
            {chapter ? `${chapter} · ` : ""}
            {parts.length} {parts.length === 1 ? "part" : "parts"} · {steps.length} steps
          </p>
          <div className="mt-5 flex items-center gap-3">
            <button className="now-banner-go" onClick={() => void window.api.guide.start()}>
              <Play size={14} fill="currentColor" strokeWidth={0} aria-hidden /> Start Guiding
            </button>
            <span className="text-[12px] text-white/80">You can pause at any time</span>
          </div>
        </div>
      </div>
      <p className="mt-4 text-[13px] leading-relaxed text-label-2">
        Gaide shows you each step on your screen. A small arrow points where to click, and the step ticks off by itself when it’s done.
      </p>
      {first && (
        <div className="now-first" style={{ "--part": parts[0]?.hue } as CSSProperties}>
          <span className="now-first-label">First step</span>
          <b>{first.title}</b>
          <span className="text-[12px] text-label-2">In “{first.milestone}”</span>
        </div>
      )}
      {/* The whole journey, before the first step: each part a stop on one path, in its own colour. */}
      <h3 className="mt-9 mb-3 text-[13px] font-semibold text-label-2">Your path</h3>
      <ol className="now-path" aria-label={`${parts.length} parts`}>
        {parts.map((p, i) => (
          <li key={`${i}-${p.title}`} style={{ "--part": p.hue } as CSSProperties} data-first={i === 0 || undefined} title={`${p.title} · ${p.steps.length} steps`}>
            <span className="now-stop">{i + 1}</span>
            <span className="now-stop-name">{p.title}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Words that start a sentence but not a name: these can be lowercased after "Waiting until". */
const STARTERS = /^(The|A|An|Your|You|There|It|Its|This|That|These|Every|Everything|Each|All|Some|One|Running|Opening)\b/;
const midSentence = (s: string) => (STARTERS.test(s) ? s[0].toLowerCase() + s.slice(1) : s).replace(/\.$/, "");

/** A hard idea in this step (shared/concepts.ts): its interactive picture, open, under the step's why. */
function SeeIt({ texts }: { texts: (string | undefined)[] }) {
  const concept = conceptIn(...texts);
  if (!concept) return null;
  return (
    <details open className="glass mt-4 max-w-[640px] rounded-[9px] px-4 py-3" id="see-it">
      <summary className="cursor-default text-[13px] font-semibold">See it: {concept.label}</summary>
      <div className="mt-2">
        <Explore id={concept.id} />
      </div>
    </details>
  );
}

function CurrentStep({
  run,
  guide,
  guiding,
  stack,
  ai,
  step,
  helpOpen,
  onHelp,
}: {
  run: RunnerView;
  guide: GuideView;
  guiding: boolean;
  stack: StackId;
  ai: string;
  step?: Step;
  helpOpen: boolean;
  onHelp?: () => void;
}) {
  const cur = run.current!;
  const teach = useTeach();
  const minutes = step?.estimatedMinutes;
  const coach = guide.coach;
  const help = guiding ? coach.help : null;
  // While a guess is open, what the run will print stays hidden: it would give the answer away.
  const expect = guiding && coach.predict && coach.predict.guess === null ? undefined : cur.expect;
  // The learner does this one without the answer in front of them: the command and the prompt stay away until "Show Me".
  const hidden = !!help && help.level !== "show" && !help.revealed;
  const fromMemory = hidden && help!.level === "recall";
  // Skipping a step that a later one needs: the first click says which, the second skips.
  const [warnedFor, setWarnedFor] = useState<string | null>(null);
  const warned = warnedFor === cur.id && !!cur.skipWarning;
  const skip = () => {
    if (cur.skipWarning && !warned) return setWarnedFor(cur.id);
    void window.api.guide.skip();
  };
  return (
    <section key={cur.id} aria-label="Current step" className="step-sheet px-7 pt-6 pb-4">
      <div className="flex items-center gap-3.5">
        <StepIcon step={step} />
        <h2 className="min-w-0 text-[20px] leading-tight font-semibold tracking-[-0.01em] text-balance">{cur.title}</h2>
      </div>
      {help && (
        <div className="mt-3 max-w-[640px]">
          <Notice
            action={
              hidden ? (
                <Button size="small" onClick={() => void window.api.guide.reveal()} title="Shows every part of this step, with the command to copy. Next time Gaide gives a little more help here.">
                  Show Me
                </Button>
              ) : undefined
            }
          >
            {help.note}
          </Notice>
        </div>
      )}
      {guiding && coach.predict && (
        <div className="mt-3 max-w-[640px]">
          <Guess v={coach.predict} />
        </div>
      )}
      {/* One short instruction first (polish item 4); the why and what to expect are a click away, under the command. */}
      {!fromMemory && <p className="selectable mt-2.5 max-w-[640px] text-[13px] leading-relaxed">{inline(cur.instructions)}</p>}

      {guiding && coach.setup && (
        <SetupOffer setup={coach.setup} auto={coach.autoSetup} minutes={minutes} />
      )}
      {cur.copyText && !hidden && !(guiding && coach.setup && coach.setup.state !== "failed") && (
        <div className="mt-4 max-w-[640px]">
          <CopyBox text={cur.copyText} label={cur.owner === "ai" ? "the AI’s lines" : cur.owner === "codingAi" ? "the request" : "the command"} />
        </div>
      )}
      {help?.typed && (
        <div className="mt-4 max-w-[640px]">
          <p className="text-[13px] font-semibold">Type this yourself</p>
          {/* Not selectable: typing it is the practice. "Show Me" gives the Copy button back. */}
          <pre className="mt-1 rounded-[7px] border border-sep px-3 py-2 font-mono text-[13px] leading-relaxed whitespace-pre-wrap break-all select-none">{help.typed}</pre>
        </div>
      )}
      {teach?.prompt && teach.prompt.stepId === cur.id && !hidden && (
        <div className="mt-5">
          <PromptBox v={teach.prompt} ai={ai} />
        </div>
      )}
      {(cur.why || expect) && (
        <details className="mt-4 max-w-[640px]" id="step-more">
          <summary className="cursor-default text-[13px] font-semibold text-label-2">{cur.why && expect ? "Why, and what you’ll see" : cur.why ? "Why this step" : "What you’ll see"}</summary>
          {cur.why && (
            <p className="selectable mt-2 text-[13px] leading-relaxed">
              <span className="font-semibold">Why:</span> {inline(cur.why)}
            </p>
          )}
          {expect && (
            <p className="selectable mt-2 text-[13px] leading-relaxed text-label-2">
              <span className="font-semibold text-label">You should see:</span> {inline(expect)}
            </p>
          )}
        </details>
      )}
      <SeeIt texts={[cur.title, cur.why, cur.copyText, expect, cur.instructions]} />
      {cur.needs === "githubUser" && <GithubUser initial={guide.githubUser ?? ""} />}
      {cur.needs === "liveUrl" && <LiveUrl initial={guide.liveUrl ?? ""} stack={stack} />}

      <div className="mt-5 flex items-center gap-2 border-t border-sep pt-3">
        {guiding && cur.ask ? (
          <>
            <p className="selectable min-w-0 flex-1 text-[13px] leading-snug text-label-2" title={cur.detail ? `Last check: ${cur.detail}` : undefined}>
              Gaide can’t check this step by itself. Click Done when {inline(midSentence(cur.doneWhen))}
            </p>
            <Button variant="primary" size="pill" onClick={() => void window.api.guide.confirm()}>
              Done
            </Button>
            <Button variant="plain" size="small" onClick={() => void window.api.guide.pause()}>
              Pause
            </Button>
          </>
        ) : guiding ? (
          <>
            <Dot state="live" />
            <div className="min-w-0 flex-1">
              <p className="selectable text-[13px] leading-snug text-label-2" title={cur.detail ? `Last check: ${cur.detail}` : undefined}>
                Waiting until {inline(midSentence(cur.doneWhen))}
              </p>
              {/* Gaide checked their work: what to look at, in their own files or commands. */}
              {cur.hinted && <p className="selectable mt-0.5 text-[13px] leading-snug text-label">Gaide checked: {cur.detail}</p>}
            </div>
            <Button variant="plain" size="small" onClick={() => void window.api.guide.pause()}>
              Pause
            </Button>
          </>
        ) : (
          // Paused: the one thing to do is to resume. Nothing shows on the screen until then.
          <>
            <p className="min-w-0 flex-1 text-[13px] leading-snug text-label-2">Guiding is paused. Done when {inline(midSentence(cur.doneWhen))}</p>
            <Button variant="primary" size="pill" onClick={() => void window.api.guide.start()}>
              Resume Guiding
            </Button>
          </>
        )}
        {onHelp && (
          <Button variant="plain" size="small" onClick={onHelp} aria-expanded={helpOpen}>
            {helpOpen ? "Hide Help" : "I’m Stuck"}
          </Button>
        )}
        <Button variant="plain" size="small" onClick={skip} title="You did it another way, or don’t need it">
          {warned ? "Skip Anyway" : "Skip Step"}
        </Button>
      </div>
      {warned && <p className="selectable mt-2 text-[13px] leading-snug text-label">{cur.skipWarning}</p>}
    </section>
  );
}

/**
 * One-time setup that Gaide can do itself. It says exactly what it will run, and runs it only after a yes: for this
 * step, or for every setup step like it. The step's own check still decides whether it worked.
 */
/** Time since Gaide started running the step (m:ss), while it runs: an install can take minutes with nothing else moving. */
function useRunningFor(running: boolean): string {
  const [since, setSince] = useState<number | null>(null);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!running) return setSince(null);
    setSince(Date.now());
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [running]);
  if (since === null) return "";
  const s = Math.floor((Date.now() - since) / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function SetupOffer({ setup, auto, minutes }: { setup: NonNullable<CoachView["setup"]>; auto: boolean; minutes?: number }) {
  const runningFor = useRunningFor(setup.state === "running");
  const failed = (
    <Row className="flex-col items-stretch gap-1.5 py-2.5">
      <p className="text-[13px] text-red">It didn’t work. Do the step yourself with the command below, or press ⌥G to ask about it.</p>
      {setup.output.trim() && <pre className="selectable max-h-[140px] overflow-auto font-mono text-[13px] leading-snug whitespace-pre-wrap text-label-2">{setup.output.trim()}</pre>}
    </Row>
  );
  const command = <pre className="selectable min-w-0 flex-1 font-mono text-[13px] leading-relaxed whitespace-pre-wrap break-all">{setup.command}</pre>;
  const footer = auto ? (
    <>
      Gaide does setup steps like this by itself, because you said yes to all of them.{" "}
      <button type="button" className="underline" onClick={() => void window.api.guide.stopAutoSetup()}>
        Ask me each time
      </button>
    </>
  ) : (
    "One-time setup has nothing to practise, so Gaide can do it. To do it yourself instead, copy the command and run it in Terminal."
  );
  return (
    <div className="mt-4 max-w-[640px]">
      <Group title={setup.state === "failed" ? "Gaide couldn’t do this step" : "Gaide can do this step for you"} footer={footer}>
        {/* What went wrong first: the command can be long (the ML tools line), and pushed it below the fold. */}
        {setup.state === "failed" && failed}
        <Row className="items-start gap-2 py-2.5">
          {command}
          <CopyButton text={setup.command} label="the command" />
        </Row>
        {setup.state === "offer" && (
          <Row className="gap-2">
            <p className="min-w-0 flex-1 text-[13px] text-label-2">It runs exactly this, and nothing else.</p>
            <Button size="small" variant="primary" onClick={() => void window.api.guide.doSetup(false)}>
              Do It for Me
            </Button>
            <Button size="small" onClick={() => void window.api.guide.doSetup(true)} title="Gaide then does every one-time setup step by itself, and shows what it runs">
              Always Do Setup for Me
            </Button>
          </Row>
        )}
        {setup.state === "running" && (
          <Row className="text-[13px] text-label-2">
            <Spinner size={12} /> Gaide is running this for you… <span className="tabular-nums">{runningFor}</span>
            {minutes && minutes > 1 ? ` (about ${minutes} min)` : ""}
          </Row>
        )}
        {setup.state === "ran" && <Row className="text-[13px] text-label-2">Gaide ran it. The step ticks off when its check passes.</Row>}

      </Group>
    </div>
  );
}

function GithubUser({ initial }: { initial: string }) {
  const [name, setName] = useState(initial);
  const [bad, setBad] = useState(false);
  return (
    <form
      className="mt-5"
      onSubmit={(e) => {
        e.preventDefault();
        void window.api.guide.setGithubUser(name).then((ok) => setBad(!ok));
      }}
    >
      <Group footer={bad ? <span className="text-red">That isn’t a GitHub username. They use letters, numbers and single hyphens.</span> : undefined}>
        <FormRow label="GitHub username">
          {(id) => (
            <div className="flex gap-2">
              <Input id={id} value={name} onChange={(e) => setName(e.target.value)} placeholder="username" className="max-w-[240px]" autoFocus />
              <Button type="submit">Save</Button>
            </div>
          )}
        </FormRow>
      </Group>
    </form>
  );
}

function LiveUrl({ initial, stack }: { initial: string; stack: StackId }) {
  const [url, setUrl] = useState(initial);
  const host = SHARE[stack].host ?? "GitHub";
  const [ok, setOk] = useState<boolean | null>(null);
  return (
    <form
      className="mt-5"
      onSubmit={(e) => {
        e.preventDefault();
        void window.api.plan.setLiveUrl(url).then(setOk);
      }}
    >
      <Group footer={ok === false ? `Saved, but it didn’t load yet. ${host} can take a minute.` : `${host} shows it when it’s ready.`}>
        <FormRow label="Live link">
          {(id) => (
            <div className="flex gap-2">
              <Input id={id} value={url} onChange={(e) => setUrl(e.target.value)} placeholder={SHARE[stack].example} />
              <Button type="submit">Save</Button>
            </div>
          )}
        </FormRow>
      </Group>
    </form>
  );
}

/** Every step done (or the setup done): a tick, what's next, one button. */
function Finished({ title, children, action }: { title: string; children: string; action: ReactNode }) {
  return (
    <section className="flex items-start gap-4 pt-2">
      <DoneMark size={36} />
      <div className="min-w-0 flex-1">
        <h2 className="text-[20px] font-semibold">{title}</h2>
        <p className="mt-1 text-[13px] leading-relaxed text-label-2">{children}</p>
        <div className="mt-3.5">{action}</div>
      </div>
    </section>
  );
}

/** The step after this one, in one line: the rest of the plan is on the Plan tab. */
function UpNext({ run, goTab }: { run: RunnerView; goTab: (t: Tab) => void }) {
  const i = run.steps.findIndex((s) => s.id === run.current?.id);
  const next = run.steps.slice(i + 1).find((s) => s.status === "todo");
  if (i < 0 || !next) return null;
  return (
    <p className="-mt-3 flex items-center gap-1.5 text-[13px] text-label-2">
      <span className="min-w-0 truncate">
        Next: <span className="text-label">{next.title}</span>
      </span>
      <button type="button" className="shrink-0 underline underline-offset-2" onClick={() => goTab("plan")}>
        See the whole plan
      </button>
    </p>
  );
}
