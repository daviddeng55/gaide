import assert from "node:assert/strict";
import { test } from "node:test";
import { bubbleParts, commandToCopy, copyNote, markCode } from "./bubble.ts";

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

test("a terminal step's one command gets the Copy button; git commands in a row are joined", () => {
  const t = { name: "terminal.input" };
  const step = (instructions: string, bubble = "Run it here", title = "Start it", target: { name: string } | { app: string } = t) => ({ title, instructions, bubble, target });
  assert.equal(commandToCopy(step("In the terminal, run `npm run dev` and open `http://localhost:3000`.")), "npm run dev");
  assert.equal(commandToCopy(step("Run `cd {project}`.")), "cd {project}");
  assert.equal(commandToCopy(step("Run `python3 -m venv .venv`, then look in `.venv`.")), "python3 -m venv .venv");
  // The same command twice is still one.
  assert.equal(commandToCopy(step("Run `npm run dev`.", "Type `npm run dev` here")), "npm run dev");
  // git: in the order the instructions give, even when the bubble names the last one first.
  assert.equal(
    commandToCopy(step('Save a point: run `git add .` then `git commit -m "Add the card table"`.', 'Run `git commit -m "Add the card table"`')),
    'git add . && git commit -m "Add the card table"',
  );
});

test("no Copy button for a step that isn't in a terminal, asks Claude Code, names two different commands or has a part to fill in", () => {
  const step = (instructions: string, target: { name: string } | { app: string } | undefined = { name: "terminal.input" }, title = "Do it") => ({ title, instructions, bubble: "Do it", target });
  assert.equal(commandToCopy(step("Run `npm run dev`.", { name: "chrome.address" })), undefined);
  assert.equal(commandToCopy({ title: "Start it", instructions: "Run `npm run dev`.", bubble: "Run it" }), undefined); // no target
  assert.equal(commandToCopy(step("Ask Claude Code to fix what `npm run dev` prints.")), undefined);
  assert.equal(commandToCopy(step("Run `npm test`.", { name: "terminal.input" }, "Ask Claude to add tests")), undefined);
  assert.equal(commandToCopy(step("Run `npm run dev` or `npm start`.")), undefined);
  assert.equal(commandToCopy(step("Run `git remote add origin https://github.com/<you>/<repo>.git`.")), undefined);
  assert.equal(commandToCopy(step("Run `vercel env add YOUR_KEY`.")), undefined);
  assert.equal(commandToCopy(step("Open `app/page.tsx` and look at `README.md`.")), undefined); // file names aren't commands
  assert.equal(commandToCopy(step("Run `git add .`, `git commit -m \"a\"`, `git push` and `git status`.")), undefined); // more than 3
  // VS Code's terminal panel counts.
  assert.equal(commandToCopy(step("Run `npm install`.", { name: "vscode.panel.terminal" })), "npm install");
});

test("a step whose bubble asks Claude Code offers no command, even if its instructions name one", () => {
  const step = { title: "Create the app", instructions: "Run `npx create-next-app@latest x`.", bubble: "Ask Claude Code to create the app", target: { name: "terminal.input" } };
  assert.equal(commandToCopy(step), undefined);
});

test("bubbleParts with strong: the action words and the button they're done on are bold, nothing else", () => {
  const bold = (text: string) => bubbleParts(text, { strong: true }).filter((p) => p.kind === "strong").map((p) => p.text);
  assert.deepEqual(bold("Click here, paste this address and press Return. Then click the big blue Mac button on the page"), ["Click", "paste", "press", "click"]);
  assert.deepEqual(bold("Paste this here and press Return. A window opens: click Install, then Agree. It takes about 10 minutes"), ["Paste", "press", "click", "Install"]);
  assert.deepEqual(bold("Click Downloads. Double-click the VSCode zip if it's there, then drag Visual Studio Code onto Applications"), ["Click", "Downloads", "Double-click", "drag", "Visual Studio Code"]);
  assert.deepEqual(bold("In Docker Desktop: click Download & Install"), ["click", "Download & Install"]);
  assert.deepEqual(bold("Type `claude` and press Return"), ["Type", "press"]);
  // Not an action where it isn't the start of one: "the Terminal type", "a typed line".
  assert.deepEqual(bold("Pick the type of chart you want"), ["Pick"]);
  assert.deepEqual(bold("It opens the file"), []);
  // Without strong, nothing changes.
  assert.deepEqual(kinds("Click Install"), ["text:Click Install"]);
  // The words stay whole: joined, the parts give the text back.
  const t = "Click here, paste `git init` and press Return. Then click Yes";
  assert.equal(bubbleParts(t, { strong: true }).map((p) => (p.kind === "code" ? `\`${p.text}\`` : p.text)).join(""), t);
});
