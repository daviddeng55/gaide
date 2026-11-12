import assert from "node:assert/strict";
import { test } from "node:test";
import { TARGETS, isTargetName } from "./targets.ts";

test("every named target has an app and something to match", () => {
  for (const [name, t] of Object.entries(TARGETS)) {
    assert.ok(t.app.bundleId, name);
    assert.ok(t.query.text || t.query.role || t.query.subrole, name);
  }
  assert.ok(isTargetName("chrome.address"));
  assert.ok(!isTargetName("toString"));
});
