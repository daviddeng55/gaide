# PLAN (Gaide)

How v1 (see [PRD.md](../PRD.md)) gets built: what is reused, where things live, and the build order.

## Decisions (2026-11-12)

1. Model: `gemini-3.5-flash-lite`, set in one config value (`src/shared/config.ts`).
2. Gemini key: macOS Keychain, like Gloss. Never in `.env`, settings files, logs or the repo.
3. The accessibility (AX) helper is new work (Gloss only has screen capture + OCR). PRD §8 fixed.
4. Feel: Clicky-style. A small arrow near the cursor with one short bubble, quiet and smooth.
5. Every plan step has a machine-runnable `check`, next to Buildpath's human-readable `doneWhen`.

## Reuse

**From Gloss** (`~/Desktop/gloss`, MIT, copied not linked)

| Take | Notes |
|---|---|
| Electron shell: `electron.vite.config.ts`, menu-bar tray, `main/windows.ts`, sandboxed preload | Electron 44, electron-vite 5, React 19, Tailwind 4, `node:sqlite` |
| `core/provider.ts` | Gemini (SSE streaming, structured output, minimal thinking), Ollama, Mock |
| `core/db.ts` migration pattern | Numbered migrations, backup before upgrade, rollback on failure, FTS5 + triggers |
| `helper/vision-helper.swift` + `core/helper.ts` | Capture + OCR, fallback only |
| `core/keychain.ts` | Key in the login Keychain via `/usr/bin/security` |
| `core/learner.ts` | Mastery from evidence, fades over time ("what the user understood") |
| `core/buddy.ts` trigger rules | Basis for stuck detection |
| Buddy explanation verdicts, `main/review.ts` | Explain-it-back, milestone checkpoints |
| `core/redact.ts` | Redact before anything goes to Gemini |

**From Buildpath** (`~/Desktop/buildpath`)

| Take | Notes |
|---|---|
| `lib/types.ts`, `lib/schemas.ts` | Plan format + zod validation (extended with `check` and `target`) |
| `lib/prompts/ideas.ts`, `plan.ts`, `shared.ts` | Idea + plan prompts |
| `lib/ai-json-schema.ts` | zod → Gemini schema, with the nested-list fix |
| `lib/coach-levels.ts` | 4 levels → PRD's 3 (nudge, hint, show) |
| `components/plan/*`, `ideas/idea-card.tsx` | Next.js + shadcn, display-only: port and add editing |

## Folder structure

```
PROJECTX/
├─ helper/                    Swift, built into bin/ (gitignored)
│  ├─ vision-helper.swift     ← Gloss (OCR fallback)
│  └─ ax-helper.swift         NEW: element frames from the accessibility tree
├─ src/
│  ├─ shared/                 types + zod schemas, used everywhere
│  │  ├─ config.ts            model ID and other single values
│  │  ├─ plan.ts              ← Buildpath format + `check` + `target`
│  │  └─ ipc.ts               window ↔ main contract
│  ├─ core/                   plain Node, no Electron, node --test
│  │  ├─ db.ts                ← Gloss migration pattern
│  │  ├─ ai/                  provider ← Gloss, gemini-schema ← Buildpath
│  │  ├─ prompts/             ideas, plan, replan ← Buildpath; explain-diff, prompt-help, hint, check-back, readme
│  │  ├─ plan/                edit (reorder/add/delete, re-plan from a point), progress
│  │  ├─ checks/              plain-code checks: command, file, http, git
│  │  ├─ setup/               milestone 0 script
│  │  ├─ observe/             fs-watch, git-diff, claude-hooks, shell-hook, ax, vision ← Gloss
│  │  ├─ loop/                observe → decide → show → check, prefetch, stuck
│  │  └─ teach/               learner ← Gloss, ladder, errors, dial
│  ├─ main/                   tray, hotkey, overlay window, IPC
│  ├─ preload/
│  └─ renderer/src/           Overlay (arrow + bubble), Picker, PlanEditor, Ask, Wrapup, Settings
└─ scripts/                   pointing benchmark, latency benchmark, demo DB
```

Observation channels beyond the PRD: **Claude Code hooks** in the learner's project (PostToolUse on edits, Stop when a turn ends) so the app knows the moment files changed; a **zsh hook** (installed in setup, with consent) logging each command and its exit code.

## Build order

1. **Skeleton.** Gloss shell, features stripped. Menu-bar app launches; typecheck + tests pass.
2. **Overlay + pointing.** Click-through, always-on-top overlay with arrow + bubble; AX helper finds real elements in VS Code, Terminal, Chrome. Measure accuracy (below).
3. **Data layer.** Plan format with `check` + `target`, SQLite migrations, event log.
4. **Step checker + milestone 0.** Scripted setup, no AI. *Checkpoint: a tester goes from install to a ready project folder.*
5. **AI layer.** Provider + schema converter; benchmark first words < 1.5 s.
6. **Picker + plan editor.** Buildpath prompts and UI, plus editing and re-plan from here.
7. **Step loop.** Watchers, Flash-Lite decide, prefetch, check → advance. Measure < 0.5 s.
8. **Teaching layer.** Explain each change, prompt help, ladder, errors → lessons, stuck detection, predict, explain back, dial.
9. **Memory + resume.**
10. **Hotkey ask.**
11. **Wrap-up.** Vercel link returns 200; README + resume bullet from the session record.
12. **Polish + full tester run.**

## Status

| Step | State |
|---|---|
| 1 Skeleton | done: menu bar app (tray icon, popover), Electron 44.9.3, typecheck + tests + launch smoke test |
| 2 Overlay + pointing | done: AX helper, click-through overlay (arrow + bubble), 27/27 targets on target |
| 3 Data layer | done: plan format with `check` + `target` (zod), SQLite migrations, editing ops, event log with full-text search |
| 4 Step checker + milestone 0 | done: plain-code checks, 9-step scripted setup, step runner with prefetch, popover; step-to-arrow median 136 ms, max 252 ms |
| 5 AI layer | built: Gemini + Ollama providers, JSON with one corrected retry, streaming with timing, Keychain key in Settings, speed test. **Gemini speed not measured yet** (needs David's key) |
| 6 Picker + plan editor | built: 3 inputs → 3 cards with a wireframe, regenerate/tweak, pick → plan after setup; editor (edit, reorder, add, delete, re-plan after a milestone). Tried with a pretend AI and a local model; **not yet with Gemini** |
| 7 Step loop | done: observe (file watcher, Claude Code hooks, before/after snapshots of each Claude turn), decide (in plain code: a sweep ticks off steps done ahead), show, check → advance |
| 8 Teaching layer | built: explain each change (arrow on the file), Claude Code prompt per step, nudge → hint → show, predict, explain-back, dial, stuck detection (5 quiet minutes; the same error after a new attempt). Tried end to end with the pretend AI; **not yet with Gemini** |
| 9 Memory + resume | done: guiding resumes at the same step after a restart; a rule-based memory (understood / found hard / needed most help / errors met) feeds every teaching prompt and shows in the plan window |
| 10 Hotkey ask | done: ⌥G opens a panel by the cursor; the focused app's text (e.g. a Terminal error) goes to the AI with the question, nothing pasted; follow-ups keep the thread |
| 11 Wrap-up | done: live link checked (and used for `{liveUrl}` checks), README + resume bullet drafted only from the session record, saved into the project (never overwriting without asking) |
| 12 Polish + tester run | polish done (app icon, repo README, hotkey shown in Settings, all checks re-run on the packaged app). **The tester run needs David**: a Gemini key, then a beginner (or a fresh macOS account) from install to a live link |

## Pointing accuracy (step 2)

Measured 2026-11-12 on a MacBook Air (macOS 26.6.2, built-in display, 1470×956 points, dark mode, one display) with
`GAIDE_BENCH_POINTING=<dir> npx electron-vite preview`. For each named target in `src/core/targets.ts` the benchmark
brings the app forward, finds the element in the accessibility tree, asks macOS what is really under the arrow's
tip (hit test), then shows the arrow and screenshots it. Every screenshot was also checked by eye.

| App | On target (hit test) | Checked by eye | First lookup | Later lookups (median) |
|---|---|---|---|---|
| VS Code 1.143.1 | 12 / 12 | 12 / 12 | 367 ms | 74 ms |
| Terminal | 6 / 6 | 6 / 6 | 444 ms | 41 ms |
| Chrome 157.0.8103.52 | 9 / 9 | 9 / 9 | 506 ms | 67 ms |
| **Total** | **27 / 27** | **27 / 27** | | |

Targets: VS Code activity bar (Explorer, Search, Source Control, Run and Debug, Extensions, Accounts, Manage),
Toggle Panel, the panel's Terminal tab, New Terminal, menu bar File and Terminal; Terminal's text area, Shell and
Edit menus, close/minimize/zoom buttons; Chrome's address bar, Back, Forward, Reload, New Tab, Bookmark,
Extensions, File menu, and the page itself.

What the first run taught (fixed before the final run):
- "Explorer" matched the side bar's heading before the activity-bar button. Clickable elements now win ties.
- VS Code adds badges to labels ("Source Control (⌃⇧G) - 2 pending changes"), so activity-bar targets match by prefix.

Limits to design around:
- **Only the current desktop (Space).** macOS hides windows on other Spaces from the accessibility API. The guide
  must say "switch to VS Code" rather than point at something it can't see; the menu-bar demo brings the app forward.
- **First lookup per app is 0.37–0.51 s** (Chrome and VS Code build their accessibility tree when first asked).
  To keep the < 0.5 s step budget, resolve the next step's target ahead of time (step 7's prefetch); repeat lookups are 40–75 ms.
- **Menu-bar targets exist only for the frontmost app.**
- **Labels are English.** Another system or VS Code language needs other labels.
- **Not yet tested:** a second display, light mode, VS Code with the side bar or panel hidden (the target is simply
  not found), Cursor, Safari, and windows covered by other windows (the hit test detects this; the guide should then
  ask the user to bring the window forward).

## Step checker and milestone 0 (step 4)

- **Checks** (`src/core/checks/run.ts`): `command` (argv only, from an allow-list of programs, never a shell),
  `file`, `http`, `git` (repo, hasCommits, hasRemote, clean, pushed), `app`, and `all` / `any`. Command output is
  only matched against a pattern, never stored or logged. Checks run with the user's login-shell PATH (refreshed
  every 20 s while guiding), so tools installed during setup are found.
- **Milestone 0** (`src/core/setup/milestone0.ts`): command line tools (Git) → Node ≥ 20.9 → VS Code (or Cursor) →
  GitHub account → Git name and email → Claude Code → Claude Code sign-in → project folder (`~/Projects/<name>`)
  → `git init`. Each step has a check, an arrow target, a bubble and a command to copy.
- **Runner** (`src/core/runner.ts`): at start, every remaining step is checked at once and anything already done is
  ticked off (0.8–1.0 s for all nine on this Mac). Then it points at the current step, polls its check, and on
  success marks it done and shows the next step, whose target was located ahead of time.

**Step-to-arrow latency** (`node scripts/bench-steps.ts 30`; real runner, checks and database, stand-in overlay;
timed from the user's action to the next arrow):

| Action | Median | p90 | Max | Over 0.5 s |
|---|---|---|---|---|
| Folder made (`file` check) | 125 ms | 232 ms | 247 ms | 0 / 30 |
| `git init` (`git` check) | 153 ms | 200 ms | 252 ms | 0 / 30 |

Most of that is waiting for the next poll (every 250 ms); from a check passing to the next arrow is ~11–16 ms.
Not yet within budget: slow commands (`claude auth status` ≈ 150 ms per run, so up to ~0.45 s) and network checks
(the GitHub account check backs off from 2 s to 30 s so it can't hit GitHub's rate limit; "Check" in the
popover re-runs it at once).

Found while testing: Claude Code reports "not logged in" unless `USER` is set (it finds its login in the Keychain
by user name), so checks run with `HOME`, `PATH`, `USER`, `LOGNAME`, `SHELL`, `TMPDIR`.

Known gaps: the guide can only see apps on the current desktop (it shows "Open Terminal…" otherwise); if Homebrew
Git is installed without Apple's tools, the Git steps won't pass (they check `xcode-select -p` first so Apple's
install dialog never pops up by surprise); the setup project gets a placeholder idea until the picker exists (step 6).

## Packaging (between steps 4 and 5)

`npm run package` builds `release/Gaide-darwin-arm64/Gaide.app` (menu bar only, ~306 MB, almost all of it
Electron). It's ad-hoc signed: it runs on this Mac and on other accounts on it, but a copy downloaded from the
internet would be blocked until it's signed with an Apple Developer ID and notarized. Every rebuild changes the
signature, so macOS may ask for Accessibility again.

**Testing setup like a beginner** (the step 4 checkpoint), on this Mac:
1. `npm run package`, then `cp -R release/Gaide-darwin-arm64/Gaide.app /Applications/`
2. System Settings → Users & Groups → Add User (Standard). Log in as that user.
3. Open /Applications/Gaide.app, allow Accessibility when asked (needs an admin password), click Start setup.

Some things are installed for every account on this Mac, so they'll tick off by themselves there: Apple's command
line tools, VS Code (in /Applications) and Node (Homebrew's /opt/homebrew/bin, which the guide searches). Git's
name and email, the GitHub username, Claude Code and its sign-in, and the project folder are per-account and will
really be tested. For a true "no Node" test, use a Mac (or a macOS virtual machine) without Homebrew.

## AI layer (step 5)

- `src/core/ai/provider.ts` (from Gloss): `GeminiProvider` (streaming SSE, key in the `x-goog-api-key` header,
  least thinking, structured output via `responseJsonSchema`, every outgoing text redacted), `OllamaProvider`,
  `MockProvider`. Clear errors for a bad key, rate limit (with Google's retry delay), overload (retried twice
  before anything is shown), missing model, offline. The key never appears in an error message.
- `src/core/ai/client.ts`: `json()` validates with zod and retries once saying what was wrong (Buildpath's rule);
  `stream()` reports time to first words. Every call is logged as an `ai_call` event (timings only, no prompt text).
- `src/core/ai/gemini-schema.ts` (from Buildpath): zod → Gemini schema, list limits only at the top level.
- Settings (menu bar → Settings): Gemini or Ollama; the key is typed once, checked with Google (one tiny request),
  saved to the Keychain, held in memory, and never sent back to a window. Development runs with `GAIDE_DB` never
  touch the Keychain.
- **Speed test** (Settings → Test speed, or `node scripts/bench-ai.ts --ollama`): five questions with a ~3.4k-token
  context (plan + step + diff), asking for a two-sentence explanation.

| Model | First words (median) | Worst | Under 1.5 s |
|---|---|---|---|
| Ollama qwen3.5:4b on this MacBook Air | 4.5 s | 22 s (cold start) | 0 / 5 |
| Gemini 3.5 Flash-Lite | not measured yet: needs the key | | |

Local models can't meet the 1.5 s bar with a full-size context on this Mac; Ollama stays the private, slower
option and Gemini carries the speed target. The answers themselves were right (e.g. "Claude Code added a form to
log your climbs with the route name, grade, and date. It also displays a list of all your entries below the form").

## Picker and plan editor (step 6)

- Prompts (`src/core/prompts/`, adapted from Buildpath) know the audience, the one stack (Next.js → GitHub → Vercel)
  and the scope rules (free, no accounts, no database server, something visible early). Cards come with a
  wireframe of the main screen (`mock`), drawn by the app.
- The plan writer must give every step a check (file / http / git / command / app; commands from the allow-list)
  and an arrow target from a fixed list. `src/core/planner.ts` refuses anything else and asks the AI once more
  with the reason. Gemini's schema gets `anyOf` and one-value `enum`s (it has no `oneOf` / `const`).
- Picking an idea replaces the setup project's placeholder idea and adds the plan after setup; the guide
  continues straight into it. Picking before setup creates the project with setup first.
- Editor (menu bar → Your Project…): rename milestones, click a step to edit its text and bubble, reorder with
  ↑/↓, delete, add a step (with a simple "done when": the page shows…, a file exists…, committed, pushed), add a
  milestone, and "Re-plan everything after this" with an optional note. Finished work is never thrown away.
  Invalid edits are refused with the reason ("program not allowed in a check").
- Not done: drag-and-drop (↑/↓ instead), and re-planning is a button rather than automatic after every edit
  (an AI call per keystroke would be slow and costly).
- `GAIDE_AI=mock` (development runs only) answers with canned ideas and a plan, for screenshots without a key.

## Step loop, part 1: observing (step 7)

- **File watcher** (`src/core/observe/watch.ts`): one recursive FSEvents watcher on the project (ignoring
  node_modules, .next, Git's object store). Any change runs the current step's check at once (at most every
  100 ms), so file and Git checks pass in milliseconds instead of waiting for the next 250 ms poll.
- **Claude Code hooks** (`src/core/observe/claudeHooks.ts`): once the project is a Git repo, the guide adds three
  hooks to the project's `.claude/settings.local.json` (UserPromptSubmit, PostToolUse on edits, Stop). Each appends
  one tiny line (event name + time) to a file the app watches; no prompt text or file contents. The learner's own
  hooks are kept; ours can be removed. The file is listed in `.git/info/exclude` so it's never committed (it
  holds a path on this Mac). **Verified with real Claude Code** (`claude -p` in a throwaway repo): prompt → edit →
  stop arrived in order.
- **What Claude changed** (`src/core/observe/snapshot.ts`): a snapshot of the project (a Git tree written with a
  temporary index, so the learner's staging area and history are untouched; untracked files in, .gitignore'd
  files out) when a prompt starts and when Claude stops; the diff between them is exactly that turn's change,
  capped at 12k characters for the AI. The popover shows the files and line counts; the event log keeps names
  and counts (`claude_changed`), not code.
- **Decide, in plain code instead of Flash-Lite:** after every Claude Code turn (and every 20 s) the runner checks every
  open step, not just the current one. Claude often finishes two steps in one go; those are ticked off at once and the
  arrow moves straight to the first step really left. No AI call, so no wait and no cost. How much hint to give stays
  with the learner (the ladder), plus the automatic explanation when the same error comes back.
- Not done in step 7: terminal output as a signal (the hotkey panel reads it when asked), and the zsh hook (it edits
  the learner's shell config, so it needs a consent decision).

## Teaching layer (step 8)

All in `src/core/teach.ts` + `src/core/prompts/teach.ts` (AI calls, checked with zod) and `src/main/teach.ts`
(when they happen). Every prompt gets the same compact picture: project, milestone, current step, recent done steps.

- **Explain each change:** when Claude Code finishes a turn, the diff is explained as it streams into the popover;
  as soon as the first sentence is complete, the arrow goes to the most-changed file in VS Code's file list (or the
  nearest folder that's showing) with that sentence, then back to the step after 7 s.
- **Prompt help:** for steps where they ask Claude Code for something, a ready-to-copy prompt plus one sentence on
  why it's worded that way. Written once per step and cached (migration 3, `ai_cache`; cleared if the step is edited).
- **Hint ladder:** Nudge → Hint → Show me, with or without a typed question; the next rung is highlighted. "Show me"
  gives the exact command or Claude request, never the app's code.
- **Predict before you run:** for steps where something runs or shows up, one 3-option question before they do it
  (not on "Just ship it"). Answers are logged as understanding.
- **Explain it back:** when a build milestone finishes, one question; the AI says solid / partly / not yet with the
  missing idea. Logged as understanding.
- **Dial** (Settings → How much to explain): Just ship it (one sentence, no questions) / Big picture / Line by line.
- **Stuck** (rules, no AI): 5 minutes with no file changes or Claude turns → the bubble offers a nudge once per step.
  The same error coming back after a new attempt (a page answering 500, a command failing) → "errors become
  lessons": the guide explains the error first, on its own.
- Not done: errors from the terminal itself (the guide sees checks and files, not terminal output).

## Memory and resume (step 9)

- **Resume:** while guiding, `guiding = 1` is saved; at launch the guide starts again on its own, re-checks
  everything (things done while the app was closed tick off) and points at the step they were on. Pausing or
  "Start over" clears it.
- **Memory** (`src/core/memory.ts`, plain rules over the event log): predictions right/wrong, explain-back verdicts,
  steps where they needed "Show me" or hit the same error twice, errors already met. A few lines of it go into every
  explanation and hint prompt ("they found these hard, build on them gently"), and the plan window shows it under
  "What the guide remembers".

## Plans from a small local model (what the repair pass is for)

Two real plans from `qwen3.5:4b` (~4 min each) were first rejected whole: two milestones with only 2 steps, a check
running `echo`, and a `{vercel_url}` placeholder. Now: 1–2 step milestones are accepted; the deployed site has its
own value, `{liveUrl}` (other names for it are mapped automatically); bad checks go back to the AI in one small
repair request; a step that still can't be checked is left out and named. Replayed, both real plans now come
through (7 milestones / 18 steps with one step left out, and 3 milestones / 11 steps).

## Hotkey ask (step 10)

- **⌥G** (also menu bar → Ask About the Screen) opens a small panel just below-right of the cursor. Before the panel
  takes focus, the helper reads the frontmost app, its window title, and the focused element's text (the end of it,
  ~3,000 characters: for a terminal, what's on screen) plus any selected text.
- **Privacy:** text is read only from the stack's apps (Terminal, iTerm2, Ghostty, Warp, VS Code, Cursor, Chrome,
  Safari); for anything else the AI only hears the app's name. Everything is redacted on the way to Gemini. The text
  never goes to a window (the panel only says "Looking at Terminal").
- **Tried:** a Terminal window showing `EADDRINUSE` → "what does this error mean?" → an answer about port 3000 already
  being in use; the panel opened in ~0.5 s including reading the screen. VS Code's editor exposes no text through
  the accessibility API when nothing is selected, so there the answer comes from the project context (and the
  latest Claude change).
- Not done: OCR fallback for apps without readable text, voice (PRD: later), choosing another shortcut in Settings.

## Wrap-up (step 11)

- **Live link:** typed once (in the plan window's "Finish line", or in the popover when a step checks the live
  site), cleaned up (https added, no trailing slash), checked that it answers, and saved per project as `{liveUrl}`.
- **Session record** (`src/core/wrapup.ts`): build steps done vs skipped, the files Claude Code changed and in how
  many turns, the project's dependencies, the GitHub repo (from `git remote`), hints and questions, what was
  understood, the dates. The README and bullet are written from that alone: skipped steps aren't features, and the
  help from Claude Code is stated plainly ("Built with Claude Code as an AI pair programmer").
- **Save:** "Save to my project" writes README.md; an existing one is only replaced after confirming. Copy the bullet.

## Gaide: a real app (2026-11-12)

David's decisions: the name is **Gaide**; it's a **normal Mac app with pages**, not a menu-bar app (like Buildpath:
a home page with "continue this project" or start another); and **its own UI**, not Gloss's. The repo is now
`daviddeng55/gaide`.

- **One window** (closing it keeps Gaide running so the arrow can keep guiding; the Dock icon reopens it), a real app
  menu (File → New Project ⌘N / Home, Edit for copy and paste, Guide → start/pause, ⌥G, test the arrow; Settings ⌘,).
- **Pages:** Home (continue card, all projects, remove a project, first-run intro), New project (tag inputs, hours
  slider, three cards with a browser-window sketch, "say what to change"), Project with tabs **Now** (start/pause,
  the current step with its command, Claude Code prompt and live "waiting for…", plus what Claude changed, predict,
  stuck help, explain-back, up next), **Plan** (the editor), **Finish** (live link, README, resume line, what Gaide
  remembers), and Settings (AI, speed, how much to explain, shortcut, permissions).
- **Several projects:** picking an idea always makes a new project (its own folder: `send-log`, `send-log-2`…);
  opening a project makes it the one the guide follows; removing one never touches its folder.
- **Design:** see "Looks like a Mac app" below (the first version of this UI, with cards and decorative icons, was
  replaced). Kept from Gloss: only non-visual code (AI providers, Keychain, redaction, migrations).
- Checked with screenshots in light and dark (home, new project, ideas, Now, Plan with a step open, Finish,
  Settings) and the full flows (setup on this Mac, picker → plan → edit → finish → second project → remove, the
  teaching layer) in development and in the packaged `Gaide.app`.

## Looks like a Mac app (2026-11-12)

David: "make the ui look less ai slop". The first UI had the usual generated look: a card around everything, an icon
beside every heading, sparkle and wand icons, big marketing-style headings with a subtitle under each, pills and
skeleton loaders. It's rebuilt to look like it belongs next to Notes, Reminders and System Settings:

- **Rules it follows:** the macOS type scale (13 px body, 15 px toolbar titles, one 22 px title for the current
  step); text is black or white at three strengths; **controls take the accent colour chosen in System Settings**
  (sent from the main process, updated live), and Gaide's own blue is only the arrow and the logo; grouped lists
  with hairlines instead of cards; Title Case on buttons, menus and group titles; icons only where they do a job
  (close, copy, disclosure, play/pause); no gradients, no badges, no skeletons, no subtitle under every title.
- **Parts (`src/renderer/src/ui.tsx`):** toolbar (title, a line under it, a centred view switcher), grouped list
  with rows and form rows, push buttons, segmented control (also used as the Now / Plan / Finish switcher), token
  field, the "⋯" menu, the alert, progress pies (like Things), step marks (like Reminders), a slider, notices.
- **Pages:** Home (Continue, All Projects); New Project as a **template chooser** (click a suggestion to select it,
  double-click or Create Project to make it); Now as plain typography (step N of M, the title, what to do, the
  command, the prompt, "Waiting until…") with the teaching panels as groups beside it; Plan as one list per
  milestone, a step opening into label-and-field rows, moves and deletes in the "⋯" menu; Finish and Settings as
  grouped forms.
- Checked with screenshots of every page and teaching state in light and dark.

## Guide character (2026-11-12, `feat/guide-character`)

David: make it feel like a person is beside you, not just text on screen. The overlay now has **Pip**, a small
character that stands beside the arrow:

- **What it does:** hops from the cursor (first time) or from where it stood to beside the next target, lands and
  points at the arrow's tip with a few pokes, then relaxes to breathing after 6 s. When a step passes it cheers with
  confetti (the next step waits at most 0.34 s for that). While a ⌥G answer or a hint is being written it thinks
  (hand on chin, "…" above its head). The step's text is its speech bubble, tail aimed at its mouth.
- **The arrow stays the source of truth:** it still glides to the exact spot in 0.38 s and is never held up; the
  character reads the same position (`stage()` in `src/shared/pointing.ts`, tested: neither the character nor its
  bubble covers the target, everything flips to stay on screen).
- **Swappable:** `src/renderer/src/guide/character.ts` is the contract (poses idle / move / point / celebrate /
  think, a target x/y, which way to face, a box size and where its mouth is). Pip is one implementation; swap the
  import in `guide/index.ts`. No customisation UI yet.
- **Cheap:** plain CSS shapes, every moving part animated with `transform`/`opacity` only (the compositor runs it,
  no JavaScript per frame, no AI). Measured standing idle: GPU process 1% of a core, overlay renderer 0%; paused
  when hidden. The window stays click-through.

### A realistic 3D person replaces Pip (2026-11-12, `feat/guide-character`)

David: Pip looked wrong; the guide should be a realistic person who moves like one. Cartoon characters come later.

- **The person:** a rigged human from Mixamo drawn with three.js in a 280×330 transparent canvas (250 px tall),
  physically based materials, a soft room light plus a warm key and cool rim, a contact shadow under the feet. The
  files aren't in git (Mixamo's terms: ship inside the app, don't hand out raw files): `resources/guide/README.md`
  lists exactly what to download. Without them the arrow and bubble work on their own.
- **What it does:** walks in from the side the first time; afterwards walks short trips (under ~0.9 body heights)
  and hops longer ones (`travel()` in `src/shared/pointing.ts`, at most 0.9 s); faces the way it's going, then turns
  three-quarters toward the target and points. Waves when there's nothing to point at, cheers when a step passes,
  thinks while the AI answers, shifts its weight now and then while standing.
- **Exact pointing:** after each animation frame the upper arm is turned about the shoulder so the
  shoulder→fingertip line passes through the target (and rolled so the palm faces down); index finger out, the rest
  curled; neck, head and eyes turn to look at it (`guide/human/aim.ts`, tested to 1e-4 rad). Placement puts the
  fingertip just beside the arrow's tip at shoulder height (`stage()`, tested).
- **Cheap:** frames only while something moves; 30 fps while it just stands and breathes; nothing while hidden.
  three.js loads only in the overlay (its own chunk). Measured (smoke run, stand-in model): standing on screen,
  overlay renderer 0.4% and GPU 0.8% of a core; hidden 0%. The arrow still leaves at once (`point()` 0 ms).
- **Swappable:** the contract in `guide/character.ts` (poses idle / move / point / celebrate / think / wave, a target
  x/y, a facing, the trip, a `Figure` describing hand, mouth, head and feet, and `load()`). A cartoon version is
  another `Character`.

### Home borrows from apple.com (2026-11-12, `feat/home-redesign`)

- **Top:** a big headline with round buttons.
- **Tiles:** the plan as a row of steps, with the arrow at the step you are on. Progress as a big number and a ring.
  The ⌥G keys. A new-project tile.
- **Projects:** each project is a card.
- **No projects yet:** a picture of the guide at work, and the three stages (pick, build, finish).
- **Files:** `src/renderer/src/pages/Home.tsx`, `src/renderer/src/index.css`, `src/renderer/src/ui.tsx`.
- **Not done yet:** David has not looked at it in the running app (`npm run dev`).

### Home is a drawing sheet (2026-11-13, `design/home-page`)

This replaces the apple.com look. David picked "dark drafting table" from three mockups.

- **Look:** graphite ground, chalk-white lines, one acid green. Dark in light mode too. The colours are set on `.sheet`, so the sidebar and the other pages do not change.
- **The figure:** the current project, taken apart. One plate for each milestone, one peg for each step. Solid = built, green = the step you are on, broken lines = not started. Part 1 is at the bottom.
- **Parts list:** the plan as a table. The current milestone shows all its steps, with full names.
- **Title block:** progress, steps done, folder, last worked on, ⌥G.
- **Background:** grid, border with zone marks, dimension lines, small notes. The dots are from Buildpath's `StippleHero`.
- **Motion:** once, when the page opens (the stack comes apart, the dots settle, the numbers count up). Nothing loops. Nothing runs when the window is hidden.
- **Logic:** not changed. Same data (`useHome`, `useGuide`) and the same actions.
- **Files:** `src/renderer/src/pages/Home.tsx`, `src/renderer/src/index.css`, `PRODUCT.md`.
- **Not done yet:** David has not looked at it in the running app.

### The whole app window is on the drafting table (2026-11-13, `design/app-pages`)

- **Why:** next to the new Home, the other pages looked plain.
- **Colours:** the graphite, chalk and acid green moved from `.sheet` (Home) to `.app` (the app window's root). The sidebar, New Project, the project page and Settings all use them. Dark in light mode too.
- **Grid:** a very faint grid behind every page (`.app-main`). Home still draws the full sheet on top.
- **Not changed:** the guide on screen and the ⌥G panel. They keep the Mac's colours and accent.
- **Fix:** `@theme inline` in `index.css`. Before, classes such as `text-label-2` read the Mac's colours, so Home was hard to read in light mode.
- **Buttons:** text on the accent colour is `text-on-accent` (dark on the green, white on system blue).
- **Files:** `src/renderer/src/index.css`, `src/renderer/src/App.tsx`, `src/renderer/src/ui.tsx`.

### The guide on screen: cleaner bubble, quicker words, out of the way (2026-11-13, `feat/guide-polish`)

David: make the buddy more efficient and more usable, and make its text box look cleaner.

- **Bubble look:** only as wide as its text. Lines of even length (no single word on the last line). A clear
  hairline edge, so it does not melt into dark apps. Text sits on whole pixels (sharper). The blur filter is gone:
  it did nothing on a see-through window.
- **Commands and keys:** a command shows in the code font, a key as a key cap. Plain rules, no AI
  (`src/shared/bubble.ts`, tested). Text between backticks is a command. The runner marks the step's `copyText`
  where the bubble quotes it ("Type `git init` and press Return").
- **Quicker words:** the words show at once, where the character will stand. Before, they waited for its walk or
  hop (up to about 1 s after a step passed). The tail shows when the character gets there. Old words fade out in
  place first (0.13 s), so nothing slides.
- **Out of the way:** when the cursor is on the character's body or on the bubble, that part fades to 14%. You can
  read and click what is under it. The overlay gets no mouse events, so it tells the main process where its parts
  are (`overlay:zones`), and the main process reads the cursor's place 10 times a second while the guide shows.
- **Less work while you wait:** the step check runs every 250 ms for 2 minutes after anything happens. After
  that, a check that starts a program runs about a third as often (`claude auth status`: every 0.9 s, not 0.3 s).
  After 10 quiet minutes every check slows (at most every 4 s). A file change, a Claude turn or "Check" brings
  the fast pace back at once. Cost: after a long quiet, with no file change, the guide can notice up to about
  1 s later (4 s after 10 minutes).
- **Measured** (`GAIDE_SMOKE`, this Mac): standing on screen, GPU 0.3–0.4% and overlay 0.3–0.5% of one core (before:
  0.6% and 0.4%). Hidden: 0%. The picture was already cheap; the saving is in the checks.
- **Files:** `src/renderer/src/Overlay.tsx`, `src/renderer/src/index.css`, `src/shared/bubble.ts`,
  `src/shared/pointing.ts`, `src/main/overlay.ts`, `src/core/runner.ts`, `src/core/checks/run.ts`.
- **Not done yet:** David has not tried it in a real session. The see-through check ran with the cursor still; it
  has not been tried with a second display.

### Every kind of project, every app (2026-11-13, `feat/any-project-type`)

David: make the agent work for any app the learner could be in (the terminal, matplotlib, Docker…), whatever the
project is. He chose "any project type": the one-stack rule (PRD §7) is gone.

- **Kinds of project:** each idea now has a `stack`: web, python, data, streamlit, game, docker, ios, extension
  (`src/shared/stacks.ts`). The idea writer picks one from what the person wants to learn. Old ideas read as web.
  The card shows the kind.
- **What the AI is told:** `src/core/stacks.ts` holds, per kind, the tools, scope, first and last milestone, check
  examples, arrow targets, and the README's "built with" and "run it" lines. The plan, teach, Ask and wrap-up prompts
  take it from there, not from one fixed text.
- **Tools:** after the common setup comes a scripted "Get the tools for this project" milestone
  (`src/core/setup/tools.ts`). Node moved there from milestone 0 (only the web kind needs it). Others: Python 3.10+
  from python.org, the VS Code Python and Jupyter extensions, Docker Desktop and its engine, Xcode and
  `xcode-select`, Chrome.
- **Checks:** new programs: `python3`, `.venv/bin/python`, `docker`, `xcodebuild`, `swift`. Plain-code rules allow
  only looking (`--version`, `-m pip show/list`, `pytest`, `docker ps/info/compose ps`…), never installing, deleting
  or running inline code (`argvProblem` in `src/shared/plan.ts`). `git grep --untracked` checks "some file contains
  X" when a path isn't known (Xcode). Docker, tests and Xcode builds run only for the current step.
- **Any app:** targets now have stand-ins. Terminal → iTerm, Ghostty, Warp. Chrome → Edge, Brave, Safari, Firefox,
  Arc. VS Code → Cursor. The app in front is tried first. New targets: `python.window` (matplotlib or pygame
  window), `docker.window`, `docker.containers`, `xcode.run`, `xcode.window`, `simulator.window`, `finder.window`.
  A plan step can also say `app:<Name>` to point at any app's front window. The Python and Simulator windows open
  when code runs, so the guide doesn't point at the Dock for them.
- **Ask:** reads text from many more developer apps (more terminals, editors, JetBrains IDEs, Xcode, browsers,
  Docker Desktop, Postman, Godot…). Other apps still give their name only. The prompt says the learner can be in
  any app.
- **Change explainer:** Python, Swift, notebooks, Dockerfiles and the like count as code. Their lockfiles are
  skipped. Snapshots leave out `.venv`, `node_modules` and build folders, even when there is no `.gitignore`.
- **Tested after (same day):**
  - Safari's labels checked live. Five now match by Safari's own identifiers: the address field, back, forward,
    reload and new tab. The Python window is found live, also from Apple's Python (`com.apple.python3`).
  - AI-written checks may now only look, for the older programs too: no `node -e`, `git push`, git config writes,
    `npm install` or `vercel` deploys (`aiArgvProblem`). Saved plans still read.
  - One hand-written plan per kind (`src/core/plans.test.ts`) goes through the real pipeline with no repair. Its
    new checks (`git grep --untracked`, the `.xcodeproj` lookup, the commit message) were run on a real repository.
- **Still not done:** Firefox, Docker Desktop and Xcode aren't installed here, so their labels are still guesses
  (they fall back to the app's window). No plan was made by Gemini or by the local model yet.

### Copy from the bubble; words that stand out from the grid (2026-11-13, `feat/clearer-text`, `feat/bubble-copy`)

- **Clearer words:** the grid lines are about half as strong (Home's sheet 0.7 → 0.36, the other pages 4.5% →
  2.4%). Grey words are brighter (64% → 80%, 52% → 66%), page text is medium weight, and small capitals are
  semibold. David picked this from screenshots of "grid dimmer", "text bolder" and both.
- **Copy button in the bubble:** a step with a command (or a link) has a Copy button under the guide's words. It
  shows what it copies unless the words already show it (`copyNote` in `src/shared/bubble.ts`), and after a click it
  turns green and says "Paste with ⌘V". The overlay never takes focus, so the app the arrow points at keeps it.
- **How the click gets in:** the overlay still lets every click through, except while the cursor is on the button:
  the main process (which watches the cursor every 100 ms) turns clicks on for the window, and the page turns them
  off again the moment the cursor leaves. The window needs `acceptFirstMouse` (it is never active) and the button
  needs `pointer-events: auto` (the page has none). The bubble stays solid near the button, and only the main
  process writes the clipboard, with the command it already holds.
- **Measuring:** the bubble is now measured again at its final width when it has a button, so the button's place and
  the bubble's height are exact (before, words could wrap onto one more line than measured).
- **Tested:** `GAIDE_SMOKE_COPY` clicks the real button with the real mouse over a window that counts clicks: the
  click copies and doesn't reach the window; a click on the words does. The clipboard is put back afterwards.
- **Git's name and email (`feat/git-identity`):** the step now copies one line (both commands joined with `&&`),
  filled in with the Mac account's full name (`id -F`) and the private email GitHub gives the account
  (`<id>+<username>@users.noreply.github.com`, asked once from GitHub's public profile when the username is known).
  Values are shell-safe. Unknown values fall back to "Your Name" and "you@example.com", and the check now refuses
  those (before, pasting the examples passed). Saved plans keep their old step.
- **More to copy (`feat/copy-more`):** the AI's steps have no copy text of their own. Now a terminal step whose words
  name one command in backticks offers it (a few git commands in a row are joined with `&&`), in the bubble and in
  Gaide (`commandToCopy`, plain code). Not when the command has a part to fill in. Steps where the learner asks
  Claude Code get "Copy prompt" in the bubble once the teaching layer has written the prompt.
- **Where to paste (`feat/paste-hint`):** after a copy, a bubble that points somewhere says "Click there, then ⌘V"
  (the app in front may not be the one the arrow points at; macOS doesn't let a background app bring it forward
  reliably). Without an arrow it says "Paste with ⌘V". The copy check now makes sure the cursor is seen on the button
  before it clicks (a hand on the mouse made it fail once in five runs).
- **Quick clicks (`fix/copy-quick-click`):** within 80 px of the Copy button the cursor is read every 25 ms (else
  100 ms), so a click 40 ms after landing on the button is caught, not let through to the app below. The copy check
  tests that, with the mouse tool run without blocking the app (a blocking run made the app miss the cursor).
- **Checks that could never pass (`fix/check-placeholders`):** found in a plan from the local model
  (`qwen3.5:4b`, Python kind, all steps kept after one repair). Command checks didn't fill `{project}` (or
  `{home}`, `{githubUser}`) in their arguments, so `python -m py_compile {project}/main.py` failed forever; now they
  do, which also fixes saved plans. A GitHub username written another way (`{your-username}`, `{username}`,
  `{github_user}`…) becomes `{githubUser}`, and `/Users/{name}` becomes `{home}`; any other unknown placeholder counts
  as a check problem, so the AI repairs it (or the step is left out) instead of saving a check that can't pass.
- **"Ask Claude Code" steps point at the terminal (`fix/claude-steps-point-at-terminal`):** in David's three saved
  plans (made by Gemini), 14 steps said "Ask Claude Code to …" while the arrow pointed at VS Code's Source Control or
  Explorer icon. The learner types that request where Claude Code runs, so such steps now point at the terminal
  (`targetFor` in `src/core/targets.ts`, plain code, used when the guide looks for the target, so saved plans get it
  too). Commit steps, opening files, and Claude Code in VS Code's own terminal keep their target. The plan prompt now
  says this too.
- **Prompts ready early (`feat/prompt-ready-early`):** when a step comes up, the next step's Claude Code prompt is
  written too (if it's a step where they ask Claude Code and none is saved), so "Copy prompt" is in the bubble the
  moment that step starts. One prompt per step is written at a time; a step that comes up while its prompt is on the
  way waits for it. A step whose bubble says "Ask Claude Code…" counts even when its instructions don't say so (one
  saved step was like that). The teaching check passes again: it opens the project's page before guiding (Home puts
  the guide back to idle when it loads) and finishes the milestone the current step is in (the tools milestone
  moved the index); its timeout message now names the step, why its check fails, and whether guiding is paused.
- **Saved plans get the new Git step (`fix/git-identity-saved-plans`, database version 4):** this Mac's global Git
  identity was exactly the examples ("Your Name", "you@example.com"), most likely pasted from the first version of
  the step, which the old check accepted (no commits signed with it yet). Saved plans kept that old step, so the
  upgrade gives the new one (copy text, words, the check that refuses the examples) to every saved copy that isn't
  done yet and is still exactly as first written. Done, skipped and edited steps stay. A backup is made first, as for
  every upgrade.
- **Start Claude Code first (`feat/start-claude-first`):** most plans have no step that starts Claude Code in the
  project folder: the learner signs in from the home folder during setup, then meets "Ask Claude Code to …". Now, on
  such a step, the guide looks (plain code: `pgrep` for `claude` processes, `lsof` for their working folder,
  `src/core/observe/claudeOpen.ts`, at most every 1.5 s) whether Claude Code is open in the project. If not, the
  bubble says "First start Claude Code in your project: paste this here and press Return" with `cd <project> &&
  claude` to copy; if it's open in another folder, it says to type `/exit` there first. Once it runs in the project,
  the bubble says the step itself, with "Copy prompt". The setup step that signs in now ends with `/exit`, so the next
  commands go to the shell, not to Claude Code.
- **The guide over a full-screen VS Code (`fix/guide-over-full-screen`):** David saw no guide in VS Code. VS Code was
  in full screen, and the guide's window was on another Space (macOS said "not on screen"; its page said `hidden`),
  although Electron said it was visible and on all Spaces. New windows with the same settings did join full-screen
  Spaces in every test, so the cause of the drop isn't known; showing the window again (`showInactive`) brought it
  back at once, on the running app. Now the overlay's page reports when it goes hidden while the guide is on, and the
  main process shows the window again (and twice more, 0.7 s and 2 s later, in case a Space switch is under way).
  `GAIDE_SMOKE_SPACE=1` takes the window off screen and checks it comes back (352 ms).
- **Claude Code or Codex (`feat/coding-assistant`):** David's friends may have ChatGPT, not Claude. Each project
  now picks its coding AI (Now tab → Coding AI; new projects get the last choice; database version 5, saved projects
  stay on Claude Code). Everything tool-specific is one entry in `src/shared/codingAi.ts`: name, install line
  (`curl -fsSL https://chatgpt.com/codex/install.sh | sh` for Codex, no Node needed), checks (`codex --version`,
  `codex login status`, exit 0 when signed in), `/exit`, and how to find it running. Switching swaps the setup's
  install and sign-in steps (to do again; they tick off at once if the tool is there) and renames the tool in every
  step's words. Prompts to the guide's AI are still written saying "Claude Code"; `AiClient` renames them in plain
  code for a Codex project. Codex gets no hooks from Gaide: a turn ends after 4 s with no file changes
  (`QUIET_TURN_MS`), so the learner's own edits in that time count too. Gemini CLI was left out: Google ended its
  free sign-in on 2026-06-18. **Not yet tried with a real Codex** (not installed on this Mac); Codex hooks
  (`.codex/hooks.json`, `Stop`) could replace the quiet rule later. The setup check (`GAIDE_SMOKE_SETUP`) times out at
  "Make your project folder" with a scratch `GAIDE_PROJECTS_DIR`, before this change too.

### Ready for friends to test (2026-11-14, `feat/tester-ready`)

David's friends will build with Codex on their ChatGPT plan. The guide's AI stays on David's Gemini key (billing on, a
spending limit). TESTING.md has David's checklist and the tester's page.
- **Test report:** Settings → Testing Gaide → Save Test Report… (a save panel, so macOS doesn't ask for Desktop
  access). Plain code (`src/core/report.ts`) over the event log of the open project: steps done, skipped and left;
  time on each step (gaps over 30 min count as breaks); the slowest steps; hints, ⌥G questions, stuck alerts and the
  same error twice; AI failures and speed. Text is redacted (`redact.ts`) and the home folder shows as `~`. No code,
  no screen text. New events for it: `ai_error` (a call that failed for good, after the busy retries) and `stuck`.
- **Fix: commit steps ticked off too early.** Plans check "Commit …" steps with `git clean`. That is true before
  anything is built, and one commit made every later commit step pass at once (seen in David's own run: three
  commit steps done at 23:40, with no code yet). Now such a check is never ticked off ahead of time, and as the
  current step it passes only after there was something to commit during it ("Nothing new to commit yet").
- **Packaging:** `npm run package` also makes `release/Gaide-<version>-arm64.zip` (ditto, signature kept; ~142 MB).
  `GAIDE_SIGN_IDENTITY` signs with a Developer ID (hardened runtime, osx-sign's Electron entitlements);
  `GAIDE_NOTARY_PROFILE` also notarizes and staples. **Not tried:** David has no Developer ID yet. Without one, a
  tester allows the app once (Privacy & Security → Open Anyway). Apple silicon only.
- **Still needs David:** Gemini billing; a full run with Codex in a second macOS account; looking at the report
  after it.

## Speed and bug pass (2026-11-16)

Measured with `GAIDE_SMOKE_E2E` (stand-in model), from the user's action to the next step:

| What | Before | After | Fix |
|---|---|---|---|
| Start guiding | 1.29 s | 0.43–0.84 s | The first accessibility query to each app costs 0.3–0.5 s (macOS connects to it). The guide warms the helper at launch, one app at a time. |
| Make your project folder | 265 ms | 25 ms | Its parent folder is watched until it exists. |
| `git init`, commit | 108–110 ms | 44–58 ms | A step's check starts with its arrow lookup, not after it. |

- **Fix:** a step's check waited for the arrow lookup. Each accessibility query may wait 5 s, for each app it
  tries. So an app slow to answer could hide a finished step for 15 s or more.
- **Fix:** before guiding started, a recheck (typing the GitHub username) started the poll and showed the arrow.
- **Plain code before AI:** a Claude Code turn that changed only lockfiles, images or generated files gets fixed
  words, with no AI call.

## Guide speed (2026-11-16, `feat/guide-speed`)

Measured on this Mac first: a coding-AI look takes about 90 ms; a lookup in VS Code about 35 ms; a lookup for an app
that isn't running about 1 ms; the first lookup in an app 0.3–0.5 s.

| Wait | Before | After | Fix |
|---|---|---|---|
| The learner opens the app; the arrow goes to the target | up to 1.2 s | up to 0.3 s | A target that isn't showing is looked for every 0.3 s (slower for slow lookups: at most ~10% busy; 1.2 s after 2 quiet minutes). |
| Next arrow on a step that asks the coding AI | lookup + ~90 ms | lookup only | The coding-AI look runs with the arrow lookup. A recent answer (up to 10 s) is used at once; if the new look differs, the step is shown again (`AiLookout`). |
| Next arrow after a step longer than 5 s | a new lookup (35–75 ms; 0.3–0.5 s for an app opened meanwhile) | no lookup | The next step's spot is kept fresh while the guide follows this one: free when both steps have the same target, else one lookup about every 4 s. |

- A way into an app (Dock, Spotlight) is now shown after it stayed the same for 1.5 s. Before: two looks 0.9 s apart,
  which came 0.9–2.1 s after the change. Same protection against the Dock flash, with steadier timing.
- Not measured in the real app: David's dev app was open, and the end-to-end check uses the same data folder.
- 4 new tests (205 pass).

## Arrow accuracy (2026-11-16, `fix/arrow-accuracy`)

Found first on this Mac, with the helper and the real apps (read only, no app brought forward): VS Code in full screen
lists two windows, and the first is the strip along the top of the screen; Finder runs with no window.

| Case | Before | After |
|---|---|---|
| A window target (`app:<Name>`, Python, Docker, Warp…) and the app is in full screen | The arrow went to the strip at the top of the screen | The app's real window. The helper ranks a normal window first, a dialog next, a window with no kind last. |
| The app runs but has no window (Finder with only the desktop) | A bubble by the cursor | Treated like a closed app: the arrow goes to its Dock icon, or to Spotlight. |
| Another app's window covers the place the arrow would go, but most of the target window shows | "Switch to…" at the Dock | The arrow goes to a part that shows: the middle, then a spot inside each corner (clear of the close, minimize and zoom buttons). "Switch to…" only when all are covered. |
| An app known by name only (`app:Godot`) under another app's window | The arrow went there, onto the other window | The covered check works for these apps too (by the app's name). |
| A window that hangs off the screen's edge | The arrow could go off screen | Only the part on a display is pointed at (`visiblePart()`). |
| A web page shows a control with the same label as the browser's (a page's own "Reload" button) | The smaller one won | The app's own control wins over anything inside a web page. |
| The learner moves or resizes the window | The arrow stayed at the old place for up to 2 s | Back on the target about 0.5 s after the window is at rest. |

- **How the last one works:** the helper's new `frame` command reads where a found element is now (0.2–0.3 ms, no
  search). The runner asks every 0.3 s. When the frame moved and then stayed the same for one more look, the full
  lookup runs at once. While a window is still dragged, the guide waits. Where you type, the text area is watched,
  not the text cursor, so the arrow doesn't chase each letter. An app whose elements don't last is followed the old
  way. No quick looks after 2 quiet minutes.
- **Moved:** `AxLocator` from `src/main/guide.ts` to `src/core/locator.ts` (no Electron in it), with tests on a
  stand-in helper.
- **Checked live:** `app:Code` gives the real window (735, 494), `finder.window` gives "open Finder", the 12 VS Code
  targets give the same spots as before, and a later `frame` read works after other lookups.
- **Not checked:** the page-against-toolbar rule in a real browser (Chrome had no window on this desktop), and the
  whole thing in the running app. The helper changed: run `npm run build:helper` (done here) and start Gaide again.
- 19 new tests (224 pass).

## Guide quality (2026-11-16, `fix/guide-quality`)

A friend tested the guide. Three problems: steps were not detailed enough, there were gaps between steps, and some
instructions were wrong. What was found in the code, and what changed:

| Problem | Cause | Fix |
|---|---|---|
| "Create the Next.js app in your project folder" could not work | Gaide wrote its hooks file (`.claude/settings.local.json`) into the folder as soon as it was a Git repo. `create-next-app` refuses a folder with files it does not know (read from create-next-app 16.4.6: `.git` and `.vscode` are allowed, `.claude` is not). | The hooks go in when the project has its first file (`hasOwnFiles`). |
| The deploy step never ticked off | The planner's auto-fix turned a correct `{liveUrl}` check into `https://{liveUrl}`: the address then started with `https://` twice. | Fixed in `autoFix`; a saved plan with the doubled address works too (`run.ts`). |
| `git add` or `git commit` failed now and then on a commit step | Gaide's check ran `git status` several times a second, and `git status` takes the repository's lock for a moment. | Checks run with `GIT_OPTIONAL_LOCKS=0`. |
| "Type `claude`" said "command not found" on a new Mac | Claude Code's installer puts it in `~/.local/bin`, which Terminal does not search. | The install line also adds that folder to `~/.zshrc` (once) and to the open Terminal window. |
| Commands after sign-in went to Claude Code | "Sign in, then type /exit" was one step; only the sign-in was checked. | "Leave Claude Code" is its own step, checked (no session open in the home folder or the project). |
| The arrow stayed in the browser while the learner was in Finder | "Download VS Code and drag it to Applications" was one step. | A download and its install are two steps. The download step is checked in `~/Downloads`. |
| The AI made up the project's first steps, with wrong commands and order | The plan writer wrote "create the app, start it, first commit" for each project. | Pre-written "Start your project" checklist for each of the 8 kinds (`src/core/setup/start.ts`). |
| A step was jumped over | A check the AI wrote that was already true (the page already answered) passed at once. | Such a step is shown, and the learner clicks **Done**. |

- **Pre-written steps (no AI):** setup (10 steps), the tools for each kind, and the new start. Every step names the
  app, the exact place, what to click or paste, and has `expect`: what shows on the screen right after ("You should
  see" on the Now page; database version 6). `src/core/stepRules.ts` holds the wording rules in plain code; every
  pre-written step is tested against them.
- **Where things happen:** Terminal is for the coding AI. VS Code's own terminal runs the project (a server that
  keeps running does not block the coding AI). GitHub goes through VS Code's Source Control. The plan writer is told
  this, and what the start left, and must not repeat it.
- **Proof before the next step:** four new checks in plain code: `download` (a finished download), `window` (an app's
  window title, or the browser's address, read through Accessibility), `codingAi` (open in the project, or closed),
  `confirm` (only the learner can see it: the Done button). No screenshot and no AI in a check: a screenshot needs
  the Screen Recording permission and sends the whole screen to Gemini (PRD §12). A check that is only true at this
  moment never ticks a step off ahead of time. Which checks were seen failing is saved per project.
- **The AI's steps:** same rules. The plan prompt says how to word a step and what makes a gap. Plain code checks the
  words of every step; what fails goes to the AI in the one repair request (with bad checks); what it leaves is
  filled in by plain code (the place from the arrow's target, `expect` from `doneWhen`). A typed command aimed at
  Terminal is aimed at VS Code's terminal.
- **Model:** set in Settings → AI. The default is `gemini-3.5-flash` (was `gemini-3.5-flash-lite`, fixed in code).
  PRD §8 and §10 still say Flash-Lite: the cost per session goes up with Flash.
- **Checked:** `GAIDE_SMOKE_E2E` with the stand-in model, 3 runs, 26 of 26 steps: the start checklist, a step that
  asks for Done, and the empty project folder stays free of `.claude`. Window titles read live from VS Code with the
  helper.
- **Not checked:** the new steps with a real learner; the browser's address check in a real browser (no browser
  window was open); `create-next-app` itself was read, not run; Codex's installer (where it puts `codex`); a plan
  from Gemini with the new prompt (the key is in the Keychain, entered in the app).
- **Limits:** saved projects keep their old steps (new projects get the new ones). Done is a button in Gaide's
  window, not in the bubble. A step whose check turns true as a side effect of an earlier step is still ticked off
  ahead of time (the sweep): the prompt now forbids steps that only look. The last milestone (GitHub, deploy) is
  still written by the AI.
- **A plan from the local model (`qwen3.5:4b`, `scripts/try-planner.ts`):** with the new prompt it first ran out of
  time (10 minutes): Ollama's view of 8192 tokens held the rules and about half a plan. Plan calls now ask for 16,384
  (`numCtx`; Gemini ignores it): 5 minutes for the plan, 30 s for the repair, 3 milestones and 13 steps. The words
  follow the rules (the app, the place, "You should see"), Terminal and VS Code's terminal are used as told, and
  setup is not repeated. Still weak, as a 4 GB model is: it runs `npm run dev` again while it runs, some checks are
  already true (those steps now ask for Done and are not jumped over), and it made up the deployed address
  (now mapped to `{liveUrl}` in plain code). No GitHub step. Gemini Flash should do better: not tried.
- 43 new tests (256 pass).

## The guide is a coach (2026-11-17, `feat/teaching-agent`, off `fix/guide-quality`)

David's report: the guide only says what to copy and paste. It does not teach.

- **Who does a step** (`core/coach.ts`, plain code): one-time setup with nothing to practise is Gaide's own work,
  after the learner's yes: Apple's tools, Git's name and email, the coding AI's installer, the project folder,
  `git init`, the Python tools, `create-next-app`, opening the project in the editor. Only fixed commands from a
  list; names and paths go in as arguments, never into a shell line; never `sudo`; never a step the AI wrote.
  `core/setupAgent.ts` runs them. The step's own check decides if it worked. A failure gives the step back.
- **The yes:** "Do it for me" in the bubble or the window (this step), or "Always for Setup" (each such step as it
  comes up; what runs still shows). "Ask me each time" turns that off.
- **Everything else is the learner's, and the help fades** with their saved record, per skill, for all projects
  (`coach.skills`): the first time, every part with Copy and the reason in the bubble; then the command is shown
  and they type it (a request to the coding AI: they write their own); after two times alone, only the goal.
  "Show me" brings the full step back and gives more help the next time. A step counts only when its check was
  seen failing while it was the current step. "Just ship it" keeps the help as written.
- **In the window:** the reason for every step, why the help looks as it does, the last result ("You did that
  yourself"), and "What You Can Do" (each skill and its level).
- **Checked:** 8 new tests (264 pass). `GAIDE_SMOKE_E2E` once, stand-in model, throwaway folder: Gaide made the
  folder and the Git repository itself; the help went show → type → recall for requests to the coding AI; "Show
  me" counted as help; 26 of 26 steps. **Not checked:** the pictures of the bubble and the window were saved but
  not looked at; the installers (`xcode-select`, Claude Code, `create-next-app`) were not run by Gaide for real.
- **Limits:** steps with buttons to click (download VS Code, Node's installer) are still the learner's. Gaide does
  not read what the learner typed, so "checking their work" is the step's check, not their wording. The error
  watch (`feat/error-watch`) is not on this branch.

## One real project: train a neural network with PyTorch (2026-11-17, `fix/guide-quality`)

David's goal: a patient tutor. Setup is fast and Gaide does it after one yes. Most of the time goes to small steps
the learner types, with the reason and a check of their work. Built around one ML project. A first version trained a
scikit-learn model inside Docker. David's point: Docker is not a big part of learning ML. So the project now teaches
PyTorch, and Docker is an optional last milestone.

- **New kind `ml` ("Machine learning"):** a small network that reads handwritten digits (MNIST, from torchvision),
  trained on the Mac's GPU ("mps"). The idea writer picks it for "machine learning", "AI" or "training models";
  "Machine learning" is a skill preset. PyTorch over TensorFlow: most new courses, research and open models use it.
- **Setup (Gaide does it):** the project's .venv, `pip install torch torchvision`, opening VS Code, and the VS Code
  Python extension (`code --install-extension`, new). Installing Python itself is still the learner's (the .pkg needs
  their password).
- **Start (9 steps):** .venv → PyTorch → VS Code → the coding AI → it writes the plumbing of train.py and leaves two
  marked lines (`# YOUR MODEL HERE`, `# YOUR TRAINING STEP HERE`) → **the learner types the model** (nn.Sequential:
  Flatten, Linear, ReLU, Linear, `.to(device)`) → **the learner types the training step** (zero_grad, loss, backward,
  step) → they train it → commit. train.py writes metrics.json (epochs, accuracy, model) on every run.
- **Practice (5 steps, a build milestone):** EPOCHS = 3 → train and compare → add a hidden layer → train again →
  `git commit -am` by themselves. Each check looks in metrics.json for what that step changed.
- **Optional last milestone, after the AI's plan:** pack it in Docker. Gaide installs Docker Desktop with one line
  (download for this Mac's chip, mount, copy to a hidden name, rename; no sudo). The coding AI writes the Dockerfile;
  the learner types `docker build` and `docker run`.
- **Type first:** the model, the training step, `train.py` runs, `git commit`, `docker build`, `docker run`. The window
  shows "Type this yourself" (not selectable); "Show Me" gives Copy back. After two times alone: from memory.
- **Checks the work:** a `file` or `command` check can carry a `hint`. While it fails, the window says "Gaide
  checked: …", one hint per line of code ("The last layer should be nn.Linear(128, 10): one score for each digit").
- **Found by trying it:** a step Gaide offers to do pointed at the closed app's Dock icon ("Open Terminal"), so the
  offer was never seen: now the bubble stays by the cursor with "Do it for me". After Gaide ran a step, the bubble
  said what Terminal would show. `git commit` was not typed first; skill names lost their capitals; training was
  labelled "Start your app"; the text said each loss line is smaller (they jump: each is one batch).
- **Checked for real:** PyTorch 2.8 in a throwaway .venv (Apple's Python 3.9 on this Mac), MPS available. The
  learner's lines, typed as shown, trained: 92.4% after 1 epoch, 95.5% after 3, 94.7% with the deeper network (the
  step says deeper is not always better). Every step's check passed or failed at the right time on the real folder.
  E2E (`GAIDE_MOCK_STACK=ml`, stand-in AI): 38 of 38; Gaide made the .venv and installed PyTorch itself (30 s, pip
  cache warm). The Docker install line ran against a fake disk image; both download addresses answer (about 570 MB).
- **Not checked:** train.py from a real coding AI (the e2e wrote it the way the request asks); Python 3.10 or newer
  (not on this Mac); a first PyTorch download without a cache; anything in Docker (not installed here).
- **Limits:** hints show from the start of a step, before the learner typed anything. Indentation is not checked
  (Python says so when it runs). Switching the coding AI doesn't rename steps in the practice or Docker milestones.

## Predict, then check (2026-11-17, `feat/predict-check`, off `fix/guide-quality`)

Typing the lines is not the same as understanding them. Before 5 key steps of the ML project, the window asks one
short question; after the step, Gaide says how the guess went. Pre-written, plain code, no AI (`core/predict.ts`).

| Step | Question | Judged by |
|---|---|---|
| Write your model | How many numbers does the last layer give back? | fixed: 10 |
| Write the training step | What happens without `optimizer.step()`? | fixed: it never learns |
| Train your model | What test accuracy after one epoch? (10% / 50% / 90%+) | the real score in metrics.json |
| Train again and compare | 3 epochs: higher, about the same, lower? | the score before the guess against the score after |
| Train the deeper network | One more layer: higher, about the same, lower? | the same |

- **Never blocks:** the guess is optional; the bubble says "Before you start: make a guess in Gaide's window" until
  it is made. The guess is saved per step (`guess:<stepId>`), with the score at that moment.
- **After the step:** one line with the next step only ("Not this time. You guessed "About 50%". It got 92.9%. …").
  When the change is under half a point, it counts as about the same, and the line says why (runs differ that much).
  Gaide doesn't judge what it can't tell (no score before or after).
- **Checked:** 3 new tests, with the scores from the real runs (271 pass). E2E with real training: 5 guesses, 2
  right, 3 not; in one run the deeper network gained 0.4 points ("about the same"), in another it lost 0.8: the
  answers follow what really happened. Found and fixed: the result stayed up for 8 steps (it shared a counter with
  "You did that yourself"); a right answer repeated itself.
- **Limits:** the questions are in the window, not in the bubble. Only the ML project has them.

## PRD v2, the starter project and the cursor guide (2026-11-17, `feat/predict-check`)

PRD v2: Gaide guides beginner ML projects only. No Docker, no general projects. The cursor is the default guide; the 3D
character is optional.

- **The starter project** (`core/setup/starter.ts`): fully scripted, no AI, no coding AI, no GitHub account. Read
  handwritten digits (scikit-learn's `load_digits`: 1,797 pictures of 8×8, nothing to download). 19 steps: setup →
  `look.py` (pandas) → `model.py` (LogisticRegression) → `net.py` in 4 typed parts (tensors, network, training loop,
  score) → run → `git commit`. Every step says what to type and what shows after; every code step checks each line
  (regex, one hint per line); every run is done when the file it writes last is there (`digits.csv`, `metrics.json`).
  4 guesses (dataset size, first accuracy, what `backward()` does, network against first model).
- **One-approval setup:** one fixed line, which Gaide runs after one "Do it for me": uv from its GitHub release archive
  (no install script, no sudo) into `~/.local/bin`, `uv venv --seed --python 3.12 .venv`, then Jupyter, pandas,
  scikit-learn, PyTorch, matplotlib, `requirements.txt` and `.gitignore`. Safe to run again.
- **Cursor guide** (`renderer/src/guide/CursorCard.tsx`): arrow + a ring on the spot + a dashed leader line to a card
  (FIG. nn, step n of m, title, callouts 1 Do / 2 Type / 3 Why this matters, the button, ⌥G). Green check on a pass;
  the next card slides in after 650 ms. Settings → Guide picks Cursor or Character; the runner sends the same step
  (`StepCard`) to both.
- **Checked for real:** the exact step code in Python 3.9 + torch 2.8 / sklearn 1.6.1 / pandas 2.3.3: (1797, 65),
  96.4% (LogisticRegression), 96.1% (network, seed 0, every run). The dev check `GAIDE_SMOKE_CARD` drew each card and
  ran the real starter through the real runner: 4 steps ticked off by themselves on this Mac, Gaide made the folder
  and ran `git init`, and it stopped at the one-approval step.
- **Not checked:** the uv line itself (downloads were blocked in this session) and Python 3.12's numpy (3.9's numpy
  2.0 prints harmless RuntimeWarnings for `model.py`; the step says so). The Character look after the change (its path
  is unchanged).
- **Limits:** the guesses are still answered in Gaide's window, not on the card. The longest line of `model.py` (the
  split, ~105 characters) still wraps at the card's widest (480 px). New Project's AI ideas can still pick non-ML kinds.

## The core flow, fast and checked (night of 2026-11-19, `feat/predict-check`)

Details and open questions: [NIGHT_LOG.md](NIGHT_LOG.md).

- **The starter, played in the real app** (`GAIDE_SMOKE_STARTER`, `src/main/starter-smoke.ts`): typed line by line,
  run (with `GAIDE_STARTER_PYTHON`, for real), guessed, committed. Every step passes 20–110 ms after the learner's
  save or run. The same in `npm test` without Electron (`starter.flow.test.ts`).
- **Checked for real (was "Not checked" above):** the one-approval line, with `HOME` set to a throwaway folder: exit 0
  in 37 s, Python 3.12.16, torch 2.15, scikit-learn 1.9.1, pandas 3.1.1. Same numbers (0.964, loss 2.325 → 0.072,
  0.961) and no RuntimeWarnings. Then Gaide ran it in the app ("Do it for me") and the step passed.
- **First run after a fresh install sat silent for 30 s** (macOS checks new native libraries the first time they
  load): the line now imports the tools once at its end. First `look.py` 33.5 s → 1.6 s.
- **Code checks:** every line of each file is checked, in order, to the line's end for imports; a line indented by
  mistake is named as such; once all lines are there, `py_compile` must read the file (open brackets, stray indents).
  A missing file, or a commit that fails for want of Git's name, gets its own hint.
- **Predict, then check:** the result is on the next card (it was only in the window), and counts in "What Gaide
  remembers" and the test report.
- **Cost while waiting:** about 0 (the "live" dots pulsed for good: ~2% CPU+GPU; Home's figure moved behind VS Code).
  Git checks poll once a second (the watcher sees a commit at once). The shell's PATH is read again only when its
  start-up files change.
- **AI calls the learner didn't ask for:** the starter made 5 per run with a key (explain-back at each milestone, an
  AI predict question); with Codex picked, also one after each pause in the learner's own typing (no hooks: a quiet
  moment ended a "turn", explained as Codex's). Now 0. No AI predict question where one is pre-written. The README
  prompt gets the headline packages, not `pip freeze`'s first 15 (anyio, appnope…), and no coding AI for the starter.
- **The starter has no coding AI:** no `.claude` hooks in its folder, no Coding AI panel.
- **Tests:** 55 s → 9 s (the runner's tests in 8 balanced processes); 305 pass. The dev smokes for teaching and
  setup work again (they predated PRD v2).

## Clarity pass: the app as a beginner sees it (2026-11-19, `fix/beginner-clarity`)

Walked through the starter as a new learner (screenshots of every card and page, fresh and finished). Fixed what could
confuse, not the lessons:

- **Skipped is not done.** Home, the project header, the sidebar, the Plan and Finish counted skipped steps as done
  ("All steps done", "100%", "37/37"). Now they count done steps only and say how many were skipped. The Plan has
  **Do This Step** on each skipped step (new edit `reopenStep`): it becomes the step to do, and the guide points at it.
- **One setup command.** "Gaide can do this step for you" showed the command, and a second box showed it again. Now
  one box, with Copy, Do It for Me and "Always Do Setup for Me".
- **No dead buttons without an AI.** The card's "⌥G Ask about this step" and the Stuck panel's Nudge / Hint / Show Me
  only show when an AI can answer (`AiView.ready`). Without one, the panel says where help is (Gaide checked, Show me).
- **The card says "Step 5 of 37"**, not "FIG. 05 5 / 37".
- **The starter's plan is read-only** (no Add Step, Add Milestone, Delete); its Finish page has no GitHub link (the
  starter has no GitHub), and the end message doesn't ask for one.
- **The AI reads as optional**: Home says the starter needs none; New Project points to the starter; Settings links to
  Google AI Studio for a key.
- **Checked:** typecheck, 327 tests (new: skipped counts and Do This Step), starter smoke screenshots before and after.

## Pictures: the learner's own plots in Gaide (2026-11-20, `feat/learner-plots`)

- The starter already had the learner draw digit.png, loss.png and mistakes.png, but Gaide never showed them, and each experiment overwrote loss.png.
- Now a step whose check waits for a `.png` in the project is a picture step (`src/core/pictures.ts`). When it is done, Gaide keeps a copy in its own data folder, named for that step. A file changed more than a minute after its step was done is not kept for that step: it came from a later run.
- New step field `look`: what to look for in the picture. The starter's six picture steps have one. Other steps fall back to `expect`.
- Now shows the last file drawn; Finish shows all of them. Runs of the same file sit side by side: the learning-rate and rounds experiments can be compared.
- Only real PNGs (checked by their first 8 bytes) under 4 MB are shown. Removing a project removes its kept pictures.
- Dev check: `GAIDE_SMOKE_PICTURES=<dir>` with `GAIDE_PROJECTS_DIR` draws stand-in plots, marks each picture step done in turn, checks that each loss run kept its own picture, and saves screenshots of Now and Finish.

## The tutor on the card (2026-11-20, `feat/card-tutor`)

David's goal: someone beside you on screen while you build an ML project. A review of the guide found its AI help blind (it got only the check's one line, not the learner's file or screen), in the wrong place (Gaide's window, behind VS Code), and late (5 minutes, or the same error twice).

- The AI hint now gets the learner's files for the step (from its check and its command, numbered, up to 3) and the text of the window in front (⌥G's screen reading). Redacted before sending, as before.
- Where the learner types the code (no coding AI), the hint has a tutor's voice: find the cause in their file, name the line, explain the idea, don't write the fix until "Tell Me More". Under 70 words, for the card.
- The answer shows on the card (its tutor block), with Tell Me More and Got It. A check's hint on the card gets "Why? Ask Gaide". Two minutes without progress: the card offers "Look at My Code". With an answer showing, the check's hint is hidden (one explanation, not two).
- New card buttons go through the same click path as Done (zones with an action each, `pointer-events: auto`).
- Dev check: `GAIDE_SMOKE_TUTOR=<dir>` with `GAIDE_PROJECTS_DIR` and `GAIDE_AI=mock`: a slip in look.py, then Why? Ask Gaide, Tell Me More and Got It, clicked through the overlay. Real Gemini answers are not checked by it.

## AI-made ML plans are tutor plans (2026-11-20, `feat/learner-check`)

The AI planner still wrote "Ask Claude Code to …" plans, even for ML. The main path is a tutor: the learner types the code. So ML ideas (`ml`, `data`) now get a tutor plan.

- The AI writes only the teaching, in three step types: `write` (file, code, optional ___ blanks with a "think" question, what each part does), `run` (file, and `makes`: the file the script saves last), `change` (one line: the line as it is, and as it should be). Prompt: `src/core/prompts/tutorPlan.ts`.
- Plain code does the rest (`src/core/tutorPlan.ts`): each line's check comes from the code itself (spaces, quote kind and a trailing comment don't matter; a ___ line is checked twice: there, then right), and the instructions, bubbles and arrows come from the starter's own `write`/`run`/`change`.
- Plain-code rules, step by step in order: a file is written before it is run or changed; a run's script really saves its `makes` file; a change's old line is in the file at that point and the new one isn't yet; only installed packages; no `input()`, `plt.show()`, web fetching or commands. What fails goes back to the AI once; what is still wrong is left out, with the steps that needed it.
- Setup is the starter's (no coding AI). After a setup done first, only "Get Python and the ML tools" is added. torchvision is now installed too.
- Not checked yet: plans from real Gemini, and whether the AI's code really runs (only `py_compile` and the line checks run).

## The learner check (2026-11-20, `feat/learner-check`)

Polish item 1: one check that does a whole AI-made plan the way a learner does, and fails on any step that doesn't tick off.

- `GAIDE_SMOKE_LEARNER=<dir> GAIDE_PROJECTS_DIR=<throwaway>` (`src/main/learner-smoke.ts`). With `GAIDE_AI=mock`: the pretend AI's plan. Without it: the AI set in Settings, so a real plan, and the AI's own code really runs.
- It really installs Python and the ML tools in the project. Each write step goes in twice: first with the ___ left in (Gaide must not pass it), then the answer typed the way a learner might (no spaces around `=`, single quotes). Each run step really runs (its output goes to `runs.txt`). A guess on the card is clicked through the overlay's own click path. Each step must tick off by itself, in order.
- Not covered: typing through VS Code's keys (the file is written directly), and the setup steps before the ML tools (counted as done).
- Found on its first runs: the starter's pre-written guess questions were matched by step title, so an AI plan's "Look at the data" (about flowers) asked about "the scanned digits". Now they are only used in the starter; AI plans get their own question from the AI.

## The card in small parts (2026-11-20, `feat/learner-check`)

David: the card covered too much of the screen. A step is now shown in small parts, one at a time, with dots, Back and Next: what happened before (the last run, the guess's answer, this part's goal), the guess (before acting), then what to do, with code longer than 5 lines 4 lines at a time ("Lines 5–8 of 13"). Done is on the last part; a hint or the tutor shows on whichever part is open. The live card now reports where its buttons are after every change (the hidden copy that places the card shows all parts, so it's never placed too low). The learner check clicks Next through every part.

Found by the learner check while doing this: the runner's sweep (later steps done early) ticked off every "change, then run again" step before the change, since its check ("output newer than the script") was true after the first run. Such checks (`ordered`) are never ticked off ahead of time now.

## A warning before a skip (2026-11-20, `feat/skip-warning`)

Polish item 8, the rest: in David's Premier League test, skipped write steps broke later steps. Now Gaide says so before the skip (plain code, `neededLater` in `src/core/changeLine.ts`): the first later step, not done yet, that runs the file or changes a line the step adds. On the card it comes before "Click Done again to go on anyway". In Gaide's window, Skip Step first shows it and becomes Skip Anyway.

## You and the AI: a clear line (2026-11-20, `feat/you-and-ai`)

David: keep Claude Code and Codex (everyone will use AI), but draw a fine line between what the learner does and what the AI does, and weigh the learning against the result. The ratio is Claude's call.

- AI-made ML plans get a fourth step type, `given`: lines the AI wrote (loading data, plots, saving), which the learner pastes. The step is `owner: "ai"` (new step column, migration 12). Its check is the same as a write step's, so skips, sweeps and missed-step words work alike.
- The line in plain code (`coreIn`, `src/core/tutorPlan.ts`): a given step may not hold the ML core (a network, loss or optimizer, `.backward()`, `.fit()`, `.predict()`, a score, a sklearn model). Such a step goes back to the AI once, then is left out. The prompt asks for about a third of the lines typed, and every model, training loop and score typed.
- The card says "The AI wrote these lines: copy them" and has a Copy button (no "type it yourself" coaching for them); "paste" in place of "type". Gaide's window says "Copy the AI's lines".
- The end of the project: "You typed N lines yourself … The AI wrote M … X% of your project is your own code" (`src/shared/codeSplit.ts`).
- Not yet: the coding AI (Claude Code, Codex) writing given steps itself. For now Gaide's planner writes them and the learner pastes, so it works without a paid coding AI. Not yet either: the AI's share growing as the learner masters an idea.

## The guide adapts to an error (2026-11-16, `feat/error-watch`)

David's report: a pasted command gave an error in the terminal, and the guide kept its fixed step.

- **Cause:** the guide only followed each step's check ("not done yet"). It never read the terminal. The hint ladder
  and ⌥G did exist, but the learner had to ask.
- **Now:** while a step is on screen, plain code reads the terminal in front every 1.5 s
  (`core/observe/trouble.ts`). It lines the text up with the look before, takes only what is new, waits until the
  output has stopped, and looks for a line that says a command failed (`command not found`, `npm error`, `fatal:`,
  a Python traceback, `Permission denied`, a rejected push, …). An open quote (`dquote>`) counts too: plain code
  answers that one (Control-C), with no AI call.
- **Then the AI, once per failed command** (`trouble`, JSON): it gets the step, the command the step gives, the
  failed command and what it printed. It answers with what went wrong and what to do now, and one command when one
  command fixes it. It can also say "not an error" (a warning).
- **The plan stays.** The step is still the current one and its check goes on. Only the bubble changes: the help,
  with the fix on the Copy button ("Paste this here and press Return", or "in Terminal" when the arrow is somewhere
  else). A command that then runs with no error brings the step's words back. So does closing the help in the
  window, and the step's check passing. The same error twice also gets the explanation in the window (PRD §5.5).
- **Safety, in plain code:** only terminal apps are read without the learner asking (never an editor or a
  browser). Keys, tokens, passwords, long random strings and the home folder's name are taken out before the text
  is logged or sent. A fix with `sudo`, `rm`, `--force`, `--hard` or a pipe into a shell is never offered: the
  bubble then names the error in plain words. The same plain words show when no AI is set up or it is down.
- **Checked:** 13 new tests (269 pass). A real Terminal window that ran a failing command, read through
  Accessibility look by look: one error, after the output stopped, with the right line.
- **Not checked:** the changed bubble on screen with a real step; a real answer from Gemini.
- **VS Code's terminal (2026-11-17):** it gives no text through Accessibility (the same for Cursor), so the screen
  reading above only sees Terminal, iTerm and the like. For VS Code there is a small helper extension
  (`resources/gaide-vscode`, packed into the app). It uses VS Code's shell integration (1.93 and later): when a
  command in the terminal ends, it writes the command, the exit code and (for a failed command only) the end of the
  output to a file in Gaide's folder. It records only while Gaide is guiding (Gaide keeps a flag file fresh).
  `main/editorTerminal.ts` reads the new lines every 1.5 s. The exit code says whether the command failed: no
  guessing from words. Exit 0 after an error brings the step's words back; above 128 (Control-C) is the learner's
  own doing. Then the same path as above: scrub, AI, bubble ("Paste this in VS Code's terminal").
- **Install of the helper:** `EditorTerminal.install()` packs a `.vsix` and runs the editor's own tool
  (`code --install-extension`). It runs by itself while Gaide guides, when the editor is on the Mac and does not
  have this version yet (tried again every minute: the editor may be installed during setup). David said yes to
  this on 2026-11-17. Not in development checks. To remove it: `code --uninstall-extension gaide.gaide-terminal`.
- **Checked (VS Code part):** 5 more tests (274 pass): the file reader, the `.vsix` contents, raw output to plain
  text, exit codes, and the bubble's words. In David's real VS Code (1.146), with his yes: the helper installed with
  `code --install-extension`, started without a restart, and reported two failing commands run in a new terminal
  (`nmp run dev`: exit 127, "zsh: command not found: nmp"; a Python import: exit 1, the `ModuleNotFoundError` line)
  and the working command after them (exit 0). **Not checked:** the changed bubble on screen with a real step; a
  real answer from Gemini; Cursor.
- **Limits:** an open quote (`dquote>`) is not seen in VS Code (no command ends). A dev server that prints an error
  and keeps running is not seen there (no exit code yet). Errors inside Claude Code's screen are left to Claude
  Code. In Terminal, a program that never stops printing is never "stopped", so its error waits.

## Claude's turn, explained as it happens (2026-11-21, `feat/claude-turn-card`)

David: while Claude Code writes an ML project, the guide shows what is happening, and after the turn it asks a guess. But the learner must know what is happening first: never a guess they have no clue about. The guide never clicks or switches windows on its own.

- **Live cards, plain code only (no AI, so no cost per edit).** Claude's `edit` hook already fires after each edit. On each one, Gaide diffs the project against its last snapshot (no code passes through the hook). A fixed pattern map turns the new lines into an ML part: "the training loop", "testing the model", … One card for each *different* part, not one for each line. The same part again in a turn makes no new card. Each card stays at least 4 s; a newer one waits in line. No match: no card.
- **Card words:** "Right now Claude is writing ___. It helps ___, and it is for ___." Tag: *Claude wrote this*.
- **End of the turn: one AI call** for a guess on one key line, then the answer. The guess is shown only if it is fair, checked in plain code: the learner saw the card for that part, the AI's `clue` is in what they saw, and that text does not give the answer away. "Not sure yet" is always a choice; picked twice in a row, the next 3 turns explain with no guess.
- **Show me / Follow along:** Show me opens the file at the line (`vscode://file/…:line`). Follow along (the learner turns it on) has the VS Code helper open each file beside the terminal with `preserveFocus`, so the keyboard stays put.

Steps:
1. The pattern map (`core/observe/liveParts.ts`), the card queue, and the observer's per-edit diff. Tests.
   **Done (6084d3e):** `partsIn(diff)` → parts with their file; `LiveCards` (`add`, `newTurn`, `shownParts`, `stop`) calls `show(card)` with `{ id, what, helps, for, file, text }`; `ProjectObserver` takes `onEdit(changes)`. Nothing is wired to the screen yet.
2. Live cards on screen, with the tag. Where: `src/main/guide.ts:92` makes the `ProjectObserver`; pass `onEdit` there. Feed `partsIn(c.diff)` into a `LiveCards` held by `TeachService` (`src/main/teach.ts`). Call `newTurn()` when a turn starts and `stop()` when the plan stops. Add the card to `TeachView` next to `explanation`, show it on the card in the renderer with the tag "Claude wrote this", and let the end-of-turn explanation (`turn()`, `teach.ts:280`) replace it. Only in plans with a coding AI that has hooks (`isCodingAiTurn`, `CODING_AIS[...].hooks`). Tests for the wiring.
   **Done:** the observer tells `onTurnStart` on Claude's "prompt" event and `onEdit` after each edit; `GuideService.aiEdit` passes an edit on (`listener.edit`) only when the plan's coding AI has hooks and the turn is the AI's (`isCodingAiTurn`); `listener.turnStart` → `newTurn()`, `listener.reset` (the project is forgotten) and `TeachService.stop()` → `stop()`. `TeachView.live` = `{ part, what, text, file }`; the project page shows it as "Right Now" with the tag *Claude wrote this* (`LiveCard`, `Teach.tsx`), above the explanation; `turn()` clears it. `shownParts()` stays known after the turn, for step 3. Not yet on the on-screen cursor card. Tests in teach.test.ts and observer.test.ts.
3. The end-of-turn guess and its plain-code checks. Tests.
   **Done:** `LiveCards.shown()` = the cards that really came on screen this turn (one still in line was never seen; replaces `shownParts()`). At the turn's end, if they saw a card and the dial is not "ship", one AI call (`askTurnGuess`, `core/turnGuess.ts`) gives `{ part, line, clue, question, options, answer, why }`. `fairTurnGuess` keeps it only if: the part's card was seen, the clue is in that card's words, the line is a code line the turn added (`addedCode`, not a comment or import), it is a question with 3 different answers, and the right answer is not in the card or the question and its meaning words are not all on the card. The answers are turned round. `TeachView.turnGuess` shows the line, the question, the 3 answers and "Not sure yet" (`TurnGuess`, `Teach.tsx`); the answer and the explanation come only after they pick (`teach:turn-guess`). No card, an unfair guess or an AI error: explained at once. Logged as `understanding` / `turn_guess` (with `notSure`, for step 5). Tests in turnGuess.test.ts, liveParts.test.ts and teach.test.ts.
4. Show me, then Follow along (helper change).
   **Done:** `addedCode` reads the hunk headers, so each part has its line in the new file (none in a notebook). The live card shows `file:line`, a **Show Me** button (`TeachService.showMe("live")` → `GuideService.openFile`, `vscode://file/…:line`; `showLine` uses it too) and a **Follow Along** box, off at first (`teach.follow` state). The guess card has Show Me too (the line is found in the file). With Follow Along on, each live card writes `{ at, path, line }` to `follow.json` in Gaide's folder (`EditorTerminal.follow`); the helper (0.2.0, reinstalls by itself) watches it and opens the file with `vscode.open`, `preserveFocus`, beside the editor in front (or where it is already shown), only in the window whose folder has the file, only while Gaide guides, and not if the request is older than 10 s. Tests in liveParts.test.ts, teach.test.ts and editorTerminal.test.ts. **Not checked:** the helper opening a file in a real VS Code.
5. The "Not sure twice" rule. Smoke run in the real app.
   **Done (rule):** `GuessRest` (`core/turnGuess.ts`, plain code): two "Not sure yet" picks in a row, and the next 3 turns that would ask a guess are explained with no guess (and no AI call for one). A real answer starts the count again; forgetting the project clears it. Kept in memory, so a restart of the app clears it too. Wired in `TeachService.turn()` / `turnGuess()`. Tests in turnGuess.test.ts and teach.test.ts.
   **Smoke run: not done yet.** The ML end-to-end check (`GAIDE_SMOKE_E2E`, `GAIDE_MOCK_STACK=ml`) now watches the training-script turn: it waits for the training loop's live card, takes `e2e-ml-live-card.png`, then the guess (`e2e-ml-turn-guess.png`), answers "Not sure yet" and checks the explanation comes (the pretend AI has a fair guess on `for epoch in range(EPOCHS):`). But the pretend AI now picks a tutor plan (the iris tree), so that step never comes and the check passes without reaching it. `GAIDE_SMOKE_TEACH` is stale the same way (it looks for an "Ask …" step). Next: a smoke start with a plan that has Claude Code turns.

## Two ways to build: By Hand and With Claude Code (2026-11-21, `feat/with-claude`)

David: before a project starts, the learner picks who writes the code, and can change it later. With Claude Code, Claude builds in the terminal and the card says which file to look at and teaches what is happening. Rule: before Gaide asks a guess, it has already given enough to make an informed one.

Found first: every new AI project was a tutor plan, and tutor plans had no Claude Code steps, so the live cards and the turn guess (above) never came on screen in a new project. One plan now serves both ways; only who writes each piece differs.

1. **The choice** (`NewProject.tsx`, `projects.pick(index, mode)`, `shared/mode.ts`). By Hand: the tutor plan as it was. With Claude Code: the starter's setup plus Claude Code's install, sign-in and leave steps, and "Start Claude Code in your project" last (`starterSetup(codingAi)`).
2. **Claude's pieces** (`tutorPlan.ts claudeStep`, plain code). Each write or given step becomes a request (owner `codingAi`): what the piece does and why, the plan's own names (`namesIn`), the files a later run waits for, and the lines a later change changes (kept as they are, on their own line). The card shows "What it will write" and why before "Your request". Done only when Claude has stopped (`codingAi` check `open: "idle"`, `ProjectObserver.turning()`, a lost "stop" counts after 10 quiet minutes) and the file has one of the piece's new library calls (`newCalls`), those files and lines, and Python can read it. Run and change steps stay the learner's.
3. **Teach before the guess** (`turnGuess.ts`, `liveParts.ts`). A live card counts as seen only after `READ_MS` (2.5 s) on screen. The guess's clue must be in that card or in what the step's card taught before Claude started (`taughtBefore`), and the AI is told exactly what the learner saw.
4. **Switch later** (`projects.setMode`, `Now.tsx WhoWrites`). Each tutor step keeps the AI's own step (`steps.tutor`, migration 14). Switching makes the steps still to do again for the other way; done and skipped ones stay. Setup gains Claude Code's steps, or loses the ones not done.
5. **The learner check With Claude** (`GAIDE_SMOKE_LEARNER` with `GAIDE_SMOKE_MODE=claude`): Claude's turns played as its hooks; the card must teach first, the step must not tick mid-turn, a live card while it writes the ML, a fair guess after, then the explanation.

## Finalize pass (2026-11-22, `fix/finalize`)

- **Old branches checked.** Every unmerged branch is in `fix/plan-drops` except `fix/faster-tracking` and `fix/covered-windows`. `fix/covered-windows` was rebuilt before (1d7c32f). `fix/faster-tracking` was mostly replaced by the newer runner (quick looks, SEEK_MS). Its one useful part is rebuilt here: the guide reads the front app every 0.25 s, and an app switch makes the runner look for the target at once (`runner.look`, `guide.ts watchFront`).
- **Checks.** Typecheck clean, 419 tests pass. The learner check passes in the real app with the pretend AI, By Hand and With Claude (`GAIDE_SMOKE_MODE=claude`).
- **Still open:** the stale `GAIDE_SMOKE_TEACH` and the e2e Claude-turn step (see "Claude's turn" above); the Now page still has much text (polish item 4).

## Real data (2026-11-22, `feat/real-data`)

A friend's test said the teaching didn't help him learn. The saved AI plans made up their own data (`data.py` with random matches): already clean, so the learner never learns to look at and clean data, and the scores mean nothing.

- **The list** (`src/core/datasets.ts`): 10 free datasets that download with no login (Premier League results, penguins, Titanic, car fuel use, diamonds, NYC taxis, tips, red wine, Spotify tracks, CO2 by country). Each has its URL(s), source, columns, what to predict and what is messy. The "Messy" notes were checked against the real files with pandas.
- **The prompts.** Ideas must be built on a listed dataset or a torchvision set. Plans load a listed dataset word for word. The first milestone teaches the data: download and save it (given), look at it (typed: shape, types, missing values, value counts), clean what the look showed (typed, with ___ on a cleaning choice).
- **Plain code** (`tutorPlan.ts`): a URL not in the list is a step problem (repaired, or the step is left out). A plan with no real data (no listed URL, no `load_`, no torchvision set) is `gutted`, so it is written once more.
- **`npm run check:datasets`**: each link still downloads, and its first line has the listed columns. Not in `npm test` (it needs the internet). All 11 links pass.
- **Not yet:** the learner's own exports (Spotify, Strava); scraping, APIs and Kaggle (accounts and keys). A real-Gemini run of the learner check on the new prompts.

## Courses, not short plans (2026-11-22, `feat/real-data`)

David: the AI projects are too simple, done in about 20 minutes, with too few steps to learn from. Causes: the prompt asked for 3 to 5 milestones of 3 to 8 steps (Gemini took the low end), the idea prompt said "small enough to finish", and a whole plan in one answer (24,000 tokens) runs out of room at about 30 steps, after which the checks took out more.

- **Two passes** (`planner.ts writeCourse`). An outline first (`TUTOR_OUTLINE_SYSTEM`, `OutlineSchema`): each milestone has a kind, a title, a goal, the idea it teaches and one line per step. Plain code checks it (`outlineProblems`): at least 6 milestones and 35 steps, 4 to 9 steps each, `data` first, `transfer` last, `baseline`, `model` and `errors` always, `network` in an "ml" project. With problems, it's written once more with them named; the better one is kept. Then one call per milestone (`tutorPartPrompt`, `TutorPartSchema`), which sees the whole outline and every file written so far, settled on its own (`settleSteps`). A gutted milestone is written once more. The whole course isn't written twice (16 calls).
- **The course shape** (`MILESTONE_KINDS`): real data → a baseline to beat → a first model → where it goes wrong → better inputs → a neural network (or a second model) → overfitting and tuning → transfer: the same ideas on another listed dataset, with ___ on the key parts and no line notes.
- **The finished course** (`courseProblems`): 6 milestones, 35 steps, 2 experiments, a score the learner types, real data. Short of that is `gutted` (with `short`, the reasons).
- **Detail rule:** each step does one thing; "why" says what the learner understands after it, not what the code is.
- **Pretend AI:** `TUTOR_OUTLINE` and one milestone per call. Learner check passes, By Hand and With Claude (8 of 8 steps; the pretend course is short, so it is `gutted`, as it should be).
- **Not yet:** a real-Gemini run (David's key). A transfer step where the learner writes the code with only the goal shown (now: ___ on the key parts). The learner can't start milestone 1 while the rest is written.

### First real-Gemini course (2026-11-22)

The learner check with real Gemini (key pasted in the dev Settings, memory only) wrote "Spotify Genre Classifier": 8 milestones, 54 steps, in 282 s (outline, 8 parts, 5 repairs). Real data cleaned for its real problems (duplicates, the unnamed column), a baseline, logistic regression, a confusion matrix and the wrong rows, two ratio features, a random forest (a "data" idea: no network), a depth curve for overfitting, then a transfer to penguins. It failed at step 4: a run waited for raw_spotify.csv from a script that only read it. Fixed (`writes`). Found on the way: no retry on a 429 (added), repairs refused by Gemini at 60 steps (now 10), and a free key's daily quota runs out after about one or two courses (~15 to 20 calls each, previews included).

## Three ideas from Brilliant (2026-11-22, `feat/real-data`)

Gaide is the step after Brilliant: you understand the ideas, now build a real thing. To own that, three ideas from it:

1. **Tested courses: a fixed core path** (`src/core/courses`). The first real-Gemini course (Spotify genres) frozen in the AI's own shape and fixed by hand until it really runs. `npm run check:courses` (GAIDE_PYTHON=a project's .venv/bin/python) plays every step with real Python and data. It found a run that only read its file, a wrong file name across milestones, a duplicate step, a column no step made, a false "underfitting" lesson (depth 4 scored higher; now depth 1: 85% vs 95%), and many "what you'll see" texts with wrong numbers (a 33% baseline that is really 44.7%). All rewritten with the real output. New plain-code checks from it: `writes` (a run waits for a file its script writes) and `readsIn` (a script reads only files an earlier step saves). The new-project page shows tested courses first (no AI needed), with Who writes the code above both paths. More courses: generate with Gemini when the quota is back, then freeze, fix and check the same way.
2. **Interactive pictures** (`renderer/src/explore`, `shared/concepts.ts`): overfitting, the learning rate, a confusion matrix. Plain code matches a step to its idea; the picture shows under the step, the card has "See it", and the Ideas page has them all. Each verdict follows the example's own numbers (checked: level 2 is still underfitting; a learning rate of 1.00 bounces forever).
3. **Short sessions:** each milestone is one sitting of about 30 minutes that ends in a win (course rules), and the next part's first card says the last part is done, that this is a good place to stop, and how long the next part takes (`CardIntro.pause`).

Still open: more tested courses (one with a neural network); a picture per course from the learner's own numbers (the confusion matrix shows the Spotify course's); streaks or a "come back tomorrow" reminder. A runner timing test ("how long the current step has been current") failed once under load and passed 3 times after: flaky, not from this work.

## Second tested course: a neural network (2026-11-22, `feat/nn-course`)

"Car Fuel Use Predictor" (`src/core/courses/car-mpg.json`, stack `ml`): written by hand (no Gemini quota needed), each script first run for real, and every number in "what you'll see" copied from the run. 8 parts, 47 steps, 7 experiments.

- **The path:** clean 398 cars (6 with no horsepower) → a baseline that guesses the average (5.88 mpg) → a linear model (2.50; weight only: 3.46) → its errors curve: light and heavy cars are guessed too low → better inputs: origin as numbers, `1000 / weight` for the curve, scaling with the training cars' numbers (2.23) → a PyTorch network the learner types: layers, loss, optimizer, training loop (1.91; a learning rate of 0.0001: 22.10) → overfitting: 3,000 epochs (test loss lowest near 1,000), 256 units (train 1.3, test 9.6, 2.14 mpg; with the pinned versions, see the tester polish below) → early stopping at 1,000 (1.68) → transfer: the same network on red wine with ___ on the key parts (baseline 0.69, network 0.52).
- **Honest notes in the text:** better scaling alone doesn't change a line's score; picking the epochs by the test set is a leak, and real work uses a validation set.
- `npm run check:courses car-mpg`: every step runs, about 30 s in all.
- `model.eval()` couldn't be in a course: the `eval` rule matched it (allowed since the tester polish). Not needed here (no dropout).

## Third tested course: pictures and a network with filters (2026-11-22, `feat/image-course`)

"Clothes Picture Classifier" (`src/core/courses/clothes-images.json`, stack `ml`): written by hand, each script run first, every number in "what you'll see" from the real run. 8 parts, 49 steps, 5 experiments. Data: Fashion-MNIST and MNIST from torchvision (no listed URL needed).

- **The path:** 70,000 clothes pictures as 28 by 28 numbers → a baseline guess (10.0%) → logistic regression, one weight per pixel (82.6%; 1,000 pictures: 78.9%) → a confusion matrix and the wrong pictures: shirts are 56% right, most often guessed as pullovers → a PyTorch network the learner types, batch by batch (86.9%; lr 0.1: 35.2%) → a network with filters: 5 times fewer weights (20,490), 89.8%, shirts 79% → overfitting: 500 pictures, train 96.8% vs test 80.3%; 5,000 pictures close the gap to 9.6% → transfer: the same network on handwritten digits with ___ on the key parts (baseline 11.3%, network 98.1%).
- `npm run check:courses clothes-images`: every step runs, about 4.5 minutes in all (the filter network and the 5,000-picture run are the slow ones, on CPU).
- No dropout: it needs `model.eval()`, and the `eval` rule blocked it (allowed since the tester polish: a name after a dot is a method).

## Tester polish (2026-11-22, `fix/tester-polish`)

Before the first testers. The tested courses are their path, so each one is checked twice: its Python (`check:courses`) and in the real app (the learner check).

- **Pinned ML versions** (`starter.ts ML_PACKAGES`): torch 2.15.0, torchvision 0.29.2, scikit-learn 1.9.1, scipy 1.18.1, pandas 3.1.1, numpy 2.5.5, matplotlib 3.11.2. Without pins, each tester got the newest versions, and the numbers changed: the car course's big network gave 2.14 mpg where the text said 2.25 and "worse than the straight line (2.23)", which was then false. Change a pin only with a new `check:courses` run.
- **`check:courses` checks the numbers** (`courses/index.ts missingNumbers`): each decimal and percent in a run's "what you'll see" must be in that run's output or an earlier one's (rounding allowed). Quizzes aren't checked (they may use a made-up number). All three courses pass. Car texts fixed (1.86; big network 2.14, test 9.6).
- **The learner check plays a tested course** in the real app: `GAIDE_SMOKE_COURSE=<id>` with `GAIDE_SMOKE_LEARNER` (no AI key needed). Every card, the ___ refused, the learner's own typing style taken, every run, every tick.
- **TESTING.md rewritten** for today's Gaide (it still described websites and Codex).
- Home's "Next" names the tested courses. The way-in chip names the app ("click the VS Code icon in the Dock").
- **Found by playing the courses in the app:** a `___` line that is in the code twice (clothes step 38, two `nn.MaxPool2d(2),`) passed with the `___` left in, since the other copy matched. Now a repeated line must be in the file as often as in the code (`linesWanted`). The card hung off the bottom of the screen above the Dock (placed by its measured height, then it grew): now kept on screen by its real height. A run's card said "No new raw_spotify.csv yet. If it stopped with an error…" before the learner ran anything (the last step's save, seen late, counted as work): a save in a step's first 1.5 s no longer counts (`NEW_STEP_MS`).
- **Seen once, not again:** the spotify learner check stopped at step 1 with no error (the next run passed all 53 steps); clothes step 22's Next once didn't take the click.
- **Later the same night.** `check:courses` passes for all three courses with the pinned versions. The learner check passes for the car course in the real app (47 of 47). The Now page shows one short instruction first, then the command; Why and "You should see" are one click away (polish item 4). A hard word on the card looks like a link now (accent colour, solid underline), not a dotted typo mark. The learner check takes a picture of the Now page (without bringing Gaide's window forward: the card follows the front app).
- **Ready for testers (2026-11-23).** The learner check passes for all three courses in the real app: Spotify 53 of 53, Clothes 49 of 49, car 47 of 47. 434 tests pass. `npm run package` made `release/Gaide-0.1.0-arm64.zip` (ad-hoc signed, Apple silicon only).

## First tester's feedback (2026-11-23, `fix/tester-feedback`)

- **Ideas ignored "running / Strava":** no dataset was about running, so the AI picked others. Added Boston Marathon 2014 (32,000 runners, split times: predict the finish time, like Strava). The ideas prompt now puts their own topic first. More sport and health datasets added (2026-11-24, `fix/tester-ready-2`): Olympic athletes 1896–2016 (predict the sport from height and weight: a forest gets 77% against 51% for the most common sport), medical insurance costs (smokers pay about 4 times more), and Pima diabetes (missing values are 0). Each was loaded and modelled with the pinned versions before it went in the list.
- **Pasting a key was slow:** the check was a chat (the model thinks first). Now one model look-up.
- **The wait for ideas was off screen:** the page scrolls to it, then to the cards.
- **"Rate limit reached" on a new key:** the quota belongs to the Google project, not the key, and a free key has few calls a day. Fixes: the error says which limit (minute or day, its size, the model); card previews only for a clicked card (3 calls fewer per Suggest); a daily limit moves calls to another model the key can use (flash-lite first) at once.
- **Raw JSON error on Create Project:** a run step's hint ("No new <chart>.png yet." + the tip) went past 200 characters with a long file name. Hints are kept to 200; a shape error shows plain words.
- **Writing a plan took 5 to 10 minutes before anything opened:** the project now opens after the outline (about half a minute), with every part named and a "Wait while Gaide writes this part" step in each. The parts are written one by one in the background (`writePart`, `ProjectService.writeRest`) while the learner does setup; the project page says "part 3 of 8". A failure stops there with Try Again, which goes on from that part; a course left half-written when Gaide quit goes on when it starts again. One AI course is written at a time. With Claude, when a part is written, the requests not done yet in the parts before it are made again with its steps in view (lines a later part changes, files it saves; `refreshRequests`, 2026-11-25).

## Before the second test (2026-11-24, `fix/tester-ready-2`)

- **More sport and health data:** Olympic athletes, medical insurance costs, Pima diabetes (see above). `check:datasets`: all 14 links ok.
- **The waiting step of a part still being written** ("Wait while Gaide writes this part") gets no stuck offer and no AI help. Before, after 2 minutes the card offered "Gaide can look at your code", and the same check result twice asked the AI by itself: calls a free key can't spare.
- **When writing stops** (a daily limit, no internet, or no key after a restart), the card of each part still to write says so and where Try Again is. Before, it still said "Its steps show up here soon".
- **Smoother start (onboarding):**
  - VS Code is one setup step Gaide can do: Microsoft's link (arm64, about 400 MB) into Applications, or the user's own Applications folder on a standard account. Before: two steps in the browser and Finder.
  - New Project with no key: the key box is right there, with the three steps to get a free key.
  - With "Always Do Setup for Me", Gaide installs VS Code and Python's ML tools ahead, while Apple's command line tools install. Dev check: `GAIDE_SMOKE_AHEAD` (passes: the tools were installed once, ahead, in 60 s). Note: it opens a VS Code window for its throwaway project.

- **Learner check again (2026-11-25, `feat/open-to-the-point`):** all three pass in the real app after the Car Fuel guesses, the scores and the new start page: car 47 of 47, clothes 49 of 49, Spotify 52 of 52. Spotify's step "Load data and count target occurrences" was removed: it had the same code as the step before, so Gaide ticked it at once and the learner never saw it. The check knew only "Open VS Code" as the way-in text (now "Switch to VS Code"). Next not taking a click (4 times in one car run, while the Mac was in use) didn't come back; the check now logs where Next was when it happens. `check:courses` passes (47 runs). TESTING.md: a new tester starts on New Project (Home is gone from the app).

## Car Fuel, the flagship course (2026-11-24, `feat/pitch-path`)

David chose one great course over many average ones; Car Fuel is it (the shortest path to a neural network). Pitch: "a tutor that lives on your Mac's screen and takes you from zero to real machine learning projects, one checked line of code at a time."

- **Guess before you run:** 11 guesses before the course's key runs (baseline, the line, weight only, better inputs, the network, tiny learning rate, 3,000 epochs, the big network, early stopping, wine). A course step's `guess` (tutorPlan.ts `guessFrom`) uses the guide's prediction card. "What you'll see" stays hidden until the guess. `check:courses` checks the numbers in each guess's explanation too: all 15 runs pass.
- **Fitting a line, an interactive picture** (Explore.tsx `FitLine`): 40 real cars, drag the line's height and tilt, watch the error against guessing the average, then "Let the Computer Fit It". It shows on the baseline and straight-line steps and in Ideas.
- **Your scores, run by run** (core/scores.ts, Scores.tsx): each run step's saved error goes into the project's record with the step's name, so the story stays when a later run overwrites net.json. Shown on Now (last 6) and Finish.

## Loose ends (2026-11-25, `chore/stale-checks`)

- **Old branches:** `fix/covered-windows` and `fix/faster-tracking` were already rebuilt on main (1d7c32f, 2d3c53a). Nothing left to merge.
- **Stale checks removed:** `GAIDE_SMOKE_TEACH` (a web-project check that looked for "Ask …" steps) and the e2e check's Claude-turn watch (never reached: the pretend AI picks a tutor plan). The learner check With Claude (`GAIDE_SMOKE_MODE=claude`) covers both: the live card, the guess after the turn, "Not sure yet", the explanation. It passes with the pretend AI.
- The pretend AI's turn explanation talks about ML code now (it still said "a climb form in page.tsx").
- **With Claude, requests see later parts:** a part written later could change a line, or need a file, that an earlier part's request didn't mention, so Claude didn't keep it. Now each new part remakes the earlier requests not done yet (`ProjectService.refreshRequests`). Test: a later part changes a line of look.py; part 1's request says to keep it (fails without the fix).

## Signing that keeps Accessibility (2026-11-25, `chore/self-signed`)

- Polish item 2, the signing half. A self-signed code-signing certificate, "Gaide Signing", is in David's login keychain (10 years). `GAIDE_SIGN_IDENTITY="Gaide Signing" npm run package` signs the app and ax-helper with it (hardened runtime). The designated requirement is now `certificate leaf = H"…"`, the same for every build, so macOS keeps Accessibility after an update.
- osx-sign skips its name check for a self-signed name (`identityValidation: false`): its list (`security find-identity -v`) shows only certificates trusted for everything.
- The first signed build asks for Accessibility once more (ad-hoc → certificate). Testers still click Open Anyway once on a new Mac (not notarized).
- Not checked yet: a second build keeping the permission on a Mac that granted it.

## Overnight (2026-11-26, stacked branches, none on main)

Branches, each on the one before: `fix/lost-permission` → `fix/next-click` (empty) → `feat/more-pictures` → `feat/transfer-less-help` → `feat/skills` → `feat/spam-course` → `feat/everest-course` → `feat/pokemon-course`.

- **Lost permission** (polish item 2, the message half): Gaide notices when macOS takes Accessibility away while it runs (before, only when it came back). The card says "Gaide can't point" with Fix in Settings (System Settings at Accessibility, and the help on Now).
- **Next not taking a click:** not seen in 4 real-app learner checks tonight (car 47/47, clothes 49/49, Spotify 52/52, Spam 41/41). The 4 misses were while the Mac was in use; the check logs where Next was if it happens again.
- **Three new interactive pictures** (`shared/explore.ts`, math tested): how a network bends (ReLU units on 40 real cars), a filter sliding over a boot (click an output pixel for its sum), keeping data back (1 neighbour: 0.00 on what it saw, worst on new cars). Ideas page in learning order.
- **Transfer part, less help in plain code:** its write steps keep no line notes (`lessHelp`).
- **Skills page** (sidebar, under Ideas): 18 ML skills found in plain code from the done steps of every project, each with where it was first learned (a link) and how often since.
- **Bug found by the learner check:** a change step on an indented line (in a list or loop) could never pass: its check was the bare line with `^` and no spaces. Now the check takes the file line's indentation (`changedLine`). AI plans could hit this too.
- **Three new tested courses** (`check:courses` passes for each, every number from a real run):
  - **Spam Catcher** (41 steps): 5,169 real texts. Baseline 87.4% (0 spam caught), Naive Bayes 98.4%, threshold 0.99 = 0 false alarms, your own texts, W1NNER fools it (4.9%), letter pieces fix it (100%), a PyTorch network that is no better (98.3%), Animal Crossing reviews (bad-review words: households, greed, refund). Learner check: 41/41.
  - **Everest or Bust** (36 steps): 73,007 Himalayan climbers. A one-question tree picks oxygen (75.4%), a tree with no limit learns by heart (87.0/74.9), a leak (highpoint: 88.4%), a forest (oxygen 0.476; deep trees rank age above oxygen), your own chance (81% with oxygen, 11% without), chess transfer.
  - **Pokémon Scout** (35 steps): unsupervised. K-means on six stats finds speedsters, walls, hard hitters, legendaries and not-yet-evolved Pokémon; scaling, the spread picture, silhouette, a PCA map, fast food transfer. `silhouette_score` now counts as a typed score.
- **Not reachable yet:** the start page shows the first 3 courses only (`Pick.tsx` `slice(0, 3)`). A layout for 6 is David's call (mockup in the morning notes).
- **Later the same night:** Everest passes in the real app (36/36) after its blank fix. Two more courses: **Will It Rain Tomorrow?** (35 steps: time, shift, split by date, a 70.3% "like today" baseline that a 72.5% model barely beats, a leak at 97.8%, Apple's share price that honestly can't be forecast) and **Is This Diamond a Rip-off?** (36 steps: the cut puzzle, a line pricing 1,356 diamonds below 0, gradient boosting 282 dollars off, bargains and rip-offs, house prices). Two more pictures: k-means step by step, and where to draw the spam line. Four more skills (text, groups, time, recommend the most alike). The learner check's "learner style" quote swap paired the wrong quotes across two strings (`f"…", x["item"]`): now a scanner, with a test (`learnerStyle.ts`).
- **Still later:** **What Should I Watch Next?** (36 steps: TF-IDF, cosine similarity, a Netflix recommender judged against random picks, 23.4% → 76.5% with genres → Better Call Saul with people, a film-or-show classifier with a genre leak, songs by sound) and **Write a Netflix Plot** (36 steps: counting pairs, a next-character network with an Embedding, memory 3 → 8, temperature 0.2 to 1.5, fake spam). Pictures: how alike two texts are, and temperature. Skills: recommend the most alike, write with a model. `CrossEntropyLoss` counts as a typed score. The course builders are in `scripts/courses` (each rebuilds its JSON exactly). Learner checks in the app: Spam 41/41, Everest 36/36, Pokémon 35/35, Rain 35/35, Diamonds 36/36, Watch 36/36.
- **Two more courses:** **Which Olympic Sport Fits You?** (38 steps: one row per athlete, k nearest neighbours, your own body's chances, a confusion matrix, Athletics hiding many bodies, penguins) and **Strange Space Rocks** (35 steps: anomaly detection on NASA's meteorites, data mistakes by plain rules, a map that shows where people look, log mass, an isolation forest, a rare class where accuracy hides recall, odd exoplanets).
- **Plan rules found by the learner check (they hold for AI plans too):** a ___ blank's pattern now leaves room for `.+?` (a 202-character check stopped the Olympic project from starting); a change step's hint falls back to the new line alone when two long lines go past 200 characters; a run of a script unchanged since its last run is refused (its check is already true, so it can never tick). Test: every check of every course parses as the database parses it, in both modes.
- **Dropped:** a transfer-learning course on CIFAR-10. Its download ran at about 6 MB a minute (170 MB): half an hour before a learner could start.
- **Two more courses:** **Taylor Swift Era Detective** (36 steps: the luck of one split on 191 songs, 70.8% to 83.3%; cross-validation 76.9% give or take 5.7; candy) and **See the Earth from Space** (36 steps: EuroSAT satellite pictures, a network from scratch 67.8%, ResNet18 transfer learning 88.4%; on 300 pictures 85.0% against 38.5%; clothes).
- **Card:** a code line too long for the card wrapped like a new line; now its rest is indented.
- **Start page (David chose option B):** every tested course as a card, in `Pick.tsx` ORDER (Car Fuel, Spam Catcher, Write a Netflix Plot first), then Your idea. Spam and space-rocks art kept clear of the length badge.
- **Final regression (2026-11-26, about 7am, final build):** the learner check passes in the app for all 14 tested courses (car 47/47, clothes 49/49, Spotify 52/52, and every new course end to end); the pretend AI's plan passes By Hand and With Claude (8/8 each); `check:courses` passes for all 14 (235 runs); 496 tests pass.

## Courses for every interest (2026-11-26, morning, `fix/morning-polish`)

David: "focus on things that many people would be interested in so any kind of user would find something." Each course on the start page now speaks to a group: cars, football, food, texting, TV, comics and films, adventure, sport, music (two), fashion, space, games.

- **Who Wins the Match?** (36 steps, football fans): two Premier League seasons. Always home win 46.1%, shots on target 63.7% (a leak: counted during the match), form from the last 5 matches 48.5%, the same form without `shift(1)` 70.6% (a leak in one line), 4 of 82 draws right, the bookmakers 58.6%, form and odds 56.2%, the chances of any match, then Spain with less help (home 43.9%).
- **Rate My Ramen** (35 steps, food): 3,166 instant noodles. Malaysia 4.16 stars, UK 2.99; pack 3.74, cup 3.49; one guess 0.763 off, the name's words with Ridge 0.728 (mushroom -0.77, goreng 0.58), brand, country and style 0.680; rate your own ramen; great or not 70.2% against 56.2%; coffee with less help (Ethiopia 85.48).
- **Hero or Villain?** (36 steps, comics and films): 11,356 Marvel characters. Red eyes 81% villains; always villain 59.2%; a forest 96.4% on its training characters, 70.0% on new ones; short trees 73.7/69.7; appearances lead; your own characters (70%, 18%, 14%); DC with less help (50.6% villains, 68.6%).
- **Hidden from the start page** (`Pick.tsx` HIDDEN; still built and tested): Diamonds, Will It Rain Tomorrow?, Strange Space Rocks.
- Data added to the checked list: La Liga 2023-24, DC characters.
- `check:courses` passes for all 17 courses; learner check in the app: football 36/36, ramen 35/35, Marvel 36/36.
- **Also fixed:** "Your project waits where you left it" on Ideas and Skills only when there is one; Spam and Clothes art clear of the Tested badge; numbers on the Fitting a line picture's axes; "missing missing values" (Spotify) and "the, and and a" (Netflix recommender), with a test for doubled words.
- **Card:** a long new line already in the code box isn't said again ("make it the line below"); a change that only takes a piece out says "take out `shift(1).`". The football course's home and away tables are three short lines each.
- **Then fixed (`fix/open-items`):** course cards say "36 steps + setup" (the project adds a setup part, sized by the Mac and the mode); the start page's bar is short and has no count, and New Project goes on from it (2 of 7); the learner check puts the card back and drags again if the Mac's own pointer moved during the drag (the one failed drag: the card landed where a real pointer left the screen). Netflix Plot passes again, 36/36.

## You lead, Claude types (plan, 2026-11-27, `docs/lead-engineer-plan`, not built yet)

Why: David's friends would not use Gaide ("not proven"), and David would not either ("looks too easy, not cool"). The direction: build real ML projects with Claude Code and really understand them, with Gaide teaching on the learner's own screen while the AI works. The look waits; the product comes first.

**Rules for every step below**
- **Every Claude turn has a learner action:** a decision before it, or a prediction or review after it. Watching is never a step on its own. Plain code checks this when a plan is built, like `courseProblems`.
- **Type it once, then Claude:** the first time a core idea comes up (training loop, split, loss, score), the learner types it By Hand with today's checks. After that, Claude types it and the learner reviews it. The AI's share grows as the learner masters each idea (from the skill record).
- **Teach before asking, then fade the help:** first time an idea shows up: show and explain it on Claude's real line, no question. Second time: one guided question that uses the rule already taught, with a hint. Later: "one of these lines has a problem, click it".
- **Plain code decides what and where; it must be exact.** A rule that isn't sure shows nothing. AI may only reword, later, and only with a plain-code check that its words name only what is in the diff.

**Steps (each on its own branch, tests, the With Claude learner check)**
0. **Accuracy test:** about 30 ML scripts written by Claude Code from different requests, some with planted bugs, labelled by hand (optimizer, split, leak…). Every rule runs on them. Target: zero wrong cards; misses are fine. Kept as a test.
   **Built 2026-11-27 (`test/accuracy-set`):** 30 programs from `claude -p` (`scripts/accuracy/make.ts`), 13 bug copies (`plant.ts`), labels in `src/core/accuracy/labels.json`, test `src/core/accuracy.test.ts` (each card in the whole file, and each code line alone). The first run found 7 kinds of wrong live cards, all fixed in `liveParts.ts`: names in a long `import (...)`, docstrings, words in strings, `nn.Module` as a type hint, `dropna=` as a keyword, `pca.fit_transform`, and the test card on training data (`.predict(X_train)`, XOR checked on its own 4 rows). Now 0 wrong; the test prints the misses per part. Claude wrote one real bug itself: `28-cifar` picks the best epoch by test accuracy.
1. **The line in VS Code:** the VS Code helper marks the exact line (background + border) and scrolls to it; the card is joined to it (look E).
   **Built 2026-11-27 (`feat/vscode-line`):** with Follow Along on, the helper (0.3.0) opens the file, centres Claude's line and marks it (yellow background, left bar, scroll-bar mark) for 8 s or until the next line. Tested with a pretend `vscode` (`editorHelper.test.ts`); not yet seen in a real VS Code. The joined card (look E) waits: the look is paused and needs a mockup first.
2. **Review** (`core/review.ts`): plain-code checks on the lines Claude added: scaling/normalising before the split, training on the test set, scoring on training data, no `eval()`/`no_grad()` in the test, no baseline, no seed. Shown at the three levels above.
   **Built 2026-11-27 (`feat/code-review`):** `core/codeReview.ts` (the name `review.ts` was taken by the spaced review). 10 rules: scaled or gaps filled before the split, trained on the test data, scored on the training data, chose with the test data, no eval()/no_grad() in a PyTorch test, no seed, no optimizer.step(), no zero_grad(), the target left in X. Each reads the whole file but names only a line Claude added this turn. Accuracy set: 0 wrong, 14 of 15 bugs found (missed: 29's leak, which needs to know casual + registered = cnt). After a turn, the first problem comes before the explanation (and takes the turn guess's place): 1st time shown on the card with why and fix (Got It; VS Code marks the line with Follow Along), 2nd a guided question with a hint, after a right answer "which of these lines has a problem?" (the line isn't marked then). Kept per problem in `teach.review`. Not built: no baseline (it fires on almost every program: better as a plan step than a review card).
3. **Live loss chart:** Claude's request asks for one line per epoch in `metrics.jsonl`; Gaide watches the file and draws train and test loss on the card. Alert (plain code): test loss up 2 epochs in a row while train falls = overfitting, stop near epoch N.
   **Built 2026-11-27 (`feat/loss-chart`), under the card only:** `core/metrics.ts`. Claude's request for a piece with `for epoch` asks for the metrics line; Gaide reads `metrics.jsonl` every second while it changes (`TeachView.metrics`); the overfitting alert is logged once per run. The chart (`renderer/src/guide/LossChart.tsx`, mockup approved 2026-11-27) is on the card while `metrics.jsonl` changed in the last 2 minutes (a review or an open guess comes first), and in Gaide's window.
4. **Deeper live cards** (`liveParts.ts`): read the real values (`lr=`, epochs, `batch_size`, `test_size`, layer sizes, dropout) and say what each does and what 10× bigger or smaller does. A fixed table, no AI.
   **Built 2026-11-27 (`feat/value-cards`):** `core/observe/liveValues.ts`. A value counts only when it is a number written in the code, and only on its own part's card (lr on the optimizer, epochs on the training loop, batch_size on the loader, test_size on the split, dropout and nn.Linear sizes on the model). `range(1, N)` says nothing (it is N - 1 epochs). Accuracy set: 42 values, each written that way in the code.
5. **Decide:** the learner makes the request to Claude, at three levels: build it from choices (each with why) → fill the gaps in a draft → write it alone. A plain-code checklist (file name, names later steps use, key calls, the split, the metrics line); Send stays locked until it passes. "Show Gaide's version" as a way out.
   **Built 2026-11-27 (`feat/decide`):** `core/decide.ts`. Gaide's request gets a `Settings:` line (the numbers in the step's code, not one on a line a later change needs). The checklist is read from Gaide's request in plain code: the file, the names later steps use, the lines to keep, the files to save, the split, the metrics line. Levels by count (`teach.decide`): 2 requests from choices (3 values per setting, each with why, picked on the card), 2 with gaps, then written alone. The card can't take keys (the overlay isn't focusable), so levels 2 and 3 are typed in Gaide's window; the card shows the checklist and its Copy stays away until the list passes. A request counts when Claude Code's hook says a prompt was sent; one sent as Gaide's version doesn't count.
6. **Pictures on the card:** when the diff adds something with a tested picture (`nn.ReLU` → how a network bends, `Conv2d` → a filter sliding, a split → keeping data back), the card offers it, opening wider for it.
   **Built 2026-11-27 (`feat/card-pictures`):** `shared/concepts.ts pictureInCode` finds nn.Conv2d, nn.ReLU/F.relu or a split in the lines Claude adds; the live card (and the explanation) offer "See it" once per idea per learner (`teach.pictures`). Open, the card is 540 px wide with a still picture made from the tested data in `shared/explore.ts` (`explore/CardPicture.tsx`: straight line vs bends, a 3×3 filter and its edge map, train vs kept-back cars). "Try It in Gaide" opens the moving picture on the Ideas page (`#/ideas/<id>`). The overlay can't take sliders, so the card shows two states side by side.

**After these:** the flagship project "Real or AI? A photo detector" (CIFAKE, fine-tune, Gradio on Hugging Face Spaces, GitHub). Its speed test comes first: the CIFAR course was dropped for a 30-minute download. Then David builds it himself on video, and shows it to 10 people: 3 or more asking to try = keep going.

**Open:** `fix/hide-ramen` (Ramen hidden, TESTING.md fixed, check:courses says why a script failed) is not merged; this branch is on top of it.

## The card teaches (2026-12-09, `feat/teach-better`)

David: "the teaching isn't that great since it's just cards on a screen" (and on 2026-12-04: "I'm not really learning anything"). Cause found: on 2026-11-30 the why, the guess before a run, its answer and the last run all moved under a closed "Learn more" to cut clutter. The learner saw only "paste these lines, Done". Fix: not the clutter back, but one teaching thing per page.

- **Pages** (`CursorCard.tsx`): (0) how the last guess went, what the last run showed, the part's goal; (1) why this step (up to 3 sentences, `runner.ts cardWhy`) with the guess under it, and no Next until an answer is picked ("Pick an answer to go on"); (2) what to do. A one-line command (run, link, changed line) keeps its why under the title: no page of its own. Learn more keeps what the lines do, Claude's parts, See it and Stuck?.
- **Line notes** (`shared/lineNotes.ts`): each sentence of a step's "what these lines do" goes under the line with its first code word, by plain code. Never under a line with a ___, and a sentence that names a blank's answer is left out. 177 of 261 course write steps get notes.
- **What the run showed** (`guide.ts noteExpect`): after a run with no guess and no training metrics, the next card's first page has the step's "what you'll see", only when it is a tested course's checked text (`courses/index.ts checkedExpect`) or the starter's.
- **From earlier** (`guide.ts partReview`): at the first step of each new part, one recall question about an earlier step (wrong ones first, `review.ts pickReview`). The review after 4 hours away came too seldom for a chapter done in one sitting.
- Small: a wrong guess says the answer once ("The answer: About 3.7: the average is…", `predict.ts`); write steps say "paste the lines", as the card's label and Copy button do (`tutorPlan.ts`); a course guess's lead-in isn't shown twice (it is the step's why).
- Checks: `GAIDE_SMOKE_LESSON=<dir>` saves pictures of the card's pages on real Spam Catcher steps (`lesson-smoke.ts`); the learner check answers a guess on whatever page it is (`learner-smoke.ts`). Ramen Rating learner check: all 35 steps tick in order.
- **Not seen by David yet** on his own screen. Next, if this helps: more blanks as the chapters go on (help fades), and a "your turn" step at a part's end (the same idea on new data, only the goal shown).
