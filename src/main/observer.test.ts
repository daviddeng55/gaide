import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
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

test("a quick turn (prompt, a file, edit, stop) is reported once, with its file", async () => {
  const parent = mkdtempSync(join(tmpdir(), "gaide-obs-"));
  const dir = join(parent, "my-app");
  mkdirSync(dir);
  execFileSync("git", ["init", "-q"], { cwd: dir });
  writeFileSync(join(dir, "package.json"), "{}");
  const events = join(parent, "events.jsonl");
  const turns: string[][] = [];
  const o = new ProjectObserver({ eventsFile: events, onActivity: () => {}, onTurn: (c) => turns.push(c.files.map((f) => f.path)) });
  const line = (event: string) => appendFileSync(events, `{"event":"${event}","at":${Math.floor(Date.now() / 1000)}}\n`);
  try {
    await o.ensure(dir);
    await wait(100);
    // A quick turn: "stop" comes while the snapshot taken at "prompt" may still be running.
    line("prompt");
    await wait(300); // the coding AI thinks before it writes
    writeFileSync(join(dir, "page.tsx"), "export default function Home() {}\n");
    line("edit");
    line("stop");
    for (let i = 0; i < 80 && !turns.length; i++) await wait(25);
    assert.deepEqual(turns, [["page.tsx"]]);
  } finally {
    o.stop();
  }
});

test("each of Claude's edits is diffed against the one before it, for the live cards", async () => {
  const parent = mkdtempSync(join(tmpdir(), "gaide-obs-"));
  const dir = join(parent, "my-app");
  mkdirSync(dir);
  execFileSync("git", ["init", "-q"], { cwd: dir });
  writeFileSync(join(dir, "README.md"), "x\n");
  const events = join(parent, "events.jsonl");
  const edits: string[] = [];
  let starts = 0;
  const o = new ProjectObserver({ eventsFile: events, onActivity: () => {}, onTurn: () => {}, onEdit: (c) => edits.push(c.diff), onTurnStart: () => starts++ });
  const line = (event: string) => appendFileSync(events, `{"event":"${event}","at":${Math.floor(Date.now() / 1000)}}\n`);
  try {
    await o.ensure(dir);
    await wait(100);
    line("prompt");
    await wait(300);
    writeFileSync(join(dir, "train.py"), "optimizer.zero_grad()\n");
    line("edit");
    for (let i = 0; i < 80 && edits.length < 1; i++) await wait(25);
    writeFileSync(join(dir, "train.py"), "optimizer.zero_grad()\nmodel.eval()\n");
    line("edit");
    for (let i = 0; i < 80 && edits.length < 2; i++) await wait(25);
    assert.equal(edits.length, 2);
    assert.match(edits[0], /^\+optimizer\.zero_grad\(\)$/m);
    assert.match(edits[1], /^\+model\.eval\(\)$/m);
    assert.doesNotMatch(edits[1], /^\+optimizer/m, "only what the second edit added");
    assert.equal(starts, 1, "the turn's start is told once");
  } finally {
    o.stop();
  }
});
