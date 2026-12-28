// The accuracy test (docs/log/PLAN.md "You lead, Claude types", step 0). 30 ML programs written by the real Claude Code
// (scripts/accuracy/make.ts), 13 copies with a planted bug (scripts/accuracy/plant.ts), labelled by hand in
// accuracy/labels.json. Every plain-code rule that reads Claude's code runs on them. A wrong card fails the test;
// a miss is fine, and is only counted.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { addedCode, partsIn } from "./observe/liveParts.ts";
import { reviewFile } from "./codeReview.ts";

const DIR = join(import.meta.dirname, "accuracy");
const SCRIPTS = join(DIR, "scripts");

/**
 * `parts` maps a live-part id to pieces of text: the label covers every line that has one. A line with no label is
 * no part, so any card on it is wrong. A bug copy names its program in `like` and takes its labels; those may miss
 * a line the bug changed, its own may not. `bugs` are for the review rules (codeReview.ts): a copy also has its
 * program's bugs whose line is still there.
 */
type Entry = { like?: string; parts?: Record<string, string[]>; bugs?: { bug: string; at: string; note: string }[] };
const labels: Record<string, Entry> = JSON.parse(readFileSync(join(DIR, "labels.json"), "utf8"));

type Bug = { bug: string; at: string };
type Program = { name: string; lines: string[]; parts: Map<string, string[]>; own: string[]; bugs: Bug[] };
const programs: Program[] = readdirSync(SCRIPTS)
  .filter((f) => f.endsWith(".py"))
  .sort()
  .map((f) => {
    const name = f.replace(/\.py$/, "");
    const e = labels[name] ?? {};
    const parts = new Map<string, string[]>();
    for (const src of [labels[e.like ?? ""]?.parts ?? {}, e.parts ?? {}])
      for (const [id, at] of Object.entries(src)) parts.set(id, [...(parts.get(id) ?? []), ...at]);
    const own = [...Object.values(e.parts ?? {}).flat(), ...(e.bugs ?? []).map((b) => b.at)];
    const lines = readFileSync(join(SCRIPTS, f), "utf8").replace(/\n$/, "").split("\n");
    const kept = (labels[e.like ?? ""]?.bugs ?? []).filter((b) => lines.some((l) => l.includes(b.at)));
    return { name, lines, parts, own, bugs: [...kept, ...(e.bugs ?? [])] };
  });

/** Lines of a new file as Claude's diff, the way the guide sees it. `from` is the first line's number. */
function diffOf(lines: string[], from = 1): string {
  return ["diff --git a/main.py b/main.py", "new file mode 100644", "--- /dev/null", "+++ b/main.py", `@@ -0,0 +${from},${lines.length} @@`, ...lines.map((l) => "+" + l)].join("\n");
}

/** Is `id` the right part for line `n` (from 1)? */
function isPart(p: Program, id: string, n: number): boolean {
  return (p.parts.get(id) ?? []).some((at) => p.lines[n - 1]!.includes(at));
}

test("accuracy: every program has labels, and each of its own labels is on a real line", () => {
  assert.deepEqual(programs.map((p) => p.name).sort(), Object.keys(labels).sort());
  for (const p of programs) {
    if (labels[p.name]!.like) assert.ok(labels[labels[p.name]!.like!], `${p.name}: no program ${labels[p.name]!.like}`);
    for (const at of p.own) assert.ok(p.lines.some((l) => l.includes(at)), `${p.name}: no line has "${at}"`);
    if (!labels[p.name]!.like) for (const [id, ats] of p.parts) assert.ok(ats.some((at) => p.lines.some((l) => l.includes(at))), `${p.name}: no line is "${id}"`);
  }
});

test("accuracy: live cards (liveParts.ts) are never wrong", () => {
  const wrong: string[] = [];
  const right = new Map<string, number>();
  const missed = new Map<string, number>();
  const add = (m: Map<string, number>, id: string) => m.set(id, (m.get(id) ?? 0) + 1);
  for (const p of programs) {
    // The whole file in one edit: what the guide shows (each part once).
    const cards = partsIn(diffOf(p.lines));
    for (const c of cards) (isPart(p, c.part.id, c.line!) ? add(right, c.part.id) : wrong.push(`${p.name}:${c.line} "${c.part.what}": ${p.lines[c.line! - 1]!.trim()}`));
    for (const id of p.parts.keys()) if (!cards.some((c) => c.part.id === id)) add(missed, id);
    // Each code line in its own edit: a card the guide could show if Claude wrote that line alone. Only lines the
    // whole file reads as code: alone, a line inside a docstring can't be told from code.
    for (const { n } of addedCode(diffOf(p.lines))) {
      const l = p.lines[n! - 1]!;
      for (const c of partsIn(diffOf([l], n)))
        if (!isPart(p, c.part.id, n!)) wrong.push(`${p.name}:${n} "${c.part.what}" (line alone): ${l.trim()}`);
    }
  }
  const ids = [...new Set([...right.keys(), ...missed.keys()])].sort();
  console.log(`live cards in ${programs.length} programs, right / missed: ${ids.map((id) => `${id} ${right.get(id) ?? 0}/${missed.get(id) ?? 0}`).join(", ")}`);
  assert.deepEqual([...new Set(wrong)], []);
});

test("accuracy: the words boxed in blue are on the card's own line, whole, and name the part", () => {
  const seen: string[] = [];
  for (const p of programs) {
    for (const c of partsIn(diffOf(p.lines))) {
      const w = c.words;
      assert.ok(w, `${p.name}:${c.line} "${c.part.what}": no words to box`);
      const line = p.lines[c.line! - 1]!;
      assert.equal(line.slice(w.from, w.to), w.text, `${p.name}:${c.line}: the columns don't fit the line`);
      // Whole: not cut in the middle of a name, no space or bracket at either end.
      assert.ok(!/[\w.]/.test(line[w.from - 1] ?? "") && !/\w/.test(line[w.to] ?? ""), `${p.name}:${c.line}: "${w.text}" is cut out of "${line.trim()}"`);
      assert.ok(/^[\w.]/.test(w.text) && !/[\s(]$/.test(w.text), `${p.name}:${c.line}: "${w.text}"`);
      seen.push(`${c.part.id}: ${w.text}`);
    }
  }
  console.log(`boxed words: ${[...new Set(seen)].sort().join(" | ")}`);
});

test("accuracy: a value on a live card (liveValues.ts) is written that way in Claude's code", () => {
  let n = 0;
  for (const p of programs) {
    for (const c of partsIn(diffOf(p.lines))) {
      if (!c.value) continue;
      n++;
      const v = c.value.value.replace(/^\((\d+), (\d+)\)$/, "$1, $2");
      assert.ok(p.lines.some((l) => l.replace(/\s+/g, " ").includes(v)), `${p.name}: "${c.value.text}"`);
    }
  }
  console.log(`values on live cards in ${programs.length} programs: ${n}`);
});

test("accuracy: review findings (codeReview.ts) are never wrong", () => {
  const wrong: string[] = [];
  const right = new Map<string, number>();
  const missed: string[] = [];
  for (const p of programs) {
    const found = reviewFile("main.py", p.lines.join("\n"));
    for (const f of found) {
      const ok = p.bugs.some((b) => b.bug === f.kind && p.lines[f.n - 1]!.includes(b.at));
      if (ok) right.set(f.kind, (right.get(f.kind) ?? 0) + 1);
      else wrong.push(`${p.name}:${f.n} ${f.kind}: ${f.code}`);
    }
    for (const b of p.bugs) if (!found.some((f) => f.kind === b.bug)) missed.push(`${p.name} ${b.bug}`);
  }
  console.log(`review in ${programs.length} programs, right: ${[...right].map(([k, n]) => `${k} ${n}`).join(", ")}; missed: ${missed.join(", ") || "none"}`);
  assert.deepEqual(wrong, []);
});
