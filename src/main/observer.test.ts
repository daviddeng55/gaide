import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { hasOwnFiles, ProjectObserver } from "./observer.ts";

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

test("Gaide writes nothing into an empty project folder: its hooks wait for the project's first file", async () => {
  const parent = mkdtempSync(join(tmpdir(), "gaide-obs-"));
  const dir = join(parent, "my-app");
  mkdirSync(dir);
  execFileSync("git", ["init", "-q"], { cwd: dir });
  const o = new ProjectObserver({ eventsFile: join(parent, "events.jsonl"), onActivity: () => {}, onTurn: () => {} });
  try {
    await o.ensure(dir);
    assert.ok(o.connected, "the folder is watched");
    assert.ok(!hasOwnFiles(dir));
    assert.ok(!existsSync(join(dir, ".claude")), "create-next-app would refuse the folder with .claude in it");
    writeFileSync(join(dir, "package.json"), "{}");
    await o.ensure(dir);
    assert.ok(existsSync(join(dir, ".claude", "settings.local.json")), "now the hooks go in");
  } finally {
    o.stop();
  }
});
