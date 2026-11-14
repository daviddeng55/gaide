// Generates ideas and a plan with a real model, to see what the prompts produce.
// Run: node scripts/try-planner.ts --ollama [model] [--plan-only] [--stack <kind>]   (Gemini: from the app, once the key is in Settings)
// --stack plans a fixed idea of that kind (src/shared/stacks.ts), to see each kind's prompts at work.
import { AiClient } from "../src/core/ai/client.ts";
import { DEFAULT_OLLAMA_MODEL, OllamaProvider } from "../src/core/ai/provider.ts";
import { generateIdeas, generatePlan } from "../src/core/planner.ts";
import { commandToCopy } from "../src/shared/bubble.ts";
import type { ProjectIdea } from "../src/shared/plan.ts";
import { isStackId, type StackId } from "../src/shared/stacks.ts";

if (process.argv[2] !== "--ollama") {
  console.log("Usage: node scripts/try-planner.ts --ollama [model]");
  process.exit(1);
}
const model = process.argv[3] && !process.argv[3].startsWith("--") ? process.argv[3] : DEFAULT_OLLAMA_MODEL;
const provider = new OllamaProvider();
// Keep every raw reply (scratch folder given with --dump <dir>) to see why one was rejected.
const dumpAt = process.argv.indexOf("--dump");
if (dumpAt > 0) {
  const dir = process.argv[dumpAt + 1];
  const { writeFileSync } = await import("node:fs");
  let n = 0;
  const chat = provider.chat.bind(provider);
  provider.chat = async (req) => {
    const text = await chat(req);
    writeFileSync(`${dir}/reply-${++n}.json`, text);
    return text;
  };
}
const ai = new AiClient({
  provider: () => provider,
  model: () => model,
  onTiming: (label, t) => console.log(`  [${label}] ${(t.totalMs / 1000).toFixed(1)} s, ${t.chars} chars`),
});
const profile = { interests: ["rock climbing", "film photography"], dailyApps: ["Strava", "Spotify"], skills: [], hoursPerWeek: 5 };

const stackAt = process.argv.indexOf("--stack");
const stackArg = stackAt > 0 ? process.argv[stackAt + 1] : undefined;
if (stackArg !== undefined && !isStackId(stackArg)) {
  console.log(`Unknown kind: ${stackArg}`);
  process.exit(1);
}
const planOnly = process.argv.includes("--plan-only") || stackArg !== undefined;
/** One small idea per kind (the web one is below). */
const BY_STACK: Partial<Record<StackId, Omit<ProjectIdea, "stack" | "whyItFits" | "estimatedHours">>> = {
  python: { title: "Crag Quiz", pitch: "A terminal quiz on climbing grades and gear.", skillsTaught: ["Python basics", "lists and loops"], finishedLooksLike: "A terminal quiz that asks 10 questions and prints your score." },
  data: { title: "Send Stats", pitch: "Charts of your climbing log: grades over time and sends per month.", skillsTaught: ["pandas", "matplotlib charts"], finishedLooksLike: "A notebook with a grades-over-time line chart and a sends-per-month bar chart." },
  streamlit: { title: "Grade Explorer", pitch: "A web app with sliders to explore your climbs by grade and month.", skillsTaught: ["Streamlit", "pandas"], finishedLooksLike: "A live app with a grade slider and a chart that updates." },
  game: { title: "Boulder Dodge", pitch: "Dodge falling rocks as a tiny climber.", skillsTaught: ["pygame", "game loop"], finishedLooksLike: "A window where you move left and right to dodge rocks, with a score." },
  docker: { title: "Route API", pitch: "A small API that stores and lists climbing routes.", skillsTaught: ["FastAPI", "Docker"], finishedLooksLike: "An API in a container with /routes to add and list routes, and docs at /docs." },
  ios: { title: "Session Timer", pitch: "An iPhone app that times your climbing rests.", skillsTaught: ["SwiftUI", "state"], finishedLooksLike: "An app in the Simulator with a start button, a countdown and a list of past rests." },
  extension: { title: "Photo Focus", pitch: "A Chrome extension that dims everything on a page except photos.", skillsTaught: ["JavaScript", "Chrome extensions"], finishedLooksLike: "A popup with a switch that dims the page around its images." },
};
const fixed: ProjectIdea = {
  title: "PeakPoint Planner",
  pitch: "A personal dashboard that tracks your climbing sessions like Strava but lets you plan routes before you climb.",
  whyItFits: "You use Strava to track your climbs.",
  skillsTaught: ["forms", "saving data to localStorage", "lists"],
  estimatedHours: 8,
  finishedLooksLike: "A page where you add routes with a date and see your upcoming and finished climbs.",
  stack: "web",
};
const fixedFor = stackArg && BY_STACK[stackArg];
const pick: ProjectIdea = fixedFor ? { ...fixedFor, stack: stackArg as StackId, whyItFits: "You climb.", estimatedHours: 8 } : fixed;
console.log(planOnly ? "Plan only (fixed idea)" : `Ideas from ${model}…`);
const ideas = planOnly ? [pick] : await generateIdeas(ai, profile);
for (const i of planOnly ? [] : ideas) {
  console.log(`\n• ${i.title} (${i.estimatedHours} h): ${i.pitch}\n  why: ${i.whyItFits}\n  learns: ${i.skillsTaught.join(", ")}`);
  console.log(`  kind: ${i.stack}`);
  console.log(`  mock: ${i.mock?.blocks.map((b) => `${b.kind}(${b.label})`).join(" / ")}`);
}

console.log(`\nPlan for "${ideas[0].title}"…`);
const { milestones: ms, dropped } = await generatePlan(ai, ideas[0], profile);
if (dropped.length) console.log(`Left out (no valid check): ${dropped.join("; ")}`);
let minutes = 0;
for (const m of ms) {
  console.log(`\n## ${m.title}\n   ${m.goal}`);
  for (const s of m.steps) {
    minutes += s.estimatedMinutes;
    const target = !s.target ? "-" : "name" in s.target ? s.target.name : "app" in s.target ? `app:${s.target.app}` : "query";
    const copy = commandToCopy(s);
    console.log(`   - ${s.title} [${s.estimatedMinutes} min] → ${target}\n     bubble: ${s.bubble}\n     check: ${JSON.stringify(s.check)}${copy ? `\n     copy: ${copy}` : ""}`);
  }
}
console.log(`\nTotal ${minutes} min (target ${ideas[0].estimatedHours * 60})`);
