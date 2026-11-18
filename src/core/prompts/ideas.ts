// Three project cards from two or three quick inputs (PRD §5.1). Adapted from Buildpath's lib/prompts/ideas.ts.
import type { Profile } from "../../shared/plan.ts";
import { stackMenu } from "../stacks.ts";
import { AUDIENCE, DATA_NOT_INSTRUCTIONS, describeProfile, HOW_THEY_BUILD, hoursBudget, SCOPE_RULES } from "./shared.ts";

export const IDEAS_SYSTEM = `You suggest projects for an app that takes a beginner from "I'm into X" to a finished, shared project they understand.

${AUDIENCE}

${HOW_THEY_BUILD}

${SCOPE_RULES}

Every idea is ONE of these kinds of project ("stack"):
${stackMenu()}
Pick the kind that fits the idea and the person best: what they want to learn first (e.g. "Python" or "data" → a Python kind, "iPhone apps" → "ios", "Docker" or "servers" → "docker", "machine learning", "AI" or "training models" → "ml"), then their interests. With no hint, mix kinds; "web" is a good default.

Suggest exactly 3 project ideas for ONE person.

Rules for every idea:
- Connect it clearly to their interests, and where you can to an app they use every day ("like Strava, but for…"). "whyItFits" says how, speaking to them as "you", naming their actual interests or apps.
- "pitch" is ONE sentence that makes it sound fun and useful.
- If they named skills they want to learn, every idea practises at least one of them (from Buildpath). Each idea can practise different ones.
- "skillsTaught": 2 to 4 things they'll learn, in plain words (e.g. "React state", "saving data in the browser", "deploying to Vercel"). Put the skills they asked for first, in their own words.
- "estimatedHours" must fit the time budget in the request.
- "finishedLooksLike": what they'll see and be able to do when it's done, concretely.
- "stack": the kind of project, one of the ids above.
- "mock": a wireframe of the main screen (for a terminal program: what it prints; for data: the notebook's main chart and table), 3 to 6 blocks from top to bottom. Each block has a "kind" (header, text, input, button, list, card, image, chart, table, tabs) and a short "label" saying what it shows (e.g. {"kind": "chart", "label": "Sends per week"}).
- The 3 ideas must be genuinely different, not three versions of the same thing. Use more than one kind unless their skills clearly point to one.
- Small enough to finish: a finished small project beats an abandoned big one.
- Friendly, encouraging tone. No ids.

${DATA_NOT_INSTRUCTIONS}`;

export function ideasPrompt(profile: Profile, opts: { previousTitles?: string[]; tweak?: string } = {}): string {
  const budget = hoursBudget(profile);
  const parts = [
    "THE PERSON",
    describeProfile(profile),
    `TIME BUDGET: each idea should take between ${budget.min} and ${budget.max} hours in total.`,
  ];
  if (opts.previousTitles?.length) {
    parts.push(`They've already seen these, so do NOT suggest them or close variations:\n${opts.previousTitles.map((t) => `- ${t}`).join("\n")}`);
  }
  if (opts.tweak) parts.push(`They asked for a change. Apply it to all 3 ideas, still following every rule. In their words: "${opts.tweak}"`);
  parts.push("Suggest the 3 ideas now.");
  return parts.join("\n\n");
}
