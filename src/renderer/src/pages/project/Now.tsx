// "Now": the step you're on (the arrow on your screen points at it), with the teaching layer beside it.
import { conceptIn } from "../../../../shared/concepts.ts";
import { Explore } from "../../explore/Explore.tsx";
import { useEffect, useState, type ReactNode } from "react";
import { codeSplit, codeSplitSentence } from "../../../../shared/codeSplit.ts";
import AccessibilityHelp from "../../AccessibilityHelp.tsx";
import type { CoachView, GuideView, RunnerView } from "../../../../shared/ipc.ts";
import { CODING_AI_IDS, CODING_AIS, plansCodingAi, type CodingAiId } from "../../../../shared/codingAi.ts";
import type { Plan } from "../../../../shared/plan.ts";
import { MODE_WORDS, type Mode } from "../../../../shared/mode.ts";
import { SHARE, type StackId } from "../../../../shared/stacks.ts";
import { Scores } from "./Scores.tsx";
import { useGuide, usePlan, useTeach } from "../../hooks.ts";
import { Button, CopyBox, CopyButton, DoneMark, Dot, FormRow, Group, GuidePreview, inline, Input, Notice, Row, Segmented, Spinner, StepMark } from "../../ui.tsx";
import Pictures from "./Pictures.tsx";
import { ExplainBack, Explanation, Guess, Help, LiveCard, Predict, PromptBox, TurnGuess } from "./Teach.tsx";

type Tab = "now" | "plan" | "finish";

export default function Now({ plan, goTab }: { plan: Plan; goTab: (t: Tab) => void }) {
  const guide = useGuide();
  const teach = useTeach();
  const planView = usePlan();
  const pictures = planView?.pictures ?? [];
  const mode = planView?.plan?.id === plan.id ? planView.mode : null;
  const run = guide?.run;
  if (!guide || !run || run.projectId !== plan.id) return null;
  const guiding = guide.started && !run.paused;
  const ai = CODING_AIS[plan.codingAi];
  // Before the first start: one page, one button. The step, the plan and the side panels come after.
  if (!guide.started && !run.finished) return <StartPage title={plan.idea.title} steps={run.steps.length} />;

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
          {!guiding && <GuideOff />}
          {/* Guiding started past step 1: say why, until the learner moves on from the step it landed on. */}
          {guide.alreadyDone && guide.alreadyDone.projectId === run.projectId && guide.alreadyDone.stepId === run.current?.id && (
            <p className="-mb-3 flex items-start gap-2 text-[12.5px] leading-snug text-label-2">
              <StepMark status="done" />
              <span className="min-w-0 flex-1">
                <span className="font-semibold text-label">
                  {guide.alreadyDone.count} {guide.alreadyDone.count === 1 ? "step was" : "steps were"} already done on your Mac.
                </span>{" "}
                Gaide checked {guide.alreadyDone.count === 1 ? "it" : "them"} and ticked {guide.alreadyDone.count === 1 ? "it" : "them"} off. You can see {guide.alreadyDone.count === 1 ? "it" : "them"} in the Plan.
              </span>
            </p>
          )}
          {guiding && guide.coach.lastWin && (
            <p className="-mb-3 flex items-start gap-2 text-[12.5px] leading-snug text-label-2">
              <StepMark status="done" />
              <span className="min-w-0 flex-1">
                <span className="font-semibold text-label">{guide.coach.lastWin.title}.</span> {guide.coach.lastWin.text}
              </span>
            </p>
          )}
          {guiding && guide.coach.lastGuess && (
            <p className="-mb-3 flex items-start gap-2 text-[12.5px] leading-snug text-label-2">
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
              minutes={plan.milestones.flatMap((m) => m.steps).find((s) => s.id === run.current?.id)?.estimatedMinutes}
            />
          )}
        </>
      )}
      {teach?.explainBack && <ExplainBack v={teach.explainBack} />}
      {teach?.live && <LiveCard v={teach.live} follow={teach.follow} />}
      {teach?.turnGuess && <TurnGuess v={teach.turnGuess} />}
      {/* The explanation would give the guess away: it shows once they've picked. */}
      {teach?.explanation && teach.turnGuess?.picked !== null && <Explanation v={teach.explanation} ai={ai.name} />}
      {/* The last picture the learner's code drew, with its earlier runs to compare. All of them are on Finish. */}
      <Pictures pictures={pictures} latest />
    </div>
  );

  if (run.finished) return <div className="max-w-[680px]">{main}</div>;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_268px] items-start gap-x-10 gap-y-7 max-[1080px]:grid-cols-1">
      {main}
      <aside className="flex min-w-0 flex-col gap-7">
        {teach?.predict && <Predict v={teach.predict} />}
        {teach && run.current && guide.started && <Help v={teach} />}
        <UpNext run={run} goTab={goTab} />
        {planView && <Scores scores={planView.scores} last={6} />}
        <Skills skills={guide.coach.skills} />
        {mode && <WhoWrites value={mode} />}
        {/* The starter has no coding AI: the learner types every line. */}
        {plansCodingAi(plan) && <CodingAi value={plan.codingAi} />}
        {guide.started && plansCodingAi(plan) && (
          <p className="-mt-3 flex items-center gap-2 px-1 text-[11.5px] text-label-2">
            <Dot state={guide.aiConnected ? "good" : "off"} />
            {guide.aiConnected ? `Watching what ${ai.name} changes in this project` : `${ai.name} connects once the folder is a Git repo`}
          </p>
        )}
      </aside>
    </div>
  );
}

/** Who writes the code from now on. Switching makes the steps still to do again; done ones stay. */
function WhoWrites({ value }: { value: Mode }) {
  return (
    <Group title="Who Writes the Code" footer={`${MODE_WORDS[value]} Switching changes only the steps still to do.`}>
      <Row>
        <Segmented
          label="Who writes the code"
          value={value}
          onChange={(m) => void window.api.plan.setMode(m)}
          options={[
            { value: "hand", label: "By Hand" },
            { value: "claude", label: "With Claude Code" },
          ]}
        />
      </Row>
    </Group>
  );
}

/** The AI tool this project builds with. Switching changes the setup steps that install it and sign in. */
function CodingAi({ value }: { value: CodingAiId }) {
  const a = CODING_AIS[value];
  return (
    <Group title="Coding AI" footer={`${a.name} needs ${a.account}. Switching changes the install and sign-in steps.`}>
      <Row>
        <Segmented
          label="Coding AI"
          value={value}
          onChange={(id) => void window.api.plan.setCodingAi(id)}
          options={CODING_AI_IDS.map((id) => ({ value: id, label: CODING_AIS[id].name }))}
        />
      </Row>
    </Group>
  );
}

/** The first page of a project: what guiding does, and one button to start. */
function StartPage({ title, steps }: { title: string; steps: number }) {
  return (
    <section className="mx-auto flex max-w-[440px] flex-col items-center pt-16 text-center">
      <GuidePreview className="bg-fill-2" />
      <h2 className="mt-6 text-[22px] leading-tight font-semibold tracking-[-0.01em]">{title}</h2>
      <p className="mt-2 text-[13.5px] leading-relaxed text-label-2">
        Gaide shows you each step on your screen. A small arrow points where to click, and the step ticks off by itself when it’s done.
      </p>
      <Button variant="primary" size="pill" className="mt-6" onClick={() => void window.api.guide.start()}>
        Start Guiding
      </Button>
      <p className="mt-3 text-[12px] text-label-2">{steps} steps · you can pause at any time</p>
    </section>
  );
}

/** Guiding is paused (it started before): one line and a button to resume. */
function GuideOff() {
  return (
    <Notice
      action={
        <Button size="small" variant="primary" onClick={() => void window.api.guide.start()}>
          Resume Guiding
        </Button>
      }
    >
      Guiding is paused. Nothing shows on your screen until you resume.
    </Notice>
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

function CurrentStep({ run, guide, guiding, stack, ai, minutes }: { run: RunnerView; guide: GuideView; guiding: boolean; stack: StackId; ai: string; minutes?: number }) {
  const cur = run.current!;
  const teach = useTeach();
  const index = run.steps.findIndex((s) => s.id === cur.id);
  const milestone = run.steps[index]?.milestone;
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
    <section key={cur.id} aria-label="Current step">
      <p className="text-[12px] text-label-2">
        Step {index + 1} of {run.steps.length}
        {milestone && <> · {milestone}</>}
      </p>
      <h2 className="mt-1 text-[22px] leading-tight font-semibold tracking-[-0.01em]">{cur.title}</h2>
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
      {!fromMemory && <p className="selectable mt-2.5 max-w-[640px] text-[13.5px] leading-relaxed">{inline(cur.instructions)}</p>}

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
          <p className="text-[12px] font-semibold">Type this yourself</p>
          {/* Not selectable: typing it is the practice. "Show Me" gives the Copy button back. */}
          <pre className="mt-1 rounded-[7px] border border-sep px-3 py-2 font-mono text-[12.5px] leading-relaxed whitespace-pre-wrap break-all select-none">{help.typed}</pre>
        </div>
      )}
      {teach?.prompt && teach.prompt.stepId === cur.id && !hidden && (
        <div className="mt-5">
          <PromptBox v={teach.prompt} ai={ai} />
        </div>
      )}
      {(cur.why || expect) && (
        <details className="mt-4 max-w-[640px]" id="step-more">
          <summary className="cursor-default text-[12.5px] font-semibold text-label-2">{cur.why && expect ? "Why, and what you’ll see" : cur.why ? "Why this step" : "What you’ll see"}</summary>
          {cur.why && (
            <p className="selectable mt-2 text-[13.5px] leading-relaxed">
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
            <p className="selectable min-w-0 flex-1 text-[12.5px] leading-snug text-label-2" title={cur.detail ? `Last check: ${cur.detail}` : undefined}>
              Gaide can’t check this step by itself. Click Done when {inline(midSentence(cur.doneWhen))}
            </p>
            <Button variant="primary" size="small" onClick={() => void window.api.guide.confirm()}>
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
              <p className="selectable text-[12.5px] leading-snug text-label-2" title={cur.detail ? `Last check: ${cur.detail}` : undefined}>
                Waiting until {inline(midSentence(cur.doneWhen))}
              </p>
              {/* Gaide checked their work: what to look at, in their own files or commands. */}
              {cur.hinted && <p className="selectable mt-0.5 text-[12.5px] leading-snug text-label">Gaide checked: {cur.detail}</p>}
            </div>
            <Button variant="plain" size="small" onClick={() => void window.api.guide.pause()}>
              Pause
            </Button>
          </>
        ) : (
          <p className="min-w-0 flex-1 text-[12.5px] leading-snug text-label-2">Done when {inline(midSentence(cur.doneWhen))}</p>
        )}
        <Button variant="plain" size="small" onClick={skip} title="You did it another way, or don’t need it">
          {warned ? "Skip Anyway" : "Skip Step"}
        </Button>
      </div>
      {warned && <p className="selectable mt-2 text-[12.5px] leading-snug text-label">{cur.skipWarning}</p>}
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
      <p className="text-[12.5px] text-red">It didn’t work. Do the step yourself with the command below, or press ⌥G to ask about it.</p>
      {setup.output.trim() && <pre className="selectable max-h-[140px] overflow-auto font-mono text-[11.5px] leading-snug whitespace-pre-wrap text-label-2">{setup.output.trim()}</pre>}
    </Row>
  );
  const command = <pre className="selectable min-w-0 flex-1 font-mono text-[12px] leading-relaxed whitespace-pre-wrap break-all">{setup.command}</pre>;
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
            <p className="min-w-0 flex-1 text-[12.5px] text-label-2">It runs exactly this, and nothing else.</p>
            <Button size="small" variant="primary" onClick={() => void window.api.guide.doSetup(false)}>
              Do It for Me
            </Button>
            <Button size="small" onClick={() => void window.api.guide.doSetup(true)} title="Gaide then does every one-time setup step by itself, and shows what it runs">
              Always Do Setup for Me
            </Button>
          </Row>
        )}
        {setup.state === "running" && (
          <Row className="text-[12.5px] text-label-2">
            <Spinner size={12} /> Gaide is running this for you… <span className="tabular-nums">{runningFor}</span>
            {minutes && minutes > 1 ? ` (about ${minutes} min)` : ""}
          </Row>
        )}
        {setup.state === "ran" && <Row className="text-[12.5px] text-label-2">Gaide ran it. The step ticks off when its check passes.</Row>}

      </Group>
    </div>
  );
}

const LEVEL_WORDS = { show: "With every step", type: "You type it", recall: "From memory" } as const;

/** The learner's record: each skill they practised in this project's steps, and how much help it gets now. */
function Skills({ skills }: { skills: CoachView["skills"] }) {
  if (!skills.length) return null;
  return (
    <Group title="What You Can Do" footer="Gaide gives less help with a skill each time you do it yourself.">
      {skills.map((k) => (
        <Row key={k.label} className="min-h-[32px] gap-2.5 py-1.5 text-[12.5px]">
          <span className="min-w-0 flex-1 truncate" title={`${k.label}: ${k.solo} by yourself, ${k.helped} with help`}>
            {k.label}
          </span>
          <span className={k.level === "recall" ? "shrink-0 font-semibold" : "shrink-0 text-label-2"}>{LEVEL_WORDS[k.level]}</span>
        </Row>
      ))}
    </Group>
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
        <h2 className="text-[17px] font-semibold">{title}</h2>
        <p className="mt-1 text-[13px] leading-relaxed text-label-2">{children}</p>
        <div className="mt-3.5">{action}</div>
      </div>
    </section>
  );
}

function UpNext({ run, goTab }: { run: RunnerView; goTab: (t: Tab) => void }) {
  const i = run.steps.findIndex((s) => s.id === run.current?.id);
  const next = run.steps.slice(i + 1).filter((s) => s.status === "todo").slice(0, 4);
  if (i < 0 || !next.length) return null;
  return (
    <Group
      title="Up Next"
      action={
        <Button variant="plain" size="small" onClick={() => goTab("plan")}>
          Show Plan
        </Button>
      }
    >
      {next.map((s) => (
        <Row key={s.id} className="min-h-[32px] gap-2.5 py-1.5 text-[12.5px]">
          <StepMark status="todo" />
          <span className="min-w-0 flex-1 truncate" title={s.title}>
            {s.title}
          </span>
        </Row>
      ))}
    </Group>
  );
}
