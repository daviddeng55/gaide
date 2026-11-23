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

export type Course = { id: string; idea: ProjectIdea; milestones: TutorMilestone[] };

const CourseSchema = z.object({
  idea: ProjectIdeaSchema,
  milestones: z.array(z.object({ title: z.string(), goal: z.string(), steps: z.array(TutorStepSchema) })),
});

const course = (id: string, data: unknown): Course => ({ id, ...CourseSchema.parse(data) });

export const COURSES: Course[] = [course("spotify-genres", spotifyGenres), course("car-mpg", carMpg), course("clothes-images", clothesImages)];

export const courseById = (id: string) => COURSES.find((c) => c.id === id) ?? null;
