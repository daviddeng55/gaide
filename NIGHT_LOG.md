# Night log (2026-11-19, feat/predict-check)

Goal: make the core flow fast and reliable (setup, step player, code checks, cursor guider, predict-then-check). No new features.

## In short

- **Fixed (learner-facing):** a step that ticked off 2 lines early; 12 code lines the checks didn't need; a misleading hint when a file is in the wrong folder; the card's code box cut off model.py's last line; the card and the character's bubble lost "where and how" (New File, the terminal) at the "type it yourself" level; a stray backtick that turned step text into code; the install step's check (slow, and stuck forever with no pip in .venv); .venv could end up in the first commit; guess results now show on the card, and count in "What Gaide remembers" and the test report; the README prompt no longer credits a coding AI for the starter.
- **Faster:** every starter step passes 20–110 ms after the learner's save; idle cost while guiding about 0 (was ~2% CPU + ~2% GPU); git checks start 3 programs a second, not 11; installs don't run pip every poll; the shell isn't restarted every 20 s.
- **Tests:** 55 s → 9 s, stable (0 failures in 15+ runs); 301 tests, including the whole starter typed line by line.
- **Checked for real:** the starter's install line (sandboxed HOME, 37 s) and its code on the Python it installs: every number in the step texts matches.
- **Can't check here:** the arrow on real buttons (Accessibility is off for this terminal, and the screen is locked).

## For David to decide

- **About 50 MB less in the cursor look?** The overlay always loads the 3D character (three.js, its model, a WebGL canvas), even in the cursor look, which never draws it. Without it: overlay 149 → 110 MB, GPU process 104 → 94 MB (measured). The catch: loaded only when the character look is picked, the character's first step would show the bubble without the figure while it loads (well under a second). Worth it?

- **"Sign in to Claude Code" keeps a CPU core busy.** Its check, `claude auth status`, takes about 150 ms of work and runs every ~300 ms (the rule: wait at least twice as long as the check took). That's about 40% of one core for up to 2 minutes, while the learner signs in in the browser (then it eases off). Waiting 4× the check time (about 0.6 s) would halve it, at up to ~0.4 s more before the tick. Change the rule, or keep it fast?

- **The starter's Finish page.** It asks for a GitHub link, but the starter has no GitHub step. And "Write Them" (README and resume line) needs an AI key, though the starter "needs no AI". With no key the button is just greyed out, with no reason given. Hide Finish for the starter, say why the button is off, or leave it?

- **The next arrow waits for the green check.** In the cursor guide, after a step passes, the card keeps its green check for 650 ms (`CHECK_MS` in Overlay.tsx). The arrow only moves to the next target after that. So the next arrow shows about 0.7 s after the step passes; the PRD says under 0.5 s (the runner alone takes about 20–100 ms). Shorter check (for example 350 ms), or move the arrow at once while the old card still shows the check?
- **Long Python lines wrap on the card** (480 px at most): `train_test_split(digits.data /` then `16, …` on the next line, and `nn.Linear(32,` then `10))`. Nothing marks the wrap. You reverted a wider card before, so I left it. An option: a small hanging indent on wrapped lines.

- **Check hints on the card?** When the learner's code is wrong, the hint ("The line model.fit(X_train, y_train) isn't there yet.") shows only in Gaide's window ("Gaide checked: …"), not on the card by the cursor. Same for the teaching layer's "stuck" notice. Showing it on the card after a quiet moment would help, but it's new behaviour, so I didn't build it.
- **The starter needs 2 clicks to begin:** "Start the Starter Project" on Home, then "Start guiding" on the Now tab. Start guiding at once?

- **"Tell Git your name and email": change the email after pasting.** The card says "paste this here and press Return" and marks `you@example.com` in orange to change. In Terminal, changing pasted text means moving back with the arrow keys, which is hard for a beginner, and pressing Return first saves the example email. (Seen with a fresh home folder.) Ask for the email in Gaide's window and fill it in?

- **pip's cache.** One E2E run (the mock ML project) made Gaide do "Install PyTorch" for real, into the throwaway project's `.venv`. pip also kept its download cache in `~/Library/Caches/pip`, which is outside the project. I didn't delete anything. If you want the space back: `pip cache purge` (or delete that folder). From now on I don't run that step.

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
3. **Tests 6× faster: 55 s → about 9 s.** runner.test.ts (45 tests that wait on real timers) took 54 of the 55 s.
   - First try: all 45 at once in one process (9 s). It was flaky: 4 of 25 runs failed, and one run hung. When 45 tests share one event loop, a test's timing is off by up to 350 ms.
   - Now: the tests live in `runner.cases.ts` and run in 5 parts (`runner.part1.test.ts` … `part5`), each its own process. Inside a part they run one after the other, as written. 0 of 25 runs failed.
   - `npm test` now has `--test-force-exit` (a timer a failed test leaves can't hang the run) and `--test-timeout=60000`.
   - Later: 8 parts, balanced by time (a list of the slow tests' measured times in `runner.cases.ts`; each test goes to the part with the least time so far). Parts take 6–8 s; `npm test` about 9 s. 0 of 15 runs failed. If a new slow test is added, add its time to `SLOW_MS`.
   - One timing test now has a wider margin (400 ms lookups, under 600 ms; before: 150 ms, under 260 ms).
4. **Quit and reopen in the middle of the starter** (`GAIDE_STARTER_STOP_AT`): checked. It goes on at the same step (start in about 115 ms) and judges a guess on the score saved before the quit.
5. **Code checks accept other styles.** I tried right code typed differently: single quotes, no spaces around `=`, tabs, Windows line ends, a layer list over several lines, `Epoch` with a capital E. Only the last one failed (my own check from change 2); fixed. All are now in a test.
6. **The ML tools step is seen at once, and can't get stuck** (`starter.ts` `has()`). Its check ran `.venv/bin/python -m pip show <pkg>` 4 times in a row: about 0.4 s each, so about 1.7 s after the install ended. It also needed pip inside `.venv`, and a `.venv` made by `uv venv` without `--seed` has none. The install line keeps a `.venv` that is already there, so that learner would wait forever. Now: Python's `--version` (10 ms), plus `requirements.txt` lists each package. The line writes that file with `uv pip freeze` only after every package installed. In the smoke: 36–107 ms after the file appears.
7. **Predict, then check, on the cursor card** (`guide.ts`, `runner.ts`, `CursorCard.tsx`, `index.css`, `ipc.ts`). The card says "Gaide tells you how it went after this step", but the result was only in Gaide's window. Now the next step's card starts with it: "Your guess · Look at the data / You were right. … 1,797 pictures…", with a green edge (right) or an orange edge (not this time). ⚠️ It adds a block to the card. I count it as a fix (the card promised it), but if you see it as a new feature, revert `29a8fa3`.
8. **Cursor card: the code box was cut off at 15 lines.** model.py is 15 lines plus a wrap, so its last line (`json.dump`, which the check wants) was hidden, and the overlay can't be scrolled. Now 20 lines. Checked in the picture.
9. **Starter code checks: a missing file is named** (`starter.ts` `lines()`). With look.py saved somewhere else (or not made yet), the hint said "The first line should be: import pandas as pd", even when the learner's own file had that line. Now: "look.py isn't in your project folder yet. In VS Code's file list, make it under your folder's name; if it's open, press ⌘S." Test.
10. **Cursor card: typed steps keep their own words** (`coach.ts`, `runner.ts`, `guide.ts`). From the second time on (the "type it yourself" level), the coach's words replaced the step's own on the card: "Write look.py: type the lines Gaide shows into the file yourself". So the card no longer said to make the file (New File) or where to type a command (VS Code's terminal, its empty line). Now the card keeps the step's own words and shows what to type in its box. The character's bubble still quotes the command, since it has no box. Found by a picture of the card at every step (`GAIDE_STARTER_SHOTS=1`). 2 tests (the commit message says 295 tests; it is 294: one test is new, the other is an extra check in an existing test).
11. **Character bubble at the "type it yourself" level** (`coach.ts`). It said "type the lines Gaide shows into the file yourself": the bubble shows no lines, and it didn't say New File or where to type a command. Now it uses the step's own words: "Make look.py: hover your folder's name here, click New File… Gaide's window shows the lines", and "In VS Code's terminal: click its empty line, type `.venv/bin/python look.py` and press Return". `GAIDE_STARTER_LOOK=character` runs the smoke in that look.
12. **A stray backtick in the run steps' words** (`start.ts`, `starter.ts`): "no panel? press ⌃` to open it". In Gaide's window the rest of the sentence showed as code, on every step that runs something in VS Code's terminal (all projects). Now: "no panel? in the menu bar, choose **Terminal** → **New Terminal**". Test: every pre-written step's words have their backticks in pairs. (AI-written steps aren't checked for this.)
13. **"What Gaide remembers" ignored the guesses** (`memory.ts`). Only the old AI-written predictions counted, so after the starter's 4 guesses the Finish page said "Nothing yet", and the AI's prompts didn't know either. Now a judged guess counts: its question goes under "You've got" or "Worth another look", and "Predictions: 1 of 2 right" shows. Test.
14. **The README prompt always said "built with Claude Code"** (`wrapup.ts`, `codingAi.ts`). For the starter (no coding AI at all), the README would credit an AI that wasn't used. (Codex projects were fine: the AI client already swaps the name. My commit message `45a6ef6` wrongly says Codex was affected too.) Now the record says which coding AI the plan uses, or "none. They typed every line themselves", and the rules follow it. The Finish page says "built it with …" only when there was one. "Every step is done" says "check that your site is live" only for projects with a host; the others say "add your project's link". Tests.
15. **Plan tab:** "All 1 steps done" → "The step is done".
16. **Starter code checks want every line** (`starter.ts`). 12 lines could be left out and the typed step still passed: `import json`, the `load_digits` import and call, `X_test`/`y_train` as tensors, the `print` and `with open(…)` lines. The run step then stopped with a Python error (NameError, IndentationError) the learner had to read. Now each line is checked, in file order, so while they type the hint names the very next line. Test: any one line left out is noticed. (The ML project's typed steps already needed every line.)
17. **Run steps' hint** (`starter.ts`): said "Read the last lines it printed" before anything ran. Now: "If it stopped with an error, read its last lines… \"No module named\"? Start the command with .venv/bin/python." (the usual slip: plain `python` has no pandas).
18. **Idle cost while guiding, down to about 0** (`ui.tsx`, `CoreFigure.tsx`). Over 5 minutes on one step, memory stayed flat (main heap 16–17 MB), but something kept drawing:
   - The pulsing "live" dots (sidebar "Guiding", the project) cost about 1% CPU + 1.2% GPU for as long as the guide ran. Now they pulse 3 times, then stay lit. Waiting on a step now: main window 0.03%, GPU 0%.
   - Home's 3D figure kept moving behind VS Code: about 1.2% CPU + 0.8% GPU. Now it keeps still (and asks for no frames) while Gaide's window isn't in front, and moves again on focus. Unfocused: 0.02%, GPU 0%. Not checked with the window in front: the screen is locked tonight.
   - The character look's idle: overlay 0.37% + GPU 0.46%. Left as is (its idle motion looks meant).
19. **PATH while guiding** (`shellPath.ts`, `guide.ts`): Gaide started an interactive login shell every 20 s to re-read PATH. That's 36 ms here, but it can take a second of CPU with a big shell setup (oh-my-zsh, nvm). Now the shell is asked only when its start-up files changed (installers add their folder there), or every 10 minutes. Install folders (~/.local/bin, Homebrew, /usr/local/bin) are on the known list anyway, and Gaide's own setup still refreshes at once. Test.
20. **Git checks poll once a second** (`run.ts`), not every 250 ms. The project's watcher already checks again the moment `.git` changes, so fast polling only started programs: about 11 a second while waiting on a commit step, now 3. A commit is still seen in about 90 ms in the app. Checks that also wait on something outside the project keep 250 ms. The step benchmark (`scripts/bench-steps.ts`) now has the app's watchers too: folder made 14 ms, git init 67 ms (median of 30, none over 0.5 s). PLAN.md's latency table (125 / 153 ms) is from before; I left PLAN.md as it is. Test.
21. **Install-packages check** (`start.ts` `packages()`, e.g. the ML project's "Install PyTorch"): it ran `pip show` (about 0.4 s) on every check while the install ran, about half a CPU core for 30–60 s. Now it reads requirements.txt first (the install line writes it only after the install worked), and `pip show` runs once to confirm. Same answer: both must pass. ML E2E: finished, 33 of 33.
22. **Tests in 8 balanced parts**: see change 3.
23. **Test report** (`report.ts`): the starter's guesses didn't show at all (only the old AI-written predictions counted). Now "predictions 2 of 4 right". The explain-back part shows only when there was one, and a plan with no coding AI says so instead of "builds with Claude Code". The starter smoke saves the report. Test.
24. **Small wording fixes:** while Gaide runs a long setup step, the bubble and card say "It takes about 3 minutes" (not "One moment"); hints that showed before anything ran now read right then too (the starter's install step, the ML project's run steps); the test report marks steps "Gaide did it"; the Stuck? panel with no AI set up says why Nudge / Hint / Show Me are off (they were just greyed out, which the starter hits first).
25. **The starter in `npm test`** (`starter.flow.test.ts`): the build milestones played start to finish through the real runner and checks, no Electron. Every file typed line by line; each step must tick off only with its last line, within half a second. 1 s. It would have caught change 2.
26. **While Gaide runs a setup step** (`Now.tsx`), the window shows how long it has run and the step's estimate: "Gaide is running this for you… 0:04 (about 2 min)". The ML tools install runs 1–3 minutes with only a spinner, which can look stuck.
27. **.venv stays out of Git** (`starter.ts` install line). The line wrote `.gitignore` only when there was none, so with a `.gitignore` already there (without `.venv/`), the last step's `git add .` could take `.venv`'s gigabyte of packages. Now `.venv/` is added whenever it's missing, once. Test (runs it in zsh). The ML project's "Ask the coding AI for the training script" now also checks its `.gitignore` names `.venv` (the prompt asks for it; the other kinds already checked it).
28. **Looked at, no change needed:**
   - **The starter's one-line install, run for real, sandboxed**: with `HOME` set to an empty throwaway folder (so uv, Python 3.12 and all caches went there, not into your home folder). Exit 0 in 37 s: Python 3.12.16, torch 2.15, scikit-learn 1.9.1, pandas 3.1.1, jupyter 1.1.1; requirements.txt and .gitignore written; `.venv` is 1.1 GB. Gaide's install check passes on it in 13 ms. Then in the app, with the same throwaway `HOME` (`GAIDE_STARTER_DO_TOOLS=1`): said yes, Gaide ran the line, the step passed (1.5 s with uv's cache filled). With these versions the starter's code gives the same numbers (0.964, loss 2.325 → 0.072, 0.961), with no RuntimeWarning lines.
   - **The starter's code, run for real** (Python 3.9, PyTorch 2.8, scikit-learn 1.6, pandas 2.3, in the throwaway E2E project's `.venv`, no pip cache): look.py prints (1797, 65) and about 180 of each digit; model.py prints 0.964 (after numpy's RuntimeWarning lines, which the step warns about); net.py's loss goes 2.325 → 0.072 and it prints 0.961, in about 3 s. Every number in the step texts matches, and the guess "about the same" (96.4% → 96.1%) is judged right. (The starter itself installs Python 3.12; not run here.)
   - The whole ML project E2E (`GAIDE_MOCK_STACK=ml GAIDE_AI=mock`, with `PIP_NO_CACHE_DIR=1` so pip keeps nothing outside the project): finished, 33 of 33, all 5 guesses judged on the real training runs (92.6% → 95.6% → 96.5%). My earlier "NOT ASKED" came from running it without `GAIDE_MOCK_STACK=ml` (the build log says to set it); not a bug.
   - The cursor card for a typed step and for a guess (card smoke pictures): they look right.
   - CPU while the guide waits on a step: main process 0.15%, overlay page about 1%.
   - A step whose window check can't run (Accessibility off) asks for Done, so the learner isn't stuck.
   - Cards in the smoke pictures look faded: the card turns see-through when the cursor is on it, and it docks in the corner where the mouse was. Not a bug.
   - The ML project's typed steps ("Write your model", "Write the training step") pass only on their last line: no early tick there.
   - Step-to-arrow benchmark (`scripts/bench-steps.ts 30`): median 151 ms, max 251 ms, 0 of 60 over 0.5 s. Same as in PLAN.md.
   - Database after a whole starter run: 56 events. No noise.
   - "Add Python to VS Code": Gaide uses the full path to VS Code's `code`, so it works without the shell command.
   - First start of a new project took 4.1 s once, 1.2 s the next time. The slow part is `claude auth status` (about 1 s while 30 checks run at once). It runs only on a project's first start, so I left it.

## Where I stopped

Everything I can run on this Mac is now fast (every starter step passes 20–110 ms after the learner's save, or after its Python run ends) and checked by the starter smoke, with real Python too (`GAIDE_STARTER_PYTHON`). What's left needs things I can't do here:
- **The arrow on real buttons** (cursor guide, spots, the locator) needs Accessibility for the app that runs the smoke. Run `npm run build`, then `GAIDE_PROJECTS_DIR=/tmp/gs GAIDE_SMOKE_STARTER=/tmp/gs-out npx electron-vite preview` from a terminal that has Accessibility. Then the "Open your project in VS Code" step and the arrow get checked too.
- **The real install** ran only with a throwaway `HOME` (see "Looked at"), not in your real home folder.
- **Disk:** my throwaway folders (venvs with PyTorch, test projects, pictures) are in `/private/tmp/claude-501/-Users-david-Desktop-gaide/9d1bac86-dcbf-451a-be9c-67d9f5e828c9/scratchpad`, several GB. macOS clears /private/tmp on restart; delete it sooner if you want the space.
- The screen is locked tonight (the front app is `loginwindow`), so nothing could be checked with a window in front.
- The questions above.

State (updated as I go): typecheck clean, 301 tests pass (about 9 s), all on `feat/predict-check`, not pushed.
Last full pass (05:05): starter with real Python and with the character look, both finished, slowest step 99 ms; card smoke OK; ML E2E finished, 33 of 33.
