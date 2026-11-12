import assert from "node:assert/strict";
import { test } from "node:test";
import { AiClient } from "./ai/client.ts";
import { toGeminiSchema } from "./ai/gemini-schema.ts";
import { MockProvider } from "./ai/provider.ts";
import { GuideDb } from "./db.ts";
import { generateIdeas, generatePlan, PlanOutputSchema, replan } from "./planner.ts";
import { IDEAS_SYSTEM, ideasPrompt } from "./prompts/ideas.ts";
import { planSystem, replanPrompt } from "./prompts/plan.ts";
import { hoursBudget } from "./prompts/shared.ts";
import { setupMilestone } from "./setup/milestone0.ts";
import { currentStep, type ProjectIdea } from "../shared/plan.ts";

const profile = { interests: ["climbing", "photography"], dailyApps: ["Strava"], hoursPerWeek: 5 };

const idea = (title: string): ProjectIdea => ({
  title,
  pitch: "Track every route you send.",
  whyItFits: "You climb and use Strava.",
  skillsTaught: ["React state", "localStorage"],
  estimatedHours: 10,
  finishedLooksLike: "A page with your climbs and a chart.",
  mock: { blocks: [{ kind: "header", label: "Climbing log" }, { kind: "chart", label: "Sends per week" }] },
});

const step = (title: string, extra: object = {}) => ({
  title,
  instructions: `Do ${title}`,
  whyItMatters: "Because.",
  doneWhen: "You can see it.",
  estimatedMinutes: 20,
  searchTerms: ["next.js"],
  check: { kind: "file", path: "{project}/package.json", contains: "next" },
  target: "terminal.input",
  bubble: `Do ${title}`,
  ...extra,
});
const milestone = (title: string) => ({ title, goal: "By the end of this milestone you'll have it.", steps: [step(`${title} 1`), step(`${title} 2`), step(`${title} 3`, { target: "none" })] });

const client = (answers: string[]) => {
  const p = new MockProvider(() => answers.shift() ?? "{}");
  return { p, ai: new AiClient({ provider: () => p, model: () => "m" }) };
};

test("ideas: three cards with a wireframe; previous titles and tweaks go into the prompt", async () => {
  const { p, ai } = client([JSON.stringify({ ideas: [idea("A"), idea("B"), idea("C")] })]);
  const ideas = await generateIdeas(ai, profile, { previousTitles: ["Old idea"], tweak: "more about photos" });
  assert.deepEqual(ideas.map((i) => i.title), ["A", "B", "C"]);
  assert.equal(ideas[0].mock?.blocks[1].kind, "chart");
  const prompt = p.calls[0].messages[1].content;
  assert.match(prompt, /Old idea/);
  assert.match(prompt, /more about photos/);
  assert.match(prompt, /Strava/);
  assert.equal(p.calls[0].messages[0].content, IDEAS_SYSTEM);
});

test("ideas: two cards (or a missing mock) is rejected and retried with the reason", async () => {
  const { p, ai } = client([JSON.stringify({ ideas: [idea("A"), idea("B")] }), JSON.stringify({ ideas: [idea("A"), idea("B"), idea("C")] })]);
  assert.equal((await generateIdeas(ai, profile)).length, 3);
  assert.match(p.calls[1].messages[1].content, /rejected because ideas/);
});

test("plan: milestones become database-ready steps with checks and targets", async () => {
  const { ai } = client([JSON.stringify({ milestones: [milestone("Create the app"), milestone("Add the log"), milestone("Deploy")] })]);
  const ms = await generatePlan(ai, idea("Climbing log"), profile);
  assert.equal(ms.length, 3);
  assert.ok(ms.every((m) => m.kind === "build"));
  assert.deepEqual(ms[0].steps[0].target, { name: "terminal.input" });
  assert.equal(ms[0].steps[2].target, undefined); // "none"
  assert.deepEqual(ms[0].steps[0].check, { kind: "file", path: "{project}/package.json", contains: "next" });
});

test("plan: a check that runs a program outside the allow-list is refused (and the AI is asked again)", async () => {
  const bad = milestone("Create the app");
  bad.steps[0] = step("Danger", { check: { kind: "command", argv: ["rm", "-rf", "~"] } });
  const { p, ai } = client([
    JSON.stringify({ milestones: [bad, milestone("B"), milestone("C")] }),
    JSON.stringify({ milestones: [bad, milestone("B"), milestone("C")] }),
  ]);
  await assert.rejects(generatePlan(ai, idea("X"), profile), (e: Error) => /couldn't use/.test(e.message));
  assert.match(p.calls[1].messages[1].content, /program not allowed/);
});

test("plan: an unknown arrow target is refused", async () => {
  const m = milestone("A");
  m.steps[0] = step("x", { target: "vscode.secretButton" });
  const r = PlanOutputSchema.safeParse({ milestones: [m, milestone("B"), milestone("C")] });
  assert.ok(!r.success);
});

test("picking an idea: setup stays, the plan follows it, and the runner continues into it", async () => {
  const db = new GuideDb(":memory:");
  const id = db.createPlan({
    idea: { title: "My first project", pitch: "x", whyItFits: "", skillsTaught: [], estimatedHours: 1, finishedLooksLike: "" },
    profile: { interests: ["x"], dailyApps: [], hoursPerWeek: 3 },
    milestones: [setupMilestone()],
  });
  const setupId = db.getPlan(id)!.milestones[0].id;
  for (const s of db.getPlan(id)!.milestones[0].steps) db.setStepStatus(s.id, "done");
  const { ai } = client([JSON.stringify({ milestones: [milestone("Create the app"), milestone("Add the log"), milestone("Deploy")] })]);
  db.setIdea(id, idea("Climbing log"), profile);
  db.replaceMilestonesAfter(id, setupId, await generatePlan(ai, idea("Climbing log"), profile));
  const plan = db.getPlan(id)!;
  assert.equal(plan.idea.title, "Climbing log");
  assert.deepEqual(plan.milestones.map((m) => m.title), ["Get your Mac ready", "Create the app", "Add the log", "Deploy"]);
  assert.equal(currentStep(plan)!.step.title, "Create the app 1");
});

test("re-planning sends the outline with finished work marked, and the user's note", async () => {
  const db = new GuideDb(":memory:");
  const id = db.createPlan({ idea: idea("Climbing log"), profile, milestones: [setupMilestone()] });
  const plan = db.getPlan(id)!;
  db.setStepStatus(plan.milestones[0].steps[0].id, "done");
  const prompt = replanPrompt(db.getPlan(id)!, 0, "Make it about bouldering only");
  assert.match(prompt, /\(done\) Install Apple's command line tools/);
  assert.match(prompt, /bouldering only/);
  assert.match(prompt, /from milestone 2 on/);
  const { ai } = client([JSON.stringify({ milestones: [milestone("Bouldering page")] })]);
  assert.equal((await replan(ai, db.getPlan(id)!, 0, "x"))[0].title, "Bouldering page");
});

test("prompts: the time budget scales with hours per week, and the plan prompt lists the arrow targets", () => {
  assert.deepEqual(hoursBudget({ ...profile, hoursPerWeek: 5 }), { min: 6, max: 15 });
  assert.deepEqual(hoursBudget({ ...profile, hoursPerWeek: 1 }), { min: 6, max: 6 });
  assert.equal(hoursBudget({ ...profile, hoursPerWeek: 40 }).max, 30);
  assert.match(planSystem(), /"vscode\.sourceControl"/);
  assert.match(ideasPrompt(profile), /between 6 and 15 hours/);
});

test("the plan schema sent to Gemini has no oneOf or const (Gemini doesn't take them)", () => {
  const s = JSON.stringify(toGeminiSchema(PlanOutputSchema));
  assert.ok(!s.includes("oneOf") && !s.includes('"const"'));
  assert.match(s, /"enum":\["git"\]/);
});
