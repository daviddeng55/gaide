import assert from "node:assert/strict";
import { test } from "node:test";
import { bendNet, BOOT, convolve, FILTERS, knnErrors } from "./explore.ts";

test("the network picture: no units is the average, one is a straight line, two or more bend and do better", () => {
  const avg = bendNet(0).error, line = bendNet(1).error, two = bendNet(2).error;
  assert.ok(avg > 6 && avg < 6.4, `average ${avg}`);
  assert.ok(line > 3.5 && line < 3.9, `line ${line}`);
  assert.ok(two < line - 0.2, "two units: a real gain (the picture says the line can bend)");
  // More than a few units hardly helps (the picture says so).
  assert.ok(Math.abs(bendNet(8).error - bendNet(4).error) < 0.2);
});

test("the keep-back picture: one neighbour is perfect on what it saw and worst on new cars; more neighbours do better", () => {
  const one = knnErrors(1);
  assert.equal(one.train, 0);
  for (let k = 2; k <= 30; k++) assert.ok(knnErrors(k).test < one.test, `k=${k}`);
  assert.ok(knnErrors(12).test < knnErrors(3).test);
  // With all 30 training cars it guesses their average: bad on both, and now worse on the cars it learned from.
  assert.ok(knnErrors(30).test < knnErrors(30).train);
});

test("the filter picture: each filter lights up where its words say", () => {
  const v = convolve(BOOT, FILTERS.vertical.k);
  // Row 0 of the output covers the boot's shaft: its left edge is positive, its right edge negative.
  assert.ok(Math.max(...v[2]!.slice(0, 6)) > 1 && Math.min(...v[2]!.slice(6)) < -1);
  const h = convolve(BOOT, FILTERS.horizontal.k);
  assert.ok(Math.max(...h[0]!) > 1, "the top of the boot");
  assert.ok(Math.min(...h.at(-1)!) < -1, "the sole");
  const o = convolve(BOOT, FILTERS.outline.k);
  assert.equal(o[0]![0], 0, "flat background is 0");
  assert.ok(Math.abs(o[8]![6]!) < 1e-9, "flat boot is 0");
  const b = convolve(BOOT, FILTERS.blur.k);
  assert.ok(b.flat().every((x) => x >= 0 && x <= 1 + 1e-9));
});
