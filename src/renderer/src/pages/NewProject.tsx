// New project (PRD §5.1), one question on each page: what you like, what to learn, your time, who writes the code.
// Then three suggestions to pick from, then Gaide writes the plan. Without the AI, the first page connects it.
import {
  ArrowRight,
  ChartColumn,
  FlaskConical,
  Image,
  MessageSquareText,
  Network,
  Plus,
  Target,
} from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { IdeaPreview } from "../../../shared/ipc.ts";
import type { Mode } from "../../../shared/mode.ts";
import {
  isSetupOnly,
  type IdeaMock,
  type ProjectIdea,
} from "../../../shared/plan.ts";
import { STACK_LABEL } from "../../../shared/stacks.ts";
import { useAi, usePlan, type Route } from "../hooks.ts";
import { KEY_PAGE, KeyForm } from "../KeyForm.tsx";
import { WaitShow } from "./WaitShow.tsx";
import { ModeChoice, saveMode, savedMode, StepFrame } from "./Flow.tsx";
import {
  arrowKeys,
  Button,
  ChipPicker,
  type ChipPreset,
  cx,
  Group,
  Input,
  Notice,
  TagInput,
  Loading,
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

type Q = "ai" | "likes" | "skills" | "time" | "mode" | "ideas";

export default function NewProject({
  go,
}: {
  go: (r: Route | string) => void;
}) {
  const view = usePlan();
  const [interests, setInterests] = useState<string[]>([]);
  const [skills, setSkills] = useState<string[]>([]);
  const [hours, setHours] = useState(5);
  const [tweak, setTweak] = useState("");
  const [chosen, setChosen] = useState<number | null>(null);
  const [mode, setMode] = useState<Mode>(savedMode);
  const [at, setAt] = useState(0);
  const [nudge, setNudge] = useState(false);
  /** The suggestions on screen came from a "Suggest Again": keep them (dimmed) while the new ones come. */
  const [again, setAgain] = useState(false);
  // Without the AI on the first look, the first page connects it; it stays in the list once connected, so Back works.
  const needsAi = useRef<boolean | null>(null);
  if (view && needsAi.current === null) needsAi.current = !view.aiReady;

  // Fill in last time's answers once they arrive.
  const saved = view?.profile;
  useEffect(() => {
    if (!saved) return;
    setInterests((v) =>
      v.length ? v : saved.interests.filter((i) => i !== "(not chosen yet)"),
    );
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

  if (!view) return <Loading />;

  const pages: Q[] = [...(needsAi.current ? (["ai"] as const) : []), "likes", "skills", "time", "mode", "ideas"];
  const q = pages[Math.min(at, pages.length - 1)];
  const next = () => setAt((n) => Math.min(n + 1, pages.length - 1));
  const back = at > 0 ? () => setAt((n) => n - 1) : () => go("pick");

  const profile = { interests, dailyApps: saved?.dailyApps ?? [], skills, hoursPerWeek: hours };
  const filling = view.plan && isSetupOnly(view.plan) ? view.plan : null;
  const hasIdeas = view.ideas.length > 0;
  const suggest = (change?: string) => {
    if (!view.aiReady || view.busy || !interests.length) return;
    setAgain(!!change);
    void window.api.plan.ideas(profile, change);
  };
  const create = async (i: number) => {
    if (view.busy) return;
    saveMode(mode);
    const id = await window.api.plan.pick(i, mode);
    if (id) go({ page: "project", id, tab: "now" });
  };

  // Page 1 is the start page, where "Your idea" was picked: these pages go on from 2.
  const frame = { at: Math.min(at, pages.length - 1) + 1, of: pages.length + 1, onBack: back };
  const cont = (onClick: () => void, label = "Continue", disabled = false) => (
    <Button variant="primary" size="pill" disabled={disabled || !!view.busy} busy={view.busy === "ideas" && q === "mode"} onClick={onClick}>
      {label} <ArrowRight size={15} strokeWidth={2.25} aria-hidden />
    </Button>
  );

  if (view.busy === "plan")
    return (
      <StepFrame {...frame} onBack={undefined} title="Writing your plan…">
        <WaitShow
          title="About half a minute"
          note="First the outline: every part of the project. Then your project opens and you start setting up, while Gaide writes the parts one by one."
        />
      </StepFrame>
    );

  if (q === "ai")
    return (
      <StepFrame
        {...frame}
        title="Connect the free AI"
        note="Gaide’s AI thinks up projects about what you like. It takes about 2 minutes."
        action={cont(next, "Continue", !view.aiReady)}
      >
        <ConnectAi />
      </StepFrame>
    );

  if (q === "likes")
    return (
      <StepFrame
        {...frame}
        title="What do you like?"
        note="Type a few things and press Return after each one. Gaide finds real data about them."
        action={cont(() => (interests.length ? next() : setNudge(true)))}
        hint="Pick 2 or 3 for the best ideas."
      >
        <TagInput big value={interests} onChange={(v) => (setInterests(v), setNudge(false))} placeholder="climbing, film photos, F1" />
        {nudge && !interests.length && <p className="flow-hint">Add one thing you like first.</p>}
        <LikePicks value={interests} onChange={(v) => (setInterests(v), setNudge(false))} />
      </StepFrame>
    );

  if (q === "skills")
    return (
      <StepFrame
        {...frame}
        title="What do you want to learn?"
        note="Pick one or more. You can skip this."
        action={cont(next, skills.length ? "Continue" : "Skip")}
      >
        <ChipPicker presets={SKILL_PRESETS} value={skills} onChange={setSkills} placeholder="Add your own, like “predicting prices”" />
      </StepFrame>
    );

  if (q === "time")
    return (
      <StepFrame
        {...frame}
        title="How much time each week?"
        note="Gaide picks projects you can finish in two or three weeks at this pace."
        action={cont(next)}
      >
        <div className="flow-hours">
          <b>
            {hours} {hours === 1 ? "hour" : "hours"}
          </b>
          <input
            type="range"
            min={1}
            max={20}
            value={hours}
            aria-label="Hours each week"
            onChange={(e) => setHours(Number(e.target.value))}
            className="slider w-full"
            style={{ "--pct": `${((hours - 1) / 19) * 100}%` } as CSSProperties}
          />
        </div>
      </StepFrame>
    );

  if (q === "mode")
    return (
      <StepFrame
        {...frame}
        title="Who writes the code?"
        note="You can change this later on the project page."
        action={cont(() => {
          saveMode(mode);
          suggest();
          next();
        }, "Suggest Projects")}
      >
        <ModeChoice value={mode} onChange={setMode} />
      </StepFrame>
    );

  // q === "ideas"
  const waiting = view.busy === "ideas" && (!hasIdeas || !again);
  return (
    <StepFrame
      {...frame}
      wide
      title={waiting ? "Thinking of projects for you…" : "Pick a project"}
      note={waiting ? undefined : "Click one to see it. Then click Create Project."}
      action={
        !waiting &&
        hasIdeas &&
        cont(() => chosen !== null && void create(chosen), filling ? "Use This Project" : "Create Project", chosen === null)
      }
    >
      {waiting ? (
        <WaitShow title="About ten seconds" />
      ) : (
        <>
          {filling && (
            <div className="mb-4">
              <Notice>
                The project you choose goes into “{filling.idea.title}”, after its setup steps, in the same folder.
              </Notice>
            </div>
          )}
          {view.error && (
            <div className="mb-4 flex items-center gap-3">
              <Notice tone="bad">
                {view.error}
                {hasIdeas && " These are still the suggestions from before."}
              </Notice>
              {!hasIdeas && <Button onClick={() => suggest()}>Try Again</Button>}
            </div>
          )}
          {hasIdeas && (
            <>
              <div
                role="radiogroup"
                aria-label="Suggested projects"
                aria-busy={view.busy === "ideas"}
                className={cx("grid grid-cols-3 gap-3 transition-opacity", view.busy === "ideas" && "opacity-50")}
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
              <form
                className="mt-5 flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  suggest(tweak);
                }}
              >
                <Input
                  value={tweak}
                  onChange={(e) => setTweak(e.target.value)}
                  placeholder="Not quite right? Say what to change, like “more about photos”"
                  aria-label="What to change"
                />
                <Button type="submit" disabled={!view.aiReady || !!view.busy} busy={view.busy === "ideas"}>
                  Suggest Again
                </Button>
              </form>
            </>
          )}
        </>
      )}
    </StepFrame>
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
        <h3 className="text-[13px] leading-snug font-semibold">
          {idea.title}
        </h3>
        <p className="mt-1 text-[13px] leading-snug">{idea.pitch}</p>
        <p className="mt-1.5 text-[13px] leading-snug text-label-2">
          {idea.whyItFits}
        </p>
        <p className="mt-auto pt-3 text-[13px] leading-snug text-label-2">
          {idea.skillsTaught.join(" · ")}
        </p>
        <p className="mt-0.5 text-[13px] text-label-3 tabular-nums">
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
      title="Get your free key"
      footer={
        <>
          {ai?.keyNote && <span className="mb-1 block text-label">{ai.keyNote}</span>}
          Your own project ideas, the help on the card and ⌥G need it. Gaide keeps the key in your Mac’s Keychain.
        </>
      }
    >
      <div className="flex flex-col gap-3 px-3.5 py-3 text-[13px] text-label">
        <ol className="flex list-decimal flex-col gap-1 pl-5 text-label-2">
          <li>
            Open{" "}
            <a href={KEY_PAGE} target="_blank" rel="noreferrer" className="underline underline-offset-2">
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

/** Interests to add with one click. Each one has real data in the list (src/core/datasets.ts), so it always fits. */
const LIKE_PICKS = ["video games", "basketball", "music", "movies", "space", "Pokémon", "food", "dogs", "football", "books"];

function LikePicks({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const left = LIKE_PICKS.filter((p) => !value.some((v) => v.toLowerCase() === p.toLowerCase()));
  if (!left.length || value.length >= 10) return null;
  return (
    <div className="flow-picks">
      <p>Or pick some:</p>
      <div>
        {left.map((p) => (
          <button key={p} type="button" onClick={() => onChange([...value, p])}>
            <Plus size={13} strokeWidth={2.25} aria-hidden /> {p}
          </button>
        ))}
      </div>
    </div>
  );
}
