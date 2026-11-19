# Night log (2026-11-19, feat/predict-check)

Goal: make the core flow fast and reliable (setup, step player, code checks, cursor guider, predict-then-check). No new features.

## Before I started

- `feat/predict-check` was 5 commits behind `feat/mark-own-values` (the newer predict work: the guess on the card, the arrow on each spot). I fast-forwarded `feat/predict-check` to it. Nothing was lost; `feat/mark-own-values` is unchanged.
- Baseline: typecheck clean, 290 tests pass, the suite took 55 s.

## How I run the starter project

`GAIDE_PROJECTS_DIR=<tmp> GAIDE_SMOKE_STARTER=<out dir> npx electron-vite preview` (after `npm run build`).
It plays the learner in the real app (`src/main/starter-smoke.ts`): it types each file one line at a time and saves after each line, stands in for Python's output (digits.csv, metrics.json, with the real numbers), guesses before each question, commits, and times each step.
`GAIDE_STARTER_LINE_MS` sets the pause between saves (default 300 ms).

What it can't do on this Mac, so those steps are skipped:
- **Install Python and the ML tools**: it puts uv in `~/.local/bin` (outside the project) and downloads PyTorch. Not run.
- **Open your project in VS Code**, the arrow, the card: Accessibility is off for the terminal that runs me, so window checks and the locator can't work.
- **Add Python to VS Code**: it would install an extension.
- **Tell Git your name and email** passed by itself (it is set on this Mac). Gaide's own fix would run `git config --global`, so the smoke never asks Gaide to do it.

## Changes

1. **Starter smoke** (`src/main/starter-smoke.ts`, `src/main/dev.ts`): the run above. First run: every step that it plays passes within about 100 ms of the save; all 4 guesses are judged right (the network's 96.4% → 96.1% counts as "about the same").
2. **Fix: "Write the training loop" ticked off 2 lines early** (`src/core/setup/starter.ts`). The check didn't want `if epoch % 20 == 0:` and the `print` under it. A learner saw the tick, stopped, and the next step then promised "Five loss lines" that never print. Now the check wants both lines. New test (`starter.test.ts`): for each typed step, no first part of the code (1 line, 2 lines, …) passes; only the whole code does.
3. **Tests 6× faster: 55 s → 9 s** (`src/core/runner.test.ts`). Its 45 tests waited on real timers one after the other. Each one now has its own "slow lookup" setting (it was shared), so they run side by side. Ran the whole suite 5 times: 290 pass each time.

## For David to decide

- (none yet)
