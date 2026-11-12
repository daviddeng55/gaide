// Speed test for PRD §4: under 1.5 s to the first words of any AI answer. Sends prompts the size the PRD budgets
// for (~3.5k input tokens: the plan, the current step and a git diff) and asks for a short streamed explanation.
import { setupMilestone } from "../setup/milestone0.ts";
import type { AiClient, AiTiming } from "./client.ts";

/** A made-up diff of the size Claude Code produces for one small step. */
const SAMPLE_DIFF = `diff --git a/app/page.tsx b/app/page.tsx
index 3b18e51..a9c4f2d 100644
--- a/app/page.tsx
+++ b/app/page.tsx
@@ -1,12 +1,38 @@
-export default function Home() {
-  return <main>Hello</main>;
+import { useState } from "react";
+
+type Climb = { route: string; grade: string; date: string };
+
+export default function Home() {
+  const [climbs, setClimbs] = useState<Climb[]>([]);
+  const [route, setRoute] = useState("");
+  const [grade, setGrade] = useState("V0");
+
+  function addClimb() {
+    if (!route.trim()) return;
+    setClimbs([...climbs, { route, grade, date: new Date().toISOString().slice(0, 10) }]);
+    setRoute("");
+  }
+
+  return (
+    <main className="p-8">
+      <h1 className="text-2xl font-bold">Climbing log</h1>
+      <input value={route} onChange={(e) => setRoute(e.target.value)} placeholder="Route name" />
+      <select value={grade} onChange={(e) => setGrade(e.target.value)}>
+        {["V0", "V1", "V2", "V3", "V4"].map((g) => <option key={g}>{g}</option>)}
+      </select>
+      <button onClick={addClimb}>Add</button>
+      <ul>{climbs.map((c, i) => <li key={i}>{c.date} {c.route} ({c.grade})</li>)}</ul>
+    </main>
+  );
 }`;

const SYSTEM = `You are an on-screen guide for a beginner building their first web project with Claude Code.
After Claude Code changes files, you explain in plain words what changed, where, and why, in at most two short sentences.
Never write code. Never invent changes that aren't in the diff.`;

/** Roughly 3.5k tokens of context (≈ 4 characters per token). */
export function speedPrompt(question: string): string {
  const plan = JSON.stringify(setupMilestone(), null, 1);
  let context = `THE PLAN\n${plan}\n\nCURRENT STEP\nAdd a form to log a climb (route, grade, date) and show the list below it.\n\nWHAT CLAUDE CODE JUST CHANGED\n${SAMPLE_DIFF}`;
  while (context.length < 13_000) context += `\n\n(earlier diff, for context)\n${SAMPLE_DIFF}`;
  return `${context.slice(0, 14_000)}\n\nQUESTION\n${question}`;
}

const QUESTIONS = [
  "What did Claude Code just change, in plain words?",
  "Why does the page need useState here?",
  "What happens when I click Add?",
  "Where would the climbs go if I refresh the page?",
  "What is the select element doing?",
];

export type SpeedReport = {
  runs: AiTiming[];
  medianFirstMs: number | null;
  worstFirstMs: number | null;
  under1500: number;
  promptChars: number;
};

export async function speedTest(ai: AiClient, runs = 5): Promise<SpeedReport> {
  const out: AiTiming[] = [];
  for (let i = 0; i < runs; i++) {
    const r = await ai.stream({
      label: "speed-test",
      system: SYSTEM,
      messages: [{ role: "user", content: speedPrompt(QUESTIONS[i % QUESTIONS.length]) }],
      maxTokens: 120,
    });
    out.push(r.timing);
  }
  const firsts = out.map((t) => t.firstPieceMs).filter((x): x is number => x !== null).sort((a, b) => a - b);
  return {
    runs: out,
    medianFirstMs: firsts.length ? firsts[Math.floor(firsts.length / 2)] : null,
    worstFirstMs: firsts.at(-1) ?? null,
    under1500: firsts.filter((x) => x < 1500).length,
    promptChars: speedPrompt(QUESTIONS[0]).length,
  };
}
