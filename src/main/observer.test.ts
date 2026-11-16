import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { ProjectObserver } from "./observer.ts";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

test("making the project folder is seen at once (its parent is watched until it exists)", async () => {
  const parent = mkdtempSync(join(tmpdir(), "gaide-obs-"));
  const dir = join(parent, "my-app");
  let activity = 0;
  const o = new ProjectObserver({ eventsFile: join(parent, "events.jsonl"), onActivity: () => activity++, onTurn: () => {} });
  try {
    await o.ensure(dir);
    mkdirSync(join(parent, "something-else"));
    await wait(150);
    assert.equal(activity, 0, "other folders don't count");
    mkdirSync(dir);
    for (let i = 0; i < 20 && !activity; i++) await wait(25);
    assert.ok(activity > 0, "seen without waiting for the next poll");
  } finally {
    o.stop();
  }
});
