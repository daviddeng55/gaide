// Small made-up plans for tests.
import type { NewMilestone, NewPlan, NewStep } from "./db.ts";

export function step(title: string, extra: Partial<NewStep> = {}): NewStep {
  return {
    title,
    instructions: `Do: ${title}`,
    whyItMatters: "Because.",
    doneWhen: `${title} is done`,
    estimatedMinutes: 10,
    searchTerms: [],
    check: { kind: "file", path: `{project}/${title.replace(/\W+/g, "-")}` },
    bubble: title,
    ...extra,
  };
}

export function milestone(title: string, steps: string[], kind: "setup" | "build" = "build"): NewMilestone {
  return { title, goal: `By the end you'll have ${title}`, kind, steps: steps.map((s) => step(s)) };
}

export function samplePlan(): NewPlan {
  return {
    idea: {
      title: "Climbing log",
      pitch: "Track every route you send.",
      whyItFits: "You climb twice a week.",
      skillsTaught: ["Next.js", "forms"],
      estimatedHours: 8,
      finishedLooksLike: "A page listing your climbs with grades.",
      stack: "web",
    },
    profile: { interests: ["climbing"], dailyApps: ["Strava"], skills: [], hoursPerWeek: 4 },
    milestones: [milestone("Setup", ["Install Node", "Install Git"], "setup"), milestone("First page", ["Create app", "Edit page", "Run dev server"]), milestone("Deploy", ["Push", "Vercel"])],
  };
}
