# PRD: On-screen project guide (working name: TBD)

Version 1 · Nov 11, 2026 · Owner: David

## 1. One line
A Mac app that takes a beginner from "I'm into X" to a finished, deployed project. It lives on screen beside them, gets their tools set up, lets them vibe code with Claude Code, and explains what got built so they actually understand it.

## 2. Problem
1. People don't build because they don't know what to build.
2. When they do build, they vibe code and don't understand what happened.
3. General screen assistants (like Clicky) start from zero on every question. They don't know the project, the plan, or what the AI just changed.

## 3. Users
Beginner and early CS students (for example, first-year Waterloo) who want a real resume project. They're on a Mac and comfortable installing apps, but new to the terminal, Git and deploying.

## 4. Product bar (from tester feedback: "only if it's fast, efficient, and looks good")
- Under 0.5s from a step finishing to the next arrow appearing. Step checks are plain code, not the model, and the next step is prepared ahead of time.
- Under 1.5s to the first words of any AI answer (streamed).
- Zero copy-paste. The user never pastes an error, file, or screenshot.
- Scripted steps (setup) use no AI and are instant.
- UI: one small arrow and one short bubble. No big chat window over their code. Smooth motion and a native Mac feel. Match one reference app (pick Raycast or Clicky's cursor).

## 5. Version 1 scope (all in one, then tested)

### 5.1 Project picker
- 2 or 3 quick inputs: interests, apps they use daily, hours per week.
- It shows 3 project cards. Each has a title, a one-line pitch, a picture or mock of the finished thing, the time it takes, and what you'll learn.
- The user picks one or regenerates.

### 5.2 Editable plan
- 4 to 8 milestones. Each one ends in something visible that works.
- Each milestone has steps. The user can reorder, edit, add or delete milestones and steps, before starting and at any time after.
- Editing the plan re-plans everything after that point.
- Stored locally (SQLite).

### 5.3 Guided setup (milestone 0, scripted, no AI)
Node, Git, a GitHub account, VS Code, Claude Code install and sign-in, and a project folder with git init. Each step has an arrow on the right spot and a check that it worked (for example, `node -v` returns a version).

### 5.4 Step loop
- **Observe:** project files, terminal output, `git diff` (what Claude Code changed), and the macOS accessibility tree (button positions). Use OCR or a screenshot only as a fallback.
- **Decide:** Gemini Flash-Lite picks the next step and how much hint to give.
- **Show:** arrow plus bubble in a see-through, always-on-top, click-through overlay.
- **Check:** confirm the step happened (file exists, command succeeded, page returns 200, test passes), then move on.

### 5.5 Teaching layer
- **Explain each change:** after Claude Code edits files, it says in plain words what changed, where, and why, with an arrow on the file.
- **Prompt help:** turns the current milestone into a small, clear prompt for Claude Code (copied with one click, or shown for the user to type).
- **Hint ladder:** nudge, then hint, then show.
- **Predict before you run:** one quick question.
- **Explain it back:** one sentence at each milestone, checked by the model.
- **Understanding dial:** Just ship it / Big picture / Line by line.
- **Errors become lessons:** the same error twice triggers an explanation first.
- **Stuck detection:** no progress for 5 minutes, or the same error twice.

### 5.6 Memory
It remembers the plan, progress, what the user understood, and where they got stuck, and resumes exactly where they left off.

### 5.7 Wrap-up
It confirms the project is deployed with a live link, and drafts an honest README and resume bullet based only on what the session record shows they did.

### 5.8 Input
- A global hotkey to ask a question about what's on screen.
- Text only in v1. Voice comes later with macOS built-in speech, never paid voice APIs.

## 6. Out of scope for v1
Windows and Linux, paid voice, the guide clicking or typing for the user, accounts and login, payments, and sharing.

## 7. Supported kinds of project
Every project: VS Code (or Cursor), a terminal (Terminal, iTerm, Warp, Ghostty), a browser (Chrome, Safari, Edge,
Brave, Firefox, Arc), a coding AI in the terminal (Claude Code or Codex, picked per project), Git and GitHub. Each idea picks one kind (`src/shared/stacks.ts`, `src/core/stacks.ts`):
- **Website:** Next.js, deployed on Vercel.
- **Python program:** a terminal program.
- **Data and charts:** pandas and matplotlib in a Jupyter notebook.
- **Data web app:** Streamlit, deployed on Streamlit Community Cloud.
- **Game:** pygame, in its own window.
- **Server in Docker:** FastAPI in a container, with Docker Desktop.
- **iPhone app:** SwiftUI in Xcode and the Simulator.
- **Chrome extension:** plain JavaScript, loaded unpacked.

Each kind has its own scripted tool steps after the common setup (Node, Python, Docker Desktop, Xcode, Chrome), its own
check rules and its own arrow targets. The arrow can also point at any app's window by its name. All kinds stay free:
no paid APIs, keys or developer accounts.

## 8. Tech
- Electron + TypeScript Mac app: one window (Home, New project, the project, Settings) plus the on-screen arrow and bubble.
- Swift helpers: Vision OCR reused from Gloss; the accessibility tree reader (AX API) is new.
- Gemini Flash-Lite (`gemini-3.5-flash-lite`, set in one config value) through the API, with the key in the macOS Keychain like Gloss (the developer enters it). Use the free tier while developing. Ollama local model as an option.
- SQLite (FTS5) for plan, progress and memory, reused from Gloss.
- The plan format and prompts are adapted from Buildpath.

## 9. Reuse
| From | Take |
| --- | --- |
| Gloss | Electron shell, Swift OCR helper, model wrapper, SQLite memory, end-of-session quiz (becomes milestone checkpoints) |
| Buildpath | Plan data format, plan prompts, plan editor UI if it's React |
| New | Overlay, accessibility reader, step checker, git diff explainer, setup scripts |

## 10. Cost targets
- About $0.05 per 30-minute session, about $1 to $1.50 per active user per month on Flash-Lite (about 60 calls per session, about 3.5k input tokens per call).
- $0 during development on the free tier, which uses your data, so it's for your own testing only.
- Users pay for their own Claude Code plan. That's friction to watch.

## 11. Success (first testers)
- A tester goes from install to a deployed project without David helping.
- A tester can explain in their own words what each part of their project does.
- Testers say it was faster than using ChatGPT or Clicky, and ask to use it again.

## 12. Risks
"Why not just use Claude Code alone?" Pointing accuracy. Screen privacy (the free tier shares data). Building everything before anyone uses it. Finals in December.

## 13. Open questions
App name. Exact first project. When voice comes in.
