// Decide (docs/log/PLAN.md "You lead, Claude types", step 5): the learner makes the request to Claude Code, with less help each
// time. Level 1, "choices": Gaide's request, with each setting picked from 3 (each with why). Level 2, "gaps": Gaide's
// request with the parts a later step needs taken out. Level 3, "write": they write it all. A plain-code checklist,
// read from Gaide's own request, says what it must have; Copy stays locked until it passes. No AI.
import type { Step } from "../shared/plan.ts";
import { METRICS_FILE } from "./metrics.ts";

export type DecideLevel = "choices" | "gaps" | "write";

/** How many requests the learner made at each level before the next: 2 from choices, then 2 with gaps. */
export function decideLevel(sent: number): DecideLevel {
  return sent < 2 ? "choices" : sent < 4 ? "gaps" : "write";
}

/** What a request for this step must have, read from Gaide's request (tutorPlan.ts claudeStep writes it). */
export type Needs = { file: string; names: string[]; keep: string[]; makes: string[]; metrics: boolean; split: boolean; settings: { name: string; value: string }[] };

const ticked = (s: string) => [...s.matchAll(/`([^`]+)`/g)].map((m) => m[1]!);

export function needsOf(step: Pick<Step, "copyText" | "check">): Needs | null {
  const req = step.copyText ?? "";
  const file = req.match(/^(?:Create (\S+) in this project|Add to the end of (\S+), after what is there):/m);
  if (!file) return null;
  const line = (start: RegExp) => req.split("\n").find((l) => start.test(l)) ?? "";
  const settings = [...line(/^Settings: /).replace(/^Settings: /, "").replace(/\.$/, "").matchAll(/(\w+) = ([\d.eE+-]+)/g)].map((m) => ({ name: m[1]!, value: m[2]! }));
  return {
    file: (file[1] ?? file[2])!,
    names: ticked(line(/^Use these names/)),
    keep: ticked(line(/^Write (?:this line|these lines) exactly/)),
    makes: line(/^At the end, save /).match(/^At the end, save (.+?) in the project folder/)?.[1]?.split(" and ") ?? [],
    metrics: req.includes(METRICS_FILE),
    split: /train_test_split|random_split/.test(JSON.stringify(step.check ?? {})),
    settings,
  };
}

export type CheckItem = { label: string; ok: boolean };

const has = (text: string, word: string) => new RegExp(`(^|[^\\w.])${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w])`).test(text);

/** The checklist for a request: each thing a later step needs, and whether this text has it. */
export function checklist(n: Needs, text: string): CheckItem[] {
  const items: CheckItem[] = [{ label: `the file ${n.file}`, ok: has(text, n.file) }];
  for (const name of n.names) items.push({ label: `the name ${name}`, ok: has(text, name) });
  for (const l of n.keep) items.push({ label: `the line ${l}`, ok: text.includes(l) });
  for (const f of n.makes) items.push({ label: `save ${f}`, ok: has(text, f) });
  if (n.split) items.push({ label: "keep test data back (the split)", ok: /\b(split|test)\b|\btest_size\b|\b[Xy]_test\b/i.test(text) });
  if (n.metrics) items.push({ label: `the ${METRICS_FILE} line each epoch`, ok: has(text, METRICS_FILE) });
  return items;
}

/** No gap left, and every item on the list there. */
export function passes(n: Needs, text: string): boolean {
  return !text.includes("___") && checklist(n, text).every((c) => c.ok);
}

// ---------- level 1: choices ----------

export type Choice = { name: string; options: string[]; why: string[]; plan: number };

const num = (v: number) => String(Number(v.toPrecision(6)));

/**
 * Three values for a setting (smaller, Gaide's, bigger) and why each, from the live cards' table. Epochs and batch
 * size go by 2 (10 times the epochs could mean an hour); the learning rate by 10; a share stays under 1.
 */
export function choiceFor(s: { name: string; value: string }, words: { what: string; bigger: string; smaller: string }): Choice | null {
  const v = Number(s.value);
  if (!Number.isFinite(v) || v <= 0) return null;
  const [lo, hi] =
    s.name === "lr" ? [v / 10, v * 10] : s.name === "epochs" || s.name === "batch_size" ? [Math.max(1, Math.round(v / 2)), v * 2] : [v / 2, Math.min(0.8, v * 1.5)];
  if (lo === v || hi === v) return null;
  const size = s.name === "lr" ? "10×" : s.name === "epochs" || s.name === "batch_size" ? "2×" : "Much";
  return {
    name: s.name,
    options: [num(lo), s.value, num(hi)],
    why: [`${size} smaller: ${words.smaller}`, `Gaide’s pick. It sets ${words.what}`, `${size} bigger: ${words.bigger}`],
    plan: 1,
  };
}

/** Gaide's request with the Settings line made from the learner's picks. */
export function withSettings(request: string, picks: { name: string; value: string }[]): string {
  if (!picks.length) return request;
  return request.replace(/^Settings: .*$/m, `Settings: ${picks.map((p) => `${p.name} = ${p.value}`).join(", ")}.`);
}

// ---------- level 2: gaps ----------

/** Gaide's request with each thing on the checklist taken out (except the file in the first line: it says where). */
export function withGaps(request: string, n: Needs): string {
  const lines = request.split("\n");
  return lines
    .map((l, i) => {
      if (/^Use these names/.test(l)) return l.replace(/`[^`]+`/g, "`___`");
      if (/^At the end, save /.test(l)) return l.replace(/save .+? in the project folder/, "save ___ in the project folder");
      if (l.includes(METRICS_FILE)) return l.replace(METRICS_FILE, "___");
      if (/^Settings: /.test(l)) return l.replace(/= [\d.eE+-]+/g, "= ___");
      return i === 0 ? l : l;
    })
    .join("\n");
}
