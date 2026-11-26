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

test("the k-means picture: each round of assign and move never makes the spread bigger, and it settles on the three clouds", async () => {
  const { BLOBS, KMEANS_START, assign, moveCentres, spreadOf } = await import("./explore.ts");
  let centres = KMEANS_START;
  let labels = assign(BLOBS, centres);
  let last = spreadOf(BLOBS, labels, centres);
  for (let i = 0; i < 12; i++) {
    centres = moveCentres(BLOBS, labels, centres);
    labels = assign(BLOBS, centres);
    const now = spreadOf(BLOBS, labels, centres);
    assert.ok(now <= last + 1e-9, `round ${i}`);
    last = now;
  }
  // Settled: each cloud of 20 is one group.
  for (let c = 0; c < 3; c++) assert.equal(new Set(labels.slice(c * 20, c * 20 + 20)).size, 1, `cloud ${c}`);
  assert.equal(new Set(labels).size, 3);
});

test("the threshold picture: a higher line blocks fewer normal messages and catches no more spam", async () => {
  const { SPAM_LINES } = await import("./explore.ts");
  for (let i = 1; i < SPAM_LINES.length; i++) {
    assert.ok(SPAM_LINES[i]![1] <= SPAM_LINES[i - 1]![1]);
    assert.ok(SPAM_LINES[i]![2] <= SPAM_LINES[i - 1]![2]);
  }
  // The course's own numbers (nb.py at 0.5 and 0.99).
  assert.deepEqual(SPAM_LINES.find((l) => l[0] === 0.5), [0.5, 149, 7]);
  assert.deepEqual(SPAM_LINES.find((l) => l[0] === 0.99), [0.99, 138, 0]);
});

test("the alike picture: cosine is 1 for the same direction (whatever the length), 0 with no word in common", async () => {
  const { cosine } = await import("./explore.ts");
  assert.equal(cosine([1, 0], [3, 0]), 1, "a longer text with the same words points the same way");
  assert.equal(cosine([2, 0], [0, 1]), 0);
  assert.ok(Math.abs(cosine([1, 1], [1, 0])! - Math.SQRT1_2) < 1e-12);
  assert.equal(cosine([0, 0], [1, 2]), null);
});

test("the temperature picture: 1 changes nothing, low sharpens towards the likeliest, high flattens", async () => {
  const { NEXT_AFTER, withTemperature } = await import("./explore.ts");
  const p = NEXT_AFTER.map(([, c]) => c);
  withTemperature(p, 1).forEach((v, i) => assert.ok(Math.abs(v - p[i]! / p.reduce((a, b) => a + b, 0)) < 1e-12));
  assert.ok(withTemperature(p, 0.2)[0]! > 0.99);
  const flat = withTemperature(p, 5);
  assert.ok(flat[0]! < 0.3 && flat.at(-1)! > 0.1);
});
