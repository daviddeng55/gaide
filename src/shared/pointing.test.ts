import assert from "node:assert/strict";
import { test } from "node:test";
import { anchorPoint, estimateBubble, place, stage } from "./pointing.ts";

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

const pip = { w: 48, h: 60 };
const mouth = { x: 24, y: 34 };
const overlaps = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

test("the character stands down-right of the tip, its bubble beyond it, facing the tip", () => {
  const s = stage({ x: 200, y: 200 }, display, { w: 200, h: 40 }, pip, mouth);
  assert.equal(s.facing, "se");
  assert.equal(s.turn, "left");
  assert.equal(s.tail, "left");
  assert.ok(s.character.x > 200 && s.character.y > 200);
  assert.ok(s.bubble.x >= s.character.x + pip.w); // the bubble doesn't cover the character
});

test("near the right edge the character and bubble move to the left of the tip", () => {
  const s = stage({ x: 1400, y: 200 }, display, { w: 200, h: 40 }, pip, mouth);
  assert.equal(s.facing, "sw");
  assert.equal(s.turn, "right");
  assert.equal(s.tail, "right");
  assert.ok(s.character.x + pip.w < 1400);
  assert.ok(s.bubble.x + 200 <= s.character.x);
});

test("near the bottom the character stands above the tip; everything stays on screen in a corner", () => {
  const s = stage({ x: 1430, y: 890 }, display, { w: 200, h: 40 }, pip, mouth);
  assert.equal(s.facing, "nw");
  assert.ok(s.character.y + pip.h < 890);
  for (const r of [{ ...s.character, ...pip }, { ...s.bubble, w: 200, h: 40 }]) {
    assert.ok(r.x >= 8 && r.y >= 8 && r.x + r.w <= display.w - 8 && r.y + r.h <= display.h - 8);
  }
});

test("neither the character nor its bubble covers the tip", () => {
  for (const tip of [{ x: 200, y: 200 }, { x: 1400, y: 200 }, { x: 200, y: 880 }, { x: 1430, y: 890 }, { x: 720, y: 30 }]) {
    const s = stage(tip, display, { w: 260, h: 58 }, pip, mouth);
    const target = { x: s.tip.x - 6, y: s.tip.y - 6, w: 12, h: 12 };
    assert.ok(!overlaps({ ...s.character, ...pip }, target), `character covers ${tip.x},${tip.y}`);
    assert.ok(!overlaps({ ...s.bubble, w: 260, h: 58 }, target), `bubble covers ${tip.x},${tip.y}`);
  }
});

test("the bubble's tail aims at the character's mouth", () => {
  const s = stage({ x: 200, y: 200 }, display, { w: 200, h: 58 }, pip, mouth);
  assert.equal(s.bubble.y + s.tailY, s.character.y + mouth.y);
});
