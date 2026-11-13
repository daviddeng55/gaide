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

/** Whether `p` is on `r`, or within `margin` px of it. */
export function within(p: Point, r: Rect | null, margin = 0): boolean {
  return !!r && p.x >= r.x - margin && p.x <= r.x + r.w + margin && p.y >= r.y - margin && p.y <= r.y + r.h + margin;
}

/** Rough bubble size for one short line of text at 13 px (the overlay measures the real one). */
export function estimateBubble(text: string): { w: number; h: number } {
  const w = Math.min(280, Math.max(60, Math.round(text.length * 6.6) + 24));
  const lines = Math.ceil((text.length * 6.6) / (280 - 24));
  return { w, h: 14 + Math.max(1, lines) * 18 };
}

// ---------- the guide character ----------

export type Size = { w: number; h: number };

/**
 * A guide character's shape in its own box, drawn facing left (toward a target on its left). The overlay places the
 * box so the fingertip lands just beside the target and the speech bubble sits next to the head.
 */
export type Figure = {
  size: Size;
  /** Where the fingertip is when pointing straight out at shoulder height. */
  hand: Point;
  /** The mouth: the bubble's tail aims here. */
  mouth: Point;
  /** Half the head's width: the bubble starts this far past the mouth. */
  headR: number;
  /** Top of the head and soles of the feet (y): these stay on screen. */
  top: number;
  feet: number;
  /** Half the body's width around the box's centre line: the body stays on screen. */
  bodyR: number;
};

/** Where the guide character stands, and where its speech bubble goes. All relative to the display. */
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

/** Space between the fingertip and the tip, and between the head and the bubble. */
const REACH_GAP = 14;
/** Sideways step per px the target is above or below the hand (1 ≈ a 45° point). */
const SLANT = 0.9;
const TALK = 8;
const EDGE = 8;

/**
 * Stands the character beside the tip (to its right by default) with the pointing hand at the tip's height, and its
 * speech bubble on the far side of its head, so neither covers the target. Moves to the left of the tip near the
 * right edge; near the top or bottom the character stays on screen and points up or down instead.
 * `tip` and `display` are global points.
 */
export function stage(tip: Point, display: Rect, bubble: Size, fig: Figure, opts: { clearLine?: number } = {}): Stage {
  const local = { x: tip.x - display.x, y: tip.y - display.y };
  const { w } = fig.size;
  // Where the hand goes (up/down): at the tip's height, or `clearLine` px below it (where you type: the line stays
  // clear). The body always stays on screen.
  const cy = clamp(local.y + (opts.clearLine ?? 0) - fig.hand.y, EDGE - fig.top, display.h - EDGE - fig.feet);
  // A target well above or below the hand (the Dock, the menu bar, a typing line): stand further off to the side, so
  // the arm points at a clear slant instead of straight up or down past the body.
  const drop = Math.abs(local.y - (cy + fig.hand.y));
  // No room below a typing line (it's at the bottom of the screen): stand further along it instead.
  const below = cy + fig.hand.y - local.y;
  const along = opts.clearLine && below < opts.clearLine * 0.8 ? 200 : 0;
  const aside = drop * SLANT + along;
  // Room needed on one side: from the tip, past the body and head, to the end of the bubble.
  const need = REACH_GAP + aside + (fig.mouth.x - fig.hand.x) + fig.headR + TALK + bubble.w;
  const roomRight = display.w - EDGE - local.x;
  const roomLeft = local.x - EDGE;
  const east = need <= roomRight || (need > roomLeft && roomRight >= roomLeft);
  // Facing right mirrors the box: x -> w - x.
  const hx = east ? fig.hand.x : w - fig.hand.x;
  const mx = east ? fig.mouth.x : w - fig.mouth.x;
  const cxRaw = east ? local.x + REACH_GAP + aside - hx : local.x - REACH_GAP - aside - hx;
  const cx = clamp(cxRaw, EDGE - (w / 2 - fig.bodyR), display.w - EDGE - (w / 2 + fig.bodyR));
  const bxRaw = east ? cx + mx + fig.headR + TALK : cx + mx - fig.headR - TALK - bubble.w;
  const bx = clamp(bxRaw, EDGE, display.w - bubble.w - EDGE);
  // The bubble's top lines up a little above the mouth, so it reads as speech.
  const by = clamp(cy + fig.mouth.y - 18, EDGE, display.h - bubble.h - EDGE);
  return {
    tip: local,
    facing: `${local.y < display.h - 60 ? "s" : "n"}${east ? "e" : "w"}` as Facing,
    character: { x: cx, y: cy },
    turn: east ? "left" : "right",
    bubble: { x: bx, y: by },
    tail: east ? "left" : "right",
    tailY: clamp(cy + fig.mouth.y - by, 10, Math.max(10, bubble.h - 10)),
  };
}

/** How the character gets from one spot to the next. */
export type Travel = { kind: "walk" | "jump"; ms: number };

/**
 * Short trips are walked at a brisk pace (about one body height a second); longer ones are a single hop, so the
 * character is never left far behind the arrow. `d` is the distance in px, `figH` the character's height in px.
 */
export function travel(d: number, figH: number): Travel {
  if (d <= figH * 0.9) return { kind: "walk", ms: Math.round(Math.max(260, (d / figH) * 1000)) };
  return { kind: "jump", ms: Math.round(Math.min(900, Math.max(620, 520 + d * 0.22))) };
}
