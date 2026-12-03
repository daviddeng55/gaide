import assert from "node:assert/strict";
import { test } from "node:test";
import { anchorPoint, estimateBubble, intersect, keepClear, leader, offLine, overlap, place, sameRect, spots, stage, travel, underLine, visiblePart, within, type Rect } from "./pointing.ts";

const display = { x: 0, y: 0, w: 1440, h: 900 };

test("small elements are pointed at in the middle", () => {
  assert.deepEqual(anchorPoint({ x: 10, y: 20, w: 40, h: 30 }), { x: 30, y: 35 });
});

test("big areas are pointed at just inside their top-left corner", () => {
  assert.deepEqual(anchorPoint({ x: 100, y: 100, w: 800, h: 500 }), { x: 128, y: 122 });
  assert.deepEqual(anchorPoint({ x: 0, y: 0, w: 40, h: 30 }, "start"), { x: 20, y: 15 });
});

test("the bubble sits down-right of the tip when there's room", () => {
  const p = place({ x: 200, y: 200 }, display, { w: 200, h: 40 });
  assert.equal(p.facing, "se");
  assert.ok(p.bubble.x > 200 && p.bubble.y > 190);
});

test("near the right or bottom edge the arrow flips so the bubble stays on screen", () => {
  assert.equal(place({ x: 1400, y: 200 }, display, { w: 200, h: 40 }).facing, "sw");
  assert.equal(place({ x: 200, y: 880 }, display, { w: 200, h: 40 }).facing, "ne");
  const corner = place({ x: 1430, y: 890 }, display, { w: 200, h: 40 });
  assert.equal(corner.facing, "nw");
  assert.ok(corner.bubble.x + 200 <= display.w - 8 && corner.bubble.y >= 8);
});

test("positions are relative to the display the tip is on (second monitor)", () => {
  const right = { x: 1440, y: -200, w: 1920, h: 1080 };
  const p = place({ x: 1500, y: 0 }, right, { w: 200, h: 40 });
  assert.deepEqual(p.tip, { x: 60, y: 200 });
});

test("bubble estimate grows with text and wraps at 280 px", () => {
  assert.ok(estimateBubble("Click here").w < estimateBubble("Click the Source Control button").w);
  assert.equal(estimateBubble("x".repeat(200)).w, 280);
  assert.ok(estimateBubble("x".repeat(200)).h > estimateBubble("x").h);
});

// A person about 250 px tall in a 280×330 box (drawn facing left), like the 3D guide.
const fig = {
  size: { w: 280, h: 330 },
  hand: { x: 22, y: 128 },
  mouth: { x: 136, y: 100 },
  headR: 22,
  top: 66,
  feet: 318,
  bodyR: 34,
};
const box = (s: { character: { x: number; y: number } }) => ({ x: s.character.x, y: s.character.y, ...fig.size });

test("the character stands right of the tip, hand at the tip's height, bubble past its head", () => {
  const s = stage({ x: 300, y: 300 }, display, { w: 200, h: 40 }, fig);
  assert.equal(s.facing, "se");
  assert.equal(s.turn, "left");
  assert.equal(s.tail, "left");
  // Fingertip just right of the tip, at its height.
  const hand = { x: s.character.x + fig.hand.x, y: s.character.y + fig.hand.y };
  assert.ok(hand.x > 300 && hand.x - 300 < 30);
  assert.equal(hand.y, 300);
  // The bubble starts past the head, and the body is between the tip and the bubble.
  assert.ok(s.bubble.x >= s.character.x + fig.mouth.x + fig.headR);
  assert.ok(s.character.x + fig.size.w / 2 > 300);
});

test("near the right edge the character stands left of the tip, mirrored", () => {
  const s = stage({ x: 1400, y: 300 }, display, { w: 200, h: 40 }, fig);
  assert.equal(s.facing, "sw");
  assert.equal(s.turn, "right");
  assert.equal(s.tail, "right");
  const hand = s.character.x + fig.size.w - fig.hand.x;
  assert.ok(hand < 1400 && 1400 - hand < 30);
  assert.ok(s.bubble.x + 200 <= s.character.x + fig.size.w - fig.mouth.x - fig.headR);
});

test("near the top and bottom the character stays on screen (and points up or down)", () => {
  const high = stage({ x: 300, y: 20 }, display, { w: 200, h: 40 }, fig);
  assert.ok(high.character.y + fig.top >= 8);
  assert.ok(high.character.y + fig.hand.y > 20); // the hand is below the tip: it points up
  const low = stage({ x: 300, y: 890 }, display, { w: 200, h: 40 }, fig);
  assert.ok(low.character.y + fig.feet <= display.h - 8);
  assert.equal(low.facing, "ne");
});

test("the bubble stays on screen and off the character's body wherever the tip is", () => {
  for (const tip of [
    { x: 10, y: 10 },
    { x: 720, y: 450 },
    { x: 1430, y: 10 },
    { x: 1430, y: 890 },
    { x: 10, y: 890 },
  ]) {
    const s = stage(tip, display, { w: 260, h: 58 }, fig);
    assert.ok(s.bubble.x >= 8 && s.bubble.x + 260 <= display.w - 8, JSON.stringify(tip));
    assert.ok(s.bubble.y >= 8 && s.bubble.y + 58 <= display.h - 8, JSON.stringify(tip));
    const b = box(s);
    const body = { x: b.x + fig.size.w / 2 - fig.bodyR, y: b.y + fig.top, w: fig.bodyR * 2, h: fig.feet - fig.top };
    assert.ok(body.x >= 8 && body.x + body.w <= display.w - 8, JSON.stringify(tip));
  }
});

test("short trips are walked, long ones are hopped, and neither drags on", () => {
  assert.equal(travel(120, 250).kind, "walk");
  assert.equal(travel(800, 250).kind, "jump");
  assert.ok(travel(10, 250).ms >= 260);
  assert.ok(travel(220, 250).ms <= 900);
  assert.ok(travel(3000, 250).ms <= 900);
  assert.ok(travel(400, 250).ms < travel(1200, 250).ms);
});

test("a target down in the Dock or up in the menu bar is pointed at on a slant, not straight down or up", () => {
  for (const tip of [
    { x: 700, y: 880 }, // a Dock icon
    { x: 1300, y: 12 }, // a menu bar icon
  ]) {
    const s = stage(tip, display, { w: 220, h: 40 }, fig);
    const handX = s.turn === "left" ? s.character.x + fig.hand.x : s.character.x + fig.size.w - fig.hand.x;
    const hand = { x: handX, y: s.character.y + fig.hand.y };
    const slope = Math.abs(tip.y - hand.y) / Math.abs(tip.x - hand.x);
    assert.ok(slope < 1.3, `${JSON.stringify(tip)}: slope ${slope.toFixed(2)}`); // under ~52° from level
    assert.ok(s.character.y + fig.feet <= display.h - 8 && s.character.y + fig.top >= 8);
  }
});

test("pointing at where you type: the person and the bubble stay off that line", () => {
  const caret = { x: 300, y: 200 };
  const s = stage(caret, display, { w: 220, h: 40 }, fig, { clearLine: 80 });
  const line = { y0: caret.y - 10, y1: caret.y + 10 }; // the line of text, from the cursor to the right edge
  assert.ok(s.character.y + fig.top > line.y1, "the head is below the line");
  assert.ok(s.bubble.y > line.y1, "the bubble is below the line");
  // At the bottom of the screen there's no room below: the person stands well along the line instead.
  const low = stage({ x: 300, y: 880 }, display, { w: 220, h: 40 }, fig, { clearLine: 80 });
  const near = stage({ x: 300, y: 880 }, display, { w: 220, h: 40 }, fig);
  assert.ok(low.character.x - near.character.x >= 150);
});

test("within: on a rectangle, or close to it by a margin", () => {
  const r = { x: 100, y: 100, w: 50, h: 20 };
  assert.ok(within({ x: 100, y: 100 }, r));
  assert.ok(within({ x: 150, y: 120 }, r));
  assert.ok(!within({ x: 155, y: 110 }, r));
  assert.ok(within({ x: 155, y: 110 }, r, 6));
  assert.ok(!within({ x: 120, y: 110 }, null, 100));
});

/** The body and the bubble of a stage, as rectangles. */
const parts = (s: ReturnType<typeof stage>, b: { w: number; h: number }): Rect[] => [
  { x: s.character.x + fig.size.w / 2 - fig.bodyR, y: s.character.y + fig.top, w: fig.bodyR * 2, h: fig.feet - fig.top },
  { x: s.bubble.x, y: s.bubble.y, ...b },
];

test("the guide never stands on the target: wide buttons, fields and Dock icons, all over the screen", () => {
  const b = { w: 240, h: 58 };
  let n = 0;
  for (const size of [
    { w: 44, h: 44 }, // a Dock icon
    { w: 320, h: 28 }, // a wide text field
    { w: 140, h: 32 }, // a button
    { w: 300, h: 110 }, // a panel
  ]) {
    for (let x = 0; x + size.w <= display.w; x += 97) {
      for (let y = 0; y + size.h <= display.h; y += 83) {
        const area = { x, y, ...size };
        const tip = anchorPoint(area);
        const s = stage(tip, display, b, fig, { area });
        for (const r of parts(s, b)) assert.equal(overlap(r, area), 0, `${JSON.stringify(area)} ${JSON.stringify(r)}`);
        n++;
      }
    }
  }
  assert.ok(n > 300);
});

test("a big area (a page, an editor) keeps only the part around the tip clear, and the guide stays close", () => {
  const area = { x: 100, y: 100, w: 1200, h: 700 };
  const tip = anchorPoint(area);
  const keep = keepClear(area, tip);
  assert.ok(keep.w <= 480 && keep.h <= 240);
  const b = { w: 240, h: 58 };
  const s = stage(tip, display, b, fig, { area });
  for (const r of parts(s, b)) assert.equal(overlap(r, keep), 0);
  assert.ok(Math.hypot(s.character.x - tip.x, s.character.y - tip.y) < 700);
});

test("with no target box, nothing changes", () => {
  const tip = { x: 300, y: 300 };
  assert.deepEqual(stage(tip, display, { w: 200, h: 40 }, fig, { area: null }), stage(tip, display, { w: 200, h: 40 }, fig));
});

test("without the character, the bubble goes to a side that leaves the target clear", () => {
  const area = { x: 200, y: 200, w: 300, h: 160 }; // the tip is near its top-left, so down-right would cover it
  const p = place(anchorPoint(area), display, { w: 200, h: 40 }, area);
  assert.equal(overlap({ ...p.bubble, w: 200, h: 40 }, area), 0);
});

test("only the part of an element that is on a display counts", () => {
  const second = { x: 1440, y: 0, w: 1920, h: 1080 };
  // Wholly on screen: itself.
  assert.deepEqual(visiblePart({ x: 100, y: 100, w: 300, h: 200 }, [display]), { x: 100, y: 100, w: 300, h: 200 });
  // Past the bottom-right corner: cut at the edges.
  assert.deepEqual(visiblePart({ x: 1300, y: 800, w: 400, h: 300 }, [display]), { x: 1300, y: 800, w: 140, h: 100 });
  // Across two displays: the part on the one that holds most of it.
  assert.deepEqual(visiblePart({ x: 1300, y: 100, w: 600, h: 200 }, [display, second]), { x: 1440, y: 100, w: 460, h: 200 });
  // Nowhere (or no displays known): the frame as it is.
  assert.deepEqual(visiblePart({ x: 5000, y: 0, w: 10, h: 10 }, [display]), { x: 5000, y: 0, w: 10, h: 10 });
  assert.deepEqual(visiblePart({ x: -50, y: 0, w: 100, h: 10 }, []), { x: -50, y: 0, w: 100, h: 10 });
  assert.equal(intersect({ x: 0, y: 0, w: 10, h: 10 }, { x: 10, y: 0, w: 10, h: 10 }), null);
});

test("a button has one place to point at; an area has more, the usual one first", () => {
  assert.deepEqual(spots({ x: 10, y: 20, w: 40, h: 30 }), [{ x: 30, y: 35 }]);
  const area = { x: 100, y: 100, w: 800, h: 600 };
  const s = spots(area, "center");
  assert.deepEqual(s[0], { x: 500, y: 400 });
  assert.equal(s.length, 5); // the middle once, then the four corners
  for (const p of s) assert.ok(within(p, area));
  // A window's close, minimize and zoom buttons are in its first 60 x 20 px: the corner spots are past them.
  assert.deepEqual(s[1], { x: 164, y: 156 });
  // An area pointed at near its start keeps that place first, and gets the middle next.
  assert.deepEqual(spots(area).slice(0, 2), [{ x: 128, y: 122 }, { x: 500, y: 400 }]);
});

test("frames a pixel apart are the same place; more is a move", () => {
  const f = { x: 10, y: 20, w: 300, h: 200 };
  assert.ok(sameRect(f, { ...f, x: 10.6 }));
  assert.ok(!sameRect(f, { ...f, x: 13 }));
  assert.ok(!sameRect(f, { ...f, h: 260 }));
});

test("the cursor card's leader line starts at the card edge nearest the spot, and is left out when the spot is close", () => {
  const card = { x: 100, y: 100, w: 320, h: 200 };
  assert.deepEqual(leader({ x: 60, y: 40 }, card), { from: { x: 100, y: 100 }, to: { x: 60, y: 40 } });
  assert.deepEqual(leader({ x: 250, y: 400 }, card), { from: { x: 250, y: 300 }, to: { x: 250, y: 400 } });
  assert.deepEqual(leader({ x: 500, y: 150 }, card), { from: { x: 420, y: 150 }, to: { x: 500, y: 150 } });
  assert.equal(leader({ x: 200, y: 200 }, card), null, "on the card");
  assert.equal(leader({ x: 95, y: 150 }, card), null, "5 px off its edge");
});

test("in VS Code the card waits at the screen's right edge, unless that hides the arrow or its target", async () => {
  const { parked } = await import("./pointing.ts");
  const display = { x: 0, y: 0, w: 1470, h: 920 };
  const card = { w: 360, h: 220 };
  // The file list on the left: the card goes to the right edge, about level with the arrow.
  const left = parked({ x: 120, y: 160 }, display, card, { x: 60, y: 150, w: 200, h: 22 });
  assert.equal(left.bubble.x, 1470 - 360 - 12);
  assert.ok(Math.abs(left.bubble.y - 136) <= 1);
  // The terminal tab at the bottom: still the right edge, kept on screen.
  const bottom = parked({ x: 400, y: 880 }, display, card);
  assert.equal(bottom.bubble.x, 1098);
  assert.ok(bottom.bubble.y + card.h <= 920 - 12);
  // A button at the right edge: the usual place beside the arrow.
  const right = parked({ x: 1400, y: 160 }, display, card, { x: 1380, y: 150, w: 60, h: 22 });
  assert.notEqual(right.bubble.x, 1098);
  // A small screen: the usual place too.
  const small = parked({ x: 120, y: 160 }, { x: 0, y: 0, w: 800, h: 600 }, card);
  assert.ok(small.bubble.x < 800 - 360 - 12);
});

test("in a browser the card waits in a bottom corner, away from the arrow's side, unless that hides the arrow or its target", async () => {
  const { cornered } = await import("./pointing.ts");
  const display = { x: 0, y: 0, w: 1470, h: 920 };
  const card = { w: 360, h: 300 };
  // A search box at the top left of the page: the bottom right corner, clear of the page's top and middle.
  const search = cornered({ x: 500, y: 140 }, display, card, { x: 380, y: 128, w: 240, h: 26 });
  assert.deepEqual(search.bubble, { x: 1470 - 360 - 12, y: 920 - 300 - 12 });
  // A Raw button at the top right: the bottom left corner.
  const raw = cornered({ x: 1200, y: 300 }, display, card, { x: 1180, y: 290, w: 40, h: 22 });
  assert.deepEqual(raw.bubble, { x: 12, y: 608 });
  // A link at the bottom right, under that corner: the other corner.
  const low = cornered({ x: 1300, y: 800 }, display, card, { x: 1260, y: 790, w: 80, h: 20 });
  assert.equal(low.bubble.x, 12);
  // A page-wide box at the bottom: only the part near the arrow is kept clear, so a corner still works.
  const wide = cornered({ x: 300, y: 820 }, display, card, { x: 0, y: 700, w: 1470, h: 220 });
  assert.deepEqual(wide.bubble, { x: 1098, y: 608 });
  // A small screen: the usual place too.
  const small = cornered({ x: 120, y: 160 }, { x: 0, y: 0, w: 800, h: 600 }, card);
  assert.ok(small.bubble.y < 600 - 300 - 12);
});

test("offLine: the arrow aims at the typing line from just below it, or from above near the screen's bottom", () => {
  const display = { x: 0, y: 0, w: 1440, h: 900 };
  const card = { w: 340, h: 200 };
  const line = { x: 100, y: 300, w: 600, h: 18 };
  const tip = { x: 120, y: 309 };
  const below = offLine(tip, line, display, card);
  assert.deepEqual(below, { x: 120, y: 321 });
  // Arrow and card both below the line: nothing covers it.
  const p = place(below, display, card, line);
  assert.equal(p.facing[0], "s");
  assert.ok(p.bubble.y >= line.y + line.h);
  // Near the bottom: above the line, and the card above too.
  const low = { ...line, y: 820 };
  const above = offLine({ x: 120, y: 829 }, low, display, card);
  assert.deepEqual(above, { x: 120, y: 817 });
  const q = place(above, display, card, low);
  assert.equal(q.facing[0], "n");
  assert.ok(q.bubble.y + card.h <= low.y);
  // A big area (the whole window) isn't the line: a fixed step off the tip.
  assert.deepEqual(offLine(tip, { x: 0, y: 0, w: 800, h: 600 }, display, card), { x: 120, y: 323 });
});

test("the card about Claude's line stands right under it, or above it near the screen's bottom", () => {
  const display = { x: 0, y: 0, w: 1470, h: 956 };
  const p = underLine({ x: 827, y: 490, w: 0, h: 18 }, display, { w: 320, h: 160 });
  assert.deepEqual(p.bubble, { x: 809, y: 518 });
  assert.equal(p.above, false);
  const low = underLine({ x: 827, y: 880, w: 0, h: 18 }, display, { w: 320, h: 160 });
  assert.deepEqual(low.bubble, { x: 809, y: 710 });
  assert.equal(low.above, true);
  // Near the right edge: kept on screen.
  assert.equal(underLine({ x: 1400, y: 100, w: 0, h: 18 }, display, { w: 320, h: 160 }).bubble.x, 1470 - 320 - 12);
});
