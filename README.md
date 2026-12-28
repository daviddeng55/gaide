# Gaide

A Mac app that takes a beginner from "I'm into X" to a finished, deployed project. It sits on screen beside
them: a small arrow and one short bubble show the next step, plain-code checks notice the moment it's done, and it
explains what Claude Code changed so they understand their own project. Spec: [PRD.md](PRD.md). Build log and
measurements: [PLAN.md](docs/PLAN.md).

## Run it

Needs macOS, Node 26, and Apple's command line tools (for `swiftc`).

```sh
npm install
npm run build:helper   # the Swift accessibility helper (bin/ax-helper)
npm run dev            # the app, with hot reload
```

macOS will ask for **Accessibility** (to point at buttons and read the focused app's text). Launched from a
terminal, the app uses that terminal app's permission.

Then: **Settings** (⌘,) → paste a Gemini API key (saved in the Keychain) or choose a model on this Mac. **New project**
(⌘N) → three answers → pick one of three projects → **Start guiding**. ⌥G anywhere asks about what's on screen.

## Scripts

| Command | What it does |
|---|---|
| `npm test` | Unit and integration tests (`node --test`, about 300 tests in about 9 s, no network except a local server). The runner's timing tests are in `src/core/runner.cases.ts`, run in 8 parts balanced by time (`SLOW_MS`: add a new slow test's time there) |
| `npm run typecheck` | Both TypeScript projects (main/core and windows) |
| `npm run package` | `release/Gaide-darwin-arm64/Gaide.app` and a zip for testers (ad-hoc signed; `GAIDE_SIGN_IDENTITY="Gaide Signing"` signs it with the self-signed certificate, or a Developer ID; see `scripts/package.ts`) |
| `node scripts/bench-steps.ts 30` | Step-to-arrow latency of the runner alone (PRD: under 0.5 s) |
| `node scripts/bench-ai.ts 30 [firstMs]` | Gaide's own share of the wait for a hint's first words (PRD: under 1.5 s), with a stand-in Gemini on this Mac that starts each answer after `firstMs` (700 ms by default) |
| `npm run icon` | Redraw the app icon |

## Development runs

Environment variables for checks that run the real app and quit. Every one of them uses throwaway data (`GAIDE_DB`, or
a temporary database) and never touches the Keychain.

| Variable | Run |
|---|---|
| `GAIDE_SMOKE=<dir>` | Screenshots of Home, New project, Settings, the overlay and the guide character walking, hopping, pointing (plus its CPU) |
| `GAIDE_SMOKE_CARD=<dir>` + `GAIDE_PROJECTS_DIR` | Pictures of the cursor guide's card (lines to type, the green check, the next card), then the starter project through the real runner up to its one-approval setup step |
| `GAIDE_SMOKE_SPEED=<trials>` | Step-to-arrow latency in the real overlay window: from a step's action (a folder made, `git init`) to the arrow's glide and the next card on screen (PRD: under 0.5 s) |
| `GAIDE_GUIDE_DIR=<dir>` | Use the guide character's model files from another folder instead of `resources/guide` |
| `GAIDE_SMOKE_SETUP=<dir>` + `GAIDE_PROJECTS_DIR` | Milestone 0 end to end on this Mac, plus a simulated Claude Code turn |
| `GAIDE_SMOKE_PLAN=<dir>` + `GAIDE_PROJECTS_DIR` + `GAIDE_AI=mock` | Picker → plan → editor → wrap-up, with screenshots |
| `GAIDE_SMOKE_E2E=<dir>` + `GAIDE_PROJECTS_DIR` + `GAIDE_AI=mock` | A whole project, start to finish: plays the user for every step, times each tick, then the finish line and the test report (needs port 3000 free). Add `GAIDE_MOCK_STACK=ml` for the ML project (it installs PyTorch into the throwaway project; add `PIP_NO_CACHE_DIR=1` so pip keeps nothing outside it) |
| `npm run smoke:starter` | The starter smoke below in fresh throwaway folders, with a picture of the card at every step (the folder is in its log lines). Run it from a terminal that has Accessibility to check the arrow too |
| `GAIDE_SMOKE_STARTER=<dir>` + `GAIDE_PROJECTS_DIR` | The starter project, start to finish, no AI and no installs: types each file a line at a time, stands in for Python's output, guesses before each question, times each step (20–110 ms). `GAIDE_STARTER_SHOTS=1`: a picture of the card at every step. `GAIDE_STARTER_LOOK=character`: the character instead of the card. `GAIDE_STARTER_STOP_AT=<step title>` (with `GAIDE_DB`): stop there, run again to check it goes on. `GAIDE_STARTER_LINE_MS`: the pause between saves. `GAIDE_STARTER_PYTHON=<python with pandas, scikit-learn, PyTorch>`: the run steps run the learner's files for real. `GAIDE_STARTER_DO_TOOLS=1`: say yes at the install step, so Gaide runs the real line (launch with `HOME=<a throwaway folder>`: the line puts uv in ~/.local/bin and downloads into ~/.cache) |
| `GAIDE_SMOKE_ASK=<dir>` + `GAIDE_AI=mock` | The ⌥G panel on whatever app is in front |
| `GAIDE_SMOKE_COPY=<dir>` | The bubble's Copy button, clicked with the real mouse over a window that counts clicks (needs Accessibility; the clipboard is put back) |
| `GAIDE_SMOKE_SPACE=1` | The guide's window, taken off screen while the guide is on, comes back by itself |
| `GAIDE_SMOKE_RESUME=1` | Resume-at-launch |
| `GAIDE_BENCH_POINTING=<dir>` | Pointing accuracy in VS Code, Terminal and Chrome (switches apps for ~1 min) |
| `GAIDE_AI=mock` | A pretend AI with canned answers (only with `GAIDE_DB`) |
| `GAIDE_LOOK=glow\|terminal` | Use this look for screenshots (the saved one stays) |

## Where things are

```
helper/ax-helper.swift   accessibility: find elements, hit-test, focused text
src/core/                plain Node, tested with node --test
  ax.ts targets.ts         the helper bridge, named things to point at
  db.ts                    SQLite (plan, progress, event log, AI cache), numbered migrations
  checks/                  plain-code step checks, the user's shell PATH
  setup/milestone0.ts      the scripted setup
  runner.ts                show step → poll check → advance; prefetch; sweep
  observe/                 file watcher, Claude Code hooks, per-turn snapshots
  ai/                      Gemini / mock providers, JSON + streaming client
  prompts/ planner.ts      ideas, plans (with check repair), teaching prompts
  teach.ts memory.ts       explanations, hints, predict, explain-back, stuck rules, what it remembers
  wrapup.ts                session record → README and resume bullet
src/main/                Electron: the window and menus; guide, projects, AI, teach, ask services; dev.ts checks
src/renderer/src/        App shell, pages (Home, NewProject, Project: Now/Plan/Finish, Settings), ui.tsx kit, Overlay, Ask
src/shared/              types and schemas used everywhere (plan format, IPC)
```

Code from [Gloss](../gloss) (Electron shell, providers, Keychain, redaction, migration pattern) and Buildpath
(plan format, prompts, zod → Gemini schema) is noted where it's used.
