# Before going public (27 Dec 2026, branch polish/public)

Every course on the start page (12) was checked again: `check:courses` with real data, and a full learner run in the app,
first step to last (`GAIDE_SMOKE_LEARNER`, By Hand).

**Fixed:**

1. **The card didn't move when grabbed between its progress bar and its title.** The overlay took the press, but nothing on the card did.
2. **The first card could get lost on a busy Mac.** Gaide sent it when the overlay had loaded, sometimes just before the overlay listened.
3. **Words inside file names were underlined as hard words** (`features.py`, `raw_cars.csv`).
4. **No space** under the card's title and under a guess's answers.
5. Car Fuel: "the worst five" named four cars. Clothes Pictures: a number no run prints (3.7). Spam Catcher: fine-tuning takes 2 to 5 minutes, not one and a half.

**Not checked by these runs:** the arrow on real buttons (Terminal has no Accessibility), the web pages of the "find it
yourself" steps in a real browser, and With Claude mode.

# Bug sweep: every course and step (3 Dec 2026, branch fix/bug-sweep)

## How it was checked

- `npm run typecheck`, `npm test` (552 tests at the end), `npm run build`: all pass.
- `npm run check:courses` with a project's Python (pinned packages, plus transformers 5.24.1): every step of all 17 tested courses typed, changed and run with real data. Result: see "Course runs" below.
- `npm run check:datasets`: all 70 dataset links load, with the columns the list names.
- A scratch script played every course in both modes (By Hand, With Claude), step by step:
  - each step's check passes on the right answer, fails before the step, and fails with the `___` left in;
  - each step and part parses as the database will save it (a step that fails can't be started);
  - each file, after each step, is Python that compiles;
  - a change step's line is in its file once;
  - With Claude: each request asks Claude for what the later steps need.
- Every course builder (`scripts/courses/*.py`) still makes its JSON byte for byte.
- Read: how a course becomes steps (`tutorPlan.ts`), chapters and mode switches (`projects.ts`), find steps and the browser check, the guess and result cards (`guide.ts`).

## Course runs (npm run check:courses)

- **Passing, 13 of 17:** spotify-genres, car-mpg, clothes-images, spam-filter (all 5 written chapters), everest, pokemon-groups, rain-tomorrow, diamonds, watch-next, plot-writer, olympic-sport, football-match, hero-villain. Every run step ran, wrote its file, and printed every number its text promises. Every find step's pages loaded.
- **Not checked, 4 of 17:** space-rocks, swift-eras, ramen-rating, earth-from-space. Their runs failed only with "stopped after 5 minutes", most after printing all their output, and earth-from-space's 90 MB download was cut off (so its later steps had no data). The power log shows why: the Mac's lid was closed on battery ("Clamshell Sleep" from 03:03), so it slept and woke for a few seconds every 15 minutes. `caffeinate` can't stop that. No step showed a real script error. Run them again with the Mac open: `GAIDE_PYTHON=<a project's .venv/bin/python> npm run check:courses <id>`.
- Spam Catcher step 113 "Fine-tune it" took 298 s (before the sleep), close to the check's 5-minute limit, and the step says "about a minute and a half". A build ran at about the same time, so time it again on a quiet Mac. If it really takes 5 minutes, the step's words need to change, and the check may stop it.

## High

1. **With Claude: no request gave Claude the data's address.** All 32 data steps (33 addresses: every course's download script, every "new data" part) asked Claude to write the loader with no URL. (The commit message says 33 steps: it is 32.) Claude had to guess the dataset, so the column names and numbers of the steps after it could be wrong. In Spam Catcher, the link the learner copied in a find step was also gone: Gaide's Copy button for the request replaces it. **Fixed** (69a4dcb): the request says "Load the data from <url>, word for word."
2. **With Claude: change steps edited lines Claude was never asked to write.** A request asked Claude to keep a line word for word only if the change came before the file's next piece. 29 change steps in 15 courses missed (Spotify's `model = LogisticRegression()`, Car's `EPOCHS = 300`, Clothes' `n = 10000`, …). The card then said "Find the line X" for a line Claude may have written another way. **Fixed** (5b70265): the first piece with the line asks for it, whenever the change comes.
3. **With Claude: the chapter install step went to Claude.** Spam Catcher's chapter 5 step "Install transformers" said to paste a shell line into Terminal. In a With Claude project, Terminal is where Claude Code runs, so the line became a request to Claude. **Fixed** (a6a188e): the step uses VS Code's terminal, where every run goes, in both modes.

## Medium

4. **With Claude: Spam Catcher chapter 5's requests forbade the library they need.** Its six requests said "Use only pandas, numpy, sklearn, torch, …" for code that loads a model with transformers. **Fixed** (adbe58a): the list has the packages of the chapters added so far (at the pick, at Start Chapter, on a mode switch).
5. **Crash: Start Chapter and a mode switch.** If the learner deleted a write step in the plan editor, and a later change step edits that file, both threw `TypeError: Cannot read properties of undefined (reading 'split')`, so the next chapter could not start. **Fixed** (9efc290), with a test.
6. **Spam Catcher step 95 "Read the docs for class_weight" can tick off at once.** Its page pattern is the same as step 79's (the LogisticRegression docs page). A browser check counts any open window, so if that tab is still open from chapter 3, the step is done the moment it starts, and the learner never reads about class_weight. **Fixed** (2026-12-27, `polish/public`): step 95 ends on its own page (compute_class_weight), and a test checks that no two find steps of a course share a page.
7. **With Claude: run texts and guesses quote the course's own output.** "What you'll see" and each guess's explanation give the exact lines and numbers of the course's code ("Test Accuracy: about 93.8%"). Claude writes its own code, which prints other words and often other numbers (other splits, seeds, features). **Fixed the small way** (2026-12-27, `polish/public`): With Claude, a run's text and a guess's answer end with "These are the course's numbers: Claude Code's code may print others." They still show the course's own numbers.

## Low

8. **Find steps lowercased the first letter of their why.** The card said "…press Return. Then uCI's Download button gives a .zip…", "Then tidyTuesday is…", "Then hugging Face is…" (4 of 11 find steps). **Fixed** (ca6ad6d): the why keeps its own case.
9. **Spam Catcher step 41 "Find the reviews on TidyTuesday": wrong "what you'll see".** It described only the week's folder, but the step ticks off on user_reviews.tsv's Raw page. **Fixed** (e882ae9): it says the folder is on the way, and the end is plain text starting with grade, user_name, text and date.
10. **A chapter 1 with packages got no install step** (no course has one yet). Only Start Chapter added the step, so chapter 1's code would stop at "No module named". **Fixed** (685fabe), with a test.
11. **Earth from Space: two runs tick off before the script ends.** transfer.py writes transfer.json (the run's `makes`) at line 39 of 62: steps 22 and 28 are done while the mix-up table and the two plots are still to come, and would be done even if that part failed. **Fixed** (2026-12-27, `polish/public`): the mix-up table is saved as mixups.csv after it is printed, and both runs tick off on that file.
12. **A raw link in its older form passes the find step but not the next line check.** The find pattern accepts `…/master/…` and `…/refs/heads/master/…`; the next write step's check wants the refs/heads form only. GitHub's Raw button gives the refs/heads form today, so this only hits a learner who types or finds an old link; "Show me" still gets them through. **Not fixed.**

## Checked, no problem found

- Every check of every step, both modes: passes on the right answer, fails before, and fails with a `___` left in.
- Every step and part fits the database's limits; every request to Claude is under 2,000 characters.
- Every file state compiles. No change step's line is in its file twice.
- Every dataset link loads; every find step's start page and end page load.
- The start page lists all 17 courses (13 shown, 4 hidden on purpose).
- Steps that share a title (a write, then its run) still get the guess result on the right card.
