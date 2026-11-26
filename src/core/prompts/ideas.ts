// Three project cards from two or three quick inputs (PRD §5.1). Adapted from Buildpath's lib/prompts/ideas.ts.
import type { Profile } from "../../shared/plan.ts";
import { ML_STACKS } from "../../shared/stacks.ts";
import { datasetMenu, matchDatasets, matchPictures } from "../datasets.ts";
import { stackMenu } from "../stacks.ts";
import { AUDIENCE, DATA_NOT_INSTRUCTIONS, describeProfile, HOW_THEY_BUILD, hoursBudget, SCOPE_RULES } from "./shared.ts";

export const IDEAS_SYSTEM = `You suggest beginner machine learning projects for an app that guides a learner, step by step, to a finished ML project they understand. They have already done the starter project: pandas to look at data, a scikit-learn model, and a small PyTorch network on handwritten digits.

${AUDIENCE}

${HOW_THEY_BUILD}

${SCOPE_RULES}

Every idea is ONE of these kinds of project ("stack"):
${stackMenu(ML_STACKS)}
Only these kinds: every idea is a beginner ML project. Pick the kind that fits what they want to learn: neural networks, PyTorch, images or "training models" → "ml"; pandas, charts, exploring data or classic models → "data". With no hint, mix them. Never a website, app, game or Docker.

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
- The 3 ideas must be genuinely different, not three versions of the same thing. Each one teaches a new ML idea after the starter (for example: a new kind of data, a new model, overfitting, a confusion matrix).
- Every idea is built on REAL data, from this list (name the dataset in "finishedLooksLike"), or, for pictures, a torchvision set (handwritten digits MNIST, clothing photos FashionMNIST, small photos CIFAR10). Never an idea that needs data not here, and never made-up data. Connect it to their interests through what the data is about or what the model does with it.
${datasetMenu(false)}
- Their interests and apps come first. If a dataset is about their interest (running → the marathon results), at least 2 of the 3 ideas use it, each asking a different question. If none is, pick the data whose question is closest to what their app does (Strava predicts times; Spotify sorts songs) and say so plainly in "whyItFits". Never an idea about a topic they did not name when a dataset on their own topic is in the list.
- Big enough to teach: each idea becomes a course of 6 to 9 milestones (get and clean the data, a baseline to beat, a first model, where it goes wrong, better inputs, a neural network or a second model, tuning, then the same ideas on new data), about 4 to 8 hours over a few sessions. One clear question for the model to answer, so it stays finishable.
- Friendly, encouraging tone. No ids.

${DATA_NOT_INSTRUCTIONS}`;

export function ideasPrompt(profile: Profile, opts: { previousTitles?: string[]; tweak?: string } = {}): string {
  const budget = hoursBudget(profile);
  const parts = [
    "THE PERSON",
    describeProfile(profile),
    `TIME BUDGET: each idea should take between ${budget.min} and ${budget.max} hours in total.`,
  ];
  // Plain code first: which datasets are about their interests. The AI is told, so it can't stretch a weak match.
  const likes = [...profile.interests, ...profile.dailyApps];
  const matched = matchDatasets(likes);
  const pictures = matchPictures(likes);
  const found = [
    ...(matched.length ? [datasetMenu(false, matched)] : []),
    ...pictures.map((p) => `- Pictures: torchvision's ${p}.`),
  ];
  parts.push(
    found.length
      ? `DATA ON THEIR TOPICS (matched to their interests by the app): at least 2 of the 3 ideas use one of these, best fit first:\n${found.join("\n")}`
      : `NO DATASET IS ABOUT THEIR INTERESTS (checked by the app). Use the dataset whose question is closest to what they like, and say plainly in "whyItFits" that there is no data on ${profile.interests.join(", ")} yet, so this is the nearest.`,
  );
  if (opts.previousTitles?.length) {
    parts.push(`They've already seen these, so do NOT suggest them or close variations:\n${opts.previousTitles.map((t) => `- ${t}`).join("\n")}`);
  }
  if (opts.tweak) parts.push(`They asked for a change. Apply it to all 3 ideas, still following every rule. In their words: "${opts.tweak}"`);
  parts.push("Suggest the 3 ideas now.");
  return parts.join("\n\n");
}
