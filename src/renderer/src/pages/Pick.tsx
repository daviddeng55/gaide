// The start page: one goal, pick what to build. Every tested course (in ORDER) and "Make your own project".
// A course goes on to one more page (who writes the code), then opens. "Make your own" goes to New Project.
import { ArrowRight } from "lucide-react";
import { useState } from "react";
import type { Mode } from "../../../shared/mode.ts";
import { useHome, usePlan, type Route } from "../hooks.ts";
import { Button } from "../ui.tsx";
import { ModeChoice, saveMode, savedMode, StepFrame } from "./Flow.tsx";
import { CourseShelf } from "./Shelf.tsx";

/** The start page's order: easy first picks, then the rest by kind (numbers, words, pictures, groups). A course not listed comes at the end. */
const ORDER = ["car-mpg", "football-match", "ramen-rating", "spam-filter", "plot-writer", "hero-villain", "everest", "olympic-sport", "watch-next", "spotify-genres", "swift-eras", "clothes-images", "earth-from-space", "pokemon-groups"];
// Tested courses kept off the start page: their topics speak to few people (David, 2026-11-26). They still work, and
// a project already started from one stays in the sidebar.
const HIDDEN = new Set(["diamonds", "rain-tomorrow", "space-rocks"]);
const rank = (id: string) => (ORDER.includes(id) ? ORDER.indexOf(id) : ORDER.length);

export default function Pick({ go }: { go: (r: Route | string) => void }) {
  const plan = usePlan();
  const home = useHome();
  const [course, setCourse] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>(savedMode);
  const [starting, setStarting] = useState(false);
  if (!plan || !home) return null;

  if (course) {
    const title = plan.courses.find((c) => c.id === course)?.title ?? "this course";
    const start = async () => {
      if (starting) return;
      setStarting(true);
      saveMode(mode);
      try {
        const id = await window.api.plan.pickCourse(course, mode);
        if (id) go({ page: "project", id, tab: "now" });
      } finally {
        setStarting(false);
      }
    };
    return (
      <StepFrame
        at={1}
        of={2}
        onBack={() => setCourse(null)}
        title="Who writes the code?"
        note={<>For “{title}”. You can change this later on the project page.</>}
        action={
          <Button variant="primary" size="pill" busy={starting} onClick={() => void start()}>
            Start Course <ArrowRight size={15} strokeWidth={2.25} aria-hidden />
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
      // The first of a few pages either way: a short bar, so it only grows on the next page (a course's "Who writes
      // the code?", or "Your idea", which goes on at 2 of 7). No count: how many depends on the pick.
      of={6}
      count={false}
      wide
      title="What do you want to build?"
      note="Pick one to start. Each course was tested with real data. Or make a project about something you like."
    >
      <div className="pick-shelf">
        <CourseShelf
          go={go}
          courses={plan.courses.filter((c) => !HIDDEN.has(c.id)).sort((a, b) => rank(a.id) - rank(b.id))}
          projects={home.projects}
          aiReady={home.aiReady}
          title=""
          onStart={async (id) => setCourse(id)}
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
