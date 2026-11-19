import assert from "node:assert/strict";
import { test } from "node:test";
import { actionStrip, appOfTarget, spotsIn, type StripBlock } from "./strip.ts";

/** A short form of the blocks: chips joined by >, words in quotes. */
const show = (blocks: StripBlock[]) =>
  blocks
    .map((b) =>
      b.kind === "text"
        ? `"${b.text}"`
        : b.chips
            .map((c) => {
              if (c.kind === "app") return `app:${c.app}`;
              if (c.kind === "key") return `key:${c.key}`;
              if (c.kind === "click") return `click${c.label ? `:${c.label}` : ""}${c.when ? `(${c.when})` : ""}`;
              if (c.kind === "type") return `type:${c.text}`;
              if (c.kind === "drag") return `drag:${c.from}>${c.to}`;
              if (c.kind === "paste") return `paste${c.code ? `:${c.code}` : ""}`;
              return `${c.kind}:${"text" in c ? c.text : c.label}`;
            })
            .join(" > "),
    )
    .join(" | ");

test("actionStrip: a simple step is all pictures, and the app says where 'here' is", () => {
  assert.equal(show(actionStrip("Paste this here and press Return", { app: "Terminal" })), "app:Terminal > paste > key:Return");
  assert.equal(
    show(actionStrip("Paste this here and press Return. A window opens: click Install, then Agree. It takes about 10 minutes", { app: "Terminal" })),
    `app:Terminal > paste > key:Return | "A window opens." | click:Install > click:Agree > wait:10 minutes`,
  );
  assert.equal(
    show(actionStrip("Click Downloads. Double-click the VSCode zip if it's there, then drag Visual Studio Code onto Applications", { app: "Finder" })),
    "app:Finder > click:Downloads > click:VSCode zip(if it's there) > drag:Visual Studio Code>Applications",
  );
  assert.equal(show(actionStrip("Paste this here and press Return: VS Code opens with your project. Click Yes if it asks about trust", { app: "Terminal" })), `app:Terminal > paste > key:Return | "VS Code opens with your project." | click:Yes(if asked)`);
});

test("actionStrip: a place in the words stands for the app; a sentence it can't fully read stays as words", () => {
  assert.equal(show(actionStrip("In VS Code's terminal (the bottom panel): click its empty line, type this and press Return", { app: "VS Code" })), "place:VS Code's terminal > click:empty line > type: > key:Return");
  // "make a free account" isn't a picture: the whole sentence stays, so nothing is lost.
  assert.equal(show(actionStrip("Paste this address here, press Return and make a free account", { app: "Chrome" })), `"Paste this address here, press Return and make a free account."`);
  assert.equal(show(actionStrip("Tell Git who you are: paste this here and press Return", { app: "Terminal" })), `"Tell Git who you are." | app:Terminal > paste > key:Return`);
  // A command named in the words goes in the paste picture.
  assert.equal(show(actionStrip("Paste `git init` here and press Return")), "paste:git init > key:Return");
  assert.deepEqual(actionStrip(""), []);
});

test("actionStrip: fewer words: the title isn't said again, and words that follow each other are one paragraph", () => {
  const title = "Install Python and the ML tools";
  assert.equal(show(actionStrip("Install Python and the ML tools. This is one-time setup. Gaide can do it for you.", { title })), `"This is one-time setup. Gaide can do it for you."`);
  // "Title: …" at the start: the rest only.
  assert.equal(show(actionStrip("Look at the data: type `.venv/bin/python look.py` yourself, then press Return", { title: "Look at the data", app: "VS Code" })), "app:VS Code > type:.venv/bin/python look.py > key:Return");
  // Words split off at a colon start with a capital letter.
  assert.equal(show(actionStrip("Paste this here and press Return: the window shows your project", { app: "Terminal" })), `app:Terminal > paste > key:Return | "The window shows your project."`);
  // A sentence it can't read stays whole, colon and all.
  assert.equal(show(actionStrip("Make look.py: hover your folder's name here, then make a new file")), `"Make look.py: hover your folder's name here, then make a new file."`);
});

test("appOfTarget: the app from a target's name, or its own app name", () => {
  assert.equal(appOfTarget({ name: "terminal.input" }), "Terminal");
  assert.equal(appOfTarget({ name: "vscode.panel.terminal" }), "VS Code");
  assert.equal(appOfTarget({ app: "Godot" }), "Godot");
  assert.equal(appOfTarget({ name: "unknown.thing" }), undefined);
  assert.equal(appOfTarget(undefined), undefined);
});

test("spotsIn: the named buttons to point at one by one, and whether the step starts with one", () => {
  assert.deepEqual(spotsIn("Click Downloads. Double-click the VSCode zip if it's there, then drag Visual Studio Code onto Applications"), {
    labels: ["Downloads", "Visual Studio Code"],
    first: true,
  });
  assert.deepEqual(spotsIn("Paste this here and press Return. A window opens: click Install, then Agree. It takes about 10 minutes"), { labels: ["Install", "Agree"], first: false });
  assert.deepEqual(spotsIn("Paste this here and press Return: VS Code opens with your project. Click Yes if it asks about trust"), { labels: ["Yes"], first: false });
  // One of several Install buttons: no spot (the arrow would guess).
  assert.deepEqual(spotsIn("Click Extensions here, type Python in the search box, then click Install on Python by Microsoft"), { labels: ["Extensions"], first: true });
  // Things named in small words aren't names on screen.
  assert.deepEqual(spotsIn("Click here, paste this address and press Return. Then click the big blue Mac button on the page"), { labels: [], first: false });
  assert.deepEqual(spotsIn(""), { labels: [], first: false });
});
