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

// ---------- the guide character ----------

export type Size = { w: number; h: number };

/** Where the guide character stands next to the arrow, and where its speech bubble goes. All relative to the display. */
export type Stage = {
  tip: Point;
  /** The arrow's facing: its body points toward the character, so the two read as one. */
  facing: Facing;
  /** The character's box, top-left. */
  character: Point;
  /** Which way the character looks: toward the tip. */
  turn: "left" | "right";
  /** The bubble's top-left; its tail is on the side facing the character, `tailY` px down from its top. */
  bubble: Point;
  tail: "left" | "right";
  tailY: number;
};

/** Space between the arrow's tip and the character's box, and between the character and its bubble. */
const STAND = { x: 16, y: 8 };
const TALK = 6;
const EDGE = 8;

/**
 * Puts the character just beside the tip (down-right by default, like the arrow's body) with its speech bubble on
 * the far side, so neither covers the target. Flips left/up near the right/bottom edges. `tip` and `display` are
 * global points; `mouth` is where in the character's box (drawn facing left) the bubble's tail should aim.
 */
export function stage(tip: Point, display: Rect, bubble: Size, character: Size, mouth: Point): Stage {
  const local = { x: tip.x - display.x, y: tip.y - display.y };
  const need = STAND.x + character.w + TALK + bubble.w;
  const roomRight = display.w - EDGE - local.x;
  const roomLeft = local.x - EDGE;
  const east = need <= roomRight || (need > roomLeft && roomRight >= roomLeft);
  const south = local.y + STAND.y + character.h <= display.h - EDGE;
  const cx = clamp(east ? local.x + STAND.x : local.x - STAND.x - character.w, EDGE, display.w - character.w - EDGE);
  const cy = clamp(south ? local.y + STAND.y : local.y - STAND.y - character.h, EDGE, display.h - character.h - EDGE);
  const bx = clamp(east ? cx + character.w + TALK : cx - TALK - bubble.w, EDGE, display.w - bubble.w - EDGE);
  // The bubble's top lines up a little above the mouth, so short bubbles read as speech.
  const by = clamp(cy + mouth.y - 14, EDGE, display.h - bubble.h - EDGE);
  return {
    tip: local,
    facing: `${south ? "s" : "n"}${east ? "e" : "w"}` as Facing,
    character: { x: cx, y: cy },
    turn: east ? "left" : "right",
    bubble: { x: bx, y: by },
    tail: east ? "left" : "right",
    tailY: clamp(cy + mouth.y - by, 10, Math.max(10, bubble.h - 10)),
  };
}
