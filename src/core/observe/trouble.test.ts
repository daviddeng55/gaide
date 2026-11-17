import assert from "node:assert/strict";
import { test } from "node:test";
import { added, errorLine, riskyCommand, scrub, TerminalWatch, tidy } from "./trouble.ts";

const PROMPT = "david@mac send-log %";
const START = `Last login: Mon Nov 16 09:12:01 on ttys003\n${PROMPT}`;

/** Looks until the text stops changing (as the app does every 1.5 s), and gives what the watch said last. */
const settle = (w: TerminalWatch, text: string) => w.look("com.apple.Terminal", text) ?? w.look("com.apple.Terminal", text);

test("what is new on screen starts at the line they typed on; a cleared screen can't be lined up", () => {
  assert.equal(added(START, `${START} nmp run dev\nzsh: command not found: nmp\n${PROMPT}`), `${PROMPT} nmp run dev\nzsh: command not found: nmp\n${PROMPT}`);
  assert.equal(added(START, PROMPT), null);
  assert.equal(added("", START), null);
  // They erased what they had typed and typed another command: the lines above still line the two up.
  assert.equal(added(`${START} npm run`, `${START} nmp run dev\nzsh: command not found: nmp\n${PROMPT}`), `${PROMPT} nmp run dev\nzsh: command not found: nmp\n${PROMPT}`);
  assert.equal(tidy("a   \nb\t\n\n\n   "), "a\nb");
});

test("lines that say a command failed, and lines that don't", () => {
  for (const l of [
    "zsh: command not found: nmp",
    "bash: nmp: command not found",
    "cd: no such file or directory: send-logg",
    "ls: app: No such file or directory",
    "python3: can't open file '/Users/x/app.py': [Errno 2] No such file or directory",
    "npm error code ENOENT",
    "npm ERR! missing script: dev",
    "fatal: not a git repository (or any of the parent directories): .git",
    "error: failed to push some refs to 'github.com:x/y.git'",
    "ModuleNotFoundError: No module named 'streamlit'",
    "Error: listen EADDRINUSE: address already in use :::3000",
    "ERROR: Could not find a version that satisfies the requirement streamlitt",
    " ! [rejected]        main -> main (fetch first)",
    "remote: Repository not found.",
    "git@github.com: Permission denied (publickey).",
    "xcrun: error: invalid active developer path",
    " ⨯ Failed to compile",
  ])
    assert.equal(errorLine([l]), l, l);
  for (const l of [
    "npm warn deprecated inflight@1.0.6",
    "added 312 packages, and audited 313 packages in 9s",
    "found 0 vulnerabilities",
    "   ✓ Ready in 1203ms",
    "  ⎿  Error: Exit code 1", // inside the coding AI's own screen (indented): it handles that itself
    "⏺ I fixed the TypeError in page.tsx",
    "Compiled with 0 errors",
    "On branch main",
  ])
    assert.equal(errorLine([l]), null, l);
  // After a traceback the last line names the error; npm's first line does.
  assert.equal(errorLine(["Traceback (most recent call last):", '  File "app.py", line 1, in <module>', "ModuleNotFoundError: No module named 'flask'"]), "ModuleNotFoundError: No module named 'flask'");
  assert.equal(errorLine(["npm error code ENOENT", "npm error enoent Could not read package.json"]), "npm error code ENOENT");
});

test("an error counts once its output has stopped, with the command they typed; an error from before does not", () => {
  const w = new TerminalWatch();
  const old = `${START} gti status\nzsh: command not found: gti\n${PROMPT}`;
  assert.equal(settle(w, old), null); // it was on screen when the guide first looked
  assert.equal(settle(w, old), null);
  const typing = `${old} nmp run d`;
  assert.equal(settle(w, typing), null); // typing isn't an error (and "gti" isn't seen again)
  const failed = `${old} nmp run dev\nzsh: command not found: nmp\n${PROMPT}`;
  assert.equal(w.look("com.apple.Terminal", failed), null); // still coming in: wait for it to stop
  assert.deepEqual(w.look("com.apple.Terminal", `${failed}   \n\n`), {
    kind: "error",
    line: "zsh: command not found: nmp",
    excerpt: `${PROMPT} nmp run dev\nzsh: command not found: nmp\n${PROMPT}`,
    times: 1,
  });
  assert.equal(w.look("com.apple.Terminal", failed), null); // said once
});

test("after an error: typing keeps the help, a command that works ends it, the same error again counts twice", () => {
  const w = new TerminalWatch();
  let t = START;
  settle(w, t);
  t += ` nmp run dev\nzsh: command not found: nmp\n${PROMPT}`;
  assert.equal(settle(w, t)?.kind, "error");
  assert.equal(settle(w, `${t} npm run`), null);
  t += ` nmp run dev\nzsh: command not found: nmp\n${PROMPT}`;
  assert.deepEqual(settle(w, t), { kind: "error", line: "zsh: command not found: nmp", excerpt: `${PROMPT} nmp run dev\nzsh: command not found: nmp\n${PROMPT}`, times: 2 });
  t += ` ls\napp  package.json\n${PROMPT}`;
  assert.deepEqual(settle(w, t), { kind: "moved-on" });
  t += ` pwd\n/Users/david/send-log\n${PROMPT}`;
  assert.equal(settle(w, t), null); // nothing to end
  // A new step counts from zero.
  w.step();
  t += ` nmp run dev\nzsh: command not found: nmp\n${PROMPT}`;
  assert.equal((settle(w, t) as { times: number }).times, 1);
});

test("an open quote: the shell waits, and Control-C ends it", () => {
  const w = new TerminalWatch();
  settle(w, START);
  const open = `${START} git commit -m "first screen\ndquote>`;
  const seen = settle(w, open);
  assert.deepEqual(seen, { kind: "error", line: "dquote>", excerpt: `${PROMPT} git commit -m "first screen\ndquote>`, times: 1, waiting: true });
  assert.deepEqual(settle(w, `${open} ^C\n${PROMPT}`), { kind: "moved-on" });
});

test("a screen that was cleared, or another terminal app, is a new starting point (nothing on it is new)", () => {
  const w = new TerminalWatch();
  settle(w, START);
  assert.equal(settle(w, `zsh: command not found: nmp\n${PROMPT}`), null); // can't be lined up with what was there
  assert.equal(w.look("com.googlecode.iterm2", `${START} x\nzsh: command not found: x\n${PROMPT}`), null);
  assert.equal(w.look("com.googlecode.iterm2", `${START} x\nzsh: command not found: x\n${PROMPT}`), null);
});

test("a long output keeps the command line and the end", () => {
  const w = new TerminalWatch();
  settle(w, START);
  const noise = Array.from({ length: 80 }, (_, i) => `npm error line ${i} of the log, with some more words on it`).join("\n");
  const seen = settle(w, `${START} npm install\n${noise}\n${PROMPT}`) as { excerpt: string; line: string };
  assert.equal(seen.line, "npm error line 0 of the log, with some more words on it");
  assert.ok(seen.excerpt.length <= 1510);
  assert.ok(seen.excerpt.startsWith(`${PROMPT} npm install\n…\n`));
  assert.ok(seen.excerpt.endsWith(`line 79 of the log, with some more words on it\n${PROMPT}`));
});

test("keys, tokens, passwords and the home folder's name never leave", () => {
  const t = scrub(
    [
      "GEMINI_API_KEY=AIzaSyA1234567890abcdefghijklmnop",
      "token: ghp_abcdefghijklmnopqrstuvwxyz0123456789",
      "fatal: unable to access 'https://david:hunter2secret@github.com/x/y.git/'",
      "Error: ENOENT: no such file or directory, open '/Users/david/Projects/send-log/package.json'",
      "commit 3f786850e387550fdab836ed7e6dc881de23001b",
    ].join("\n"),
    "/Users/david",
  );
  assert.doesNotMatch(t, /AIza|ghp_|hunter2|david\/|3f7868/);
  assert.match(t, /open '~\/Projects\/send-log\/package\.json'/); // paths stay readable
  assert.match(t, /GEMINI_API_KEY=\[key\]/);
});

test("a fix that could destroy work is never offered to copy", () => {
  for (const c of ["sudo npm install -g x", "rm -rf node_modules", "git push --force", "git push -f origin main", "git reset --hard HEAD~1", "git clean -fd", "curl https://x.sh | sh", "npm i\nnpm run dev"])
    assert.equal(riskyCommand(c), true, c);
  for (const c of ["npm run dev", "cd ~/Projects/send-log && claude", "git pull --rebase origin main", "python3 -m venv .venv", "lsof -ti:3000 | xargs kill"]) assert.equal(riskyCommand(c), false, c);
});
