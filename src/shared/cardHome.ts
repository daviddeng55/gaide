// Where the cursor guide's card goes (draft I, 2026-12-12, docs/mockups/intel.py):
//   "terminal": the card that looks like a terminal, beside the arrow. Code the learner types or pastes (a command,
//               lines for a file), and Gaide explaining code (Claude's parts one at a time, a review of a line,
//               the explanation of Claude's changes).
//   "notch":    everything else hangs from the top of the screen, from the notch (questions, Claude at work, setup).
//   "arrow":    on a web page with only a place to click: a small notch, and the arrow guides alone, with a label.
import type { StepCard } from "./ipc.ts";

export type CardHome = "terminal" | "notch" | "arrow";

/** Claude's states where Gaide explains code: the terminal card. Others (Claude at work, a guess, a choice) use the notch. */
const EXPLAINS_CODE = new Set(["walk", "review", "explained"]);

export function cardHome(card: StepCard | null, copy: boolean): CardHome {
  if (!card) return "notch";
  const cl = card.claude?.state;
  if (cl) return EXPLAINS_CODE.has(cl) ? "terminal" : "notch";
  if (card.type && !card.gaideRuns) return "terminal";
  if (card.explain || card.notes?.some(Boolean)) return "terminal";
  // A web page: the arrow alone, unless there is something to read or answer (the card says it; the notch holds it).
  const open = (card.guess && card.guess.picked === null) || card.hint || card.tutor || card.result || card.ran || card.intro || copy;
  if (card.browser && !open) return "arrow";
  return "notch";
}

/**
 * The card's page decides too (it teaches in pages): what came before (the last run, a guess's answer, a question
 * from earlier, the part's goal) and the idea (why, and the guess) are not code, so a terminal card shows them from
 * the notch; the pages with the lines to type ("do-0", "do-1"…) stay by the arrow.
 */
const NOTCH_PAGES = new Set(["before", "idea"]);

export function pageHome(home: CardHome, page: string | null): CardHome {
  return home === "terminal" && page && NOTCH_PAGES.has(page) ? "notch" : home;
}
