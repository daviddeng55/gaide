// Every step where the learner types code, answered right in the other ways beginners write Python: each must pass.
// (A right answer that a check turns down is a dead end: the learner can't see what's wrong, because nothing is.)
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { runCheck } from "../checks/run.ts";
import { BUGGY_LOOP, FIXED_LOOP, starterMilestones } from "./starter.ts";

/** Ways to write the same right code. Each keeps it valid Python. */
const STYLES: [string, (s: string) => string][] = [
  ["as written", (s) => s],
  ["spaces around a keyword's =", (s) => s.replace(/(\w)=(?!=)/g, "$1 = ")],
  ["no spaces after commas", (s) => s.replace(/, /g, ",")],
  ["no spaces at all", (s) => s.replace(/ = /g, "=").replace(/, /g, ",")],
  ["single quotes", (s) => s.replace(/"/g, "'")],
  ["a comment after each line", (s) => s.split("\n").map((l) => (l.trim() && !l.trim().endsWith(":") && !l.trim().startsWith("#") ? `${l}  # mine` : l)).join("\n")],
  ["blank lines between", (s) => s.split("\n").join("\n\n")],
  ["tabs", (s) => s.replace(/^( {4})+/gm, (w) => "\t".repeat(w.length / 4))],
  ["2-space indent", (s) => s.replace(/^( {4})+/gm, (w) => "  ".repeat(w.length / 4))],
  ["Windows line ends", (s) => s.replace(/\n/g, "\r\n")],
  ["spaces at line ends", (s) => s.replace(/\n/g, "  \n")],
  ["a space before (", (s) => s.replace(/^(\s*)(print|plt\.\w+)\(/gm, "$1$2 (")],
  ["Linear with keywords", (s) => s.replace(/nn\.Linear\((\d+), (\d+)\)/g, "nn.Linear(in_features=$1, out_features=$2)")],
  ["import torch.nn as nn", (s) => s.replace("from torch import nn", "import torch.nn as nn")],
  ["Adam(params=…)", (s) => s.replace("Adam(model.parameters()", "Adam(params=model.parameters()")],
  ["range(0, n)", (s) => s.replace(/range\((\d+)\)/g, "range(0, $1)")],
];

/** Each typing step: its file, and the file's whole text once the step is done right (the steps before it, too). */
function answers(): { title: string; file: string; text: string }[] {
  const files: Record<string, string> = {};
  const out: { title: string; file: string; text: string }[] = [];
  const setLr = (t: string, lr: string) => t.replace(/lr=[\d.]+\)/, `lr=${lr})`);
  const setRounds = (t: string, n: string) => t.replace(/range\(\d+\)/, `range(${n})`);
  for (const s of starterMilestones().flatMap((m) => m.steps)) {
    const file = /`(\w+\.py)`/.exec(s.instructions)?.[1] ?? /\*\*(\w+\.py)\*\*/.exec(s.instructions)?.[1];
    const answer = s.solution ?? s.copyText ?? "";
    if (!file || /^\.venv\/bin\/python|^git /.test(s.copyText ?? "") || s.copyText?.startsWith("Gaide")) {
      if (s.title === "Back to 100 rounds") files["net.py"] = setRounds(files["net.py"], "100");
      if (s.title === "Gaide hides a bug") files["buggy.py"] = files["net.py"].replace(/^\s*#.*\n/gm, "").replace(FIXED_LOOP, BUGGY_LOOP);
      continue;
    }
    const before = files[file] ?? "";
    let text: string;
    if (s.title === "Experiment: a much bigger learning rate") text = setLr(before, "1.0");
    else if (s.title === "Experiment: fewer rounds") text = setRounds(setLr(before, "0.01"), "10");
    else if (s.title === "Find and fix the bug") text = before.replace(BUGGY_LOOP, FIXED_LOOP);
    else if (s.title === "Find its mistakes") text = `${before.replace("from torch import nn\n", "from torch import nn\nimport matplotlib.pyplot as plt\n")}\n\n${answer}`;
    else text = before ? `${before}\n\n${answer}` : answer;
    files[file] = text;
    out.push({ title: s.title, file, text });
  }
  return out;
}

test("every typing step takes the right answer in each style a beginner might write it", async () => {
  const d = mkdtempSync(join(tmpdir(), "gaide-styles-"));
  try {
    // A stand-in for the project's Python: the checks' own "Python can read it" passes (each style is valid Python).
    mkdirSync(join(d, ".venv/bin"), { recursive: true });
    symlinkSync("/usr/bin/true", join(d, ".venv/bin/python"));
    const steps = starterMilestones().flatMap((m) => m.steps);
    const all = answers();
    assert.equal(all.length, 13, "every typing step was found");
    const fails: string[] = [];
    for (const { title, file, text } of all) {
      const check = steps.find((s) => s.title === title)!.check;
      for (const [style, f] of STYLES) {
        writeFileSync(join(d, file), `${f(text)}\n`);
        const r = await runCheck(check, { vars: { project: d }, path: process.env.PATH ?? "", home: d });
        if (!r.ok) fails.push(`${title} (${style}): ${r.detail}`);
      }
    }
    assert.deepEqual(fails, []);
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});
