import assert from "node:assert/strict";
import { test } from "node:test";
import { HAS_EPOCHS, overfitting, overfitWords, readMetrics } from "./metrics.ts";

test("metrics.jsonl: one point per good line; val_loss is the test loss; bad and half-written lines skipped", () => {
  const text = ['{"epoch": 1, "train_loss": 0.9, "test_loss": 1.0}', "not json", '{"epoch": 2, "loss": 0.7, "val_loss": 0.8}', '{"epoch": 3}', '{"epoch": 4, "train_loss": 0.5, "te'].join("\n");
  assert.deepEqual(readMetrics(text), [
    { epoch: 1, train: 0.9, test: 1.0 },
    { epoch: 2, train: 0.7, test: 0.8 },
  ]);
});

test("overfitting: test loss up 2 epochs in a row while train loss falls; stop near the lowest test loss", () => {
  const run = (tests: number[]) => tests.map((t, i) => ({ epoch: i + 1, train: 1 - i * 0.1, test: t }));
  assert.equal(overfitting(run([1.0, 0.8, 0.7, 0.75, 0.7, 0.65])), null, "up once is noise");
  const o = overfitting(run([1.0, 0.8, 0.7, 0.72, 0.78]))!;
  assert.deepEqual(o, { at: 5, best: 3 });
  assert.match(overfitWords(o), /lowest at epoch 3/);
  assert.equal(overfitting([{ epoch: 1, test: 1 }, { epoch: 2, test: 2 }, { epoch: 3, test: 3 }]), null, "no train loss: no alert");
  assert.equal(overfitting(run([1.0, 1.1, 1.2]).map((p, i) => ({ ...p, train: 1 + i }))), null, "both going up: not overfitting");
});

test("a training loop is what asks for the metrics line", () => {
  assert.ok(HAS_EPOCHS.test("x = 1\nfor epoch in range(5):\n    pass"));
  assert.ok(!HAS_EPOCHS.test("model.fit(X_train, y_train)"));
});
