// Gaide's helper for VS Code (and Cursor). VS Code's terminal gives no text to other apps, so Gaide can't see an
// error there by itself. This tells Gaide when a command in the terminal ends: the command, its exit code, and (only
// for a command that failed) the end of what it printed. It writes one line to a file in Gaide's own folder; Gaide
// reads it. It records only while Gaide is guiding (Gaide keeps the "terminal-watch" file fresh then).
const vscode = require("vscode");
const fs = require("fs");
const os = require("os");
const path = require("path");

const DIR = path.join(os.homedir(), "Library", "Application Support", "Gaide");
const FLAG = path.join(DIR, "terminal-watch");
const OUT = path.join(DIR, "terminal-events.jsonl");
/** Follow along (the learner turns it on in Gaide): a file Claude is writing, to open here. */
const FOLLOW = path.join(DIR, "follow.json");
/** A follow request older than this is old news. */
const FOLLOW_MS = 10_000;
/** How long the line Claude is writing stays marked, if no newer line comes first. */
const MARK_MS = 8_000;
/** Gaide touches the flag every few seconds while it guides. Older than this: Gaide isn't guiding. */
const FRESH_MS = 60_000;
/** How much of a command's output is kept (the end of it). */
const KEEP = 6000;

function guiding() {
  try {
    return Date.now() - fs.statSync(FLAG).mtimeMs < FRESH_MS;
  } catch {
    return false;
  }
}

/**
 * The line Claude is writing: a soft yellow background over the whole line, a bar on its left edge, and a mark in the
 * scroll bar, so the eye finds it among Claude's other new lines. One line at a time.
 */
function makeMark() {
  return vscode.window.createTextEditorDecorationType({
    isWholeLine: true,
    backgroundColor: "rgba(255, 196, 0, 0.16)",
    borderColor: "rgba(255, 196, 0, 0.9)",
    borderStyle: "solid",
    borderWidth: "0 0 0 3px",
    overviewRulerColor: "rgba(255, 196, 0, 0.9)",
    overviewRulerLane: vscode.OverviewRulerLane.Full,
  });
}

/**
 * The words on that line that make it the part Gaide's card is about (`train_test_split`, `loss.backward`): a blue
 * box round them, the same blue as the card's edge, so the eye goes from the card to the words.
 */
function makeBox() {
  return vscode.window.createTextEditorDecorationType({
    border: "2px solid rgba(47, 111, 237, 0.95)",
    borderRadius: "4px",
    backgroundColor: "rgba(47, 111, 237, 0.14)",
  });
}

/**
 * Follow along: opens the file Gaide names (at its line) beside the terminal, with the keyboard left where it is,
 * puts the line in the middle of the screen and marks it. Only in the window whose folder has the file, and only
 * while Gaide guides. `now` and `isGuiding` are for tests.
 */
function follower(mark, o = {}, box = null) {
  let last = 0;
  // Claude Code usually runs in the bottom panel, which then covers most of the editor: the code Claude writes shows
  // in a thin strip. The first time this window follows, the panel goes to the right (David said yes, 2026-11-28), so
  // the code and Claude sit side by side. Once only: the learner can move it back.
  let roomMade = false;
  let marked = null;
  let timer = null;
  const unmark = () => {
    clearTimeout(timer);
    if (marked) {
      marked.setDecorations(mark, []);
      if (box) marked.setDecorations(box, []);
    }
    marked = null;
  };
  const open = async (req) => {
    const now = o.now ? o.now() : Date.now();
    if (!req || typeof req.path !== "string" || typeof req.at !== "number" || req.at <= last) return;
    last = req.at;
    if (now - req.at > FOLLOW_MS || !(o.isGuiding ?? guiding)()) return;
    const uri = vscode.Uri.file(req.path);
    if (!vscode.workspace.getWorkspaceFolder(uri) || !fs.existsSync(req.path)) return;
    // Already on screen: show it there. Otherwise beside the editor in front (or the first column if none).
    const shown = vscode.window.visibleTextEditors.find((e) => e.document.uri.fsPath === uri.fsPath);
    const line = Number.isInteger(req.line) && req.line > 0 ? req.line - 1 : null;
    const options = {
      viewColumn: shown?.viewColumn ?? (vscode.window.activeTextEditor ? vscode.ViewColumn.Beside : vscode.ViewColumn.One),
      preserveFocus: true,
      preview: true,
      ...(line !== null ? { selection: new vscode.Range(line, 0, line, 0) } : {}),
    };
    if (!roomMade) {
      roomMade = true;
      try {
        await vscode.commands.executeCommand("workbench.action.positionPanelRight");
      } catch {
        /* an editor without that command: the layout stays */
      }
    }
    try {
      // vscode.open picks the file's own editor (a notebook opens as a notebook).
      await vscode.commands.executeCommand("vscode.open", uri, options);
    } catch {
      return; /* the file can't be opened: nothing to show */
    }
    unmark();
    if (line === null) return;
    const editor = vscode.window.visibleTextEditors.find((e) => e.document.uri.fsPath === uri.fsPath);
    if (!editor || line >= editor.document.lineCount) return;
    const range = new vscode.Range(line, 0, line, 0);
    editor.setDecorations(mark, [range]);
    // The words, by column, only when they fit on the line as it is now (Claude may have changed it since).
    const w = req.words;
    const text = editor.document.lineAt(line).text;
    if (box && w && Number.isInteger(w.from) && Number.isInteger(w.to) && w.from >= 0 && w.to > w.from && w.to <= text.length)
      editor.setDecorations(box, [new vscode.Range(line, w.from, line, w.to)]);
    editor.revealRange(range, vscode.TextEditorRevealType.InCenter);
    marked = editor;
    timer = setTimeout(unmark, MARK_MS);
  };
  return { open, unmark };
}

function watchFollow(context) {
  const mark = makeMark();
  const box = makeBox();
  const f = follower(mark, {}, box);
  const read = () => {
    try {
      return JSON.parse(fs.readFileSync(FOLLOW, "utf8"));
    } catch {
      return null;
    }
  };
  fs.watchFile(FOLLOW, { interval: 500 }, () => void f.open(read()));
  context.subscriptions.push({ dispose: () => fs.unwatchFile(FOLLOW) }, { dispose: f.unmark }, mark, box);
}

function activate(context) {
  watchFollow(context);
  // The terminal's shell integration (VS Code 1.93 and later) says when a command starts and ends.
  if (!vscode.window.onDidStartTerminalShellExecution) return;
  const running = new Map();
  context.subscriptions.push(
    vscode.window.onDidStartTerminalShellExecution((e) => {
      if (!guiding()) return;
      const rec = { out: "", read: null };
      running.set(e.execution, rec);
      rec.read = (async () => {
        try {
          for await (const data of e.execution.read()) rec.out = (rec.out + data).slice(-KEEP);
        } catch {
          /* the terminal closed */
        }
      })();
    }),
    vscode.window.onDidEndTerminalShellExecution(async (e) => {
      const rec = running.get(e.execution);
      running.delete(e.execution);
      if (!rec || e.exitCode === undefined || !guiding()) return;
      // The last of the output can arrive just after the end is reported.
      await Promise.race([rec.read, new Promise((r) => setTimeout(r, 400))]);
      const line = {
        at: Date.now(),
        app: vscode.env.appName,
        command: String(e.execution.commandLine.value).slice(0, 500),
        exitCode: e.exitCode,
        output: e.exitCode === 0 ? "" : rec.out,
      };
      try {
        fs.appendFileSync(OUT, JSON.stringify(line) + "\n");
      } catch {
        /* Gaide's folder is gone: nothing to tell */
      }
    }),
  );
}

function deactivate() {}

module.exports = { activate, deactivate, follower, MARK_MS };
