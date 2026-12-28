# Polish run (2026-12-03, branch polish/overnight)

Goal: make the app better without adding features or changing how it works. `main` was not touched. Each change is its
own commit, and typecheck and tests (548) pass after each one.

## 1. Speed: done

| What | Before | After | How it was measured |
|---|---|---|---|
| Step passes → the next arrow starts to move | 710 ms median, 816 ms max, 40 of 40 over 0.5 s | 286 ms median, 367 ms max, 0 of 40 over | `GAIDE_SMOKE_SPEED=20` (new): the real runner, checks, watchers and overlay window |
| Step passes → the next card shows | 843 ms median, 933 ms max | 379 ms median, 451 ms max | same |
| Gaide's own share of a hint's first AI words | 55 ms median (window and card) | 6 ms median | `node scripts/bench-ai.ts 30` (new): a stand-in Gemini that answers after 700 ms |

- **Arrow:** the card's green check showed for 650 ms before the arrow moved. Now it shows for 220 ms, which is the
  length of the check's pop, and it stays on while the card fades. The card's fade is 90 ms, not 130.
- **AI words:** the first piece of an answer now goes to the window and the ⌥G panel at once. Before, it waited 40–50
  ms for a throttle. When only the card's words change, the card is shown again at the same spot. Before, the runner
  looked up the spot again for every piece of the answer (`runner.rewrite`).
- **Not fixable in Gaide:** in the app's log, Gemini's own first words take 0.65–1.4 s on most calls. Some calls take
  7–21 s, and that time is on Google's side. A cold connection costs only 40–120 ms more than a warm one, so I left the
  network code as it is.

## 2–4. Done (2026-12-27, branch polish/public)

- **One accent per look** (2026-12-27: the white look with one blue became two looks, Glow and Terminal;
  `src/renderer/src/looks.css`). Before that: one blue, `#2f6fed`, in every window. The Mac's own accent colour is no longer read, and the code that fed it is
  gone. Group titles are grey, not violet. (The dark card on screen keeps its chosen look: green in the terminal card,
  purple from the notch.)
- **Progress counts:** the card's bar and label agree with the project page (step 5 of 50 = 4 done). Two counts were
  wrong and are fixed: the bar on a course with chapters counted earlier chapters' steps as this chapter's, and the
  sidebar's pie counted skipped steps as done.
- **Spacing:** Ideas and Skills said their title twice. Spam Catcher's plan page showed chapter 1's parts in a small box
  that scrolled inside the page.
- **Errors and loading:** a click that fails now says so (before, nothing happened). A page that can't be drawn says so,
  with a way out (before: a white window). Pages that wait for data say so after half a second.

## Note

This worktree has no `node_modules` of its own. It has a link to the main checkout's (same lock file), and git ignores
the link.
