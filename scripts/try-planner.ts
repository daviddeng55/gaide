// Generates ideas and a plan with a real model, to see what the prompts produce.
// Run: node scripts/try-planner.ts --ollama [model]     (Gemini: from the app, once the key is in Settings)
import { AiClient } from "../src/core/ai/client.ts";
import { DEFAULT_OLLAMA_MODEL, OllamaProvider } from "../src/core/ai/provider.ts";
import { generateIdeas, generatePlan } from "../src/core/planner.ts";

if (process.argv[2] !== "--ollama") {
  console.log("Usage: node scripts/try-planner.ts --ollama [model]");
  process.exit(1);
}
const model = process.argv[3] ?? DEFAULT_OLLAMA_MODEL;
const provider = new OllamaProvider();
const ai = new AiClient({
  provider: () => provider,
  model: () => model,
  onTiming: (label, t) => console.log(`  [${label}] ${(t.totalMs / 1000).toFixed(1)} s, ${t.chars} chars`),
});
const profile = { interests: ["rock climbing", "film photography"], dailyApps: ["Strava", "Spotify"], hoursPerWeek: 5 };

console.log(`Ideas from ${model}…`);
const ideas = await generateIdeas(ai, profile);
for (const i of ideas) {
  console.log(`\n• ${i.title} (${i.estimatedHours} h): ${i.pitch}\n  why: ${i.whyItFits}\n  learns: ${i.skillsTaught.join(", ")}`);
  console.log(`  mock: ${i.mock?.blocks.map((b) => `${b.kind}(${b.label})`).join(" / ")}`);
}

console.log(`\nPlan for "${ideas[0].title}"…`);
const ms = await generatePlan(ai, ideas[0], profile);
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
