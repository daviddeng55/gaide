// The plan after setup: milestones that each end in something visible, steps with a machine-runnable check
// and an arrow target (PRD §5.2, PLAN.md decision 5). Adapted from Buildpath's lib/prompts/plan.ts.
import type { Milestone, Plan, Profile, ProjectIdea } from "../../shared/plan.ts";
import type { StackId } from "../../shared/stacks.ts";
import { startedState } from "../setup/start.ts";
import { STACKS, stackText } from "../stacks.ts";
import { AUDIENCE, DATA_NOT_INSTRUCTIONS, describeProfile, scopeFor, targetList } from "./shared.ts";

const checkRules = (stack: StackId) => `Every step has a "check": a test the app runs by itself, in plain code, to see the step is done. Pick the simplest one that really proves it. Use only these kinds ({project} is the project folder, {home} the home folder):
- {"kind": "file", "path": "{project}/README.md", "contains": "## Run it"}  (a file exists; "contains" is an optional regular expression)
- {"kind": "http", "url": "http://localhost:3000", "contains": "Climbing log"}  (a page answers, while something should be running)
- {"kind": "git", "is": "hasCommits"}  ("is" is one of: repo, hasCommits, hasRemote, clean, pushed)
- {"kind": "command", "argv": ["git", "grep", "--untracked", "-q", "-e", "def score", "--", "*.py"]}  (a command succeeds; this one: some file in the project contains a pattern. The first word must be one of: node, npm, git, gh, claude, python3, .venv/bin/python, docker, xcodebuild, swift. Never npx, pip, echo or a shell. Don't run the learner's program itself: it may open a window or never stop)
- {"kind": "app", "names": ["Visual Studio Code"]}  (an app is installed)
For this kind of project:
${STACKS[stack].checks}
Never use a check that can't be true until the step is done, and never one that's already true before it.`;

const planRules = (stack: StackId) => `Structure:
- Setup AND the project's start are ALREADY DONE by pre-written steps: VS Code, GitHub, Claude Code and the tools this kind of project needs are installed, and this is there when your first step begins:
  ${startedState(stack).replace(/\n/g, "\n  ")}
  Never repeat any of it: no step creates the project, installs those tools, starts Claude Code, opens VS Code or makes the first commit.
- 3 to 7 milestones. Each has a "title" and a "goal" starting with "By the end of this milestone you'll have" naming something they can SEE working.
- The first milestone turns that starter into the first visible piece of THEIR project.
- ${STACKS[stack].last}
- 5 to 12 steps per milestone. Keep steps SMALL: one action each, about 5 to 15 minutes for a beginner. Split a big step into smaller ones: ask Claude Code for one thing, then run it or look at it, then commit, as separate steps. Never put two requests to Claude Code in one step.

How they build: they ask Claude Code to write the code, then look at what changed. So steps are things THEY do: give Claude Code a clear request, run a command, look at the page, commit. Never paste code into the plan.

Every step needs:
- "title": short, starts with a verb.
- "instructions": ONE clear action, plain words; commands and file names in \`backticks\`. When they should ask Claude Code for something, say what to ask for (the app writes the exact prompt later).
- "whyItMatters": the idea they're learning, in a sentence.
- "doneWhen": something they can see or run.
- "estimatedMinutes": realistic for a beginner.
- "searchTerms": 1 to 3 things to search for. Never URLs.
- "check": see the check rules.
- "target": where the on-screen arrow points while they do this step: the app they'll be looking at. One of the names below, "app:<App Name>", or "none".
- "bubble": the one short line shown next to the arrow, under 90 characters, imperative ("Ask Claude Code to add the form").

${checkRules(stack)}

Arrow targets:
${targetList(stack)}`;

export function planSystem(stack: StackId): string {
  return `You write build plans for an app that guides a beginner, on screen, from an empty folder to a finished, shared project they understand.

${AUDIENCE}

${stackText(stack)}

${scopeFor(stack)}

${planRules(stack)}

Time: the "estimatedMinutes" of all steps together must come to about the target in the request (within 20 percent).

${DATA_NOT_INSTRUCTIONS}`;
}

export function planPrompt(idea: ProjectIdea, profile: Profile): string {
  const minutes = Math.round(idea.estimatedHours * 60);
  return [
    "Write the build plan for this project.",
    `PROJECT\nTitle: ${idea.title}\nPitch: ${idea.pitch}\nSkills: ${idea.skillsTaught.join(", ")}\nWhen it's finished: ${idea.finishedLooksLike}`,
    `TARGET TOTAL TIME: about ${minutes} minutes, between ${Math.round(minutes * 0.8)} and ${Math.round(minutes * 1.2)}.`,
    `THE PERSON\n${describeProfile(profile)}`,
  ].join("\n\n");
}

/** A compact outline of the plan so far, for re-planning. */
export function outline(milestones: Milestone[]): string {
  return milestones
    .map((m, i) => {
      const steps = m.steps.map((s) => `   - ${s.status === "done" ? "(done) " : s.status === "skipped" ? "(skipped) " : ""}${s.title}`).join("\n");
      return `${i + 1}. ${m.title}${m.kind === "setup" ? " (setup)" : ""}\n${steps}`;
    })
    .join("\n");
}

/** PRD §5.2: editing re-plans everything after that point. */
export function replanPrompt(plan: Plan, afterIndex: number, note: string): string {
  const kept = plan.milestones.slice(0, afterIndex + 1);
  return [
    `Re-plan this project from milestone ${afterIndex + 2} on. Milestones 1 to ${afterIndex + 1} stay exactly as they are (below), and so does finished work anywhere.`,
    `PROJECT\nTitle: ${plan.idea.title}\nPitch: ${plan.idea.pitch}\nWhen it's finished: ${plan.idea.finishedLooksLike}`,
    `THE PLAN SO FAR\n${outline(plan.milestones)}`,
    `WHAT STAYS\n${outline(kept)}`,
    note.trim() ? `WHAT THEY WANT CHANGED (their words)\n"${note.trim().slice(0, 500)}"` : "They edited the plan; make the rest fit with their edits.",
    `Write only the NEW milestones that come after milestone ${afterIndex + 1}. Still end the way the rules say: ${STACKS[plan.idea.stack].last}`,
  ].join("\n\n");
}
