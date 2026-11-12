# PLAN

How v1 (see [PRD.md](PRD.md)) gets built: what is reused, where things live, and the build order.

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
| 4 Step checker + milestone 0 | not started |

## Pointing accuracy (step 2)

Measured 2026-11-12 on a MacBook Air (macOS 26.6.2, built-in display, 1470×956 points, dark mode, one display) with
`PX_BENCH_POINTING=<dir> npx electron-vite preview`. For each named target in `src/core/targets.ts` the benchmark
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
