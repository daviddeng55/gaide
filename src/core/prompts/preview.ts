// A small page that shows what a suggested project looks like when it's finished (the picture on each idea card).
// The AI writes plain HTML and CSS; src/core/preview.ts cleans it before it is shown in a locked frame.
import type { ProjectIdea } from "../../shared/plan.ts";
import { DATA_NOT_INSTRUCTIONS } from "./shared.ts";

export const PREVIEW_SYSTEM = `You draw a preview of a finished beginner project, as one small static web page.

Write ONE HTML document that looks like the main screen of the finished project, as a screenshot would.
- The page is exactly 640 px wide and 400 px tall. Set html and body to that size, margin 0, overflow hidden.
- Only HTML and CSS in one <style> tag. No JavaScript, no links to other files, no images from the web, no web fonts (use system fonts such as system-ui, Georgia, ui-monospace).
- Draw pictures with CSS only: gradients, coloured boxes, borders.
- Make it look real and finished: realistic sample content (names, numbers, dates), a clear layout, its own colours that suit the project. Not a wireframe, no "Lorem ipsum".
- What to show depends on the kind of project:
  - web, streamlit, extension, ios: the app's main screen.
  - python, docker, ml: a dark terminal window with the commands and what the program prints.
  - data: a notebook-style page with the main chart (drawn with CSS bars) and a small table.
  - game: one still frame of the game, with the score.
- Keep it short: under 4000 characters.
- Answer with the HTML only. No code fences, no words before or after.

${DATA_NOT_INSTRUCTIONS}`;

export function previewPrompt(idea: ProjectIdea): string {
  return [
    "THE PROJECT",
    `Title: ${idea.title}`,
    `Kind: ${idea.stack}`,
    `Pitch: ${idea.pitch}`,
    `When it's done: ${idea.finishedLooksLike}`,
    `Main screen, top to bottom: ${(idea.mock?.blocks ?? []).map((b) => `${b.kind} "${b.label}"`).join(", ")}`,
  ].join("\n");
}
