import { test } from "node:test";
import assert from "node:assert/strict";
import { pickSpot } from "./lineSpot.ts";
import type { AxElement } from "../ax.ts";

const el = (role: string, label: string, frame: AxElement["frame"], field: "title" | "description" = "description"): AxElement => ({ ref: 0, window: 1, role, [field]: label, frame });

// Read from a real VS Code (2026-11-28): Claude's file in the second editor group, the panel on the right.
const groups = [
  el("AXGroup", "liveParts.ts", { x: 767, y: 73, w: 90, h: 24 }), // the tab
  el("AXGroup", "liveParts.ts — gaide", { x: 0, y: 33, w: 1470, h: 923 }, "title"), // the window
  el("AXGroup", "liveParts.ts, preview, Editor Group 2", { x: 761, y: 123, w: 408, h: 800 }),
];
const boxes = [
  el("AXTextArea", "The editor is not accessible at this time.", { x: 419, y: 239, w: 275, h: 18 }), // another editor
  el("AXTextArea", "The editor is not accessible at this time.", { x: 827, y: 523, w: 0, h: 18 }),
];

test("the line is the cursor box inside the file's editor, not the tab, the window or another editor", () => {
  assert.deepEqual(pickSpot("liveParts.ts", groups, boxes), { x: 827, y: 523, w: 0, h: 18 });
});

test("no line when the editor is a thin strip (the panel covers it) or the file isn't open", () => {
  const strip = [el("AXGroup", "liveParts.ts, preview, Editor Group 2", { x: 909, y: 123, w: 556, h: 14 })];
  assert.equal(pickSpot("liveParts.ts", strip, [el("AXTextArea", "x", { x: 975, y: 130, w: 0, h: 18 })]), null);
  assert.equal(pickSpot("train.py", groups, boxes), null);
});

test("a file name that only starts the same is another file", () => {
  assert.equal(pickSpot("live", groups, boxes), null);
});
