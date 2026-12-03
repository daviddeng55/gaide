import assert from "node:assert/strict";
import { test as nodeTest } from "node:test";
import type { StepCard } from "../shared/ipc.ts";
import type { Check, TargetRef } from "../shared/plan.ts";
import type { Point } from "../shared/pointing.ts";
import type { CheckResult, CheckVars } from "./checks/run.ts";
import { GuideDb } from "./db.ts";
import type { NewStep } from "./db.ts";
import { step } from "./fixtures.ts";
import { ASK_DONE, cheap, DOUBLE_CLICK_MS, GO_ON, HINT_QUIET_MS, momentary, noEvidence, StepRunner, type First, type Located, type Locator, type RunnerView, type StepHelp } from "./runner.ts";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// The runner's tests, run in parts (runner.part1.test.ts …): one after the other they took about 55 s, mostly waiting
// on timers. Each part is its own process, so the parts run side by side; within a part the tests run one after the
// other, with the timing they were written for (all in one process at once, a test's timing was off by up to 350 ms).
const tests: [name: string, fn: () => Promise<void> | void][] = [];
const test = (name: string, fn: () => Promise<void> | void) => void tests.push([name, fn]);

/** A plan whose checks are "file" checks on names we flip in `done`. */
/** `copy`: a command for some steps (their copyText). */
function setup(
  names: string[],
  targets: Record<string, Located | "throws"> = {},
  opener?: Locator["opener"],
  copy: Record<string, string> = {},
  more: Record<string, Partial<NewStep>> = {},
  frameOf?: Locator["frameOf"],
  help?: (s: { id: string }) => StepHelp | null,
  aim?: (s: { id: string }) => Promise<TargetRef | undefined>,
) {
  /** How long each arrow lookup takes in the stand-in locator (an app slow to answer the accessibility helper). */
  /** `firstMs`: how long it takes to find out what must happen first (is the coding AI open?). */
  const slow = { locateMs: 0, firstMs: 0 };
  const db = new GuideDb(":memory:");
  const projectId = db.createPlan({
    idea: { title: "T", pitch: "p", whyItFits: "", skillsTaught: [], estimatedHours: 1, finishedLooksLike: "", stack: "web" },
    profile: { interests: ["x"], dailyApps: [], skills: [], hoursPerWeek: 2 },
    milestones: [
      {
        title: "Setup",
        goal: "",
        kind: "setup",
        steps: names.map((n) => step(n, { check: { kind: "file", path: n }, target: { name: n }, bubble: `Do ${n} in {project}`, copyText: copy[n], ...more[n] })),
      },
    ],
  });
  const done = new Set<string>();
  const needs = new Set<string>();
  const calls: { tip: Point | null; text: string }[] = [];
  // What each point() offered to copy (the bubble's Copy button), in the same order as `calls`.
  const copies: (string | undefined)[] = [];
  // The cursor guide's card with each point(), in the same order.
  const cards: (StepCard | undefined)[] = [];
  let hidden = 0;
  let locates = 0;
  let cheers = 0;
  const vars: CheckVars & { home?: string } = { project: "/Users/a/p", home: "/Users/a" };
  const views: RunnerView[] = [];
  // Claude Code prompts by step id (what the teaching layer has written so far).
  const prompts = new Map<string, string>();
  // What must happen first (for every step here), as the guide would see it now.
  const firsts: { now: First | null } = { now: null };
  const runner = new StepRunner({
    db,
    projectId,
    pointer: {
      point: async (tip, text, opts) => {
        calls.push({ tip, text });
        copies.push(opts?.copy?.text);
        cards.push(opts?.card);
      },
      hide: () => void hidden++,
      celebrate: () => void cheers++,
    },
    locator: {
      locate: async (t: TargetRef) => {
        locates++;
        if (slow.locateMs) await wait(slow.locateMs);
        const name = "name" in t ? t.name : "";
        const v = targets[name] ?? { tip: { x: name.length * 10, y: 5 } };
        if (v === "throws") throw new Error("helper died");
        return v;
      },
      opener,
      frameOf,
    },
    checker: async (c: Check): Promise<CheckResult> => {
      const name = c.kind === "file" ? c.path : "";
      if (needs.has(name) && !vars.githubUser) return { ok: false, detail: "needs githubUser", needs: "githubUser", ms: 1 };
      return { ok: done.has(name), detail: done.has(name) ? "ok" : `${name} not yet`, ms: 1 };
    },
    vars: () => vars,
    onChange: (v) => views.push(v),
    openAppHint: { Terminal: "Open Terminal" },
    promptFor: (id) => prompts.get(id),
    help: help && ((s) => help(s)),
    aim: aim && ((s) => aim(s)),
    before: async () => {
      if (slow.firstMs) await wait(slow.firstMs);
      return firsts.now;
    },
  });
  return { db, projectId, runner, slow, done, needs, calls, copies, cards, prompts, firsts, views, vars, hidden: () => hidden, locates: () => locates, cheers: () => cheers };
}

test("steps already done are ticked off at start; the arrow goes to the first one left", async () => {
  const t = setup(["a", "bb", "ccc"]);
  t.done.add("a");
  await t.runner.start();
  const v = t.runner.view();
  assert.equal(t.cheers(), 0); // nothing to cheer for: it was done before guiding started
  assert.deepEqual(v.steps.map((s) => s.status), ["done", "todo", "todo"]);
  assert.equal(v.current?.title, "bb");
  assert.deepEqual(t.calls.at(-1), { tip: { x: 20, y: 5 }, text: "Do bb in ~/p" });
  const [e] = t.db.events({ projectId: t.projectId, kinds: ["step_done"] });
  assert.equal(e.data.already, true);
  t.runner.stop();
});

test("the guide can aim the arrow elsewhere (Claude Code in VS Code's terminal); opening the panel is said first", async () => {
  const panel = { tip: { x: 7, y: 7 }, say: "First open VS Code's panel" };
  const t = setup(["a"], { "vscode.panel.terminal": panel }, undefined, {}, {}, undefined, undefined, async () => ({ name: "vscode.panel.terminal" }));
  t.firsts.now = { say: "Claude Code is open in VS Code's terminal: paste the prompt there", copy: "do it" };
  await t.runner.start();
  assert.deepEqual(t.calls.at(-1), { tip: { x: 7, y: 7 }, text: "First open VS Code's panel" });
  // The panel is open: the arrow stays on the Terminal tab, with what to do there.
  delete (panel as { say?: string }).say;
  await t.runner.reshow();
  assert.deepEqual(t.calls.at(-1), { tip: { x: 7, y: 7 }, text: "Claude Code is open in VS Code's terminal: paste the prompt there" });
  assert.equal(t.copies.at(-1), "do it");
  t.runner.stop();
});

test("new words on the card (rewrite) point again at once, with no new lookup; off the target it is a reshow", async () => {
  const t = setup(["aa"], { aa: { missing: "app", appName: "Terminal" } });
  await t.runner.start();
  // Not on its target (the app isn't open): a full reshow, which looks again.
  const before = t.locates();
  await t.runner.rewrite();
  assert.equal(t.locates(), before + 1);
  // On its target: the same spot again, and no lookup.
  const t2 = setup(["aa"]);
  t2.slow.locateMs = 60;
  await t2.runner.start();
  const looked = t2.locates();
  const t0 = performance.now();
  await t2.runner.rewrite();
  assert.ok(performance.now() - t0 < 30);
  assert.equal(t2.locates(), looked);
  assert.deepEqual(t2.calls.at(-1), { tip: { x: 20, y: 5 }, text: "Do aa in ~/p" });
  t.runner.stop();
  t2.runner.stop();
});

test("before guiding starts, a recheck doesn't poll, tick off steps or point", async () => {
  const t = setup(["a", "bb"]);
  t.done.add("a");
  await t.runner.refresh(); // a project was picked: the runner knows its plan, but guiding hasn't started
  t.runner.recheck();
  await wait(30);
  assert.equal(t.calls.length, 0);
  assert.equal(t.locates(), 0);
  assert.deepEqual(t.runner.view().steps.map((s) => s.status), ["todo", "todo"]);
  t.runner.stop();
});

test("a slow arrow lookup doesn't hold up the check: the step passes while its arrow is still being found", async () => {
  const t = setup(["a", "bb", "ccc"]);
  t.slow.locateMs = 1500;
  try {
    const started = t.runner.start();
    await wait(50);
    t.done.add("a"); // done during the slow lookup of a's arrow
    await wait(600);
    assert.equal(t.runner.view().steps[0].status, "done", "noticed long before the lookup ended");
    await started;
    const starts = t.db.events({ projectId: t.projectId, kinds: ["step_started"] });
    assert.ok(starts.some((e) => e.text === "a"), "a still counts as started (the report times it)");
  } finally {
    t.runner.stop();
  }
});

test("when a check passes, the next arrow shows fast, using the prefetched target", async () => {
  const t = setup(["a", "bb", "ccc"]);
  await t.runner.start();
  await wait(30); // prefetch of "bb" happens in the background
  const before = t.locates();
  t.done.add("a");
  await wait(400); // one poll interval (250 ms) plus slack
  const v = t.runner.view();
  assert.equal(v.current?.title, "bb");
  assert.deepEqual(t.calls.at(-1)?.tip, { x: 20, y: 5 });
  assert.ok(v.lastAdvanceMs !== undefined && v.lastAdvanceMs < 50, `advance took ${v.lastAdvanceMs} ms`);
  assert.equal(t.cheers(), 1); // the character cheers once for the step that passed
  const started = t.db.events({ projectId: t.projectId, kinds: ["step_started"] })[0];
  assert.equal(typeof started.data.advanceMs, "number");
  assert.ok(t.locates() - before <= 2); // the prefetched spot, plus one background confirmation
  t.runner.stop();
});

test("finishing the last step hides the arrow and reports finished", async () => {
  const t = setup(["a"]);
  await t.runner.start();
  t.done.add("a");
  await wait(400);
  assert.equal(t.runner.view().finished, true);
  assert.equal(t.runner.view().current, null);
  assert.ok(t.hidden() >= 1);
});

test("a missing app: the guide points at its Dock icon, then walks to the target once the app opens", async () => {
  const targets: Record<string, Located | "throws"> = { a: { missing: "app", appName: "Terminal" } };
  let dock = { x: 600, y: 1000 };
  const t = setup(["a"], targets, async (app) => ({ tip: dock, text: `Open ${app}: click the ${app} icon in the Dock` }));
  await t.runner.start();
  assert.deepEqual(t.calls.at(-1), { tip: { x: 600, y: 1000 }, text: "Open Terminal: click the Terminal icon in the Dock" });
  assert.equal(t.runner.view().current?.targetFound, false);
  // The Dock icon moves (another app was added to the Dock): the guide follows it, once a second look agrees.
  dock = { x: 660, y: 1000 };
  await wait(1400);
  assert.deepEqual(t.calls.at(-1)?.tip, { x: 600, y: 1000 });
  await wait(900);
  assert.deepEqual(t.calls.at(-1)?.tip, { x: 660, y: 1000 });
  // Terminal opens but its window isn't showing yet: the bubble says what to do there.
  targets.a = { missing: "element", appName: "Terminal" };
  await wait(1400);
  assert.deepEqual(t.calls.at(-1), { tip: null, text: "In Terminal: Do a in ~/p" });
  // Then the window appears: point at the spot in it.
  targets.a = { tip: { x: 1, y: 2 } };
  await wait(1400);
  assert.deepEqual(t.calls.at(-1), { tip: { x: 1, y: 2 }, text: "Do a in ~/p" });
  assert.equal(t.runner.view().current?.targetFound, true);
  t.runner.stop();
});

test("an app opened from Spotlight: no flash at its Dock icon while its window is still coming", async () => {
  // Terminal isn't in the Dock: the guide points at Spotlight. The learner opens Terminal from there; for a moment it
  // is in the Dock with no window yet (the way in moves to the Dock), then its window shows.
  const targets: Record<string, Located | "throws"> = { a: { missing: "app", appName: "Terminal" } };
  let way = { x: 1700, y: 10 };
  const t = setup(["a"], targets, async (app) => ({ tip: way, text: `Open ${app} with Spotlight` }));
  await t.runner.start();
  assert.deepEqual(t.calls.at(-1)?.tip, { x: 1700, y: 10 });
  way = { x: 600, y: 1000 }; // Terminal is starting: its Dock icon is there, its window isn't
  await wait(1400);
  targets.a = { tip: { x: 1, y: 2 } }; // the window shows
  await wait(1000);
  assert.ok(!t.calls.some((c) => c.tip?.x === 600), "never pointed at the Dock");
  assert.deepEqual(t.calls.at(-1), { tip: { x: 1, y: 2 }, text: "Do a in ~/p" });
  t.runner.stop();
});

test("a shown target that moves (window dragged, cursor down a line) is followed; small jitter is ignored", async () => {
  const targets: Record<string, Located | "throws"> = { a: { tip: { x: 100, y: 100 } } };
  const t = setup(["a"], targets);
  await t.runner.start();
  assert.deepEqual(t.calls.at(-1)?.tip, { x: 100, y: 100 });
  const before = t.calls.length;
  targets.a = { tip: { x: 104, y: 103 } };
  await wait(2200);
  assert.equal(t.calls.length, before); // 5 px: not worth moving the guide
  targets.a = { tip: { x: 100, y: 118 } };
  await wait(2200);
  assert.deepEqual(t.calls.at(-1)?.tip, { x: 100, y: 118 });
  // The app is closed meanwhile: back to the way in (here: the hint by the cursor), once a second look agrees.
  targets.a = { missing: "app", appName: "Terminal" };
  await wait(3200);
  assert.deepEqual(t.calls.at(-1), { tip: null, text: "Open Terminal" });
  t.runner.stop();
});

test("a closed panel: the guide points at what opens it (with its own words), then at the target once it shows", async () => {
  const targets: Record<string, Located | "throws"> = { a: { tip: { x: 40, y: 900 }, say: "First open the panel: click here" } };
  const t = setup(["a"], targets);
  await t.runner.start();
  assert.deepEqual(t.calls.at(-1), { tip: { x: 40, y: 900 }, text: "First open the panel: click here" });
  // The panel opens; the real target happens to be close by, but the words change: point again.
  targets.a = { tip: { x: 44, y: 902 } };
  await wait(2200);
  assert.deepEqual(t.calls.at(-1), { tip: { x: 44, y: 902 }, text: "Do a in ~/p" });
  t.runner.stop();
});

test("a target covered by another app's window: point at the way to switch to it, then at the target", async () => {
  const targets: Record<string, Located | "throws"> = { a: { missing: "covered", appName: "Terminal" } };
  const asked: string[] = [];
  const t = setup(["a"], targets, async (app, why) => {
    asked.push(why ?? "open");
    return { tip: { x: 600, y: 1000 }, text: `${why === "switch" ? "Switch to" : "Open"} ${app}: click the ${app} icon in the Dock` };
  });
  await t.runner.start();
  assert.deepEqual(asked, ["switch"]);
  assert.deepEqual(t.calls.at(-1), { tip: { x: 600, y: 1000 }, text: "Switch to Terminal: click the Terminal icon in the Dock" });
  targets.a = { tip: { x: 1, y: 2 } };
  await wait(1400);
  assert.deepEqual(t.calls.at(-1), { tip: { x: 1, y: 2 }, text: "Do a in ~/p" });
  t.runner.stop();
});

test("another app comes to the front: the guide looks again at once, not at the next lookup", async () => {
  const targets: Record<string, Located | "throws"> = { a: { tip: { x: 1, y: 2 } } };
  const t = setup(["a"], targets, async (app) => ({ tip: { x: 600, y: 1000 }, text: `Switch to ${app}` }));
  await t.runner.start();
  assert.deepEqual(t.calls.at(-1)?.tip, { x: 1, y: 2 });
  targets.a = { missing: "covered", appName: "Terminal" };
  t.runner.look();
  // Covered: seen at once, then held CONFIRM_MS (no Dock flash). Without look() it was the next lookup (2 s) plus that.
  await wait(1800);
  assert.deepEqual(t.calls.at(-1), { tip: { x: 600, y: 1000 }, text: "Switch to Terminal" });
  // Paused: an app switch doesn't move the arrow.
  t.runner.pause();
  const n = t.locates();
  t.runner.look();
  await wait(50);
  assert.equal(t.locates(), n);
  t.runner.stop();
});

test("no way in found (no Dock icon, no Spotlight): the open-app hint by the cursor, as before", async () => {
  const t = setup(["a"], { a: { missing: "app", appName: "Terminal" } }, async () => null);
  await t.runner.start();
  assert.deepEqual(t.calls.at(-1), { tip: null, text: "Open Terminal" });
  t.runner.stop();
});

test("a missing app shows the open-app hint near the cursor, then points once the app appears", async () => {
  const targets: Record<string, Located | "throws"> = { a: { missing: "app", appName: "Terminal" } };
  const t = setup(["a"], targets);
  await t.runner.start();
  assert.deepEqual(t.calls.at(-1), { tip: null, text: "Open Terminal" });
  assert.equal(t.runner.view().current?.targetFound, false);
  targets.a = { tip: { x: 1, y: 2 } };
  await wait(1400);
  assert.deepEqual(t.calls.at(-1), { tip: { x: 1, y: 2 }, text: "Do a in ~/p" });
  assert.equal(t.runner.view().current?.targetFound, true);
  t.runner.stop();
});

test("an element that isn't there says which app to look in; a crashed helper doesn't stop the guide", async () => {
  const t = setup(["a", "b"], { a: { missing: "element", appName: "Chrome" }, b: "throws" });
  await t.runner.start();
  assert.deepEqual(t.calls.at(-1), { tip: null, text: "In Chrome: Do a in ~/p" });
  await t.runner.skip();
  assert.equal(t.runner.view().current?.title, "b");
  assert.equal(t.calls.at(-1)?.tip, null);
  t.runner.stop();
});

test("a value the user must type (GitHub username) shows up in the view, and rechecking passes at once", async () => {
  const t = setup(["gh"]);
  t.needs.add("gh");
  t.done.add("gh");
  await t.runner.start(); // the start check fails: no username yet
  await wait(20);
  assert.equal(t.runner.view().current?.needs, "githubUser");
  t.vars.githubUser = "octocat";
  t.runner.recheck();
  await wait(20);
  assert.equal(t.runner.view().finished, true);
});

test("pause stops checking and hides the arrow; resume picks up where it was; skip is logged", async () => {
  const t = setup(["a", "b"]);
  await t.runner.start();
  t.runner.pause();
  t.done.add("a");
  await wait(400);
  assert.equal(t.runner.view().current?.title, "a"); // not checked while paused
  assert.equal(t.runner.view().paused, true);
  await t.runner.resume();
  await wait(400);
  assert.equal(t.runner.view().current?.title, "b");
  await t.runner.skip();
  assert.equal(t.db.events({ projectId: t.projectId, kinds: ["step_skipped"] }).length, 1);
  assert.equal(t.runner.view().finished, true);
});

test("checking again never starts a second polling loop", async () => {
  const t = setup(["a"]);
  let checks = 0;
  const runner = new StepRunner({
    db: t.db,
    projectId: t.projectId,
    pointer: { point: async () => {}, hide: () => {} },
    locator: { locate: async () => ({ tip: { x: 0, y: 0 } }) },
    checker: async () => {
      checks++;
      await wait(30); // a check that takes a moment, so recheck lands mid-check
      return { ok: false, detail: "no", ms: 30 };
    },
    vars: () => ({}),
  });
  await runner.start();
  for (let i = 0; i < 5; i++) {
    await wait(10);
    runner.recheck();
  }
  const before = checks;
  await wait(1000);
  // One loop: about 1000 / (30 ms check + 250 ms wait) ≈ 4 checks. Several loops would be many more.
  assert.ok(checks - before <= 5, `${checks - before} checks in 1 s`);
  runner.stop();
});

test("sweep: steps done ahead of time are ticked off; the current one advances as usual", async () => {
  const t = setup(["a", "b", "c", "d"]);
  await t.runner.start();
  assert.equal(t.runner.view().current?.title, "a");
  t.done.add("c"); // done out of order (Claude Code did it early)
  assert.equal(await t.runner.sweep(), 1);
  assert.deepEqual(t.runner.view().steps.map((s) => s.status), ["todo", "todo", "done", "todo"]);
  t.done.add("a");
  t.done.add("b");
  await t.runner.sweep();
  await wait(50);
  assert.equal(t.runner.view().current?.title, "d"); // a advanced, b then advanced too, c was already done
  const swept = t.db.events({ projectId: t.projectId, kinds: ["step_done"] }).filter((e) => e.data.sweep);
  assert.ok(swept.length >= 1);
  t.runner.stop();
});

test("only cheap checks run for steps the learner isn't on (never npm builds in the background)", () => {
  assert.ok(cheap({ kind: "file", path: "x" }));
  assert.ok(cheap({ kind: "command", argv: ["node", "--version"] }));
  assert.ok(!cheap({ kind: "command", argv: ["npm", "run", "build"] }));
  assert.ok(!cheap({ kind: "all", checks: [{ kind: "git", is: "repo" }, { kind: "command", argv: ["vercel", "ls"] }] }));
});

test("a build step whose check is already true is never ticked off ahead of time (it has to change first)", async () => {
  const db = new GuideDb(":memory:");
  const projectId = db.createPlan({
    idea: { title: "T", pitch: "p", whyItFits: "", skillsTaught: [], estimatedHours: 1, finishedLooksLike: "", stack: "web" },
    profile: { interests: ["x"], dailyApps: [], skills: [], hoursPerWeek: 2 },
    milestones: [
      { title: "Build", goal: "", kind: "build", steps: ["now", "commit", "later"].map((n) => step(n, { check: { kind: "file", path: n }, bubble: n })) },
    ],
  });
  const done = new Set(["commit"]); // "everything is committed": true before the step even starts
  const runner = new StepRunner({
    db,
    projectId,
    pointer: { point: async () => {}, hide: () => {} },
    locator: { locate: async () => ({ tip: { x: 0, y: 0 } }) },
    checker: async (c) => ({ ok: done.has(c.kind === "file" ? c.path : ""), detail: "", ms: 1 }),
    vars: () => ({}),
  });
  await runner.start();
  assert.deepEqual(runner.view().steps.map((s) => s.status), ["todo", "todo", "todo"], "not ticked at start");
  await runner.sweep();
  assert.equal(runner.view().steps[1].status, "todo", "nor by a sweep");
  done.add("later"); // "later" was seen failing at start, now it passes: that's a real change
  await runner.sweep();
  assert.deepEqual(runner.view().steps.map((s) => s.status), ["todo", "todo", "done"]);
  runner.stop();
});


test("the step's command goes with its words to the bubble's Copy button, filled in; never with words for the way there", async () => {
  // a: found; bb: its panel is closed (the guide points at what opens it, with its own words); ccc: no command.
  const t = setup(["a", "bb", "ccc"], { bb: { tip: { x: 3, y: 4 }, say: "Open the panel first" } }, undefined, { a: "cd {project}", bb: "npm run dev" });
  await t.runner.start();
  assert.deepEqual(t.calls.at(-1), { tip: { x: 10, y: 5 }, text: "Do a in ~/p" });
  assert.equal(t.copies.at(-1), "cd ~/p");
  t.done.add("a");
  t.runner.recheck();
  await wait(60);
  assert.equal(t.calls.at(-1)?.text, "Open the panel first");
  assert.equal(t.copies.at(-1), undefined);
  t.done.add("bb");
  t.runner.recheck();
  await wait(60);
  assert.equal(t.calls.at(-1)?.text, "Do ccc in ~/p");
  assert.equal(t.copies.at(-1), undefined);
  t.runner.stop();
});

test("the open-app hint by the cursor has no Copy button; the step's own words in a bubble do", async () => {
  const t = setup(["a", "bb"], { a: { missing: "app", appName: "Terminal" }, bb: { missing: "element", appName: "Terminal" } }, undefined, { a: "ls", bb: "pwd" });
  await t.runner.start();
  assert.equal(t.calls.at(-1)?.text, "Open Terminal");
  assert.equal(t.copies.at(-1), undefined);
  t.done.add("a");
  t.runner.recheck();
  await wait(60);
  assert.equal(t.calls.at(-1)?.text, "In Terminal: Do bb in ~/p");
  assert.equal(t.copies.at(-1), "pwd");
  t.runner.stop();
});

test("an AI step without its own command: the one command its words name, marked in the bubble and shown in Gaide", async () => {
  const term = { tip: { x: 5, y: 5 }, typing: true };
  const t = setup(["a"], { a: term }, undefined, {}, {
    a: { target: { name: "terminal.input" }, instructions: "In the terminal, run `npm run dev` and open the link.", bubble: "Type npm run dev here" },
  });
  await t.runner.start();
  assert.equal(t.calls.at(-1)?.text, "Type `npm run dev` here");
  assert.equal(t.copies.at(-1), "npm run dev");
  assert.equal(t.runner.view().current?.copyText, "npm run dev");
  t.runner.stop();
});

test("a step where they ask Claude Code: its prompt goes to the Copy button once it's written; the step's own command still wins", async () => {
  const t = setup(["a", "bb"], { a: { tip: { x: 5, y: 5 } }, bb: { tip: { x: 7, y: 7 } } }, undefined, { bb: "npm test" }, {
    a: { target: { name: "terminal.input" }, title: "Ask Claude Code for the form", instructions: "Ask Claude Code to add a form. Then run `npm run dev`." },
  });
  await t.runner.start();
  assert.equal(t.copies.at(-1), undefined); // no prompt yet, and a Claude step offers no command of its own
  const id = t.runner.view().current!.id;
  t.prompts.set(id, "Add a form to the page with a name field.");
  await t.runner.reshow();
  assert.equal(t.copies.at(-1), "Add a form to the page with a name field.");
  // bb has its own command: a prompt for it doesn't replace it.
  t.done.add("a");
  t.runner.recheck();
  await wait(60);
  t.prompts.set(t.runner.view().current!.id, "Write tests.");
  await t.runner.reshow();
  assert.equal(t.copies.at(-1), "npm test");
  t.runner.stop();
});

test("something to do first (start Claude Code in the project) is said instead of the step, until it's done", async () => {
  const t = setup(["a"], { a: { tip: { x: 5, y: 5 }, typing: true } }, undefined, {}, { a: { bubble: "Ask Claude Code to add a form" } });
  t.firsts.now = { say: "First start Claude Code in your project: paste this here and press Return", copy: "cd ~/p && claude" };
  await t.runner.start();
  assert.equal(t.calls.at(-1)?.text, "First start Claude Code in your project: paste this here and press Return");
  assert.equal(t.copies.at(-1), "cd ~/p && claude");
  // Claude Code is started: the next look says the step itself, with its prompt to copy.
  t.prompts.set(t.runner.view().current!.id, "Add a form with a name field.");
  t.firsts.now = null;
  await wait(2200);
  assert.equal(t.calls.at(-1)?.text, "Ask Claude Code to add a form");
  assert.equal(t.copies.at(-1), "Add a form with a name field.");
  t.runner.stop();
});

test("commit steps (\"everything is committed\") pass only after a commit during them, and never ahead of time", async () => {
  const db = new GuideDb(":memory:");
  const clean: Check = { kind: "git", is: "clean" };
  const projectId = db.createPlan({
    idea: { title: "T", pitch: "p", whyItFits: "", skillsTaught: [], estimatedHours: 1, finishedLooksLike: "", stack: "web" },
    profile: { interests: ["x"], dailyApps: [], skills: [], hoursPerWeek: 2 },
    milestones: [
      {
        title: "Build",
        goal: "",
        kind: "build",
        steps: [step("commit 1", { check: clean }), step("page", { check: { kind: "file", path: "page" } }), step("commit 2", { check: clean })],
      },
    ],
  });
  let dirty = true; // uncommitted changes at launch
  const files = new Set<string>();
  const runner = new StepRunner({
    db,
    projectId,
    pointer: { point: async () => {}, hide: () => {} },
    locator: { locate: async () => ({ tip: { x: 0, y: 0 } }) },
    checker: async (c) => ({ ok: c.kind === "git" ? !dirty : files.has(c.kind === "file" ? c.path : ""), detail: "", ms: 1 }),
    vars: () => ({}),
  });
  await runner.start();
  assert.equal(runner.view().current?.title, "commit 1");
  dirty = false; // they commit
  await runner.sweep();
  await wait(30);
  assert.deepEqual(runner.view().steps.map((s) => s.status), ["done", "todo", "todo"], "commit 2 isn't ticked off by the same commit");
  files.add("page"); // Claude Code made the page, and committed it itself: the folder is clean again
  await runner.sweep();
  await wait(30);
  assert.equal(runner.view().current?.title, "commit 2");
  await wait(300);
  assert.equal(runner.view().current?.title, "commit 2", "a clean folder at the start of the step isn't a commit");
  assert.equal(runner.view().current?.detail, "Nothing new to commit yet");
  dirty = true;
  runner.recheck();
  await wait(30);
  dirty = false;
  runner.recheck();
  await wait(30);
  assert.ok(runner.view().finished);
  runner.stop();
  assert.ok(noEvidence({ kind: "all", checks: [clean] }));
  assert.ok(!noEvidence({ kind: "all", checks: [clean, { kind: "file", path: "x" }] }));
});

test("a lookup that fails while following a target doesn't stop the guide: it points again once the target is back", async () => {
  const targets: Record<string, Located | "throws"> = { a: { tip: { x: 100, y: 100 } } };
  const t = setup(["a"], targets);
  await t.runner.start();
  targets.a = "throws";
  await wait(2200);
  targets.a = { tip: { x: 200, y: 100 } };
  await wait(1500);
  assert.deepEqual(t.calls.at(-1)?.tip, { x: 200, y: 100 });
  t.runner.stop();
});

test("a moved prefetched target never leaves two lookup loops running", async () => {
  const targets: Record<string, Located | "throws"> = { a: { tip: { x: 10, y: 5 } }, bb: { tip: { x: 20, y: 5 } } };
  const t = setup(["a", "bb"], targets);
  await t.runner.start();
  await wait(30); // "bb" is prefetched here
  targets.bb = { tip: { x: 300, y: 5 } }; // the window moved before the step shows
  t.done.add("a");
  await wait(400);
  assert.deepEqual(t.calls.at(-1)?.tip, { x: 300, y: 5 });
  const before = t.locates();
  await wait(4500);
  // One loop looks every 2 s: 2 lookups in 4.5 s (two loops would make 4).
  assert.ok(t.locates() - before <= 3, `lookups: ${t.locates() - before}`);
  t.runner.stop();
});

test("an app that isn't open is looked for several times a second: the arrow goes there right after it opens", async () => {
  const targets: Record<string, Located | "throws"> = { a: { missing: "app", appName: "Terminal" } };
  const t = setup(["a"], targets);
  await t.runner.start();
  assert.equal(t.calls.at(-1)?.text, "Open Terminal");
  await wait(700);
  const before = t.locates();
  targets.a = { tip: { x: 40, y: 40 } }; // the learner opened it
  await wait(450);
  assert.deepEqual(t.calls.at(-1)?.tip, { x: 40, y: 40 });
  assert.ok(t.locates() - before <= 2, "found on the first look, then followed at the normal pace");
  t.runner.stop();
});

test("what must happen first is found out while the arrow is looked up, not after it", async () => {
  const t = setup(["a"]);
  // Long enough that the other tests running at the same time can't blur it: together 400 ms, one after the other 800.
  t.slow.locateMs = 400;
  t.slow.firstMs = 400;
  try {
    const t0 = performance.now();
    await t.runner.start();
    const ms = performance.now() - t0;
    assert.equal(t.calls.length, 1);
    assert.ok(ms < 600, `the arrow took ${Math.round(ms)} ms (one after the other would be 800)`);
  } finally {
    t.runner.stop();
  }
});

test("the next step's spot is kept fresh while the guide follows this one: its arrow needs no lookup", async () => {
  // Two plans at once: the next step has the same target as this one ("same"), or another one ("other").
  const same = setup(["a", "bb"], {}, undefined, {}, { bb: { target: { name: "a" } } });
  const other = setup(["a", "bb"]);
  await Promise.all([same.runner.start(), other.runner.start()]);
  same.slow.locateMs = other.slow.locateMs = 200; // from here on each lookup is slow, so an arrow that needs one shows it
  try {
    await wait(5300); // longer than a spot found at the start stays good (5 s)
    const lookups = same.locates();
    assert.ok(lookups <= 5, `the same target costs no extra lookups: ${lookups}`);
    same.done.add("a");
    other.done.add("a");
    await wait(450);
    for (const [name, t] of Object.entries({ same, other })) {
      const v = t.runner.view();
      assert.equal(v.current?.title, "bb", name);
      assert.ok(v.lastAdvanceMs !== undefined && v.lastAdvanceMs < 100, `${name}: the next arrow took ${v.lastAdvanceMs} ms`);
    }
    assert.deepEqual(same.calls.at(-1)?.tip, { x: 10, y: 5 });
    assert.deepEqual(other.calls.at(-1)?.tip, { x: 20, y: 5 });
  } finally {
    same.runner.stop();
    other.runner.stop();
  }
});

test("a window that is moved and let go: the arrow is back on the target in about half a second, not two", async () => {
  const frame = { x: 0, y: 0, w: 400, h: 300 };
  const targets: Record<string, Located | "throws"> = { a: { tip: { x: 100, y: 100 }, watch: { ref: 1, frame } } };
  let now: typeof frame | null = frame;
  let looks = 0;
  const t = setup(["a"], targets, undefined, {}, {}, async () => (looks++, now));
  await t.runner.start();
  const shown = t.calls.length;
  const lookups = t.locates();
  await wait(700);
  assert.ok(looks >= 2); // quick looks at the frame…
  assert.equal(t.locates(), lookups); // …and no search while it stays in place
  // The window is dragged 300 px to the right and let go.
  now = { ...frame, x: 300 };
  targets.a = { tip: { x: 400, y: 100 }, watch: { ref: 2, frame: now } };
  await wait(750);
  assert.deepEqual(t.calls.at(-1)?.tip, { x: 400, y: 100 });
  assert.equal(t.calls.length, shown + 1);
  t.runner.stop();
});

test("while the window is still being dragged the guide waits; it points once when the window is at rest", async () => {
  const frame = { x: 0, y: 0, w: 400, h: 300 };
  const targets: Record<string, Located | "throws"> = { a: { tip: { x: 100, y: 100 }, watch: { ref: 1, frame } } };
  let x = 0;
  let dragging = false;
  const t = setup(["a"], targets, undefined, {}, {}, async () => {
    if (dragging) x += 40;
    return { ...frame, x };
  });
  await t.runner.start();
  const shown = t.calls.length;
  dragging = true;
  targets.a = { tip: { x: 900, y: 100 }, watch: { ref: 1, frame: { ...frame, x: 800 } } };
  await wait(1000);
  assert.equal(t.calls.length, shown); // on the move at each look: not pointed at yet
  dragging = false;
  targets.a = { tip: { x: 100 + x, y: 100 }, watch: { ref: 1, frame: { ...frame, x } } };
  await wait(750);
  assert.equal(t.calls.length, shown + 1);
  assert.deepEqual(t.calls.at(-1)?.tip, { x: 100 + x, y: 100 });
  t.runner.stop();
});

test("the element is gone (its window closed): looked up at once; an app whose elements never last is followed the slow way", async () => {
  const frame = { x: 0, y: 0, w: 400, h: 300 };
  const targets: Record<string, Located | "throws"> = { a: { tip: { x: 100, y: 100 }, watch: { ref: 1, frame } } };
  let looks = 0;
  const t = setup(["a"], targets, undefined, {}, {}, async () => (looks++, null));
  await t.runner.start();
  const lookups = t.locates();
  await wait(450);
  assert.equal(t.locates(), lookups + 1); // gone at the first quick look: one search…
  await wait(1200);
  assert.equal(looks, 1); // …and no more quick looks for this step
  assert.equal(t.locates(), lookups + 1); // the next search is the regular one, 2 s later
  t.runner.stop();
});

test("quick looks never leave two loops running, and stop with the step", async () => {
  const frame = { x: 0, y: 0, w: 400, h: 300 };
  const targets: Record<string, Located | "throws"> = { a: { tip: { x: 100, y: 100 }, watch: { ref: 1, frame } }, bb: { tip: { x: 20, y: 5 } } };
  let looks = 0;
  const t = setup(["a", "bb"], targets, undefined, {}, {}, async () => (looks++, frame));
  await t.runner.start();
  // Shown again a few times (something borrowed the arrow): still one loop.
  for (let i = 0; i < 4; i++) await t.runner.reshow();
  const before = looks;
  await wait(1000);
  assert.ok(looks - before <= 4, `quick looks in 1 s: ${looks - before}`);
  const lookups = t.locates();
  await wait(2300);
  assert.ok(t.locates() - lookups <= 3, `searches in 2.3 s: ${t.locates() - lookups}`); // the regular lookup (and the next step's spot kept fresh)
  // The step passes: "bb" has no element to watch, so the quick looks end.
  t.done.add("a");
  await wait(400);
  const after = looks;
  await wait(800);
  assert.equal(looks, after);
  t.runner.stop();
});

// ---------- proof before the next step ----------

/** A plan of one milestone whose checks are "file" names flipped in `done`; any other kind of check passes when `others` says so. */
function proofSetup(kind: "setup" | "build", steps: { name: string; check?: Check }[], db = new GuideDb(":memory:"), projectId?: string) {
  projectId ??= db.createPlan({
    idea: { title: "T", pitch: "p", whyItFits: "", skillsTaught: [], estimatedHours: 1, finishedLooksLike: "", stack: "web" },
    profile: { interests: ["x"], dailyApps: [], skills: [], hoursPerWeek: 2 },
    milestones: [{ title: "M", goal: "", kind, steps: steps.map((s) => step(s.name, { check: s.check ?? { kind: "file", path: s.name }, bubble: `Do ${s.name}.` })) }],
  });
  const done = new Set<string>();
  const others = { ok: true };
  const said: string[] = [];
  const runner = new StepRunner({
    db,
    projectId,
    pointer: { point: async (_tip, text) => void said.push(text), hide: () => {} },
    locator: { locate: async () => ({ tip: { x: 0, y: 0 } }) },
    checker: async (c) => (c.kind === "file" ? { ok: done.has(c.path), detail: "", ms: 1 } : c.kind === "confirm" ? { ok: false, detail: "asks", ask: true, ms: 1 } : { ok: others.ok, detail: "", ms: 1 }),
    vars: () => ({}),
  });
  const statuses = () => runner.view().steps.map((s) => s.status);
  return { db, projectId, runner, done, others, said, statuses };
}

test("a step the AI wrote whose check was already true is shown, not jumped over: the learner says when it's done", async () => {
  const t = proofSetup("build", [{ name: "look" }, { name: "next" }]);
  t.done.add("look"); // true before the learner did anything (the page already answered)
  await t.runner.start();
  await wait(30);
  assert.deepEqual(t.statuses(), ["todo", "todo"]);
  assert.equal(t.runner.view().current?.title, "look");
  assert.equal(t.runner.view().current?.ask, true);
  assert.equal(t.said.at(-1), `Do look. ${ASK_DONE}`);
  assert.equal(await t.runner.confirm(), true);
  assert.deepEqual(t.statuses(), ["done", "todo"]);
  assert.equal(t.db.events({ projectId: t.projectId, kinds: ["step_done"] })[0].data.confirmed, true);
  // The next step's check fails first and passes later: that is proof, no question asked.
  await wait(30);
  assert.equal(t.runner.view().current?.ask, false);
  assert.equal(await t.runner.confirm(), false, "Done does nothing for a step the check can decide");
  assert.equal(t.said.at(-1), "Do next.");
  t.done.add("next");
  t.runner.recheck();
  await wait(30);
  assert.deepEqual(t.statuses(), ["done", "done"]);
  t.runner.stop();
});

test("a pre-written step that is already done passes at once (the tool was installed before)", async () => {
  const t = proofSetup("setup", [{ name: "a" }, { name: "b" }]);
  t.done.add("a");
  t.done.add("b");
  await t.runner.start();
  assert.deepEqual(t.statuses(), ["done", "done"]);
  t.runner.stop();
});

test("a check that is only true at this moment never ticks a step off ahead of time", async () => {
  assert.ok(momentary({ kind: "window", app: "editor" }));
  assert.ok(momentary({ kind: "all", checks: [{ kind: "http", url: "http://localhost:3000" }, { kind: "window", app: "browser", url: "localhost" }] }));
  assert.ok(momentary({ kind: "codingAi", open: "none" }));
  assert.ok(!momentary({ kind: "any", checks: [{ kind: "app", names: ["X"] }, { kind: "download", name: "x" }] }));
  // The coding AI is closed now (true), but the step that opens it comes first.
  const t = proofSetup("setup", [{ name: "open" }, { name: "leave", check: { kind: "codingAi", open: "none" } }]);
  await t.runner.start();
  await t.runner.sweep();
  assert.deepEqual(t.statuses(), ["todo", "todo"]);
  t.done.add("open");
  t.runner.recheck();
  await wait(30);
  assert.deepEqual(t.statuses(), ["done", "done"], "as the current step, it counts");
  t.runner.stop();
});

test("a step only the learner can check waits for Done, and says so in the bubble", async () => {
  const t = proofSetup("setup", [{ name: "see", check: { kind: "confirm" } }, { name: "b" }]);
  await t.runner.start();
  await wait(30);
  assert.equal(t.runner.view().current?.ask, true);
  assert.equal(t.said.at(-1), `Do see. ${ASK_DONE}`);
  assert.equal(await t.runner.confirm(), true);
  assert.equal(t.runner.view().current?.title, "b");
  t.runner.stop();
});

test("which checks were seen failing is remembered: work done while Gaide was closed still counts as proof", async () => {
  const a = proofSetup("build", [{ name: "one" }, { name: "two" }]);
  await a.runner.start(); // both fail now
  a.runner.stop();
  // Gaide is opened again; meanwhile the learner did both steps.
  const b = proofSetup("build", [], a.db, a.projectId);
  b.done.add("one");
  b.done.add("two");
  await b.runner.start();
  assert.deepEqual(b.statuses(), ["done", "done"]);
  b.runner.stop();
});

test("opened again before an experiment: 'run it again' is not ticked off by the first run (its check depends on order)", async () => {
  const newer = (path: string): Check => ({ kind: "file", path, newerThan: "train.py" });
  const a = proofSetup("build", [{ name: "run", check: newer("run") }, { name: "change" }, { name: "rerun", check: newer("rerun") }]);
  await a.runner.start(); // all fail now
  a.runner.stop();
  // The learner ran the file (the output is newer than the script, for both run checks), then closed Gaide.
  const b = proofSetup("build", [], a.db, a.projectId);
  b.done.add("run");
  b.done.add("rerun");
  await b.runner.start();
  await wait(30);
  assert.deepEqual(b.statuses(), ["done", "todo", "todo"], "the first run counts as the current step; the experiment hasn't happened");
  assert.equal(b.runner.view().current?.title, "change");
  b.runner.stop();
});

test("how long the current step has been current starts again with each new step (a double click is told apart)", async () => {
  const t = proofSetup("setup", [{ name: "see", check: { kind: "confirm" } }, { name: "b", check: { kind: "confirm" } }]);
  await t.runner.start();
  await wait(30);
  assert.ok(t.runner.currentForMs >= 30);
  assert.equal(await t.runner.confirm(), true);
  assert.ok(t.runner.currentForMs < DOUBLE_CLICK_MS);
  t.runner.stop();
});

test("help that fades: other words and no Copy; 'Show me' brings the step back; only a step the learner did counts for their record", async () => {
  const t = setup(["a", "b", "c"], {}, undefined, { a: "npm run dev", b: "npm run dev", c: "git init" });
  const done = new Set<string>(["c"]); // c is already done when its turn comes
  const shown: { text: string; copy?: { text: string; action?: string } }[] = [];
  const passed: { title: string; revealed: boolean }[] = [];
  const runner = new StepRunner({
    db: t.db,
    projectId: t.projectId,
    pointer: { point: async (_tip, text, opts) => void shown.push({ text, copy: opts?.copy }), hide: () => {} },
    locator: { locate: async () => ({ tip: { x: 0, y: 0 } }) },
    checker: async (check) => ({ ok: check.kind === "file" && done.has(check.path), detail: "no", ms: 0 }),
    vars: () => ({ project: "/Users/a/p", home: "/Users/a" }),
    help: (step, revealed) =>
      revealed
        ? null
        : step.title === "a"
          ? { say: "Start it. You know this one: do it from memory", button: "show" }
          : step.title === "b"
            ? { why: "The server shows your page.", button: "copy" }
            : { say: "Gaide can do this for you", button: "do", command: "git init" },
    onPassed: (step, o) => void passed.push({ title: step.title, revealed: o.revealed }),
  });
  await runner.start();
  assert.deepEqual(shown.at(-1), { text: "Start it. You know this one: do it from memory", copy: { text: "", action: "show" } });
  await runner.reveal();
  assert.deepEqual(shown.at(-1), { text: "Do a in ~/p", copy: { text: "npm run dev" } });
  assert.equal(runner.shownInFull, true);
  done.add("a");
  runner.recheck();
  await wait(60);
  // The next step starts without "Show me", with the reason added to its own words.
  assert.equal(runner.shownInFull, false);
  assert.deepEqual(shown.at(-1), { text: "Do b in ~/p. Why: The server shows your page.", copy: { text: "npm run dev" } });
  done.add("b");
  runner.recheck();
  await wait(60);
  assert.equal(runner.view().finished, true); // c was done before its turn: ticked off, and not counted
  assert.deepEqual(passed, [
    { title: "a", revealed: true },
    { title: "b", revealed: false },
  ]);
  runner.stop();
});

test("no Accessibility: the card says so (to offer the fix), and says nothing once it's back", async () => {
  let allowed = false;
  const t = setup(["a"], {}, undefined, {}, {}, undefined, () => (allowed ? { button: "copy" } : { button: "copy", noPermission: true }));
  await t.runner.start();
  assert.equal(t.cards.at(-1)?.noPermission, true);
  allowed = true;
  await t.runner.reshow();
  assert.equal(t.cards.at(-1)?.noPermission, undefined);
  t.runner.stop();
});

test("a step with blanks: the card shows the blanks; 'Show me' shows and copies the full answer", async () => {
  const t = setup(["a"], {}, undefined, { a: "nn.Linear(___, 32)" }, { a: { solution: "nn.Linear(64, 32)" } }, undefined, () => ({ button: "show" }));
  await t.runner.start();
  assert.equal(t.cards.at(-1)?.type, "nn.Linear(___, 32)");
  await t.runner.reveal();
  assert.equal(t.cards.at(-1)?.type, "nn.Linear(64, 32)");
  assert.equal(t.runner.view().current?.copyText, "nn.Linear(64, 32)");
  t.runner.stop();
});

test("a check's hint goes on the card once the learner stops working, not while they type; a fixed line's hint goes", async () => {
  const t = setup(["a"]);
  let hint = "The first layer takes the 64 pixels in.";
  const cards: (StepCard | undefined)[] = [];
  const runner = new StepRunner({
    db: t.db,
    projectId: t.projectId,
    pointer: { point: async (_tip, _text, opts) => void cards.push(opts?.card), hide: () => {} },
    locator: { locate: async () => ({ tip: { x: 0, y: 0 } }) },
    checker: async () => ({ ok: false, detail: hint, hinted: true, ms: 0 }),
    vars: () => ({ project: "/Users/a/p", home: "/Users/a" }),
  });
  await runner.start();
  assert.equal(cards.at(-1)?.hint, undefined, "not before they worked on it");
  runner.recheck(); // the last step's save, seen late: not work on this step
  await wait(HINT_QUIET_MS + 200);
  assert.equal(cards.at(-1)?.hint, undefined, "a save in the step's first moment isn't work on it");
  runner.recheck(); // they saved the file
  await wait(100);
  assert.equal(cards.at(-1)?.hint, undefined, "not while they work");
  await wait(HINT_QUIET_MS + 200);
  assert.equal(cards.at(-1)?.hint, "The first layer takes the 64 pixels in.");
  hint = "The last layer gives one score for each digit.";
  runner.recheck(); // they fixed that line
  await wait(100);
  assert.equal(cards.at(-1)?.hint, undefined, "the old hint no longer fits");
  await wait(HINT_QUIET_MS + 200);
  assert.equal(cards.at(-1)?.hint, "The last layer gives one score for each digit.");
  runner.stop();
});

test("Done on the card: a step not done yet says what is missing at once (no pause, any detail); a done one moves on", async () => {
  const t = setup(["a", "b"]);
  const cards: (StepCard | undefined)[] = [];
  let ok = false;
  const runner = new StepRunner({
    db: t.db,
    projectId: t.projectId,
    pointer: { point: async (_tip, _text, opts) => void cards.push(opts?.card), hide: () => {} },
    locator: { locate: async () => ({ tip: { x: 0, y: 0 } }) },
    checker: async () => ({ ok, detail: "digit.py doesn't have it yet", ms: 0 }),
    vars: () => ({ project: "/Users/a/p", home: "/Users/a" }),
  });
  await runner.start();
  assert.equal(cards.at(-1)?.hint, undefined);
  runner.checkNow();
  await wait(60);
  assert.match(cards.at(-1)?.hint ?? "", new RegExp(`^Gaide doesn't see this yet: .+\\. ${GO_ON.replace(/[?.]/g, "\\$&")}$`), "said now, in the step's own words (the check had none), with no pause");
  // Sure it's right: a second Done goes on anyway. The step counts as skipped, not done.
  runner.checkNow();
  await wait(60);
  assert.equal(runner.view().steps[0].status, "skipped");
  assert.equal(runner.view().current?.title, "b");
  assert.equal(cards.at(-1)?.hint, undefined, "the next step starts fresh");
  // On a step that is done, one Done moves on.
  ok = true;
  runner.checkNow();
  await wait(60);
  assert.equal(runner.view().steps[1].status, "done");
  runner.stop();
});

test("a step Gaide offers to do itself: the bubble stays by the cursor with Gaide's offer, no arrow to the closed app's Dock icon", async () => {
  const targets: Record<string, Located | "throws"> = { a: { missing: "app", appName: "Terminal" } };
  const t = setup(["a"], targets, async (app) => ({ tip: { x: 600, y: 1000 }, text: `Open ${app}: click the ${app} icon in the Dock` }), {}, {}, undefined, () => ({ say: "a. Gaide can do it for you", button: "do", command: "mkdir x", gaide: true }));
  await t.runner.start();
  assert.deepEqual(t.calls.at(-1), { tip: null, text: "a. Gaide can do it for you" });
  t.runner.stop();
});

test("while Gaide runs a step, the card has when it started and about how long it takes; a browser step's card says it's in a browser", async () => {
  const since = Date.now() - 65_000;
  let running = "";
  const t = setup(["a", "chrome.address"], {}, undefined, {}, { a: { estimatedMinutes: 3 } }, undefined, (s) =>
    s.id === running ? { say: "Gaide is doing this step for you (a). It takes about 3 minutes", button: "none", gaide: true, runningSince: since } : null,
  );
  running = t.db.getPlan(t.projectId)!.milestones[0]!.steps[0]!.id;
  await t.runner.start();
  assert.deepEqual(t.cards.at(-1)?.running, { since, minutes: 3 });
  assert.equal(t.cards.at(-1)?.browser, undefined);
  t.done.add("a");
  await t.runner.recheck();
  for (let i = 0; i < 100 && t.cards.at(-1)?.title !== "chrome.address"; i++) await wait(10);
  assert.equal(t.cards.at(-1)?.browser, true);
  assert.equal(t.cards.at(-1)?.running, undefined);
  t.runner.stop();
});

/**
 * A one-step plan whose words name spots (buttons the arrow points at one by one), on a stand-in screen: `up` holds
 * the named buttons showing now, `own` the step's own target. `click` is the learner clicking somewhere.
 */
function spotSetup(bubble: string) {
  const db = new GuideDb(":memory:");
  const projectId = db.createPlan({
    idea: { title: "T", pitch: "p", whyItFits: "", skillsTaught: [], estimatedHours: 1, finishedLooksLike: "", stack: "web" },
    profile: { interests: ["x"], dailyApps: [], skills: [], hoursPerWeek: 2 },
    milestones: [{ title: "Setup", goal: "", kind: "setup", steps: [step("s", { check: { kind: "file", path: "s" }, target: { name: "term" }, bubble })] }],
  });
  const up: Record<string, Located> = {};
  const own: { now: Located } = { now: { tip: { x: 1, y: 1 }, area: { x: 0, y: 0, w: 10, h: 10 } } };
  const pointed: { tip: Point | null; at?: string }[] = [];
  let onClick: ((p: Point) => void) | undefined;
  const runner = new StepRunner({
    db,
    projectId,
    pointer: { point: async (tip, _text, opts) => void pointed.push({ tip, at: opts?.card?.at }), hide: () => {}, celebrate: () => {} },
    locator: { locate: async () => own.now, locateLabel: async (label) => up[label] ?? { missing: "element", appName: "" } },
    checker: async () => ({ ok: false, detail: "not yet", ms: 1 }),
    vars: () => ({ project: "/Users/a/p", home: "/Users/a" }),
    clicks: (fn) => {
      onClick = fn;
      return () => (onClick = undefined);
    },
  });
  return { runner, up, own, pointed, click: (p: Point) => onClick?.(p), listening: () => !!onClick };
}
/** A named button showing at (x, y), 20 × 10 points. */
const shows = (x: number, y: number): Located => ({ tip: { x, y }, area: { x: x - 10, y: y - 5, w: 20, h: 10 } });

test("spots: the arrow starts at the step's own target, then goes to each named button as it comes up", async () => {
  const t = spotSetup("Paste this here and press Return. A window opens: click Install, then Agree");
  await t.runner.start();
  assert.deepEqual(t.pointed.at(-1), { tip: { x: 1, y: 1 }, at: undefined }, "where to paste first: Terminal");
  t.up.Install = shows(100, 100); // the installer's window opened after Return
  await t.runner.reshow();
  assert.deepEqual(t.pointed.at(-1), { tip: { x: 100, y: 100 }, at: "Install" }, "the card marks the chip");
  t.up.Agree = shows(200, 200); // its next page, after the click on Install
  await t.runner.reshow();
  assert.deepEqual(t.pointed.at(-1), { tip: { x: 200, y: 200 }, at: "Agree" });
  t.runner.stop();
  assert.equal(t.listening(), false, "stops listening to clicks");
});

test("spots: when the next button shows all along, the arrow moves on only after a click on the one it points at", async () => {
  const t = spotSetup("Click Downloads, then drag Visual Studio Code onto Applications");
  t.up.Downloads = shows(50, 50);
  t.up["Visual Studio Code"] = shows(300, 300); // already in Finder's Recents
  await t.runner.start();
  assert.deepEqual(t.pointed.at(-1), { tip: { x: 50, y: 50 }, at: "Downloads" }, "a step that starts with a named button starts there");
  await t.runner.reshow();
  assert.equal(t.pointed.at(-1)?.at, "Downloads", "no click yet: it stays");
  t.click({ x: 500, y: 500 }); // somewhere else
  await wait(400);
  assert.equal(t.pointed.at(-1)?.at, "Downloads");
  t.click({ x: 58, y: 48 }); // on Downloads
  await wait(400);
  assert.deepEqual(t.pointed.at(-1), { tip: { x: 300, y: 300 }, at: "Visual Studio Code" });
  t.runner.stop();
});

test("spots: a button that goes away: the one before it, then the step's own target; after the last click, no arrow", async () => {
  const t = spotSetup("Click Downloads, then drag Visual Studio Code onto Applications");
  t.up.Downloads = shows(50, 50);
  await t.runner.start();
  t.up["Visual Studio Code"] = shows(300, 300); // came up after the click on Downloads
  await t.runner.reshow();
  assert.equal(t.pointed.at(-1)?.at, "Visual Studio Code");
  delete t.up["Visual Studio Code"]; // the learner went back a page
  await t.runner.reshow();
  assert.deepEqual(t.pointed.at(-1), { tip: { x: 50, y: 50 }, at: "Downloads" });
  delete t.up.Downloads; // Finder's window closed
  await t.runner.reshow();
  assert.deepEqual(t.pointed.at(-1), { tip: { x: 1, y: 1 }, at: undefined });
  // Back on the last button; it's clicked and goes away (dragged): nothing is left to point at.
  t.up.Downloads = shows(50, 50);
  t.up["Visual Studio Code"] = shows(300, 300);
  await t.runner.reshow();
  assert.equal(t.pointed.at(-1)?.at, "Visual Studio Code");
  t.click({ x: 300, y: 300 });
  delete t.up["Visual Studio Code"];
  await wait(400);
  assert.deepEqual(t.pointed.at(-1), { tip: null, at: undefined });
  t.runner.stop();
});

test("a guess before the step goes on the card, with its choices, in place of the note", async () => {
  const guess = { about: "look.py counts the pictures.", question: "How many?", options: ["About 200", "About 1,800"], picked: null };
  const t = setup(["a"], {}, undefined, {}, {}, undefined, () => ({ button: "copy", why: "Before you start: make a guess in Gaide's window", guess }));
  await t.runner.start();
  const card = t.cards.at(-1)!;
  assert.deepEqual(card.guess, guess);
  assert.equal(card.note, undefined, "the card asks the question itself");
  assert.match(t.calls.at(-1)!.text, /make a guess in Gaide's window/, "the character's bubble still points to the window");
  t.runner.stop();
});

test("typed by the learner: the bubble quotes what to type; the card keeps the step's own words (where, and how), with what to type in its box", async () => {
  const t = setup(["a"], {}, undefined, { a: "ls" }, {}, undefined, () => ({ say: "A: type `ls` yourself, then press Return", stepWordsOnCard: true, button: "none" }));
  await t.runner.start();
  assert.equal(t.calls.at(-1)!.text, "A: type `ls` yourself, then press Return");
  assert.equal(t.cards.at(-1)!.say, "Do a in ~/p");
  assert.equal(t.cards.at(-1)!.type, "ls");
  assert.equal(t.copies.at(-1), undefined, "no Copy: they type it");
  t.runner.stop();
});

test("how the guess went goes on the next step's card, and in one sentence at the end of the character's bubble; Copy stays as it is", async () => {
  const result = { title: "Look at the data", right: true, text: 'You were right. You guessed "About 1,800".' };
  const t = setup(["a"], {}, undefined, { a: "ls" }, {}, undefined, () => ({ button: "copy", result }));
  await t.runner.start();
  assert.deepEqual(t.cards.at(-1)!.result, result);
  assert.equal(t.cards.at(-1)!.type, "ls");
  assert.equal(t.copies.at(-1), "ls");
  // The character's bubble ends with it, in one sentence.
  assert.equal(t.calls.at(-1)!.text, 'Do a in ~/p. Your guess at "Look at the data" was right.');
  t.runner.stop();
});

test("a part's first step says what the part is for; the first build part also says what the project is; other steps don't", async () => {
  const db = new GuideDb(":memory:");
  const projectId = db.createPlan({
    idea: { title: "T", pitch: "Teach your Mac to read digits.", whyItFits: "", skillsTaught: [], estimatedHours: 1, finishedLooksLike: "", stack: "ml" },
    profile: { interests: ["x"], dailyApps: [], skills: [], hoursPerWeek: 2 },
    milestones: [
      { title: "Setup", goal: "First, the tools.", kind: "setup", steps: [step("s1", { check: { kind: "file", path: "s1" } })] },
      { title: "Look", goal: "The data: scans of digits.", kind: "build", steps: ["b1", "b2"].map((n) => step(n, { check: { kind: "file", path: n }, bubble: `Do ${n}` })) },
      { title: "Train", goal: "By the end of this milestone you'll have a model.", kind: "build", steps: [step("c1", { check: { kind: "file", path: "c1" }, bubble: "Do c1" })] },
    ],
  });
  const done = new Set<string>();
  const shown: { text: string; card?: StepCard }[] = [];
  const runner = new StepRunner({
    db,
    projectId,
    pointer: { point: async (_tip, text, opts) => void shown.push({ text, card: opts?.card ?? undefined }), hide: () => {} },
    locator: { locate: async () => ({ tip: { x: 5, y: 5 } }) },
    checker: async (c) => {
      const name = c.kind === "file" ? c.path : "";
      return { ok: done.has(name), detail: "", ms: 1 };
    },
    vars: () => ({ project: "/p" }),
  });
  const at = async (title: string) => {
    for (let i = 0; i < 100 && shown.at(-1)?.card?.title !== title; i++) await wait(10);
    return shown.at(-1)!;
  };
  await runner.start();
  assert.deepEqual((await at("s1")).card!.intro, { part: "Setup", goal: "First, the tools." }, "a setup part: no number, no project");
  done.add("s1");
  runner.recheck();
  const b1 = await at("b1");
  assert.deepEqual(b1.card!.intro, { part: "Part 1 of 2 · Look", goal: "The data: scans of digits.", project: "Teach your Mac to read digits." });
  assert.equal(b1.text, "Do b1. Teach your Mac to read digits. The data: scans of digits.", "the character's bubble ends with it");
  done.add("b1");
  runner.recheck();
  const b2 = await at("b2");
  assert.equal(b2.card!.intro, undefined);
  assert.equal(b2.text, "Do b2");
  done.add("b2");
  runner.recheck();
  assert.deepEqual(
    (await at("c1")).card!.intro,
    { part: "Part 2 of 2 · Train", goal: "By the end of this part you'll have a model.", pause: { done: "Look", minutes: 10 } },
    "after a whole part: a good place to stop, and how long the next part takes",
  );
  runner.stop();
});

/** How many parts (runner.part<n>.test.ts files). */
export const PARTS = 8;

/**
 * How long the slow tests take (ms, measured on an M-series Mac). They are spread over the parts first, so each part
 * takes about as long as the others (every PARTS-th test made parts of 1 to 13 s). Any other test counts as 0.3 s.
 */
const SLOW_MS: Record<string, number> = {
  "a shown target that moves (window dragged, cursor down a line) is followed; small jitter is ignored": 7600,
  "the next step's spot is kept fresh while the guide follows this one: its arrow needs no lookup": 5800,
  "a missing app: the guide points at its Dock icon, then walks to the target once the app opens": 5100,
  "a moved prefetched target never leaves two lookup loops running": 4900,
  "quick looks never leave two loops running, and stop with the step": 4500,
  "a lookup that fails while following a target doesn't stop the guide: it points again once the target is back": 3700,
  "an app opened from Spotlight: no flash at its Dock icon while its window is still coming": 2400,
  "a closed panel: the guide points at what opens it (with its own words), then at the target once it shows": 2200,
  "something to do first (start Claude Code in the project) is said instead of the step, until it's done": 2200,
  "while the window is still being dragged the guide waits; it points once when the window is at rest": 1800,
  "the element is gone (its window closed): looked up at once; an app whose elements never last is followed the slow way": 1700,
  "a slow arrow lookup doesn't hold up the check: the step passes while its arrow is still being found": 1500,
  "a window that is moved and let go: the arrow is back on the target in about half a second, not two": 1500,
  "a target covered by another app's window: point at the way to switch to it, then at the target": 1400,
  "another app comes to the front: the guide looks again at once, not at the next lookup": 1900,
  "a missing app shows the open-app hint near the cursor, then points once the app appears": 1400,
  "an app that isn't open is looked for several times a second: the arrow goes there right after it opens": 1200,
  "checking again never starts a second polling loop": 1100,
  "a check's hint goes on the card once the learner stops working, not while they type; a fixed line's hint goes": 5500,
};

/** Runs part `n` (1 to PARTS): slowest first, each test goes to the part with the least time so far. */
export function runPart(n: number) {
  const load: number[] = Array(PARTS).fill(0);
  const part = new Map<number, number>();
  const bySize = tests.map((t, i) => [i, SLOW_MS[t[0]] ?? 300] as const).sort((a, b) => b[1] - a[1]);
  for (const [i, ms] of bySize) {
    const p = load.indexOf(Math.min(...load));
    part.set(i, p);
    load[p] += ms;
  }
  tests.forEach(([name, fn], i) => part.get(i) === n - 1 && nodeTest(name, fn));
}
