// First-words speed of the AI (PRD §4: under 1.5 s). Run: node scripts/bench-ai.ts --ollama [model] [runs]
// For Gemini, use the "Test speed" button in the app's Settings: the key stays inside the app.
import { AiClient } from "../src/core/ai/client.ts";
import { DEFAULT_OLLAMA_MODEL, OllamaProvider } from "../src/core/ai/provider.ts";
import { speedTest } from "../src/core/ai/speed.ts";

const args = process.argv.slice(2);
if (args[0] !== "--ollama") {
  console.log("Usage: node scripts/bench-ai.ts --ollama [model] [runs]\nFor Gemini, use Settings → Test speed in the app.");
  process.exit(1);
}
const model = args[1] ?? DEFAULT_OLLAMA_MODEL;
const runs = Number(args[2] ?? 5);
const provider = new OllamaProvider();
// Load the model first so the numbers are about answering, not about loading from disk.
await provider.load(model);
const ai = new AiClient({ provider: () => provider, model: () => model });
const r = await speedTest(ai, runs);
console.log(`Ollama ${model}, prompt ${r.promptChars} chars (~${Math.round(r.promptChars / 4)} tokens), ${runs} runs`);
for (const t of r.runs) console.log(`  first words ${t.firstPieceMs} ms, whole answer ${t.totalMs} ms, ${t.chars} chars`);
console.log(`median first words ${r.medianFirstMs} ms, worst ${r.worstFirstMs} ms, under 1.5 s: ${r.under1500}/${runs}`);
