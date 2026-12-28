# Product

<!-- impeccable:product-schema 1 -->

Product facts for design work. Written from [PRD.md](../PRD.md) (version 1, Nov 11, 2026). The PRD is the source: if the two do not agree, the PRD is correct.

## Platform

web

(Gaide is a Mac app. Its windows are web pages in Electron, so the design language is web, made to feel at home on a Mac.)

## Users

Beginner and early CS students (for example, first-year Waterloo) who want a real resume project. They use a Mac. They can install apps. They are new to the terminal, Git and deploying.

## Product Purpose

Gaide takes a beginner from "I'm into X" to a finished, deployed project. It stays on screen beside them, sets up their tools, lets them build with Claude Code, and explains what was built so that they understand it.

Success with the first testers:

- A tester goes from install to a deployed project without help from David.
- A tester can explain in their own words what each part of their project does.
- Testers say it was faster than ChatGPT or Clicky, and ask to use it again.

## Positioning

General screen assistants start from zero on every question. Gaide knows the project, the plan, and what the AI changed last.

## Operating Context

- The user works in VS Code (or Cursor), Terminal, a browser, Claude Code, GitHub and Vercel. Gaide's guide (an arrow and a short bubble) points at things in those apps.
- The app window has four pages: Home, New Project, the project, Settings.
- Home is where the user comes back: continue the current project, or start a new one.
- ⌥G in any app opens a small panel to ask about what is on screen.

## Capabilities and Constraints

- **Words the product uses:** project, plan, milestone, step, guide, "Continue", "You are here".
- **Speed:** under 0.5 s from a step finishing to the next arrow. Under 1.5 s to the first words of an AI answer.
- **No copy-paste:** the user never pastes an error, a file or a screenshot.
- **Plain code before AI:** step checks and setup are plain code. Setup uses no AI.
- **Small on screen:** one small arrow and one short bubble. No big chat window over the user's code.
- **Version 1 only:** Mac, text input, one stack (a web project such as Next.js). No accounts, payments or sharing.
- **Not decided:** the final app name (working name: Gaide), the exact first project, when voice comes in.

## Brand Commitments

- Tester feedback sets the bar: "only if it's fast, efficient, and looks good".
- Copy is in plain words and sounds like a person.
- Smooth motion that costs nothing when the window is hidden.

## Evidence on Hand

- Real: the user's own projects, plans, steps and progress (local SQLite).
- None: testimonials, customer names, usage numbers. Do not invent them.

## Product Principles

1. The next step is always visible. The user must never ask "what now?".
2. Fast first. A slow guide is worse than no guide.
3. Explain, do not only do. The user must understand what was built.
4. Stay small. The user's own work has the screen.
5. Honest record. The README and resume line say only what the user did.
