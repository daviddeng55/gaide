// Plain-code rules for how a step is worded (no AI): it must say in which app, what to do there with the hands, and
// what shows after. The pre-written steps are tested against these; the plan writer's steps are checked with them
// before a plan is saved (src/core/planner.ts), and what the AI doesn't repair is filled in from the step's own data.
import { commandToCopy } from "../shared/bubble.ts";
import type { TargetRef } from "../shared/plan.ts";

/** A place a beginner can find: an app, or a named part of one. */
const PLACE = /\b(Terminal|VS Code|Cursor|browser|Chrome|Safari|Finder|Xcode|Simulator|Docker Desktop|App Store|Claude Code|Codex|Gaide|notebook|game window|menu bar|Dock)\b/i;
/** Something done with the hands (or the eyes: some steps are "look at the page"). */
const ACTION = /\b(click|double-click|type|paste|press|drag|choose|pick|select|turn on|tick|untick|scroll|look at|read|wait)\b/i;
/**
 * A command, an address or a request is typed (`in backticks`) or pasted: then the step must say to press Return, or a
 * beginner waits for something to happen. (Typing a password into a window that has its own button doesn't count.)
 */
const TYPED = /\bpaste\b|\btype `/i;
/** Two requests to the coding AI in one step: the second one gets lost. */
const TWO_ASKS = /\bask (claude code|codex)\b[\s\S]*\bask (claude code|codex)\b/i;

export type Worded = { instructions: string; expect?: string; bubble: string; target?: TargetRef };

/** The instructions name where it happens: a place every project has, or the app the step's arrow points at ("In Postman, …"). */
function namesPlace(s: Worded): boolean {
  if (PLACE.test(s.instructions)) return true;
  const own = placeOf(s.target);
  return !!own && s.instructions.toLowerCase().includes(own.toLowerCase());
}

/** Why this step's words don't tell a beginner enough, or null when they do. */
export function wordingProblem(s: Worded): string | null {
  if (!namesPlace(s)) return "the instructions don't name the app (and the place in it) where this happens";
  if (!ACTION.test(s.instructions)) return "the instructions don't say what to click, type, paste or press";
  if (TYPED.test(s.instructions) && !/\bReturn\b/.test(s.instructions)) return 'the instructions say to type or paste something but not "press Return"';
  if (TWO_ASKS.test(s.instructions)) return "two requests to the coding AI in one step: make it one";
  if (!s.expect || s.expect.trim().length < 12) return '"expect" doesn\'t say what shows on the screen right after';
  return null;
}

/** How a target's app is named at the start of a sentence ("In Terminal, …"). */
export function placeOf(target: TargetRef | undefined): string | null {
  if (!target) return null;
  if ("app" in target) return target.app;
  if (!("name" in target)) return null;
  const app = target.name.split(".")[0];
  if (target.name === "vscode.panel.terminal" || target.name === "vscode.newTerminal") return "VS Code's terminal (the panel at the bottom)";
  return { terminal: "Terminal", vscode: "VS Code", chrome: "your browser", python: "the window your code opens", docker: "Docker Desktop", xcode: "Xcode", simulator: "the Simulator", finder: "Finder" }[app] ?? null;
}

/**
 * What the AI's repair left open, filled in from the step's own data, so no step reaches the learner without a
 * place and a "you should see": the place comes from the arrow's target, the "expect" from "doneWhen".
 */
export function completeWording<T extends Worded & { doneWhen: string }>(s: T): T {
  const place = namesPlace(s) ? null : placeOf(s.target);
  const start = s.instructions.trim();
  const instructions = place ? `In ${place}: ${/^[A-Z][a-z]/.test(start) && !/^(I|VS|Claude|Codex|Git|GitHub|Docker|Xcode|Chrome|Safari|Finder|Terminal|Python|Node|Next)\b/.test(start) ? start[0].toLowerCase() + start.slice(1) : start}` : s.instructions;
  const expect = s.expect && s.expect.trim().length >= 12 ? s.expect : s.doneWhen;
  return { ...s, instructions, expect };
}

/**
 * Where a command the learner types goes. The Terminal app is busy: the coding AI runs there, and would take a
 * command as a request. So a step that names a command to run (not a request to the coding AI), aimed at the
 * Terminal app, is aimed at VS Code's own terminal instead. Anything else keeps its target.
 */
export function whereTyped(s: { title: string; instructions: string; bubble: string; target?: TargetRef }): TargetRef | undefined {
  const t = s.target;
  if (t && "name" in t && t.name === "terminal.input" && commandToCopy(s)) return { name: "vscode.panel.terminal" };
  return t;
}
