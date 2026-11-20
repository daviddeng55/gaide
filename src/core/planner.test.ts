import assert from "node:assert/strict";
import { test } from "node:test";
import { AiClient } from "./ai/client.ts";
import { toGeminiSchema } from "./ai/gemini-schema.ts";
import { MockProvider } from "./ai/provider.ts";
import { GuideDb } from "./db.ts";
import { autoFix, checkProblem, generateIdeas, generatePlan, PlanOutputSchema, replan } from "./planner.ts";
import { IDEAS_SYSTEM, ideasPrompt } from "./prompts/ideas.ts";
import { planSystem, replanPrompt } from "./prompts/plan.ts";
import { hoursBudget, parseTarget } from "./prompts/shared.ts";
import { setupMilestone } from "./setup/milestone0.ts";
import { targetFor } from "./targets.ts";
import { currentStep, ProfileSchema, type ProjectIdea } from "../shared/plan.ts";

const profile = { interests: ["climbing", "photography"], dailyApps: ["Strava"], skills: [], hoursPerWeek: 5 };

const idea = (title: string, stack: ProjectIdea["stack"] = "web"): ProjectIdea => ({
  title,
  pitch: "Track every route you send.",
  whyItFits: "You climb and use Strava.",
  skillsTaught: ["React state", "localStorage"],
  estimatedHours: 10,
  finishedLooksLike: "A page with your climbs and a chart.",
  // The old planner (not a tutor plan): only non-ML kinds use it now. Ideas are ML only.
  stack,
  mock: { blocks: [{ kind: "header", label: "Climbing log" }, { kind: "chart", label: "Sends per week" }] },
});

const step = (title: string, extra: object = {}) => ({
  title,
  instructions: `In Terminal, where Claude Code is open, paste the prompt for ${title} and press Return.`,
  expect: "Claude Code says in two sentences what it changed.",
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
  const { p, ai } = client([JSON.stringify({ ideas: [idea("A", "data"), idea("B", "data"), idea("C", "data")] })]);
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
  const { p, ai } = client([JSON.stringify({ ideas: [idea("A", "data"), idea("B", "data")] }), JSON.stringify({ ideas: [idea("A", "data"), idea("B", "data"), idea("C", "data")] })]);
  assert.equal((await generateIdeas(ai, profile)).length, 3);
  assert.match(p.calls[1].messages[1].content, /rejected because ideas/);
});

test("plan: milestones become database-ready steps with checks and targets", async () => {
  const { ai } = client([JSON.stringify({ milestones: [milestone("Create the app"), milestone("Add the log"), milestone("Deploy")] })]);
  const { milestones: ms, dropped } = await generatePlan(ai, idea("Climbing log"), profile);
  assert.deepEqual(dropped, []);
  assert.equal(ms.length, 3);
  assert.ok(ms.every((m) => m.kind === "build"));
  assert.deepEqual(ms[0].steps[0].target, { name: "terminal.input" });
  assert.equal(ms[0].steps[2].target, undefined); // "none"
  assert.deepEqual(ms[0].steps[0].check, { kind: "file", path: "{project}/package.json", contains: "next" });
});

test("plan: a check that isn't allowed is sent back for repair, not a reason to lose the whole plan", async () => {
  const bad = milestone("Create the app");
  bad.steps[0] = step("Danger", { check: { kind: "command", argv: ["rm", "-rf", "~"] } });
  const { p, ai } = client([
    JSON.stringify({ milestones: [bad, milestone("B"), milestone("C")] }),
    JSON.stringify({ fixes: [{ id: 0, check: { kind: "file", path: "{project}/package.json" } }] }),
  ]);
  const r = await generatePlan(ai, idea("X"), profile);
  assert.deepEqual(r.dropped, []);
  assert.deepEqual(r.milestones[0].steps[0].check, { kind: "file", path: "{project}/package.json" });
  assert.match(p.calls[1].messages[1].content, /id 0: "Danger"[\s\S]*program not allowed/);
  assert.equal(p.calls.length, 2); // one plan + one small repair, no full rewrite
});

test("plan: a step still unfixable after repair is left out and named; an empty milestone goes too", async () => {
  const lonely = { ...milestone("Only bad"), steps: [step("Echo", { check: { kind: "command", argv: ["echo", "DONE"] } })] };
  const { ai } = client([JSON.stringify({ milestones: [lonely, milestone("B"), milestone("C")] }), JSON.stringify({ fixes: [] })]);
  const r = await generatePlan(ai, idea("X"), profile);
  assert.deepEqual(r.dropped, ["Echo"]);
  assert.deepEqual(r.milestones.map((m) => m.title), ["B", "C"]);
});

test("plan: obvious slips are fixed in code; {liveUrl} (the deployed site) is allowed; 2-step milestones are fine", async () => {
  assert.deepEqual(autoFix({ kind: "http", url: "localhost:3000" }), { kind: "http", url: "http://localhost:3000" });
  assert.deepEqual(autoFix({ kind: "http", url: "docs.github.com/en" }), { kind: "http", url: "https://docs.github.com/en" });
  assert.equal(checkProblem({ kind: "http", url: "{liveUrl}", contains: "Send Log" }), null);
  assert.match(checkProblem({ kind: "http", url: "{vercel_url}" })!, /http/);
  assert.deepEqual(autoFix({ kind: "http", url: "{vercel_url}", contains: "x" }), { kind: "http", url: "{liveUrl}", contains: "x" });
  assert.deepEqual(autoFix({ kind: "http", url: "{deployUrl}/about" }), { kind: "http", url: "{liveUrl}/about" });
  assert.deepEqual(autoFix({ kind: "http", url: "{mystery}" }), { kind: "http", url: "{mystery}" }); // left for repair
  // The deployed site's address as it should be written stays as it is (it was given a second https:// before).
  assert.deepEqual(autoFix({ kind: "http", url: "{liveUrl}" }), { kind: "http", url: "{liveUrl}" });
  assert.deepEqual(autoFix({ kind: "http", url: "{liveUrl}/about" }), { kind: "http", url: "{liveUrl}/about" });
  assert.deepEqual(autoFix({ kind: "http", url: "https://{liveUrl}" }), { kind: "http", url: "{liveUrl}" });
  assert.deepEqual(autoFix({ kind: "http", url: "https://{vercel_url}" }), { kind: "http", url: "{liveUrl}" });
  // A made-up address for the deployed site (seen from a local model): the learner's real one is asked for instead.
  assert.deepEqual(autoFix({ kind: "http", url: "https://peakpoint-planner.vercel.app", contains: "Route" }), { kind: "http", url: "{liveUrl}", contains: "Route" });
  assert.deepEqual(autoFix({ kind: "http", url: "my-app.streamlit.app/about" }), { kind: "http", url: "{liveUrl}/about" });
  assert.deepEqual(autoFix({ kind: "http", url: "https://vercel.com" }), { kind: "http", url: "https://vercel.com" });
  const two = { ...milestone("Two"), steps: milestone("Two").steps.slice(0, 2) };
  const { ai } = client([JSON.stringify({ milestones: [two, milestone("B"), milestone("C")] })]);
  assert.equal((await generatePlan(ai, idea("X"), profile)).milestones[0].steps.length, 2);
});

test("plan: an unknown arrow target means no arrow; app:<name> points at any app's window", async () => {
  const m = milestone("A");
  m.steps[0] = step("x", { target: "vscode.secretButton" });
  m.steps[1] = step("y", { target: "app:Docker" });
  const { ai } = client([JSON.stringify({ milestones: [m, milestone("B"), milestone("C")] })]);
  const ms = (await generatePlan(ai, idea("X"), profile)).milestones;
  assert.equal(ms[0].steps[0].target, undefined);
  assert.deepEqual(ms[0].steps[1].target, { app: "Docker" });
  assert.deepEqual(parseTarget("python.window"), { name: "python.window" });
  assert.equal(parseTarget("app:rm -rf /; x"), undefined);
});

test("picking an idea: setup stays, the plan follows it, and the runner continues into it", async () => {
  const db = new GuideDb(":memory:");
  const id = db.createPlan({
    idea: { title: "My first project", pitch: "x", whyItFits: "", skillsTaught: [], estimatedHours: 1, finishedLooksLike: "", stack: "web" },
    profile: { interests: ["x"], dailyApps: [], skills: [], hoursPerWeek: 3 },
    milestones: [setupMilestone()],
  });
  const setupId = db.getPlan(id)!.milestones[0].id;
  for (const s of db.getPlan(id)!.milestones[0].steps) db.setStepStatus(s.id, "done");
  const { ai } = client([JSON.stringify({ milestones: [milestone("Create the app"), milestone("Add the log"), milestone("Deploy")] })]);
  db.setIdea(id, idea("Climbing log"), profile);
  db.replaceMilestonesAfter(id, setupId, (await generatePlan(ai, idea("Climbing log"), profile)).milestones);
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
  assert.equal((await replan(ai, db.getPlan(id)!, 0, "x")).milestones[0].title, "Bouldering page");
});

test("prompts: the time budget scales with hours per week, and the plan prompt lists the arrow targets", () => {
  assert.deepEqual(hoursBudget({ ...profile, hoursPerWeek: 5 }), { min: 6, max: 15 });
  assert.deepEqual(hoursBudget({ ...profile, hoursPerWeek: 1 }), { min: 6, max: 6 });
  assert.equal(hoursBudget({ ...profile, hoursPerWeek: 40 }).max, 30);
  assert.match(planSystem("web"), /"vscode\.sourceControl"/);
  assert.match(ideasPrompt(profile), /between 6 and 15 hours/);
});

test("prompts: the skills they want to learn reach the ideas prompt; old saved profiles read as no skills", () => {
  assert.match(ideasPrompt({ ...profile, skills: ["React", "Charts and data"] }), /Skills they want to learn: React, Charts and data/);
  assert.match(ideasPrompt(profile), /Skills they want to learn: \(not given\)/);
  const { skills: _, ...old } = profile;
  assert.deepEqual(ProfileSchema.parse(old).skills, []);
});

test("the plan schema sent to Gemini has no oneOf or const (Gemini doesn't take them)", () => {
  const s = JSON.stringify(toGeminiSchema(PlanOutputSchema));
  assert.ok(!s.includes("oneOf") && !s.includes('"const"'));
  assert.match(s, /"enum":\["git"\]/);
});

test("plan: the GitHub username or home folder written another way is fixed; any other {placeholder} is a problem to repair", () => {
  assert.deepEqual(autoFix({ kind: "http", url: "https://github.com/{your-username}/crag-quiz", contains: "Crag" }), {
    kind: "http",
    url: "https://github.com/{githubUser}/crag-quiz",
    contains: "Crag",
  });
  for (const slip of ["{username}", "{github_user}", "{GitHubUsername}", "{your_github_username}", "{user}", "{login}"]) {
    assert.equal((autoFix({ kind: "http", url: `https://github.com/${slip}` }) as { url: string }).url, "https://github.com/{githubUser}", slip);
  }
  assert.deepEqual(autoFix({ kind: "file", path: "/Users/{username}/Projects/x/a.py" }), { kind: "file", path: "{home}/Projects/x/a.py" });
  assert.deepEqual(autoFix({ kind: "command", argv: ["gh", "repo", "view", "{your-username}/x"] }), { kind: "command", argv: ["gh", "repo", "view", "{githubUser}/x"] });
  // What's filled in is fine; anything else can't pass, so it goes back to the AI.
  assert.equal(checkProblem({ kind: "file", path: "{project}/main.py" }), null);
  assert.equal(checkProblem({ kind: "command", argv: ["python3", "-m", "py_compile", "{project}/main.py"] }), null);
  assert.match(checkProblem({ kind: "http", url: "https://github.com/{repo_name}" })!, /unknown \{repo_name\}/);
  assert.match(checkProblem({ kind: "file", path: "{project_dir}/main.py" })!, /unknown \{project_dir\}/);
  assert.match(checkProblem({ kind: "command", argv: ["git", "log", "{branch}"] })!, /unknown \{branch\}/);
});

test("\"Ask Claude Code to …\" steps point at the terminal, even when a plan aimed them at VS Code's sidebar", () => {
  const step = (bubble: string, name: string, instructions = "Do it.") => ({ bubble, instructions, target: { name } });
  assert.deepEqual(targetFor(step("Ask Claude Code to add the form", "vscode.sourceControl")), { name: "terminal.input" });
  assert.deepEqual(targetFor(step("Ask Claude to build the card table UI", "vscode.explorer")), { name: "terminal.input" });
  assert.deepEqual(targetFor(step("Add the questions", "vscode.explorer", "Ask Claude Code: 'Add a list of questions.'")), { name: "terminal.input" });
  // Committing in Source Control, opening a file, or Claude Code in VS Code's own terminal: as written.
  assert.deepEqual(targetFor(step("Commit your UI changes", "vscode.sourceControl")), { name: "vscode.sourceControl" });
  assert.deepEqual(targetFor(step("Open page.tsx to see what Claude changed", "vscode.explorer")), { name: "vscode.explorer" });
  assert.deepEqual(targetFor(step("Ask Claude Code to add tests", "vscode.panel.terminal")), { name: "vscode.panel.terminal" });
  assert.deepEqual(targetFor({ bubble: "Ask Claude Code to add tests", instructions: "x", target: { app: "Ghostty" } }), { app: "Ghostty" });
  assert.equal(targetFor({ bubble: "Ask Claude", instructions: "x" }), undefined);
  // The plan writer is told so.
  assert.match(planSystem("web"), /"terminal\.input": [^\n]*Ask Claude Code/);
});

test("plan: words that don't tell a beginner enough go back for repair, with the check problems, in one request", async () => {
  const vague = step("Add the form", { instructions: "Add a form for new climbs.", expect: "" });
  const badCheck = step("Deploy", { check: { kind: "command", argv: ["vercel", "deploy"] } });
  const { p, ai } = client([
    JSON.stringify({ milestones: [{ ...milestone("A"), steps: [vague, badCheck, step("ok")] }, milestone("B"), milestone("C")] }),
    JSON.stringify({
      fixes: [
        { id: 0, instructions: "In Terminal, where Claude Code is open, paste the prompt and press Return.", expect: "Claude Code says it changed page.tsx.", check: { kind: "app", names: ["Nope"] } },
        { id: 1, check: { kind: "http", url: "{liveUrl}" }, instructions: "Changed although its words were fine." },
      ],
    }),
  ]);
  const { milestones: ms, dropped } = await generatePlan(ai, idea("Climbing log"), profile);
  assert.deepEqual(dropped, []);
  assert.equal(p.calls.length, 2);
  const asked = p.calls[1].messages[1].content;
  assert.match(asked, /id 0: "Add the form"[\s\S]*problem with the words: the instructions don't name the app/);
  assert.match(asked, /id 1: "Deploy"[\s\S]*problem with the check: vercel may only look/);
  assert.doesNotMatch(asked, /id 2/);
  const [form, deploy] = ms[0].steps;
  assert.equal(form.instructions, "In Terminal, where Claude Code is open, paste the prompt and press Return.");
  assert.equal(form.expect, "Claude Code says it changed page.tsx.");
  assert.deepEqual(form.check, vague.check, "only what had a problem is taken from a fix");
  assert.deepEqual(deploy.check, { kind: "http", url: "{liveUrl}" });
  assert.equal(deploy.instructions, badCheck.instructions);
});

test("plan: words the AI doesn't repair are filled in by plain code, and a typed command is aimed at VS Code's terminal", async () => {
  const vague = step("Add the form", { instructions: "Paste the prompt and press Return.", expect: "", doneWhen: "The page shows a form with three boxes." });
  const run = step("Run it", { instructions: "In Terminal, type `npm run dev` and press Return.", bubble: "Start your site" });
  const { ai } = client([JSON.stringify({ milestones: [{ ...milestone("A"), steps: [vague, run] }, milestone("B"), milestone("C")] }), "not json", "still not json"]);
  const { milestones: ms } = await generatePlan(ai, idea("Climbing log"), profile);
  const [form, dev] = ms[0].steps;
  assert.equal(form.instructions, "In Terminal: paste the prompt and press Return.");
  assert.equal(form.expect, "The page shows a form with three boxes.");
  assert.deepEqual(dev.target, { name: "vscode.panel.terminal" });
  assert.deepEqual(ms[1].steps[0].target, { name: "terminal.input" }, "a request to Claude Code stays in Terminal");
});

test("prompts: the plan writer is told how to word a step, where things happen and what makes a gap", () => {
  const sys = planSystem("web");
  for (const rule of [/"expect": what shows on the screen right after/, /names the app and the exact place/, /Never in the Terminal app/, /Never a step that only looks/, /already true before the step proves nothing/, /Publish Branch/]) assert.match(sys, rule);
  assert.ok(toGeminiSchema(PlanOutputSchema), "the schema with expect converts for Gemini");
  assert.match(JSON.stringify(toGeminiSchema(PlanOutputSchema)), /"expect"/);
});
