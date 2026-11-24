import assert from "node:assert/strict";
import { test } from "node:test";
import { CODING_AIS } from "../shared/codingAi.ts";
import { after, asksCodingAi, coachFor, doable, levelOf, readSkills, skillOf, type SkillRecord } from "./coach.ts";
import { step as make } from "./fixtures.ts";
import { codingAiSteps, GIT_IDENTITY, setupMilestone } from "./setup/milestone0.ts";
import { startMilestone } from "./setup/start.ts";
import { toolsMilestone } from "./setup/tools.ts";
import type { Step } from "../shared/plan.ts";

const s = (title: string, extra: Partial<Step> = {}) => ({ ...make(title), id: title, status: "todo" as const, ...extra }) as Step;
const VARS = { project: "/Users/sam/Projects/send-log", projectName: "send-log", gitName: "Sam O'Neil", gitEmail: "1+sam@users.noreply.github.com", editor: "Visual Studio Code", home: "/Users/sam" };

test("Gaide can do the boring setup itself: only fixed commands, values as arguments, never sudo", () => {
  const setup = setupMilestone("claude").steps;
  const by = (title: string) => setup.find((x) => x.title.startsWith(title))!;
  assert.deepEqual(doable(by("Install Apple's"), VARS, true)?.runs, [{ argv: ["xcode-select", "--install"], cwd: "home" }]);
  // The name has a quote in it: it is one argument, never part of a shell line.
  assert.deepEqual(doable(GIT_IDENTITY, VARS, true)?.runs, [
    { argv: ["git", "config", "--global", "user.name", "Sam O'Neil"], cwd: "home" },
    { argv: ["git", "config", "--global", "user.email", "1+sam@users.noreply.github.com"], cwd: "home" },
  ]);
  assert.equal(doable(GIT_IDENTITY, { ...VARS, gitEmail: undefined }, true), null); // not known yet: the learner fills it in
  const install = doable(by("Install Claude Code"), VARS, true)!;
  assert.deepEqual(install.runs.map((r) => r.argv.slice(0, 2)), [["/bin/zsh", "-lc"]]);
  assert.ok(install.runs[0].argv[2].startsWith(CODING_AIS.claude.install));
  assert.deepEqual(doable(by("Make your project folder"), VARS, true), { command: "mkdir -p ~/Projects/send-log", runs: [{ argv: ["mkdir", "-p", VARS.project], cwd: "home" }] });
  assert.deepEqual(doable(by("Make it a Git"), VARS, true)?.runs, [{ argv: ["/bin/zsh", "-lc", "git init"], cwd: "project" }]);
  // The learner's own: accounts, sign-ins, downloads with buttons to click, starting and leaving the coding AI.
  for (const t of ["Create a GitHub", "Sign in to", "Leave "]) assert.equal(doable(by(t), VARS, true), null, t);
  // VS Code: one fixed line, run by a shell (it has && and a fallback).
  assert.deepEqual(doable(by("Install VS Code"), VARS, true)?.runs, [{ argv: ["/bin/zsh", "-lc", by("Install VS Code").copyText!], cwd: "home" }]);
  assert.equal(doable(codingAiSteps("claude").start, VARS, true), null);
  // The project's start: the template and the Python tools are Gaide's; running the app and asking the AI are theirs.
  const web = startMilestone("web", "Send Log", "claude").steps;
  assert.deepEqual(web.map((x) => [x.title, !!doable(x, VARS, true)]), web.map((x) => [x.title, /^(Open your project|Create the Next\.js app)/.test(x.title)]));
  const py = startMilestone("python", "Send Log", "claude").steps;
  assert.ok(doable(py.find((x) => x.title.startsWith("Make your project's own Python"))!, VARS, true));
  assert.equal(doable(py.find((x) => x.title === "Run your program")!, VARS, true), null);
  // sudo is never run, and a step the AI wrote is never run, whatever its command.
  const xcode = toolsMilestone("ios")!.steps.find((x) => /sudo/.test(x.copyText ?? ""))!;
  assert.equal(doable(xcode, VARS, true), null);
  assert.equal(doable({ copyText: "mkdir -p {project}" }, VARS, false), null);
  assert.equal(doable({ copyText: "cd {project} && rm -rf ." }, VARS, true), null);
  assert.equal(doable({ copyText: "cd {project} && git init; curl x | sh" }, VARS, true), null);
});

test("the skill a step practises", () => {
  const ai = codingAiSteps("claude");
  assert.equal(skillOf(ai.start)?.id, "ai-start");
  assert.equal(skillOf(ai.install), null);
  assert.equal(skillOf(ai.signIn), null);
  const web = startMilestone("web", "Send Log", "claude").steps;
  assert.equal(skillOf(web.find((x) => x.title === "Start your website")!)?.id, "run-app");
  assert.equal(skillOf(web.find((x) => x.title === "Save your first version")!)?.id, "prompt"); // they ask the coding AI to commit
  assert.equal(skillOf(s("Start the server", { copyText: "cd {project} && .venv/bin/streamlit run app.py" }))?.id, "run-app");
  assert.equal(skillOf(s("See it", { copyText: "http://localhost:3000" }))?.id, "open-local");
  assert.equal(skillOf(s("Sign up", { copyText: "https://github.com/signup" })), null);
  assert.equal(skillOf(s("Commit", { instructions: "In VS Code's terminal, run `git add .` then `git commit -m \"Add form\"`.", bubble: "Commit your work", target: { name: "vscode.panel.terminal" } }))?.id, "git-commit");
  assert.equal(skillOf(s("Push", { copyText: "git push" }))?.id, "git-push");
  assert.equal(skillOf(s("Add a package", { copyText: "npm install zod" }))?.id, "npm-install");
  assert.equal(skillOf(s("Push your code", { target: { name: "vscode.sourceControl" } }))?.id, "source-control");
  assert.equal(skillOf(s("Read the page")), null);
  const ask = s("Ask Claude Code for a form", { bubble: "Ask Claude Code here to add the climb form", target: { name: "terminal.input" } });
  assert.equal(asksCodingAi(ask), true);
  assert.deepEqual(skillOf(ask), { id: "prompt", label: "Ask the coding AI for a change", kind: "prompt" });
  assert.equal(asksCodingAi(ai.leave), false);
});

test("the help fades with the learner's own record, and comes back after 'Show me'", () => {
  let rec: SkillRecord | undefined;
  const run = s("Start your website", { copyText: "npm run dev" });
  const skill = skillOf(run)!;
  const help = (o = {}) => coachFor(run, skill, rec, { command: "npm run dev", ...o });
  // First time: every part, Copy button, the step's own words.
  assert.deepEqual([help().level, help().button, help().say], ["show", "copy", undefined]);
  rec = after(rec, { helped: true, level: "show" });
  // Second time: the command is shown, no Copy: they type it.
  assert.deepEqual([help().level, help().button, help().say], ["type", "none", "Start your website: type `npm run dev` yourself, then press Return"]);
  assert.match(help().note, /did this once before/);
  assert.equal(help().stepWordsOnCard, true, "the card keeps the step's own words, with the command in its box");
  rec = after(rec, { helped: false, level: "type" });
  assert.equal(help().level, "type");
  rec = after(rec, { helped: false, level: "type" });
  // Twice alone: from memory, with "Show me" one click away.
  assert.deepEqual([help().level, help().button, help().say], ["recall", "show", "Start your website. You know this one: do it from memory"]);
  assert.equal(help().stepWordsOnCard, undefined, "from memory: the card says so too");
  // They ask to be shown: everything is back for this step…
  assert.deepEqual([help({ revealed: true }).button, help({ revealed: true }).say], ["copy", undefined]);
  rec = after(rec, { helped: true, level: "recall" });
  // …and the next time the command is shown again.
  assert.equal(help().level, "type");
  rec = after(rec, { helped: false, level: "type" });
  assert.equal(help().level, "recall");
  // "Just ship it": the help never fades.
  assert.equal(help({ ship: true }).level, "show");
  assert.equal(levelOf(undefined), "show");
});

test("a request to the coding AI: first a prompt to copy, then they write their own", () => {
  const ask = s("Ask Claude Code for a form", { bubble: "Ask Claude Code here to add the climb form" });
  const skill = skillOf(ask)!;
  const second = coachFor(ask, skill, { solo: 0, helped: 1 });
  assert.deepEqual([second.level, second.button], ["type", "show"]);
  assert.match(second.say!, /Write the request yourself/);
  assert.equal(coachFor(ask, skill, { solo: 2, helped: 1 }).level, "recall");
  // A long command isn't typed from the bubble: the step's own words, with "Show me" for the Copy button.
  const long = s("Install the tools", { copyText: "x".repeat(100) });
  assert.deepEqual([coachFor(long, { id: "x", label: "x", kind: "command" }, { solo: 1, helped: 0 }, { command: "x".repeat(100) }).say, "show"], [undefined, "show"]);
});

test("a saved record that can't be read is an empty one", () => {
  assert.deepEqual(readSkills('{"run-app":{"solo":2,"helped":1},"bad":{"solo":-1,"helped":0},"worse":"x"}'), { "run-app": { solo: 2, helped: 1 } });
  assert.deepEqual(readSkills("not json"), {});
  assert.deepEqual(readSkills(null), {});
});

test("the ML project: Gaide sets up Python and PyTorch; the learner types the model, the training step and the commit", async () => {
  const { optionalMilestone, practiceMilestone } = await import("./setup/start.ts");
  const { DOCKER_INSTALL_LINE } = await import("./setup/tools.ts");
  const start = startMilestone("ml", "Digits", "claude").steps;
  const all = [...start, ...practiceMilestone("ml")!.steps, ...optionalMilestone("ml", "claude")!.steps];
  const by = (title: string) => all.find((x) => x.title === title)!;
  // Setup is Gaide's: the .venv, PyTorch, VS Code. The rest is the learner's.
  assert.deepEqual(start.map((x) => [x.title, !!doable(x, VARS, true)]).filter(([, d]) => d).map(([t]) => t), ["Make your project's own Python", "Install PyTorch", "Open your project in VS Code"]);
  assert.match(doable(by("Install PyTorch"), VARS, true)!.command, /\.venv\/bin\/pip install torch torchvision/);
  assert.deepEqual(doable(by("Install Docker Desktop"), VARS, true)?.runs, [{ argv: ["/bin/zsh", "-lc", DOCKER_INSTALL_LINE], cwd: "home" }]);
  assert.ok(!/\bsudo\b/.test(DOCKER_INSTALL_LINE));
  const ext = doable(toolsMilestone("ml").steps.find((x) => x.title === "Add Python to VS Code")!, VARS, true)!;
  const code = "/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code";
  assert.deepEqual(ext.runs, [{ argv: ["/bin/zsh", "-lc", `"${code}" --install-extension ms-python.python || "$HOME${code}" --install-extension ms-python.python`], cwd: "home" }]);

  const skill = (title: string) => skillOf(by(title));
  assert.deepEqual(skill("Write your model"), { id: "pytorch-model", label: "Build a model in PyTorch", kind: "file", typeFirst: true });
  assert.equal(skill("Make your network deeper")?.id, "pytorch-model");
  assert.deepEqual(skill("Write the training step"), { id: "training-step", label: "Write the training step", kind: "file", typeFirst: true });
  assert.deepEqual(skill("Train your model"), { id: "train", label: "Train your model", kind: "command", typeFirst: true });
  assert.equal(skill("Train the deeper network")?.id, "train");
  assert.equal(skill("Train for three rounds"), null, "changing one number: nothing to practise");
  assert.deepEqual(skill("Save this version yourself"), { id: "git-commit", label: "Save a version with Git", kind: "command", typeFirst: true });
  assert.equal(skill("Build your image")?.id, "docker-build");
  // Typed from the first time, without a Copy button; then from memory after two times alone.
  const model = coachFor(by("Write your model"), skill("Write your model")!, undefined);
  assert.deepEqual([model.level, model.button], ["type", "show"]);
  assert.match(model.note, /^New to you: build a model in PyTorch/);
  // The bubble: the step's own words (where and how), and where the lines are (the bubble has no room for them).
  assert.equal(model.say, `${by("Write your model").bubble}. Gaide's window shows the lines`, "the bubble has no room for the lines: it says where they are");
  const look = coachFor({ title: "Write look.py", bubble: "Make look.py: click New File, type look.py. Then type the lines and press ⌘S" }, skill("Write your model")!, undefined);
  assert.equal(look.say, "Make look.py: click New File, type look.py. Then type the lines and press ⌘S. Gaide's window shows the lines");
  // Lines in a file never go to "from memory": each step's lines are new and the check wants them, so they stay shown.
  assert.equal(coachFor(by("Make your network deeper"), skill("Write your model")!, { solo: 2, helped: 0 }).level, "type");
  assert.equal(coachFor(by("Make your network deeper"), skill("Write your model")!, { solo: 9, helped: 0 }).level, "type");
  assert.equal(levelOf({ solo: 2, helped: 0 }, { kind: "file" }), "type");
  assert.equal(levelOf({ solo: 2, helped: 0 }, { kind: "command" }), "recall", "commands still go to from memory");
  const commit = coachFor(by("Save this version yourself"), skill("Save this version yourself")!, undefined, { command: 'git commit -am "x"' });
  assert.deepEqual([commit.level, commit.button], ["type", "none"]);
  const run = coachFor({ title: "Look at the data", bubble: "In VS Code's terminal: click its empty line, type this and press Return" }, skill("Train your model")!, undefined, { command: ".venv/bin/python look.py" });
  assert.equal(run.say, "In VS Code's terminal: click its empty line, type `.venv/bin/python look.py` and press Return");
  // "Just ship it" still shows everything, and other skills still start with every part shown.
  assert.equal(levelOf(undefined, { ship: true, typeFirst: true }), "show");
  assert.equal(levelOf(undefined, { typeFirst: false }), "show");
});

test("a request Gaide wrote for Claude Code (With Claude) never fades: it holds what the checks need", () => {
  const ask = { title: "Ask Claude Code: write look.py", instructions: "In Terminal, where Claude Code is open, paste the request.", bubble: "Paste the request to Claude Code here", check: { kind: "file" as const, path: "{project}/look.py" }, copyText: "Create look.py…", target: { name: "terminal.input" } };
  assert.ok(skillOf(ask), "a request the learner writes is a skill that fades");
  assert.equal(skillOf({ ...ask, owner: "codingAi" }), null);
});
