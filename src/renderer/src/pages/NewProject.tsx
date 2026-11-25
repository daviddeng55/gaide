// New project (PRD §5.1): a few answers, then three suggestions to choose from (like a template chooser), then a plan.
import {
  ChartColumn,
  FlaskConical,
  Image,
  MessageSquareText,
  Network,
  Target,
} from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { IdeaPreview } from "../../../shared/ipc.ts";
import { MODE_WORDS, type Mode } from "../../../shared/mode.ts";
import {
  isSetupOnly,
  type IdeaMock,
  type ProjectIdea,
} from "../../../shared/plan.ts";
import { STACK_LABEL } from "../../../shared/stacks.ts";
import { useAi, useHome, usePlan, type Route } from "../hooks.ts";
import { CourseShelf } from "./Shelf.tsx";
import { KEY_PAGE, KeyForm } from "../KeyForm.tsx";
import { WaitShow } from "./WaitShow.tsx";
import {
  arrowKeys,
  Button,
  ChipPicker,
  type ChipPreset,
  cx,
  FormRow,
  Group,
  Input,
  Lead,
  Notice,
  Page,
  Segmented,
  TagInput,
  Toolbar,
  Where,
} from "../ui.tsx";

/** The basics of ML to pick from (PRD v2: beginner ML projects only; shared/stacks.ts ML_STACKS). */
const SKILL_PRESETS: ChipPreset[] = [
  { label: "Data and charts", icon: ChartColumn, hint: "Load and plot data with pandas" },
  { label: "Making predictions", icon: Target, hint: "Guess prices or groups with scikit-learn" },
  { label: "Training and testing", icon: FlaskConical, hint: "Check a model on new data" },
  { label: "Neural networks", icon: Network, hint: "Build and train one in PyTorch" },
  { label: "Images", icon: Image, hint: "Teach a model to sort images" },
  { label: "Text", icon: MessageSquareText, hint: "Teach a model to sort sentences" },
];

/** The last choice, kept in this window only. */
const MODE_KEY = "gaide.mode";
function savedMode(): Mode {
  try {
    return localStorage.getItem(MODE_KEY) === "claude" ? "claude" : "hand";
  } catch {
    return "hand";
  }
}

export default function NewProject({
  go,
}: {
  go: (r: Route | string) => void;
}) {
  const view = usePlan();
  const home = useHome();
  const [interests, setInterests] = useState<string[]>([]);
  const [apps, setApps] = useState<string[]>([]);
  const [skills, setSkills] = useState<string[]>([]);
  const [hours, setHours] = useState(5);
  const [tweak, setTweak] = useState("");
  const [chosen, setChosen] = useState<number | null>(null);
  const [mode, setMode] = useState<Mode>(savedMode);

  // Fill in last time's answers once they arrive.
  const saved = view?.profile;
  useEffect(() => {
    if (!saved) return;
    setInterests((v) =>
      v.length ? v : saved.interests.filter((i) => i !== "(not chosen yet)"),
    );
    setApps((v) => (v.length ? v : saved.dailyApps));
    setSkills((v) => (v.length ? v : saved.skills));
    setHours(saved.hoursPerWeek);
  }, [saved]);

  // New suggestions clear the choice.
  const ideasKey = view?.ideas.map((i) => i.title).join("\n") ?? "";
  useEffect(() => setChosen(null), [ideasKey]);
  // The clicked card's preview is drawn now (one AI call), not every card's up front.
  useEffect(() => {
    if (chosen !== null) void window.api.plan.preview(chosen);
  }, [chosen]);

  // The wait and the new cards appear below the form, often off screen: scroll them into view, so the
  // learner sees that Gaide is working (a tester saw nothing happen until they scrolled).
  const waitRef = useRef<HTMLDivElement>(null);
  const ideasRef = useRef<HTMLElement>(null);
  const waiting = view?.busy === "ideas";
  const waited = useRef(false);
  useEffect(() => {
    if (waiting) (waitRef.current ?? ideasRef.current)?.scrollIntoView({ behavior: "smooth", block: "center" });
    // The wait just ended with cards: show them (not when the page opens with last time's cards).
    else if (waited.current && ideasKey) ideasRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    waited.current = waiting;
  }, [waiting]);

  const stage = view?.busy === "plan" ? 2 : view?.ideas.length ? 1 : 0;
  const toolbar = (
    <>
      <Toolbar title="Make Your Own Project" />
      <Where
        trail={[{ label: "Home", onClick: () => go("home") }, { label: "Make your own project" }]}
        steps={["Tell Gaide what you like", "Pick an idea", "Gaide writes the plan"]}
        at={stage}
      >
        {stage === 0
          ? "Fill in the boxes, then click Suggest Projects."
          : stage === 1
            ? "Click an idea to see it, then click Create Project."
            : "Wait about half a minute. Your project opens by itself."}
      </Where>
    </>
  );
  if (!view) return toolbar;

  const profile = { interests, dailyApps: apps, skills, hoursPerWeek: hours };
  const canAsk = interests.length > 0 && view.aiReady && !view.busy;
  const filling = view.plan && isSetupOnly(view.plan) ? view.plan : null;
  const hasIdeas = view.ideas.length > 0;
  const suggest = () =>
    canAsk && void window.api.plan.ideas(profile, hasIdeas ? tweak : undefined);
  const create = async (i: number) => {
    if (view.busy) return;
    try {
      localStorage.setItem(MODE_KEY, mode);
    } catch {
      /* not remembered: fine */
    }
    const id = await window.api.plan.pick(i, mode);
    if (id) go({ page: "project", id, tab: "now" });
  };

  const startCourse = async (courseId: string) => {
    if (view.busy) return;
    try {
      localStorage.setItem(MODE_KEY, mode);
    } catch {
      /* not remembered: fine */
    }
    const id = await window.api.plan.pickCourse(courseId, mode);
    if (id) go({ page: "project", id, tab: "now" });
  };

  if (view.busy === "plan")
    return (
      <>
        {toolbar}
        <Page>
          <div className="mt-20">
            <WaitShow
              title="Writing your plan…"
              note="First the outline: every part of the course, about half a minute. Then your project opens and you start setting up, while Gaide writes the parts one by one."
            />
          </div>
        </Page>
      </>
    );

  return (
    <>
      {toolbar}
      <Page className="new-project max-w-[880px]">
        <Lead>
          Tell Gaide what you like. It suggests three ML projects with real data about it. Pick one, and Gaide writes
          a step-by-step plan for you. If you want a course that is already tested, scroll to the bottom.
        </Lead>
        <div className="mb-6 flex flex-col gap-2 empty:hidden">
          {!view.aiReady && <ConnectAi />}
          {filling && (
            <Notice>
              The project you choose goes into “{filling.idea.title}”, after its
              setup steps, in the same folder.
            </Notice>
          )}
          {view.error && <Notice tone="bad">{view.error}</Notice>}
        </div>

        <div className="mb-6 flex flex-col gap-6">
        <Group title="Who writes the code" footer={MODE_WORDS[mode]}>
          <FormRow label="Code">
            {() => (
              <Segmented
                label="Who writes the code"
                value={mode}
                onChange={setMode}
                options={[
                  { value: "hand", label: "By Hand" },
                  { value: "claude", label: "With Claude Code" },
                ]}
              />
            )}
          </FormRow>
        </Group>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            suggest();
          }}
        >
          <div className="flex flex-col gap-6">
            <Group
              title="About you"
              footer="Press Return after each one. Gaide finds data about what you like, so your ML project feels like yours."
            >
              <FormRow label="Interests">
                {(id) => (
                  <TagInput
                    id={id}
                    value={interests}
                    onChange={setInterests}
                    placeholder="climbing, film photos, F1"
                  />
                )}
              </FormRow>
              <FormRow label="Apps you use daily">
                {(id) => (
                  <TagInput
                    id={id}
                    value={apps}
                    onChange={setApps}
                    placeholder="Strava, Spotify"
                  />
                )}
              </FormRow>
            </Group>
            <Group
              title="What you want to learn"
              footer="Pick a few, or add your own. Every suggestion is a beginner ML project that practises at least one of them."
            >
              <FormRow label="Skills" align="start">
                {(id) => (
                  <ChipPicker
                    id={id}
                    presets={SKILL_PRESETS}
                    value={skills}
                    onChange={setSkills}
                    placeholder="Add your own, like “predicting prices”"
                  />
                )}
              </FormRow>
            </Group>
            <Group
              title="Your time"
              footer="Gaide suggests three ML projects, each one you could finish in two or three weeks at this pace."
            >
              <FormRow label="Time each week">
                {(id) => (
                  <div className="flex items-center gap-3">
                    <input
                      id={id}
                      type="range"
                      min={1}
                      max={20}
                      value={hours}
                      onChange={(e) => setHours(Number(e.target.value))}
                      className="slider w-full max-w-[280px]"
                      style={
                        {
                          "--pct": `${((hours - 1) / 19) * 100}%`,
                        } as CSSProperties
                      }
                    />
                    <span className="text-[12.5px] text-label-2 tabular-nums">
                      {hours} {hours === 1 ? "hour" : "hours"}
                    </span>
                  </div>
                )}
              </FormRow>
            </Group>
          </div>
          {!hasIdeas && (
            <div className="mt-4 flex justify-end">
              <Button
                type="submit"
                variant="primary"
                disabled={!canAsk}
                busy={view.busy === "ideas"}
              >
                Suggest Projects
              </Button>
            </div>
          )}
        </form>

        {view.busy === "ideas" && !hasIdeas && (
          <div ref={waitRef} className="mt-12">
            <WaitShow title="Thinking of projects that fit…" />
          </div>
        )}

        {hasIdeas && (
          <section ref={ideasRef} className="mt-8 scroll-mt-4" aria-busy={view.busy === "ideas"}>
            <h2 className="glass-title mb-2 px-1">Suggestions</h2>
            <div
              role="radiogroup"
              aria-label="Suggested projects"
              className={cx(
                "grid grid-cols-3 gap-3 transition-opacity",
                view.busy === "ideas" && "opacity-50",
              )}
              onKeyDown={(e) =>
                arrowKeys(
                  e,
                  view.ideas.map((_, i) => ({ value: String(i) })),
                  String(chosen ?? 0),
                  (v) => setChosen(Number(v)),
                )
              }
            >
              {view.ideas.map((idea, i) => (
                <IdeaTile
                  key={idea.title}
                  idea={idea}
                  preview={view.previews[i]}
                  value={String(i)}
                  selected={chosen === i}
                  tabbable={(chosen ?? 0) === i}
                  onSelect={() => setChosen(i)}
                  onOpen={() => void create(i)}
                />
              ))}
            </div>

            {/* A failed "Suggest Again" leaves the old cards: say so next to them (the page's notice is scrolled away). */}
            {view.error && !view.busy && (
              <div className="mt-4">
                <Notice tone="bad">
                  {view.error} These are still the suggestions from before.
                </Notice>
              </div>
            )}
            <div className="mt-4 flex items-center gap-2">
              <form
                className="flex min-w-0 flex-1 gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  suggest();
                }}
              >
                <Input
                  value={tweak}
                  onChange={(e) => setTweak(e.target.value)}
                  placeholder="Not quite right? Say what to change, like “more about photos”"
                  aria-label="What to change"
                />
                <Button
                  type="submit"
                  disabled={!canAsk}
                  busy={view.busy === "ideas"}
                >
                  Suggest Again
                </Button>
              </form>
              <Button
                variant="primary"
                className="ml-6"
                disabled={chosen === null || !!view.busy}
                onClick={() => chosen !== null && void create(chosen)}
              >
                {filling ? "Use This Project" : "Create Project"}
              </Button>
            </div>
          </section>
        )}

        <div className="new-shelf mt-12 -mx-9">
          <CourseShelf
            go={go}
            courses={view.courses}
            projects={home?.projects ?? []}
            aiReady={view.aiReady}
            own={false}
            title="Or pick a tested course"
            note="No AI needed. Every step was run with real Python and real data."
            onStart={startCourse}
            startLabel={filling ? "Use This Course" : "Start"}
            disabled={!!view.busy}
          />
        </div>
      </Page>
    </>
  );
}

/** One suggestion: a sketch of the finished thing, what it is, why it fits. Click to select, double-click to create. */
function IdeaTile({
  idea,
  preview,
  value,
  selected,
  tabbable,
  onSelect,
  onOpen,
}: {
  idea: ProjectIdea;
  preview: IdeaPreview | undefined;
  value: string;
  selected: boolean;
  tabbable: boolean;
  onSelect: () => void;
  onOpen: () => void;
}) {
  return (
    <div
      role="radio"
      aria-checked={selected}
      aria-label={idea.title}
      data-value={value}
      tabIndex={tabbable ? 0 : -1}
      onClick={onSelect}
      onDoubleClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          onOpen();
        } else if (e.key === " ") {
          e.preventDefault();
          onSelect();
        }
      }}
      className={cx(
        "flex flex-col overflow-hidden rounded-[10px] bg-bg",
        selected
          ? "shadow-[0_0_0_2.5px_var(--accent)]"
          : "shadow-[0_0_0_1px_var(--sep)]",
      )}
    >
      {preview && preview.state !== "none" ? (
        <Preview preview={preview} title={idea.title} />
      ) : (
        idea.mock && <Wireframe mock={idea.mock} />
      )}
      <div className="flex flex-1 flex-col px-3.5 pt-3 pb-3.5">
        <h3 className="text-[13.5px] leading-snug font-semibold">
          {idea.title}
        </h3>
        <p className="mt-1 text-[12.5px] leading-snug">{idea.pitch}</p>
        <p className="mt-1.5 text-[12px] leading-snug text-label-2">
          {idea.whyItFits}
        </p>
        <p className="mt-auto pt-3 text-[11.5px] leading-snug text-label-2">
          {idea.skillsTaught.join(" · ")}
        </p>
        <p className="mt-0.5 text-[11.5px] text-label-3 tabular-nums">
          {STACK_LABEL[idea.stack]} · About {idea.estimatedHours} hours
        </p>
      </div>
    </div>
  );
}

/**
 * A small page of the finished project (src/core/preview.ts), in a window that floats on a pad of light. The page is
 * drawn at 640 x 400 and scaled to fit. It sits in a sandboxed frame: no scripts, nothing loaded from outside, no
 * clicks (the card takes them). While the AI is still drawing it, a line of light sweeps across.
 */
function Preview({ preview, title }: { preview: IdeaPreview; title: string }) {
  const view = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  useEffect(() => {
    const el = view.current;
    if (!el) return;
    const fit = () => setScale(el.clientWidth / 640);
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    fit();
    return () => ro.disconnect();
  }, []);
  const ready = preview.state === "ready";
  return (
    <div
      className="idea-pv"
      data-ready={ready || undefined}
      role="img"
      aria-label={
        ready
          ? `Preview of ${title} when it's finished`
          : "Drawing a preview of the finished project"
      }
    >
      <div className="idea-pv-win">
        <div className="idea-pv-chrome" aria-hidden>
          <i />
          <i />
          <i />
        </div>
        <div className="idea-pv-view" ref={view}>
          {ready && (
            <iframe
              sandbox=""
              srcDoc={preview.html}
              tabIndex={-1}
              aria-hidden
              title={`Preview of ${title}`}
              style={{ transform: `scale(${scale})` }}
            />
          )}
        </div>
      </div>
      <div className="idea-pv-pad" aria-hidden />
      <div className="idea-pv-wait" aria-hidden>
        <i />
        Drawing a preview
      </div>
    </div>
  );
}

/** "A picture or mock of the finished thing": the AI's blocks, drawn as a small grey window sketch. */
function Wireframe({ mock }: { mock: IdeaMock }) {
  return (
    <div
      className="bg-fill px-3 pt-3"
      aria-label="Sketch of the finished project"
      role="img"
    >
      <div className="overflow-hidden rounded-t-[6px] bg-bg shadow-control">
        <div className="flex items-center gap-1 px-2 py-1.5">
          {[0, 1, 2].map((i) => (
            <span key={i} className="h-[5px] w-[5px] rounded-full bg-fill-3" />
          ))}
          <span className="ml-1.5 h-[7px] flex-1 rounded-full bg-fill-2" />
        </div>
        <div className="flex h-[118px] flex-col gap-1.5 overflow-hidden px-2.5 pt-1 pb-2.5">
          {mock.blocks.map((b, i) => (
            <div key={i} className={`wf wf-${b.kind}`}>
              <span className="truncate">{b.label}</span>
              {b.kind === "chart" && (
                <span
                  className="ml-auto flex h-5 items-end gap-0.5"
                  aria-hidden
                >
                  {[5, 8, 4, 9, 6, 10, 7].map((h, j) => (
                    <span
                      key={j}
                      className="w-1.5 rounded-[1px] bg-label-3"
                      style={{ height: `${h * 10}%` }}
                    />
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

/**
 * The free Gemini key, right here: Gaide's own ideas, the help on the card and ⌥G need it. Three short steps, the
 * page to get it from, and the box to paste it in (a tester lost time finding the box in Settings).
 */
function ConnectAi() {
  const ai = useAi();
  return (
    <Group
      title="Connect the AI (free, about 2 minutes)"
      footer={
        <>
          {ai?.keyNote && <span className="mb-1 block text-label">{ai.keyNote}</span>}
          Your own project ideas, the help on the card and ⌥G need it. The tested courses below start without it. Gaide keeps the key in your Mac’s Keychain.
        </>
      }
    >
      <div className="flex flex-col gap-3 px-3.5 py-3 text-[13px] text-label">
        <ol className="flex list-decimal flex-col gap-1 pl-5 text-label-2">
          <li>
            Open{" "}
            <a href={KEY_PAGE} target="_blank" rel="noreferrer" className="text-accent hover:underline">
              Google AI Studio
            </a>{" "}
            and sign in with your Google account.
          </li>
          <li>
            Click <b className="text-label">Create API key</b>, then <b className="text-label">Copy</b>.
          </li>
          <li>Paste it here and click Save.</li>
        </ol>
        <KeyForm />
      </div>
    </Group>
  );
}
