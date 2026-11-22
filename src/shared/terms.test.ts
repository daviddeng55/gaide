import assert from "node:assert/strict";
import { test } from "node:test";
import { meaningOf, termParts } from "./terms.ts";

const terms = (text: string, seen?: Set<string>) => termParts(text, seen).flatMap((p) => (p.kind === "term" ? [p.text] : []));

test("finds hard words, any case, and keeps all the text", () => {
  const text = "Train for 5 Epochs and watch the loss go down.";
  assert.deepEqual(terms(text), ["Epochs", "loss"]);
  assert.equal(
    termParts(text)
      .map((p) => p.text)
      .join(""),
    text,
  );
});

test("the longer form wins", () => {
  assert.deepEqual(terms("The loss function and the learning rate."), ["loss function", "learning rate"]);
});

test("no match inside another word", () => {
  assert.deepEqual(terms("lossless layered imports"), []);
});

test("each meaning is marked once per card, across its blocks", () => {
  const seen = new Set<string>();
  assert.deepEqual(terms("One epoch, then another epoch.", seen), ["epoch"]);
  assert.deepEqual(terms("10 epochs and a batch.", seen), ["batch"]);
});

test("every word has a meaning in plain words", () => {
  assert.match(meaningOf("EPOCH") ?? "", /full pass/);
  assert.equal(meaningOf("banana"), undefined);
});
