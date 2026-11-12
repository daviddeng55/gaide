// Where the arrow's tip goes on an element, and which way the arrow and bubble face so both stay on screen.
// Pure geometry (no Electron), so it's tested directly.
export type Rect = { x: number; y: number; w: number; h: number };

export type Point = { x: number; y: number };

/** Where on the element the tip goes. "center" for buttons; "start" for big areas (a text area, a page). */
export type Anchor = "center" | "start";

/** Elements bigger than this (points) are "areas": pointing at their middle says little, so point near the start. */
const AREA = { w: 240, h: 120 };

export function anchorPoint(frame: Rect, anchor?: Anchor): Point {
  const big = frame.w > AREA.w || frame.h > AREA.h;
  if (anchor === "start" || (anchor === undefined && big)) {
    // Inside the top-left corner, far enough in to be clearly "this box".
    return { x: frame.x + Math.min(28, frame.w / 2), y: frame.y + Math.min(22, frame.h / 2) };
  }
  return { x: frame.x + frame.w / 2, y: frame.y + frame.h / 2 };
}

/**
 * Which way the arrow's body points away from the tip: "se" = classic cursor (tip top-left, body and bubble
 * down-right). Flipped near the right or bottom edge of the display so the bubble stays on screen.
 */
export type Facing = "se" | "sw" | "ne" | "nw";

export type Placement = {
  tip: Point; // relative to the display's top-left
  facing: Facing;
  bubble: Point; // top-left corner of the bubble, relative to the display
};

export const ARROW_SIZE = 22;
const GAP = 6;

/** `tip` and `display` in global points; `bubble` is the bubble's expected size. */
export function place(tip: Point, display: Rect, bubble: { w: number; h: number }): Placement {
  const local = { x: tip.x - display.x, y: tip.y - display.y };
  const reach = { x: ARROW_SIZE * 0.7 + GAP, y: ARROW_SIZE + GAP };
  const fitsRight = local.x + reach.x + bubble.w <= display.w - 8;
  const fitsBelow = local.y + reach.y + bubble.h <= display.h - 8;
  const facing: Facing = `${fitsBelow ? "s" : "n"}${fitsRight ? "e" : "w"}` as Facing;
  const bx = fitsRight ? local.x + reach.x : local.x - reach.x - bubble.w;
  const by = fitsBelow ? local.y + reach.y - 4 : local.y - reach.y - bubble.h + 4;
  return {
    tip: local,
    facing,
    bubble: { x: clamp(bx, 8, display.w - bubble.w - 8), y: clamp(by, 8, display.h - bubble.h - 8) },
  };
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Rough bubble size for one short line of text at 13 px (the overlay measures the real one). */
export function estimateBubble(text: string): { w: number; h: number } {
  const w = Math.min(280, Math.max(60, Math.round(text.length * 6.6) + 24));
  const lines = Math.ceil((text.length * 6.6) / (280 - 24));
  return { w, h: 14 + Math.max(1, lines) * 18 };
}
