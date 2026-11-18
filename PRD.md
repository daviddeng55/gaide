# PRD: Gaide, an on-screen guide for a first ML project

Version 2 · Nov 17, 2026 · Owner: David

## 1. One line
A Mac app that takes a beginner through their first machine learning projects, step by step. It lives on screen beside them, sets up Python and the ML tools after one approval, shows exactly what to type and where, checks the code, and explains why each step matters, so they actually understand it.

## 2. Problem
1. Beginners who want to learn ML don't know where to start, and the setup (Python, packages, editors) stops them first.
2. When they do start, they copy code or vibe code and don't understand what happened.
3. General screen assistants (like Clicky) start from zero on every question. They don't know the project, the plan, or what the learner just typed.

## 3. Users
Beginners who want to learn machine learning by building, for example first-year CS students like David. They're on a Mac and comfortable installing apps, but new to the terminal, Python environments and ML libraries.

## 4. Product bar (from tester feedback: "only if it's fast, efficient, and looks good")
- Under 0.5s from a step finishing to the next step on screen. Step checks are plain code, not the model, and the next step is prepared ahead of time.
- Under 1.5s to the first words of any AI answer (streamed).
- Zero copy-paste. The user never pastes an error, file, or screenshot.
- Scripted steps (setup and the starter project) use no AI and are instant.
- UI: small and quiet. No big chat window over their code. Smooth motion and a native Mac feel. Blueprint style: numbered callouts, FIG. labels, thin lines, no decoration that carries no meaning.

## 5. Version 1 scope (all in one, then tested)

### 5.1 Projects
- **Starter project (fully scripted, no AI):** the first project for every learner. Every step says what to type, what they should see, and has a code check. It covers pandas, scikit-learn and PyTorch on a small dataset that ships with scikit-learn (no download).
- **Next projects:** after the starter, 2 or 3 quick inputs (interests, hours per week) give 3 beginner ML project cards. Each has a title, a one-line pitch, the time it takes, and what you'll learn. The user picks one or regenerates.
- ML only. No websites, games, apps or Docker.

### 5.2 Editable plan
- 4 to 8 milestones. Each one ends in something visible that works (a printed score, a chart, a trained model).
- Each milestone has steps. The user can reorder, edit, add or delete milestones and steps, before starting and at any time after.
- Editing the plan re-plans everything after that point.
- Stored locally (SQLite).

### 5.3 Fast setup (milestone 0, scripted, no AI)
- One approval installs everything: Python, Jupyter, pandas, scikit-learn and PyTorch, in the project's own environment. No password, no admin rights.
- Gaide also checks for VS Code and Git, and creates the project folder with git init.
- Each part has a check that it worked (for example, `import torch` runs). If one part fails, Gaide says which one and retries only that part.

### 5.4 Step loop
- **Observe:** project files, terminal output, and the macOS accessibility tree (where things are on screen). Use OCR or a screenshot only as a fallback.
- **Decide:** plain rules pick the next step in a scripted project. Gemini Flash-Lite picks the next step and how much hint to give in the other projects.
- **Show:** the guide (5.9) shows the step at the exact spot to click or type.
- **Check:** confirm the step happened (the file has the right lines, the script runs and prints what it should), then move on.

### 5.5 Teaching layer
- **Type it yourself:** the learner types the key lines (the model, the training step). The code check says which line is wrong, with a hint.
- **Why this matters:** every step has one line that says why it is there.
- **Hint ladder:** nudge, then hint, then show.
- **Predict, then check:** before key steps, one short question. After the step, Gaide says how the guess went, using the real result.
- **Explain it back:** one sentence at each milestone, checked by the model.
- **Understanding dial:** Just ship it / Big picture / Line by line.
- **Errors become lessons:** the same error twice triggers an explanation first.
- **Stuck detection:** no progress for 5 minutes, or the same error twice.

### 5.6 Memory
It remembers the plan, progress, what the user understood, and where they got stuck, and resumes exactly where they left off.

### 5.7 Wrap-up
It confirms the project runs and is committed (and pushed to GitHub, if the user wants), and drafts an honest README and resume bullet based only on what the session record shows they did.

### 5.8 Input
- A global hotkey (⌥G) opens a small ask box about the current step and what's on screen.
- Text only in v1. Voice comes later with macOS built-in speech, never paid voice APIs.

### 5.9 The guide (Settings → Guide)
Two guides, one step flow. Both show the same steps, checks and words. Only the look is different.
- **Cursor (default):** a pointer that moves to exactly where to click or type, and a tiny floating card beside it with: (1) the current step, (2) what to type, (3) a "Why this matters" line. When the check passes, the card shows a green check, then the next step slides in.
- **Character (optional):** the 3D person who walks to the spot, points, and says the step in a speech bubble.

## 6. Out of scope for v1
Windows and Linux, non-ML projects, Docker, paid voice, the guide clicking or typing for the user (except setup it was asked to do), accounts and login, payments, and sharing.

## 7. Tools
Every project: VS Code (or Cursor), a terminal (Terminal, iTerm, Warp, Ghostty), Python in the project's `.venv`, Git, and optionally GitHub. Libraries: pandas, scikit-learn, PyTorch, matplotlib, Jupyter. The next projects can use a coding AI in the terminal (Claude Code or Codex) for the plumbing; the learner types the core lines. All stays free: no paid APIs, keys or developer accounts for the learner.

## 8. Tech
- Electron + TypeScript Mac app: one window (Home, New project, the project, Settings) plus the on-screen guide.
- Swift helpers: Vision OCR reused from Gloss; the accessibility tree reader (AX API).
- Gemini Flash-Lite (`gemini-3.5-flash-lite`, set in one config value) through the API, with the key in the macOS Keychain like Gloss (the developer enters it). Use the free tier while developing. Ollama local model as an option.
- SQLite (FTS5) for plan, progress and memory, reused from Gloss.
- Setup uses uv (a single small program) to get Python and the packages fast, without admin rights.

## 9. Reuse
| From | Take |
| --- | --- |
| Gloss | Electron shell, Swift OCR helper, model wrapper, SQLite memory, end-of-session quiz (becomes milestone checkpoints) |
| Buildpath | Plan data format, plan prompts, plan editor UI if it's React |
| New | Guide (cursor and character), accessibility reader, step checker, setup scripts, starter project |

## 10. Cost targets
- The starter project costs $0 (no AI calls, except the ask box).
- About $0.05 per 30-minute session after that, about $1 to $1.50 per active user per month on Flash-Lite.
- $0 during development on the free tier, which uses your data, so it's for your own testing only.

## 11. Success (first testers)
- A tester goes from install to a finished starter project without David helping.
- A tester can explain in their own words what each part of their model does.
- Testers say it was faster than a course or ChatGPT, and ask to use it again.

## 12. Risks
"Why not just follow a tutorial?" Pointing accuracy. Setup failing on an unusual Mac. Screen privacy (the free tier shares data). Building everything before anyone uses it. Finals in December.

## 13. Open questions
The next projects after the starter. When voice comes in.
