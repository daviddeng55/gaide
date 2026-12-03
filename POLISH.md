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

## 2–4. Not done (I ran out of usage)

- **One blue accent (found, not changed):** the app window uses Gaide's blue (`#2f6fed`). The on-screen card and the
  ⌥G panel use the Mac's system accent instead (`#007aff` by default, or any colour picked in System Settings). That
  colour sits next to the arrow, which is `#2f6fed`. The fix: use `#2f6fed` in `:root` in `index.css`, then remove
  `useSystemAccent` and the code that feeds it. The second step is also dead-code work.
- **Progress counts (found, not checked):** the card's bar fills to `(n − 1) / of` and its label says `n of of`
  (`CursorCard.tsx` ~1003). Check this against the course pages' counts.
- **Spacing and fonts, error messages and loading states, dead code:** not started.

## Note

This worktree has no `node_modules` of its own. It has a link to the main checkout's (same lock file), and git ignores
the link.
