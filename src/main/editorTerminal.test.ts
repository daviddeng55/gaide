import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdtempSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { CommandWatch, plainOutput } from "../core/observe/trouble.ts";
import { EditorTerminal, terminalLabel } from "./editorTerminal.ts";

const line = (o: object) => JSON.stringify(o) + "\n";

test("reads the helper's new lines once, keeps the 'guiding' flag fresh, and stops clean", () => {
  const dir = mkdtempSync(join(tmpdir(), "gaide-editor-"));
  const file = join(dir, "terminal-events.jsonl");
  appendFileSync(file, line({ command: "old", exitCode: 1, output: "from an earlier run" }));
  const e = new EditorTerminal({ dir, install: false });
  assert.deepEqual(e.poll(1_000_000), []); // the earlier run's lines are gone
  assert.ok(existsSync(join(dir, "terminal-watch")));
  appendFileSync(file, line({ at: 1, app: "Visual Studio Code", command: "nmp run dev", exitCode: 127, output: "zsh: command not found: nmp\r\n" }) + line({ command: "ls", exitCode: 0, output: "" }) + '{"command":"half a li');
  assert.deepEqual(e.poll(1_001_000), [
    { command: "nmp run dev", exitCode: 127, output: "zsh: command not found: nmp\r\n", app: "Visual Studio Code" },
    { command: "ls", exitCode: 0, output: "", app: undefined },
  ]);
  assert.deepEqual(e.poll(1_002_000), []);
  appendFileSync(file, 'ne","exitCode":2,"output":"x"}\nnot json\n' + line({ command: 5, exitCode: "no" }));
  assert.deepEqual(e.poll(1_003_000), [{ command: "half a line", exitCode: 2, output: "x", app: undefined }]); // the rest of the line came; lines that aren't ours are dropped
  const touched = statSync(join(dir, "terminal-watch")).mtimeMs;
  e.poll(touched + 20_000);
  assert.ok(statSync(join(dir, "terminal-watch")).mtimeMs > touched);
  e.stop();
  assert.equal(existsSync(join(dir, "terminal-watch")), false);
  assert.equal(existsSync(file), false);
  assert.equal(terminalLabel("Visual Studio Code"), "VS Code's terminal");
  assert.equal(terminalLabel("Cursor"), "Cursor's terminal");
});

test("the helper packs into a .vsix the editor's tool can install", async () => {
  const e = new EditorTerminal({ dir: mkdtempSync(join(tmpdir(), "gaide-editor-")), install: false });
  const vsix = await e.pack({ name: "gaide-terminal", publisher: "gaide", version: "0.1.0", displayName: "Gaide Terminal Helper", description: "Tells Gaide <when> a command ends & more", engines: { vscode: "^1.93.0" } });
  assert.ok(vsix);
  const names = execFileSync("/usr/bin/unzip", ["-Z1", vsix!], { encoding: "utf8" }).trim().split("\n").sort();
  assert.deepEqual(names, ["[Content_Types].xml", "extension.vsixmanifest", "extension/", "extension/extension.js", "extension/package.json"]);
  const manifest = execFileSync("/usr/bin/unzip", ["-p", vsix!, "extension.vsixmanifest"], { encoding: "utf8" });
  assert.match(manifest, /Id="gaide-terminal" Version="0\.1\.0" Publisher="gaide"/);
  assert.match(manifest, /Path="extension\/package\.json"/);
  assert.doesNotMatch(manifest, /<when>/); // no markup from the description
});

test("a command's raw output becomes plain text", () => {
  assert.equal(plainOutput("\x1b]633;C\x07\x1b[31mnpm error\x1b[0m code ENOENT\r\n\x1b[1Gdownloading 10%\rdownloading 100%\r\ndone   \r\n\r\n"), "npm error code ENOENT\ndownloading 100%\ndone");
});

test("VS Code's terminal: the exit code says whether a command failed", () => {
  const w = new CommandWatch();
  assert.equal(w.ended({ command: "ls", exitCode: 0, output: "" }), null); // nothing to end
  assert.deepEqual(w.ended({ command: "nmp run dev", exitCode: 127, output: "\x1b[0mzsh: command not found: nmp\r\n" }), {
    kind: "error",
    line: "zsh: command not found: nmp",
    excerpt: "$ nmp run dev\nzsh: command not found: nmp",
    times: 1,
  });
  assert.equal(w.ended({ command: "npm run dev", exitCode: 130, output: "^C" }), null); // they stopped it with Control-C: their own doing
  assert.equal((w.ended({ command: "nmp run dev", exitCode: 127, output: "zsh: command not found: nmp\n" }) as { times: number }).times, 2);
  // No line that looks like an error: the last line it printed names it; nothing printed: the exit code does.
  assert.equal((w.ended({ command: "npm test", exitCode: 1, output: "1 passing\n2 failing\n" }) as { line: string }).line, "2 failing");
  assert.equal((w.ended({ command: "false", exitCode: 1, output: "" }) as { line: string }).line, "exit code 1");
  assert.deepEqual(w.ended({ command: "npm run dev", exitCode: 0, output: "" }), { kind: "moved-on" });
  w.step();
  assert.equal((w.ended({ command: "nmp run dev", exitCode: 127, output: "zsh: command not found: nmp\n" }) as { times: number }).times, 1);
});

test("follow along: Gaide writes the file and line for the helper to open, and stopping clears it", () => {
  const dir = mkdtempSync(join(tmpdir(), "gaide-editor-"));
  const e = new EditorTerminal({ dir, install: false });
  e.follow("/proj/train.py", 12, undefined, 5000);
  assert.deepEqual(JSON.parse(readFileSync(join(dir, "follow.json"), "utf8")), { at: 5000, path: "/proj/train.py", line: 12 });
  // The words to box in blue, by column.
  e.follow("/proj/train.py", 8, { from: 14, to: 30 }, 5500);
  assert.deepEqual(JSON.parse(readFileSync(join(dir, "follow.json"), "utf8")), { at: 5500, path: "/proj/train.py", line: 8, words: { from: 14, to: 30 } });
  e.follow("/proj/nb.ipynb", undefined, { from: 0, to: 4 }, 6000);
  assert.deepEqual(JSON.parse(readFileSync(join(dir, "follow.json"), "utf8")), { at: 6000, path: "/proj/nb.ipynb" });
  e.stop();
  assert.equal(existsSync(join(dir, "follow.json")), false);
});
