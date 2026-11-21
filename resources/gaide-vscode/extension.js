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
 * Follow along: opens the file Gaide names (at its line) beside the terminal, with the keyboard left where it is. Only
 * in the window whose folder has the file, and only while Gaide guides.
 */
function watchFollow(context) {
  let last = 0;
  const open = async () => {
    let req;
    try {
      req = JSON.parse(fs.readFileSync(FOLLOW, "utf8"));
    } catch {
      return;
    }
    if (!req || typeof req.path !== "string" || typeof req.at !== "number" || req.at <= last) return;
    last = req.at;
    if (Date.now() - req.at > FOLLOW_MS || !guiding()) return;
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
    try {
      // vscode.open picks the file's own editor (a notebook opens as a notebook).
      await vscode.commands.executeCommand("vscode.open", uri, options);
    } catch {
      /* the file can't be opened: nothing to show */
    }
  };
  fs.watchFile(FOLLOW, { interval: 500 }, () => void open());
  context.subscriptions.push({ dispose: () => fs.unwatchFile(FOLLOW) });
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

module.exports = { activate, deactivate };
