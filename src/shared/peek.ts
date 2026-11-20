// When the card fades so the learner can see under it. Hovering on purpose (the cursor rests on the card) fades it;
// passing over it, or going for one of its buttons, doesn't: a card that vanished on the way to Next felt broken.

/** The cursor must rest this long on the card (away from its buttons) before the card fades. */
export const PEEK_DWELL_MS = 700;
/** Moving less than this between two looks counts as resting. */
export const STILL_PX = 5;
/** This close to a button, the card stays solid (the learner is going for it). */
export const BUTTON_NEAR = 40;

export type PeekState = { restingSince: number | null; last: { x: number; y: number } | null };

/**
 * Whether the card fades now. `onCard`: the cursor is on the card; `nearButton`: within BUTTON_NEAR of a button;
 * `faded`: it faded already (it stays so while the cursor is on the card, moving or not).
 */
export function peekNow(s: PeekState, p: { x: number; y: number }, now: number, o: { onCard: boolean; nearButton: boolean; faded: boolean }): { fade: boolean; state: PeekState } {
  const moved = !s.last || Math.hypot(p.x - s.last.x, p.y - s.last.y) >= STILL_PX;
  if (!o.onCard || o.nearButton) return { fade: false, state: { restingSince: null, last: p } };
  if (o.faded) return { fade: true, state: { restingSince: s.restingSince, last: p } };
  const restingSince = moved ? now : (s.restingSince ?? now);
  return { fade: now - restingSince >= PEEK_DWELL_MS, state: { restingSince, last: p } };
}
