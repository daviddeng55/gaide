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

function activate(context) {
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
