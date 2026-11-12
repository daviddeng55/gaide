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
| 2 Overlay + pointing | overlay + AX helper built; waiting on Accessibility permission to measure |
| 3 Data layer | not started |
| 4 Step checker + milestone 0 | not started |

## Pointing accuracy (step 2)

Not measured yet.
