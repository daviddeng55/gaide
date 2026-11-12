import assert from "node:assert/strict";
import { test } from "node:test";
import { anchorPoint, estimateBubble, place } from "./pointing.ts";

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
