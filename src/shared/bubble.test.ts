import assert from "node:assert/strict";
import { test } from "node:test";
import { bubbleParts, copyNote, markCode } from "./bubble.ts";

const kinds = (text: string) => bubbleParts(text).map((p) => `${p.kind}:${p.text}`);

test("plain words stay one part", () => {
  assert.deepEqual(kinds("Click the Terminal tab"), ["text:Click the Terminal tab"]);
  assert.deepEqual(kinds(""), []);
});

test("a command between backticks is set apart", () => {
  assert.deepEqual(kinds("Type `git init` here"), ["text:Type ", "code:git init", "text: here"]);
  assert.deepEqual(kinds("`npm run dev`"), ["code:npm run dev"]);
  assert.deepEqual(kinds("One ` alone stays"), ["text:One ` alone stays"]);
});

test("keys: the Mac's signs, named combinations, and a named key after press or hit", () => {
  assert.deepEqual(kinds("Press ⌘S to save"), ["text:Press ", "key:⌘S", "text: to save"]);
  assert.deepEqual(kinds("⌃⇧G opens it"), ["key:⌃⇧G", "text: opens it"]);
  assert.deepEqual(kinds("Stop it with Ctrl+C."), ["text:Stop it with ", "key:Ctrl+C", "text:."]);
  assert.deepEqual(kinds("Type `claude` and press Return"), ["text:Type ", "code:claude", "text: and press ", "key:Return"]);
  assert.deepEqual(kinds("Hit Esc"), ["text:Hit ", "key:Esc"]);
});

test("ordinary words that look like keys stay words", () => {
  assert.deepEqual(kinds("Leave a space, then open the Shift menu"), ["text:Leave a space, then open the Shift menu"]);
  assert.deepEqual(kinds("Return to VS Code"), ["text:Return to VS Code"]);
  assert.deepEqual(kinds("Nothing in `press Return` is a key"), ["text:Nothing in ", "code:press Return", "text: is a key"]);
});

test("the step's command is marked where the text quotes it", () => {
  assert.equal(markCode("Type git init and press Return", "git init"), "Type `git init` and press Return");
  assert.equal(markCode("Type mkdir -p /Users/a/Projects/x and press Return", "mkdir -p /Users/a/Projects/x"), "Type `mkdir -p /Users/a/Projects/x` and press Return");
  assert.equal(markCode("Run npm test.", "npm test"), "Run `npm test`.");
});

test("no mark when the command isn't quoted as a whole phrase", () => {
  assert.equal(markCode("Go to claude.ai and sign in", "claude"), "Go to claude.ai and sign in");
  assert.equal(markCode("Open preclaude now", "claude"), "Open preclaude now");
  assert.equal(markCode("Paste the install command here", "curl -fsSL https://x | bash"), "Paste the install command here");
  assert.equal(markCode("Copy the commands", "a\nb"), "Copy the commands");
  assert.equal(markCode("Type `ls` then ls", "ls"), "Type `ls` then ls");
  assert.equal(markCode("Type ls", undefined), "Type ls");
});

test("the Copy button shows what it copies, unless the words already show it", () => {
  assert.equal(copyNote("Type `xcode-select --install` here and press Return", "xcode-select --install"), null);
  assert.equal(copyNote("Paste the install command here", "curl -fsSL https://claude.ai/install.sh | bash"), "curl -fsSL https://claude.ai/install.sh | bash");
  // Links: without https:// and www.; a bare domain without its last slash.
  assert.equal(copyNote("Go to nodejs.org", "https://nodejs.org/en/download"), "nodejs.org/en/download");
  assert.equal(copyNote("Go to python.org", "https://www.python.org/downloads/macos/"), "python.org/downloads/macos");
  assert.equal(copyNote("Go to chrome", "https://www.google.com/chrome/"), "google.com/chrome");
  // More than one line: the first, and "…". A command ending in "/" is left as it is.
  assert.equal(copyNote("Tell Git your name", 'git config --global user.name "Ada"\ngit config --global user.email "a@b.c"'), 'git config --global user.name "Ada" …');
  assert.equal(copyNote("Go there", "cd ~/"), "cd ~/");
  // A command quoted only in part is still shown.
  assert.equal(copyNote("Type `git` and then the rest", "git init"), "git init");
});
