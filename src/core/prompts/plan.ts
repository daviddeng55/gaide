// The plan after setup: milestones that each end in something visible, steps with a machine-runnable check
// and an arrow target (PRD §5.2, docs/log/PLAN.md decision 5). Adapted from Buildpath's lib/prompts/plan.ts.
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
A check must be false before the step and true after it. One that is already true before the step proves nothing: the app then can't tell when the step is done and has to ask the learner. Example: once the project runs, {"kind": "http", "url": "http://localhost:3000"} is always true, so a step that changes the page needs "contains" with words the page shows only after that step, or a file check on the code that was added.`;

const planRules = (stack: StackId) => `Structure:
- Setup AND the project's start are ALREADY DONE by pre-written steps: VS Code, GitHub, Claude Code and the tools this kind of project needs are installed, and this is there when your first step begins:
  ${startedState(stack).replace(/\n/g, "\n  ")}
  Never repeat any of it: no step creates the project, installs those tools, starts Claude Code, opens VS Code or makes the first commit.
- 3 to 7 milestones. Each has a "title" and a "goal" starting with "By the end of this milestone you'll have" naming something they can SEE working.
- The first milestone turns that starter into the first visible piece of THEIR project.
- ${STACKS[stack].last}
- 5 to 12 steps per milestone. Keep steps SMALL: one action each, about 5 to 15 minutes for a beginner. Split a big step into smaller ones: ask Claude Code for one thing, then commit, as separate steps.

How they build: they ask Claude Code to write the code, then read what changed. So steps are things THEY do: give Claude Code a clear request, run the project, commit. Never paste code into the plan.

Where things happen (the pre-written start set this up; keep to it):
- Claude Code runs in the Terminal app: every "Ask Claude Code to …" step happens there (target "terminal.input"). Claude Code also runs commands when asked: it installs a package, makes a commit, creates files. Prefer "Ask Claude Code to …" over a command the learner types.
- A command the learner types (only to run or restart the project, or a sign-in a tool asks for) goes in VS Code's terminal, the panel at the bottom of VS Code (target "vscode.panel.terminal"). Never in the Terminal app: Claude Code is open there and would take the command as a request. If a server already runs in VS Code's terminal, the instructions first say to click the **+** at the top right of that panel for a second terminal.
- Files are read in VS Code (target "vscode.explorer"); the result shows in the browser, the game window or the Simulator.
- Putting the project on GitHub is done in VS Code: click **Source Control** in the bar on the left (target "vscode.sourceControl"), then **Publish Branch** (VS Code may name it **Publish to GitHub**), and choose the public repository in the list that opens; VS Code signs in to GitHub in the browser. Never the \`gh\` command, never a token, never \`git remote add\` typed by hand.

Every step is ONE action in ONE place. A beginner follows it word for word. Every step needs:
- "title": short, starts with a verb.
- "instructions": 2 to 4 short sentences. The first one names the app and the exact place in it ("In Terminal, where Claude Code is open, click the line you type on", "In VS Code, click page.tsx in the file list on the left", "In your browser, click the reload button at the top left"). Then the exact thing to click, type or press: names of buttons and menus in **bold**, as the app shows them; commands and file names in \`backticks\`; after anything typed or pasted, "press Return". If the app asks something right after (a permission, a question), say what to answer. When they ask Claude Code for something, say what to ask for in plain words (the app writes the exact prompt, with a Copy button).
- "expect": what shows on the screen right after, when it worked: the words that appear, the file that shows up in the file list, what changes on the page. One or two sentences they can compare with their screen. Never "it works".
- "whyItMatters": the idea they're learning, in a sentence.
- "doneWhen": something they can see or run.
- "estimatedMinutes": realistic for a beginner.
- "searchTerms": 1 to 3 things to search for. Never URLs.
- "check": see the check rules.
- "target": where the on-screen arrow points while they do this step: the place the instructions name. One of the names below, "app:<App Name>", or "none".
- "bubble": the one short line shown next to the arrow, under 110 characters: the place and the action ("Ask Claude Code here to add the form: paste the prompt, press Return").

No gaps between steps:
- Each step starts where the one before it ended. When the next action is in another app, that step's instructions begin with that app.
- Never a step that only looks at something ("Check the page", "See the result"). What they should see goes in "expect" of the step that made it.
- Never two requests to Claude Code in one step. After a request that changes the project, a later step commits it ("Ask Claude Code to commit with the message …").
- Use nothing that an earlier step didn't install or set up. An account or a sign-in that a step needs (Vercel, Streamlit Community Cloud) is a step of its own, before it.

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
