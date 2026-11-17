import assert from "node:assert/strict";
import { test } from "node:test";
import { completeWording, placeOf, whereTyped, wordingProblem } from "./stepRules.ts";

const good = {
  instructions: "In Terminal, where Claude Code is open, click the line you type on, paste the prompt and press Return.",
  expect: "Claude Code lists the file it changed, page.tsx, and says what it added.",
  bubble: "Ask Claude Code here to add the form",
  doneWhen: "The form is on the page.",
};

test("a step's words must name the app, the action and what shows after", () => {
  assert.equal(wordingProblem(good), null);
  assert.match(wordingProblem({ ...good, instructions: "Add the form to the page." })!, /name the app/);
  assert.match(wordingProblem({ ...good, instructions: "In VS Code, the file list has page.tsx." })!, /what to click, type, paste or press/);
  assert.match(wordingProblem({ ...good, instructions: "In Terminal, type `npm run dev`." })!, /press Return/);
  assert.match(wordingProblem({ ...good, instructions: "In Terminal, ask Claude Code for a form, press Return, then ask Claude Code for a list." })!, /two requests/);
  assert.match(wordingProblem({ ...good, expect: "" })!, /expect/);
  assert.match(wordingProblem({ ...good, expect: "It works." })!, /expect/);
  // A password typed into a window with its own button needs no Return.
  assert.equal(wordingProblem({ ...good, instructions: "In Finder, double-click the file, click Install and type your Mac password when it asks." }), null);
});

test("a step may name the app its arrow points at, whatever app that is", () => {
  const s = { ...good, instructions: "In Postman, click the blue Send button.", target: { app: "Postman" } };
  assert.equal(wordingProblem(s), null);
  assert.match(wordingProblem({ ...s, target: undefined })!, /name the app/);
});

test("what the AI left open is filled in from the step's own data", () => {
  const s = completeWording({ ...good, instructions: "Paste the prompt and press Return.", expect: "", target: { name: "terminal.input" } });
  assert.equal(s.instructions, "In Terminal: paste the prompt and press Return.");
  assert.equal(s.expect, good.doneWhen);
  assert.equal(wordingProblem(s), null);
  // Already fine: unchanged. No target to name: left as it is (nothing is made up).
  assert.deepEqual(completeWording(good), good);
  assert.equal(completeWording({ ...good, instructions: "Click Deploy." }).instructions, "Click Deploy.");
  assert.equal(completeWording({ ...good, instructions: "Git needs a message: type it.", target: { name: "vscode.sourceControl" } }).instructions, "In VS Code: Git needs a message: type it.");
  assert.equal(placeOf({ name: "vscode.panel.terminal" }), "VS Code's terminal (the panel at the bottom)");
  assert.equal(placeOf({ name: "chrome.reload" }), "your browser");
});

test("a command the learner types goes to VS Code's terminal: the Terminal app is busy with the coding AI", () => {
  const run = { title: "Run it", instructions: "In Terminal, type `.venv/bin/python main.py` and press Return.", bubble: "Run your program", target: { name: "terminal.input" } };
  assert.deepEqual(whereTyped(run), { name: "vscode.panel.terminal" });
  // A request to the coding AI stays where the coding AI is, also when it names a command.
  const ask = { ...run, title: "Ask for tests", instructions: "In Terminal, ask Claude Code to run `npm test` and press Return.", bubble: "Ask Claude Code to run the tests" };
  assert.deepEqual(whereTyped(ask), { name: "terminal.input" });
  assert.deepEqual(whereTyped({ ...run, target: { name: "chrome.address" } }), { name: "chrome.address" });
  assert.equal(whereTyped({ ...run, target: undefined }), undefined);
});
