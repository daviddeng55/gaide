// Tested courses: AI-written courses that were then fixed by hand and played step by step with real Python and real
// data (npm run check:courses). The core path: a learner can pick one and know every step works. AI-made courses are
// for everything else. Each is kept in the AI's own shape (tutorPlan.ts TutorMilestone), so it becomes steps the same
// way, By Hand or With Claude Code.
import { ProjectIdeaSchema, type ProjectIdea } from "../../shared/plan.ts";
import { type TutorMilestone, TutorStepSchema } from "../tutorPlan.ts";
import { z } from "zod";
import { moduleOf } from "../setup/starter.ts";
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

/**
 * A chapter of a big course: a few parts that end with a result the learner keeps. A chapter with no parts yet is
 * planned, not written: it shows as "coming" (its title, goal and hours only).
 */
export type Chapter = { title: string; goal: string; hours: number; milestones: TutorMilestone[]; packages?: string[] };

/** `milestones`: every written part, all chapters in order. `chapters`: only for a course in chapters, else empty. */
export type Course = { id: string; idea: ProjectIdea; milestones: TutorMilestone[]; chapters: Chapter[] };

const MilestoneSchema = z.object({ title: z.string(), goal: z.string(), steps: z.array(TutorStepSchema) });
// `packages`: what the chapter's code needs beyond the setup's ML tools ("transformers==5.24.1"): installed by a step
// at the chapter's start (setup/starter.ts packagesStep).
const ChapterSchema = z.object({ title: z.string(), goal: z.string(), hours: z.number().positive(), milestones: z.array(MilestoneSchema), packages: z.array(z.string().regex(/^[a-z][a-z0-9-]*==[\d.]+$/)).optional() });

// A course has its parts, or its chapters (each with its parts), not both.
const CourseSchema = z.union([
  z.object({ idea: ProjectIdeaSchema, milestones: z.array(MilestoneSchema) }).strict(),
  z.object({ idea: ProjectIdeaSchema, chapters: z.array(ChapterSchema).min(2) }).strict(),
]);

function course(id: string, data: unknown): Course {
  const c = CourseSchema.parse(data);
  if ("milestones" in c) return { id, idea: c.idea, milestones: c.milestones, chapters: [] };
  // Written chapters come first: a planned one can't come before a written one.
  const firstPlanned = c.chapters.findIndex((ch) => !ch.milestones.length);
  if (firstPlanned === 0 || (firstPlanned > 0 && c.chapters.slice(firstPlanned).some((ch) => ch.milestones.length))) throw new Error(`${id}: chapter 1 must be written, and no written chapter may come after a planned one`);
  return { id, idea: c.idea, milestones: c.chapters.flatMap((ch) => ch.milestones), chapters: c.chapters };
}

/** The modules a course's chapters install for themselves, which its code may import: all, or those of its first `upTo` chapters (the ones a project has added). */
export const importsOf = (c: Course, upTo = c.chapters.length): string[] => c.chapters.slice(0, upTo).flatMap((ch) => (ch.packages ?? []).map(moduleOf));

/** A course's chapters as the learner meets them: one chapter (the whole course) when it has none. */
export const chaptersOf = (c: Course): Chapter[] => (c.chapters.length ? c.chapters : [{ title: c.idea.title, goal: "", hours: 0, milestones: c.milestones }]);

export const COURSES: Course[] = [course("spotify-genres", spotifyGenres), course("car-mpg", carMpg), course("clothes-images", clothesImages), course("spam-filter", spamFilter), course("everest", everest), course("pokemon-groups", pokemonGroups), course("rain-tomorrow", rainTomorrow), course("diamonds", diamonds), course("watch-next", watchNext), course("plot-writer", plotWriter), course("olympic-sport", olympicSport), course("space-rocks", spaceRocks), course("swift-eras", swiftEras), course("earth-from-space", earthFromSpace), course("football-match", footballMatch), course("ramen-rating", ramenRating), course("hero-villain", heroVillain)];

export const courseById = (id: string) => COURSES.find((c) => c.id === id) ?? null;

/** The "what you'll see" of every tested course's run step: each is checked against a real run (npm run check:courses). */
const CHECKED_EXPECTS = new Set(COURSES.flatMap((c) => c.milestones.flatMap((m) => m.steps)).flatMap((s) => (s.type === "run" && s.expect ? [s.expect.trim()] : [])));

/** `expect` is a tested course's run text, checked against a real run: safe to show as what the learner's run showed. */
export const checkedExpect = (expect: string): boolean => CHECKED_EXPECTS.has(expect.trim());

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
