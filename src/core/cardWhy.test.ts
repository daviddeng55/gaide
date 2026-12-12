import { test } from "node:test";
import assert from "node:assert/strict";
import { cardWhy } from "./runner.ts";

test("the card's why: whole sentences, at most three, about 360 characters", () => {
  assert.equal(cardWhy("A model believes every message. First you look."), "A model believes every message. First you look.");
  assert.equal(cardWhy("One. Two. Three. Four."), "One. Two. Three.");
  const long = `${"a".repeat(300)}. ${"b".repeat(100)}.`;
  assert.equal(cardWhy(long), `${"a".repeat(300)}.`);
  // A code word with full stops in it is not cut.
  assert.equal(cardWhy("`df.str.len()` counts letters. Then more."), "`df.str.len()` counts letters. Then more.");
});
