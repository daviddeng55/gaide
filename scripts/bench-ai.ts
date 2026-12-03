// First AI words (PRD §4: under 1.5 s to the first words of any AI answer, streamed): Gaide's own share of the wait.
// A stand-in Gemini on this Mac starts each answer FIRST_MS after the question arrives (default 700 ms, about the median
// of Gemini's first words in the app's log since 20 Nov), then sends a piece every 60 ms. Everything else is Gaide's
// real code: the AI client and the Gemini code (request, redaction, reading the stream), the teaching layer (a hint,
// from the click to the words sent to Gaide's window and to the card), and the runner showing the card again with the
// new words (its spot lookup a stand-in that takes LOOKUP_MS, like a repeat lookup in VS Code: 35–75 ms).
// Run: node scripts/bench-ai.ts [trials] [firstMs]
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { AiClient } from "../src/core/ai/client.ts";
import { GeminiProvider } from "../src/core/ai/provider.ts";
import { GuideDb } from "../src/core/db.ts";
import { samplePlan, step } from "../src/core/fixtures.ts";
import { StepRunner } from "../src/core/runner.ts";
import type { GuideListener, GuideService } from "../src/main/guide.ts";
import { TeachService } from "../src/main/teach.ts";
import type { CardTutor } from "../src/shared/ipc.ts";

const trials = Number(process.argv[2] ?? 20);
const FIRST_MS = Number(process.argv[3] ?? 700);
const LOOKUP_MS = 50;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---- the stand-in Gemini ----
const server = createServer((req, res) => {
  req.resume();
  req.on("end", () => {
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.flushHeaders();
    const words = ["Look at ", "line 3: ", "the name ", "is spelled ", "differently ", "there."];
    const send = (i: number) => {
      const last = i === words.length - 1;
      const part = { candidates: [{ content: { parts: [{ text: words[i] }] }, ...(last ? { finishReason: "STOP" } : {}) }] };
      res.write(`data: ${JSON.stringify(part)}\r\n\r\n`);
      if (last) res.end();
      else setTimeout(() => send(i + 1), 60);
    };
    setTimeout(() => send(0), FIRST_MS);
  });
});
await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1beta`;

// ---- a hint: from the click to the first words in Gaide's window and on the card ----
const THINKING = "Gaide is looking at your code and your screen";
const rows: { window: number; card: number; shown: number }[] = [];
for (let i = 0; i < trials; i++) {
  const db = new GuideDb(":memory:");
  const plan = db.getPlan(db.createPlan(samplePlan()))!;
  const hintStep = plan.milestones[1]!.steps[2]!;
  let listener: GuideListener = {};
  let t0 = 0;
  let windowAt = 0;
  let tutorAt = 0;
  let shownAt = 0;
  // The runner the guide shows the card with: the card is shown again for new words (GuideService.setTutor).
  const runnerDb = new GuideDb(":memory:");
  const runnerPlan = runnerDb.createPlan({
    idea: { title: "Bench", pitch: "p", whyItFits: "", skillsTaught: [], estimatedHours: 1, finishedLooksLike: "", stack: "web" },
    profile: { interests: ["x"], dailyApps: [], skills: [], hoursPerWeek: 1 },
    projectDir: "/tmp/never",
    milestones: [{ title: "Build", goal: "", kind: "setup", steps: [step("Fix it", { check: { kind: "file", path: "/tmp/never/x" }, target: { name: "terminal.input" } })] }],
  });
  const runner = new StepRunner({
    db: runnerDb,
    projectId: runnerPlan,
    pointer: {
      point: async () => {
        if (tutorAt && !shownAt) shownAt = performance.now();
      },
      hide: () => {},
    },
    locator: { locate: async () => (await wait(LOOKUP_MS), { tip: { x: 10, y: 10 } }) },
    checker: async () => ({ ok: false, detail: "", ms: 1 }),
    vars: () => ({ project: "/tmp/never" }),
  });
  await runner.start();
  await wait(200);
  let last = "";
  const guide = {
    projectFile: (f: string) => `/proj/${f}`,
    setListener: (l: GuideListener) => void (listener = l),
    activePlan: () => plan,
    guiding: () => true,
    view: () => ({ run: { current: { copyText: "", detail: "" } } }),
    tutorLooks: async () => ({ code: [], unsaved: [] }),
    setTutor: (_id: string | null, card: CardTutor | null) => {
      // As GuideService.setTutor: a change shows the card again (its words only).
      const key = JSON.stringify(card);
      if (key === last) return;
      last = key;
      if (!tutorAt && card?.text && card.text !== THINKING) tutorAt = performance.now();
      void runner.rewrite();
    },
    setStepPrompt: () => {},
    setRequest: () => {},
    setTrouble: () => {},
    pointsAtTerminal: () => true,
    openFile: async () => {},
    lendArrow: async () => {},
    locate: async () => ({}),
  } as unknown as GuideService;
  const teach = new TeachService({
    db,
    ai: new AiClient({ provider: () => new GeminiProvider("bench-key", baseUrl), model: () => "gemini-3.5-flash" }),
    aiReady: () => true,
    guide,
    send: (v) => {
      if (!windowAt && v.hint?.text) windowAt = performance.now();
    },
    lookMs: 0,
    metricsMs: 0,
    readMs: 0,
  });
  listener.stepShown?.(plan.id, hintStep.id);
  await wait(50);
  t0 = performance.now();
  await teach.askHint("hint");
  await wait(150);
  rows.push({ window: windowAt - t0 - FIRST_MS, card: tutorAt - t0 - FIRST_MS, shown: shownAt - t0 - FIRST_MS });
  teach.stop?.();
  runner.stop();
  db.close();
  runnerDb.close();
}
server.close();

const stats = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const q = (p: number) => s[Math.min(s.length - 1, Math.floor(p * s.length))]!;
  return `median ${q(0.5).toFixed(0)} | p90 ${q(0.9).toFixed(0)} | max ${s.at(-1)!.toFixed(0)} ms`;
};
console.log(`Gaide's share of the wait for a hint's first words (on top of Gemini's ${FIRST_MS} ms), ${trials} hints:`);
console.log("  in Gaide's window        ", stats(rows.map((r) => r.window)));
console.log("  handed to the card       ", stats(rows.map((r) => r.card)));
console.log("  on the card (re-shown)   ", stats(rows.map((r) => r.shown)));
