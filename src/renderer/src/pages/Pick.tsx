// The start page: one goal, pick what to build. Every tested course (in ORDER) and "Make your own project".
// A course goes on to its own pages (overview, what you learn, the plan, who writes the code), then opens. "Make your own" goes to New Project.
import { ArrowRight, Check } from "lucide-react";
import { useState } from "react";
import type { Mode } from "../../../shared/mode.ts";
import { useHome, usePlan, type Route } from "../hooks.ts";
import { Button, Loading } from "../ui.tsx";
import { ModeChoice, saveMode, savedMode, StepFrame } from "./Flow.tsx";
import { Art, CourseShelf } from "./Shelf.tsx";

/** The start page's order: easy first picks, then the rest by kind (numbers, words, pictures, groups). A course not listed comes at the end. */
const ORDER = ["car-mpg", "football-match", "spam-filter", "plot-writer", "hero-villain", "everest", "olympic-sport", "watch-next", "swift-eras", "clothes-images", "earth-from-space", "pokemon-groups"];
// Tested courses kept off the start page: their topics speak to few people (David, 2026-11-26), or, for Ramen, too
// little of it is ML (sorting averages; the model barely beats one guess). Spotify: two of its parts need writing again
// (docs/log/COURSE_AUDIT.md: it says a setting fixes overfitting, and its own run shows none). They still work, and a
// project already started from one stays in the sidebar.
const HIDDEN = new Set(["diamonds", "rain-tomorrow", "space-rocks", "ramen-rating", "spotify-genres"]);
const rank = (id: string) => (ORDER.includes(id) ? ORDER.indexOf(id) : ORDER.length);

/** A picked course's pages, after the start page: what it is, what you learn, its plan, then who writes the code. */
const PAGES = 4;

export default function Pick({ go, course: picked }: { go: (r: Route | string) => void; course?: string }) {
  const plan = usePlan();
  const home = useHome();
  const [course, setCourse] = useState<string | null>(picked ?? null);
  const [at, setAt] = useState(0);
  const [mode, setMode] = useState<Mode>(savedMode);
  const [starting, setStarting] = useState(false);
  if (!plan || !home) return <Loading />;

  const card = course ? plan.courses.find((c) => c.id === course) : undefined;
  if (card) {
    const back = () => {
      if (at > 0) return setAt(at - 1);
      setCourse(null);
      if (picked) go("pick");
    };
    const next = (
      <Button variant="primary" size="pill" onClick={() => setAt(at + 1)}>
        Next <ArrowRight size={15} strokeWidth={2.25} aria-hidden />
      </Button>
    );
    // The start page is page 1, so a course's pages are 2 to 5.
    const frame = { at: at + 1, of: PAGES + 1, onBack: back };

    if (at === 0)
      return (
        <StepFrame {...frame} title={card.title} note={card.pitch} action={next} hint={card.chapters ? `About ${card.hours} h · ${card.chapters.length} chapters, each with a result you keep` : `About ${card.hours} h · ${card.parts} parts · ${card.steps} steps + setup`}>
          <div className="intro">
            <span className="shelf-thumb intro-thumb" data-art={card.id}>
              <Art id={card.id} />
            </span>
            {card.whyItFits && (
              <section>
                <h2>Why this project</h2>
                <p>{card.whyItFits}</p>
              </section>
            )}
            {card.finished && (
              <section>
                <h2>At the end you have</h2>
                <p>{card.finished}</p>
              </section>
            )}
          </div>
        </StepFrame>
      );

    if (at === 1)
      return (
        <StepFrame {...frame} title="What you will learn" note={<>The skills “{card.title}” teaches, in the order you use them.</>} action={next}>
          <ul className="intro-skills">
            {card.skills.map((s) => (
              <li key={s}>
                <Check size={16} strokeWidth={2.75} aria-hidden /> {s}
              </li>
            ))}
          </ul>
        </StepFrame>
      );

    if (at === 2)
      return (
        <StepFrame
          {...frame}
          title="The plan"
          note={
            card.chapters
              ? `${card.chapters.length} chapters. You start with chapter 1, “${card.chapters[0]!.title}”: ${card.parts} parts. Gaide adds a setup part first, made for your Mac. Click a part to see its steps.`
              : `${card.parts} parts. Gaide adds a setup part first, made for your Mac. Click a part to see its steps.`
          }
          action={next}
        >
          {card.chapters && <h3 className="intro-chapter">Chapter 1 · {card.chapters[0]!.title}</h3>}
          <ol className="intro-plan">
            {card.outline.map((m, i) => (
              <li key={m.title}>
                <details>
                  <summary>
                    <span className="intro-plan-num">{i + 1}</span>
                    <span className="intro-plan-text">
                      <b>{m.title}</b>
                      <span>{m.goal}</span>
                    </span>
                    <span className="intro-plan-count">{m.steps.length} steps</span>
                  </summary>
                  <ol className="intro-steps">
                    {m.steps.map((st, j) => (
                      <li key={j}>{st}</li>
                    ))}
                  </ol>
                </details>
              </li>
            ))}
          </ol>
          {card.chapters && (
            <>
              <h3 className="intro-chapter">After chapter 1</h3>
              <ol className="intro-plan">
                {card.chapters.slice(1).map((ch, i) => (
                  <li key={ch.title}>
                    <div className="intro-plan-row">
                      <span className="intro-plan-num">{i + 2}</span>
                      <span className="intro-plan-text">
                        <b>{ch.title}</b>
                        <span>{ch.goal}</span>
                      </span>
                      <span className="intro-plan-count">{ch.written ? `about ${ch.hours} h` : "coming"}</span>
                    </div>
                  </li>
                ))}
              </ol>
            </>
          )}
        </StepFrame>
      );

    const start = async () => {
      if (starting) return;
      setStarting(true);
      saveMode(mode);
      try {
        const id = await window.api.plan.pickCourse(card.id, mode);
        if (id) go({ page: "project", id, tab: "now" });
      } finally {
        setStarting(false);
      }
    };
    return (
      <StepFrame
        {...frame}
        title="Who writes the code?"
        note={<>For “{card.title}”. You can change this later on the project page.</>}
        action={
          <Button variant="primary" size="pill" busy={starting} onClick={() => void start()}>
            Start Guiding <ArrowRight size={15} strokeWidth={2.25} aria-hidden />
          </Button>
        }
      >
        <ModeChoice value={mode} onChange={setMode} />
      </StepFrame>
    );
  }

  return (
    <StepFrame
      at={0}
      // The first of a few pages either way: a short bar, so it only grows on the next page (a course's overview, at
      // 2 of 5, or "Your idea", which goes on at 2 of 7). No count: how many depends on the pick.
      of={6}
      count={false}
      wide
      title="What do you want to build?"
      note="Pick one to start, or make a project about something you like."
    >
      <p className="pick-tested">
        <Check size={14} strokeWidth={2.75} aria-hidden /> Every course is tested with real data
      </p>
      <div className="pick-shelf">
        <CourseShelf
          go={go}
          courses={plan.courses.filter((c) => !HIDDEN.has(c.id)).sort((a, b) => rank(a.id) - rank(b.id))}
          projects={home.projects}
          aiReady={home.aiReady}
          title=""
          featured="spam-filter"
          badges={false}
          onStart={async (id) => {
            setCourse(id);
            setAt(0);
          }}
        />
      </div>
      <p className="pick-foot">
        New to code? Try the{" "}
        <button
          className="sheet-link"
          onClick={async () => go({ page: "project", id: await window.api.projects.startStarter(), tab: "now" })}
        >
          one-hour starter
        </button>{" "}
        first: every line is given.
      </p>
    </StepFrame>
  );
}
