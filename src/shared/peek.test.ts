import assert from "node:assert/strict";
import { test } from "node:test";
import { PEEK_DWELL_MS, peekNow, type PeekState } from "./peek.ts";

/** The cursor's path, one look every 100 ms; returns whether the card had faded at each look. */
function walk(path: { x: number; y: number; onCard?: boolean; nearButton?: boolean }[]) {
  let s: PeekState = { restingSince: null, last: null };
  let faded = false;
  return path.map((p, i) => {
    const r = peekNow(s, p, i * 100, { onCard: p.onCard ?? true, nearButton: p.nearButton ?? false, faded });
    s = r.state;
    faded = r.fade;
    return faded;
  });
}

test("passing over the card, or going for a button, never fades it", () => {
  // Across the card, moving all the time.
  assert.ok(walk(Array.from({ length: 20 }, (_, i) => ({ x: i * 20, y: 100 }))).every((f) => !f));
  // Resting right by the Next button: still solid.
  assert.ok(walk(Array.from({ length: 20 }, () => ({ x: 300, y: 200, nearButton: true }))).every((f) => !f));
});

test("resting on the card fades it after a moment; near a button or off the card, it's solid again at once", () => {
  const rest = Array.from({ length: 10 }, () => ({ x: 100, y: 100 }));
  const f = walk(rest);
  assert.equal(f.indexOf(true) * 100, PEEK_DWELL_MS, "fades after the dwell");
  assert.deepEqual(walk([...rest, { x: 140, y: 100 }, { x: 180, y: 100 }]).slice(-2), [true, true], "faded: moving on the card keeps it faded");
  assert.deepEqual(walk([...rest, { x: 300, y: 200, nearButton: true }]).slice(-1), [false]);
  assert.deepEqual(walk([...rest, { x: 900, y: 900, onCard: false }]).slice(-1), [false]);
});
