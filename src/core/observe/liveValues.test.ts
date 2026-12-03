import assert from "node:assert/strict";
import { test } from "node:test";
import { valueFor } from "./liveValues.ts";

test("a value written as a number, on its own part's card, with what it does and what bigger or smaller does", () => {
  const lr = valueFor("optimizer", ["optimizer = torch.optim.Adam(model.parameters(), lr=1e-3)"])!;
  assert.equal(lr.value, "1e-3");
  assert.match(lr.text, /^Claude set lr = 1e-3: the learning rate.* 10× bigger: .* 10× smaller: /);
  assert.equal(valueFor("train", ["for epoch in range(1, 21):"]), null, "range(1, 21) is 20 epochs: not said, to stay exact");
  assert.equal(valueFor("train", ["for epoch in range(1, 20 + 1):"])!.value, "20");
  assert.equal(valueFor("train", ["epochs = 2000"])!.value, "2000");
  assert.equal(valueFor("loader", ["DataLoader(ds, batch_size=64, shuffle=True)"])!.value, "64");
  assert.match(valueFor("split", ["train_test_split(X, y, test_size=0.2)"])!.text, /Much bigger: less data to learn from/);
  assert.equal(valueFor("model", ["nn.Dropout(p=0.25)"])!.value, "0.25");
  assert.match(valueFor("model", ["self.fc = nn.Linear(784, 128)"])!.text, /^Claude made a layer, nn\.Linear\(784, 128\): 784 numbers go in and 128 come out\./);
});

test("not a number, another part's card, or inside a string: nothing", () => {
  assert.equal(valueFor("optimizer", ["opt = Adam(model.parameters(), lr=LR)"]), null);
  assert.equal(valueFor("model", ["opt = Adam(model.parameters(), lr=0.1)"]), null, "lr goes on the optimizer's card only");
  assert.equal(valueFor("loader", ['print("batch_size=64")']), null);
  assert.equal(valueFor("loader", ["BATCH_SIZE = 64"]), null);
});
