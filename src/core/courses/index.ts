// Tested courses: AI-written courses that were then fixed by hand and played step by step with real Python and real
// data (npm run check:courses). The core path: a learner can pick one and know every step works. AI-made courses are
// for everything else. Each is kept in the AI's own shape (tutorPlan.ts TutorMilestone), so it becomes steps the same
// way, By Hand or With Claude Code.
import { ProjectIdeaSchema, type ProjectIdea } from "../../shared/plan.ts";
import { type TutorMilestone, TutorStepSchema } from "../tutorPlan.ts";
import { z } from "zod";
import carMpg from "./car-mpg.json" with { type: "json" };
import clothesImages from "./clothes-images.json" with { type: "json" };
import spotifyGenres from "./spotify-genres.json" with { type: "json" };
import spamFilter from "./spam-filter.json" with { type: "json" };
import everest from "./everest.json" with { type: "json" };
import pokemonGroups from "./pokemon-groups.json" with { type: "json" };
import rainTomorrow from "./rain-tomorrow.json" with { type: "json" };
import diamonds from "./diamonds.json" with { type: "json" };
import watchNext from "./watch-next.json" with { type: "json" };
import plotWriter from "./plot-writer.json" with { type: "json" };
import olympicSport from "./olympic-sport.json" with { type: "json" };
import spaceRocks from "./space-rocks.json" with { type: "json" };
import swiftEras from "./swift-eras.json" with { type: "json" };
import earthFromSpace from "./earth-from-space.json" with { type: "json" };
import footballMatch from "./football-match.json" with { type: "json" };
import ramenRating from "./ramen-rating.json" with { type: "json" };
import heroVillain from "./hero-villain.json" with { type: "json" };

export type Course = { id: string; idea: ProjectIdea; milestones: TutorMilestone[] };

const CourseSchema = z.object({
  idea: ProjectIdeaSchema,
  milestones: z.array(z.object({ title: z.string(), goal: z.string(), steps: z.array(TutorStepSchema) })),
});

const course = (id: string, data: unknown): Course => ({ id, ...CourseSchema.parse(data) });

export const COURSES: Course[] = [course("spotify-genres", spotifyGenres), course("car-mpg", carMpg), course("clothes-images", clothesImages), course("spam-filter", spamFilter), course("everest", everest), course("pokemon-groups", pokemonGroups), course("rain-tomorrow", rainTomorrow), course("diamonds", diamonds), course("watch-next", watchNext), course("plot-writer", plotWriter), course("olympic-sport", olympicSport), course("space-rocks", spaceRocks), course("swift-eras", swiftEras), course("earth-from-space", earthFromSpace), course("football-match", footballMatch), course("ramen-rating", ramenRating), course("hero-villain", heroVillain)];

export const courseById = (id: string) => COURSES.find((c) => c.id === id) ?? null;

/**
 * The numbers a run step's "what you'll see" promises that the run didn't print: each decimal (2.25, 0.52) and each
 * percent (82.6%) in `expect` must be in this run's output, or in an earlier run's (a text may compare with an earlier
 * score: "worse than the straight line (2.23)"). The text may round, and a percent may be printed as a share (82.6%
 * as 0.826). Used by
 * npm run check:courses, so a course can't promise numbers that a real run doesn't give.
 */
export function missingNumbers(expect: string, out: string, earlier: string[] = []): string[] {
  const seen = [out, ...earlier].join("\n");
  const printed = new Set(seen.match(/\d+(?:\.\d+)?/g) ?? []);
  // The text may round: 44.7% for a printed 44.67, 85% for 85.35.
  const places = (n: string) => n.split(".")[1]?.length ?? 0;
  const has = (n: string) => printed.has(n) || [...printed].some((p) => places(p) > places(n) && Number(p).toFixed(places(n)) === n);
  const want = [...expect.replace(/(\d),(?=\d{3}\b)/g, "$1").matchAll(/(\d+\.\d+|\d+)(%)?/g)].filter((m) => m[1]!.includes(".") || m[2]);
  return [...new Set(want.filter((m) => {
    if (has(m[1]!)) return false;
    if (!m[2]) return true;
    const share = (Number(m[1]) / 100).toFixed(m[1]!.split(".")[1]?.length ? m[1]!.split(".")[1]!.length + 2 : 2);
    return !has(share) && !has(String(Number(share)));
  }).map((m) => m[0]))];
}
