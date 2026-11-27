// The helper inside VS Code (resources/gaide-vscode/extension.js), run with a pretend `vscode`: a follow request
// opens the file, puts Claude's line in the middle of the screen and marks it, and the mark goes after a while.
import assert from "node:assert/strict";
import { mock, test } from "node:test";
import Module, { createRequire } from "node:module";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EDITOR_HELPER_DIR } from "./editorTerminal.ts";

type Range = { line: number };
const calls: string[] = [];
const editors: { document: { uri: { fsPath: string }; lineCount: number }; viewColumn: number; setDecorations(m: unknown, r: Range[]): void; revealRange(r: Range, how: string): void }[] = [];
const fakeVscode = {
  Uri: { file: (fsPath: string) => ({ fsPath }) },
  Range: class {
    line: number;
    constructor(line: number) {
      this.line = line;
    }
  },
  ViewColumn: { One: 1, Beside: -2 },
  TextEditorRevealType: { InCenter: "center" },
  OverviewRulerLane: { Full: 7 },
  workspace: { getWorkspaceFolder: () => ({}) },
  window: { visibleTextEditors: editors, activeTextEditor: undefined },
  commands: {
    executeCommand: async (_cmd: string, uri: { fsPath: string }) => {
      calls.push(`open ${uri.fsPath}`);
      if (!editors.length)
        editors.push({
          document: { uri, lineCount: 50 },
          viewColumn: 1,
          setDecorations: (_m, r) => calls.push(`mark ${r.map((x) => x.line + 1).join(",") || "none"}`),
          revealRange: (r, how) => calls.push(`reveal ${r.line + 1} ${how}`),
        });
    },
  },
};

// `require("vscode")` inside the helper gets the pretend one.
const M = Module as unknown as { _load(req: string, ...rest: unknown[]): unknown };
const load = M._load;
M._load = (req, ...rest) => (req === "vscode" ? fakeVscode : load(req, ...rest));
const helper = createRequire(import.meta.url)(join(EDITOR_HELPER_DIR, "extension.js")) as {
  follower(mark: unknown, o: { now(): number; isGuiding(): boolean }): { open(req: unknown): Promise<void>; unmark(): void };
  MARK_MS: number;
};
M._load = load;

test("follow along marks the line Claude is writing, in the middle of the screen, then lets it go", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const dir = mkdtempSync(join(tmpdir(), "gaide-helper-"));
    const file = join(dir, "train.py");
    writeFileSync(file, "x = 1\n");
    const f = helper.follower("MARK", { now: () => 1000, isGuiding: () => true });
    await f.open({ at: 900, path: file, line: 12 });
    assert.deepEqual(calls, [`open ${file}`, "mark 12", `reveal 12 center`]);
    calls.length = 0;
    await f.open({ at: 950, path: file, line: 30 });
    assert.deepEqual(calls, [`open ${file}`, "mark none", "mark 30", "reveal 30 center"], "one line at a time");
    calls.length = 0;
    mock.timers.tick(helper.MARK_MS);
    assert.deepEqual(calls, ["mark none"], "the mark goes after a while");
    calls.length = 0;
    await f.open({ at: 960, path: file, line: 99 });
    assert.deepEqual(calls, [`open ${file}`], "a line past the file's end: opened, not marked");
    calls.length = 0;
    await f.open({ at: 970, path: file });
    await f.open({ at: 960, path: file, line: 5 });
    await f.open({ at: -20_000, path: file, line: 5 });
    assert.deepEqual(calls, [`open ${file}`], "no line: no mark; an older or stale request: nothing");
  } finally {
    mock.timers.reset();
  }
});
