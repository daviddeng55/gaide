import assert from "node:assert/strict";
import { test } from "node:test";
import { cardHome, pageHome } from "./cardHome.ts";
import type { StepCard } from "./ipc.ts";

const card = (more: Partial<StepCard> = {}): StepCard => ({ title: "A step", n: 2, of: 7, say: "Click Open", ...more });

test("a command to type, or lines to paste, uses the terminal card", () => {
  assert.equal(cardHome(card({ type: "python clean.py" }), true), "terminal");
  assert.equal(cardHome(card({ type: "import pandas as pd\ndf = pd.read_csv('a.csv')", owner: "ai" }), true), "terminal");
});

test("what Gaide runs for you is not typed: the notch", () => {
  assert.equal(cardHome(card({ type: "pip install pandas", gaideRuns: true, running: { since: 0, minutes: 2 } }), false), "notch");
});

test("Gaide explaining Claude's code uses the terminal card; Claude at work and a guess use the notch", () => {
  const walk = { state: "walk", at: 1, of: 3, part: "Drop rows", file: "clean.py", text: "…" } as const;
  assert.equal(cardHome(card({ claude: walk }), false), "terminal");
  assert.equal(cardHome(card({ claude: { state: "review", title: "t", file: "f", line: 3, code: "x", why: "w", fix: "f" } }), false), "terminal");
  assert.equal(cardHome(card({ claude: { state: "live", text: "Claude is writing", file: "clean.py", follow: false } }), false), "notch");
  assert.equal(cardHome(card({ claude: { state: "guess", file: "f", line: "x", question: "q", options: ["a", "b"], picked: null } }), false), "notch");
});

test("a click with nothing to read uses the notch, or on a web page the arrow alone", () => {
  assert.equal(cardHome(card(), false), "notch");
  assert.equal(cardHome(card({ browser: true }), false), "arrow");
});

test("on a web page, a guess, a hint or a link to copy still opens the notch", () => {
  assert.equal(cardHome(card({ browser: true, guess: { about: "a", question: "q", options: ["x", "y"], picked: null } }), false), "notch");
  assert.equal(cardHome(card({ browser: true, hint: "Not that one" }), false), "notch");
  assert.equal(cardHome(card({ browser: true }), true), "notch");
  // Once the guess is answered, the page step is a click again.
  assert.equal(cardHome(card({ browser: true, guess: { about: "a", question: "q", options: ["x", "y"], picked: 1 } }), false), "arrow");
});

test("words that are not a step (no card) use the notch", () => {
  assert.equal(cardHome(null, false), "notch");
});

test("a code step's pages: what came before and the idea from the notch, the lines to type by the arrow", () => {
  assert.equal(pageHome("terminal", "before"), "notch");
  assert.equal(pageHome("terminal", "idea"), "notch");
  assert.equal(pageHome("terminal", "do-0"), "terminal");
  assert.equal(pageHome("terminal", "do-2"), "terminal");
  assert.equal(pageHome("terminal", null), "terminal");
});

test("a page never moves a notch card or the arrow alone", () => {
  assert.equal(pageHome("notch", "do-0"), "notch");
  assert.equal(pageHome("arrow", "idea"), "arrow");
});
