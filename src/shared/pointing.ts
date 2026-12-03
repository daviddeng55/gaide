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

/** The part two rectangles share (null = none). */
export function intersect(a: Rect, b: Rect): Rect | null {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const w = Math.min(a.x + a.w, b.x + b.w) - x;
  const h = Math.min(a.y + a.h, b.y + b.h) - y;
  return w > 0 && h > 0 ? { x, y, w, h } : null;
}

/**
 * The part of `frame` that is on a display: a window can hang off the screen's edge, and its middle (or its corner)
 * with it. On two displays: the part on the display that holds most of it. No displays known, or none holds it: the
 * frame itself.
 */
export function visiblePart(frame: Rect, displays: Rect[]): Rect {
  let best: Rect | null = null;
  for (const d of displays) {
    const part = intersect(frame, d);
    if (part && (!best || part.w * part.h > best.w * best.h)) best = part;
  }
  return best ?? frame;
}

/**
 * Places to point at on an element, best first: the usual one (`anchorPoint`), then, for an area (a window, a page),
 * its middle and a spot well inside each corner. When another window covers the first place, the arrow goes to the
 * first one that shows. A small element (a button) has only its one place. Corner spots stay clear of a window's
 * close, minimize and zoom buttons.
 */
export function spots(frame: Rect, anchor?: Anchor): Point[] {
  const first = anchorPoint(frame, anchor);
  if (frame.w <= AREA.w && frame.h <= AREA.h) return [first];
  const dx = Math.min(64, frame.w / 4);
  const dy = Math.min(56, frame.h / 4);
  const more = [
    { x: frame.x + frame.w / 2, y: frame.y + frame.h / 2 },
    { x: frame.x + dx, y: frame.y + dy },
    { x: frame.x + frame.w - dx, y: frame.y + dy },
    { x: frame.x + dx, y: frame.y + frame.h - dy },
    { x: frame.x + frame.w - dx, y: frame.y + frame.h - dy },
  ];
  return [first, ...more.filter((p) => Math.hypot(p.x - first.x, p.y - first.y) > 8)];
}

/** Whether two frames are the same place and size (to the pixel, give or take `slack`). */
export function sameRect(a: Rect, b: Rect, slack = 1): boolean {
  return Math.abs(a.x - b.x) <= slack && Math.abs(a.y - b.y) <= slack && Math.abs(a.w - b.w) <= slack && Math.abs(a.h - b.h) <= slack;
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

/**
 * `tip` and `display` in global points; `bubble` is the bubble's expected size. With `area` (the target element,
 * display-relative), a side where the bubble covers less of it wins over the usual down-right.
 */
export function place(tip: Point, display: Rect, bubble: { w: number; h: number }, area?: Rect | null): Placement {
  const local = { x: tip.x - display.x, y: tip.y - display.y };
  const reach = { x: ARROW_SIZE * 0.7 + GAP, y: ARROW_SIZE + GAP };
  const fitsRight = local.x + reach.x + bubble.w <= display.w - 8;
  const fitsBelow = local.y + reach.y + bubble.h <= display.h - 8;
  const at = (south: boolean, east: boolean): Placement => {
    const bx = east ? local.x + reach.x : local.x - reach.x - bubble.w;
    const by = south ? local.y + reach.y - 4 : local.y - reach.y - bubble.h + 4;
    return {
      tip: local,
      facing: `${south ? "s" : "n"}${east ? "e" : "w"}` as Facing,
      bubble: { x: clamp(bx, 8, display.w - bubble.w - 8), y: clamp(by, 8, display.h - bubble.h - 8) },
    };
  };
  const first = at(fitsBelow, fitsRight);
  if (!area) return first;
  const keep = grow(keepClear(area, local), CLEAR);
  const covers = (p: Placement) => overlap({ ...p.bubble, ...bubble }, keep);
  let best = first;
  for (const p of [at(fitsBelow, !fitsRight), at(!fitsBelow, fitsRight), at(!fitsBelow, !fitsRight)]) {
    if (covers(p) < covers(best)) best = p;
  }
  return best;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** How far from the typing line the arrow's tip stays, when the line's own box isn't known. */
const LINE_DROP = 14;

/**
 * Where to aim at a line you type on (`tip` and `area` display-relative): just under the line, so the arrow (its body
 * goes down from the tip) and the card are below it. Near the screen's bottom, just above it instead. `area` counts
 * as the line only when it is about one line tall.
 */
export function offLine(tip: Point, area: Rect | null | undefined, display: Rect, bubble: { w: number; h: number }): Point {
  const line = area && area.h <= 40 ? area : null;
  const below = { x: tip.x, y: line ? line.y + line.h + 3 : tip.y + LINE_DROP };
  if (below.y + ARROW_SIZE + GAP + bubble.h <= display.h - 8) return below;
  return { x: tip.x, y: line ? line.y - 3 : tip.y - LINE_DROP };
}

/** Room kept from the screen's edge, and above for the menu bar, when the card is parked. */
const PARK_EDGE = 12;
const MENU_BAR = 40;

/**
 * Where the card goes while the learner works in VS Code (typing in the editor, reading the terminal): at the right
 * edge of the screen, about level with the arrow, not next to it. Code lines are short, so the right side of the
 * editor is the emptiest part of the screen. The leader line still joins the card to the arrow. Not when that spot
 * would cover the arrow or the target (a button on the right): then the usual place beside the arrow.
 */
export function parked(tip: Point, display: Rect, bubble: { w: number; h: number }, area?: Rect | null): Placement {
  const usual = place(tip, display, bubble, area);
  const local = { x: tip.x - display.x, y: tip.y - display.y };
  const spot = {
    x: display.w - bubble.w - PARK_EDGE,
    y: clamp(local.y - 24, MENU_BAR, display.h - bubble.h - PARK_EDGE),
  };
  const box = { ...spot, ...bubble };
  const hidesTarget = within(local, box, ARROW_SIZE + GAP) || (area ? overlap(box, grow(keepClear(area, local), CLEAR)) > 0 : false);
  if (hidesTarget || display.w < bubble.w * 2.5) return usual;
  return { tip: local, facing: local.y <= spot.y + 20 ? "se" : "ne", bubble: spot };
}

/**
 * Where the card waits in a browser: in a bottom corner of the screen, on the side away from the arrow. A web page
 * puts what matters at the top and in the middle (its search box, its links, the text to read), and a card beside the
 * arrow covered it (a tester: "it's blocking Search datasets"). The leader line still joins the card to the arrow.
 * When both corners would hide the arrow or its target, or the screen is small: the usual place beside the arrow.
 */
export function cornered(tip: Point, display: Rect, bubble: { w: number; h: number }, area?: Rect | null): Placement {
  const usual = place(tip, display, bubble, area);
  if (display.w < bubble.w * 2.5) return usual;
  const local = { x: tip.x - display.x, y: tip.y - display.y };
  const y = Math.max(MENU_BAR, display.h - bubble.h - PARK_EDGE);
  const [right, left] = [display.w - bubble.w - PARK_EDGE, PARK_EDGE];
  for (const x of local.x < display.w / 2 ? [right, left] : [left, right]) {
    const box = { x, y, ...bubble };
    const hides = within(local, box, ARROW_SIZE + GAP) || (area ? overlap(box, grow(keepClear(area, local), CLEAR)) > 0 : false);
    if (!hides) return { tip: local, facing: `${local.y <= y + 20 ? "s" : "n"}${x + bubble.w / 2 >= local.x ? "e" : "w"}` as Facing, bubble: { x, y } };
  }
  return usual;
}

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

/** What the guide must not cover, besides the tip. `area`: the target element, display-relative. */
export type StageOpts = { clearLine?: number; area?: Rect | null };

/** Targets bigger than this (a text area, a page): only this much around the tip is kept clear, so the guide stays close. */
const AREA_KEEP = { w: 480, h: 240 };
/** Space kept between the guide and the target. */
const CLEAR = 8;

/** The part of `area` the guide keeps clear: each side whole if it's not too long, else the part around the tip. */
export function keepClear(area: Rect, tip: Point): Rect {
  const span = (a0: number, len: number, t: number, max: number): [number, number] => {
    if (len <= max) return [a0, a0 + len];
    const lo = clamp(t - max / 2, a0, a0 + len - max);
    return [lo, lo + max];
  };
  const [x0, x1] = span(area.x, area.w, tip.x, AREA_KEEP.w);
  const [y0, y1] = span(area.y, area.h, tip.y, AREA_KEEP.h);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** How many px² two rectangles share. */
export function overlap(a: Rect, b: Rect): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

const grow = (r: Rect, m: number): Rect => ({ x: r.x - m, y: r.y - m, w: r.w + 2 * m, h: r.h + 2 * m });

/** The character's body and the bubble, as rectangles. */
function footprint(s: Stage, bubble: Size, fig: Figure): Rect[] {
  const { w } = fig.size;
  return [
    { x: s.character.x + w / 2 - fig.bodyR, y: s.character.y + fig.top, w: fig.bodyR * 2, h: fig.feet - fig.top },
    { x: s.bubble.x, y: s.bubble.y, ...bubble },
  ];
}

/**
 * Stands the character beside the tip (to its right by default) with the pointing hand at the tip's height, and its
 * speech bubble on the far side of its head, so neither covers the target. Moves to the left of the tip near the
 * right edge; near the top or bottom the character stays on screen and points up or down instead.
 * With `area` (the whole target element), it tries other spots too (further aside, below or above the element) and
 * takes the one that covers the least of it, then the closest.
 * `tip` and `display` are global points; `area` is display-relative.
 */
export function stage(tip: Point, display: Rect, bubble: Size, fig: Figure, opts: StageOpts = {}): Stage {
  const local = { x: tip.x - display.x, y: tip.y - display.y };
  const first = stageAt(local, display, bubble, fig, opts.clearLine ?? 0, null, 0, null);
  const keep = opts.area ? grow(keepClear(opts.area, local), CLEAR) : null;
  // The tip itself always stays clear (the arrow marks it).
  const dot = { x: local.x - 14, y: local.y - 14, w: 28, h: 28 };
  const cost = (s: Stage) => {
    let c = 0;
    for (const r of footprint(s, bubble, fig)) c += overlap(r, dot) * 50 + (keep ? overlap(r, keep) : 0);
    return c;
  };
  if (!keep && cost(first) === 0) return first;

  const k = keep ?? dot;
  const tries: Stage[] = [first];
  for (const east of [first.turn === "left", first.turn !== "left"]) {
    for (const cy of [null, k.y + k.h - fig.top, k.y - fig.feet]) {
      const s = stageAt(local, display, bubble, fig, opts.clearLine ?? 0, east, 0, cy);
      tries.push(s);
      // Push the whole guide sideways until it's past the area's edge.
      const [body, b] = footprint(s, bubble, fig);
      const push = east ? k.x + k.w - Math.min(body.x, b.x) : Math.max(body.x + body.w, b.x + b.w) - k.x;
      if (push > 0) tries.push(stageAt(local, display, bubble, fig, opts.clearLine ?? 0, east, push, cy));
    }
  }
  // Least covered first; then the shortest reach from the hand to the tip (and the first choice wins a tie).
  const reach = (s: Stage) => {
    const hx = s.turn === "left" ? s.character.x + fig.hand.x : s.character.x + fig.size.w - fig.hand.x;
    return Math.hypot(hx - local.x, s.character.y + fig.hand.y - local.y);
  };
  let best = first;
  let bestScore = Infinity;
  for (const s of tries) {
    const score = cost(s) * 10 + reach(s) + (s === first ? 0 : 1);
    if (score < bestScore) [best, bestScore] = [s, score];
  }
  return best;
}

/**
 * One spot for the guide. `east`: stand right of the tip (null = choose by room). `extra`: px further aside.
 * `standY`: the character box's top (null = hand at the tip's height).
 */
function stageAt(
  local: Point,
  display: Rect,
  bubble: Size,
  fig: Figure,
  clearLine: number,
  eastPick: boolean | null,
  extra: number,
  standY: number | null,
): Stage {
  const { w } = fig.size;
  // Where the hand goes (up/down): at the tip's height, or `clearLine` px below it (where you type: the line stays
  // clear). The body always stays on screen.
  const cy = clamp(standY ?? local.y + clearLine - fig.hand.y, EDGE - fig.top, display.h - EDGE - fig.feet);
  // A target well above or below the hand (the Dock, the menu bar, a typing line): stand further off to the side, so
  // the arm points at a clear slant instead of straight up or down past the body.
  const drop = Math.abs(local.y - (cy + fig.hand.y));
  // No room below a typing line (it's at the bottom of the screen): stand further along it instead.
  const below = cy + fig.hand.y - local.y;
  const along = clearLine && below < clearLine * 0.8 ? 200 : 0;
  const aside = drop * SLANT + along + extra;
  // Room needed on one side: from the tip, past the body and head, to the end of the bubble.
  const need = REACH_GAP + aside + (fig.mouth.x - fig.hand.x) + fig.headR + TALK + bubble.w;
  const roomRight = display.w - EDGE - local.x;
  const roomLeft = local.x - EDGE;
  const east = eastPick ?? (need <= roomRight || (need > roomLeft && roomRight >= roomLeft));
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

// ---------- the cursor guide's leader line ----------

/**
 * The leader line from the cursor guide's card to the spot (PRD §5.9): it starts at the point of the card's edge
 * nearest the spot. null when the spot is on the card or too close to it for a line to mean anything.
 */
export function leader(tip: Point, card: Rect, minLength = 14): { from: Point; to: Point } | null {
  const from = { x: clamp(tip.x, card.x, card.x + card.w), y: clamp(tip.y, card.y, card.y + card.h) };
  return Math.hypot(tip.x - from.x, tip.y - from.y) < minLength ? null : { from, to: tip };
}

/** The gap between Claude's line and the card under it (room for the card's little pointer). */
const UNDER_GAP = 10;

/**
 * The card about the line Claude is writing: right under that line, its left edge just before the code starts, so the
 * eye goes from the boxed words straight down to the words that explain them. Above the line when there's no room
 * below. `spot` is the line (one line tall), relative to the display, like the result.
 */
export function underLine(spot: Rect, display: Rect, card: { w: number; h: number }): Placement & { above: boolean } {
  const x = clamp(spot.x - 18, PARK_EDGE, display.w - card.w - PARK_EDGE);
  const below = spot.y + spot.h + UNDER_GAP;
  const above = below + card.h > display.h - PARK_EDGE;
  const y = above ? Math.max(MENU_BAR, spot.y - UNDER_GAP - card.h) : below;
  return { tip: { x: spot.x, y: spot.y + spot.h / 2 }, facing: above ? "se" : "ne", bubble: { x, y }, above };
}
