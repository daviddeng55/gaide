// Generates ideas and a plan with a real model, to see what the prompts produce.
// Run: node scripts/try-planner.ts --ollama [model]     (Gemini: from the app, once the key is in Settings)
import { AiClient } from "../src/core/ai/client.ts";
import { DEFAULT_OLLAMA_MODEL, OllamaProvider } from "../src/core/ai/provider.ts";
import { generateIdeas, generatePlan } from "../src/core/planner.ts";
import type { ProjectIdea } from "../src/shared/plan.ts";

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

const planOnly = process.argv.includes("--plan-only");
const fixed: ProjectIdea = {
  title: "PeakPoint Planner",
  pitch: "A personal dashboard that tracks your climbing sessions like Strava but lets you plan routes before you climb.",
  whyItFits: "You use Strava to track your climbs.",
  skillsTaught: ["forms", "saving data to localStorage", "lists"],
  estimatedHours: 8,
  finishedLooksLike: "A page where you add routes with a date and see your upcoming and finished climbs.",
  stack: "web",
};
console.log(planOnly ? "Plan only (fixed idea)" : `Ideas from ${model}…`);
const ideas = planOnly ? [fixed] : await generateIdeas(ai, profile);
for (const i of planOnly ? [] : ideas) {
  console.log(`\n• ${i.title} (${i.estimatedHours} h): ${i.pitch}\n  why: ${i.whyItFits}\n  learns: ${i.skillsTaught.join(", ")}`);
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
    const target = s.target && "name" in s.target ? s.target.name : "-";
    console.log(`   - ${s.title} [${s.estimatedMinutes} min] → ${target}\n     bubble: ${s.bubble}\n     check: ${JSON.stringify(s.check)}`);
  }
}
console.log(`\nTotal ${minutes} min (target ${ideas[0].estimatedHours * 60})`);
