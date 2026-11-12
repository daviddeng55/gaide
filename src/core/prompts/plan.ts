// The plan after setup: milestones that each end in something visible, steps with a machine-runnable check
// and an arrow target (PRD §5.2, PLAN.md decision 5). Adapted from Buildpath's lib/prompts/plan.ts.
import type { Milestone, Plan, Profile, ProjectIdea } from "../../shared/plan.ts";
import { AUDIENCE, DATA_NOT_INSTRUCTIONS, describeProfile, SCOPE_RULES, STACK, targetList } from "./shared.ts";

const CHECK_RULES = `Every step has a "check": a test the app runs by itself, in plain code, to see the step is done. Pick the simplest one that really proves it. Use only these kinds ({project} is the project folder):
- {"kind": "file", "path": "{project}/app/page.tsx", "contains": "Climbing log"}  (a file exists; "contains" is an optional regular expression)
- {"kind": "http", "url": "http://localhost:3000", "contains": "Climbing log"}  (a page answers; use this when the dev server should be running)
- {"kind": "http", "url": "{liveUrl}", "contains": "Climbing log"}  (the deployed site; {liveUrl} is its address, which the learner gives the app)
- {"kind": "git", "is": "hasCommits"}  ("is" is one of: repo, hasCommits, hasRemote, clean, pushed)
- {"kind": "command", "argv": ["npm", "run", "build"]}  (a command succeeds; the first word must be one of: node, npm, git, gh, claude, vercel. Never npx, echo or a shell. Use rarely: it's slow)
- {"kind": "app", "names": ["Visual Studio Code"]}  (an app is installed)
Never use a check that can't be true until the step is done, and never one that's already true before it.`;

const PLAN_RULES = `Structure:
- Setup (tools, GitHub, Claude Code, an empty project folder with git init) is ALREADY DONE. Don't repeat it.
- 3 to 7 milestones. Each has a "title" and a "goal" starting with "By the end of this milestone you'll have" naming something they can SEE working.
- The first milestone creates the Next.js app in the existing project folder and shows it at localhost:3000.
- The last milestone pushes to GitHub and deploys on Vercel, ending with a live link.
- 3 to 8 steps per milestone, each small enough for one sitting.

How they build: they ask Claude Code to write the code, then look at what changed. So steps are things THEY do: give Claude Code a clear request, run a command, look at the page, commit. Never paste code into the plan.

Every step needs:
- "title": short, starts with a verb.
- "instructions": ONE clear action, plain words; commands and file names in \`backticks\`. When they should ask Claude Code for something, say what to ask for (the app writes the exact prompt later).
- "whyItMatters": the idea they're learning, in a sentence.
- "doneWhen": something they can see or run.
- "estimatedMinutes": realistic for a beginner.
- "searchTerms": 1 to 3 things to search for. Never URLs.
- "check": see the check rules.
- "target": where the on-screen arrow points while they do this step, one of the names below, or "none".
- "bubble": the one short line shown next to the arrow, under 90 characters, imperative ("Ask Claude Code to add the form").

${CHECK_RULES}

Arrow targets:
${"{TARGETS}"}`;

export function planSystem(): string {
  return `You write build plans for an app that guides a beginner, on screen, from an empty folder to a deployed project they understand.

${AUDIENCE}

${STACK}

${SCOPE_RULES}

${PLAN_RULES.replace("{TARGETS}", targetList())}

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
    `Write only the NEW milestones that come after milestone ${afterIndex + 1}. Still end with pushing to GitHub and deploying on Vercel.`,
  ].join("\n\n");
}
