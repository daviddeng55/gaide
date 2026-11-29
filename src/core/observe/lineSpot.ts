// Where the line Claude is writing is on screen, so the card can stand beside it.
// Gaide's helper in VS Code opens the file and puts the text cursor on Claude's line (Follow Along). VS Code keeps a
// hidden text box at the text cursor (for typing and screen readers), one line tall. Through Accessibility, Gaide
// reads that box's frame inside the editor that shows the file: that is the line. Plain code, no guessing from pixels.
import type { AxElement, AppRef, FindResult, AxQuery, Rect } from "../ax.ts";

export const VSCODE: AppRef = { bundleId: "com.microsoft.VSCode" };

/** VS Code's hidden text box says this (it is the same in every editor, the chat box too). */
const CURSOR_BOX = "The editor is not accessible";

type Finder = { find(app: AppRef, query: AxQuery, opts?: { limit?: number; maxNodes?: number; maxDepth?: number }): Promise<FindResult> };

const inside = (p: { x: number; y: number }, r: Rect) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;

/**
 * From what Accessibility found: the editor for `name` (its group is named "liveParts.ts" or "liveParts.ts, preview,
 * Editor Group 2"; the tab of the same name is small) and the cursor box inside it. Null when the line isn't on screen:
 * the editor is hidden, or too short to show the line.
 */
export function pickSpot(name: string, groups: AxElement[], boxes: AxElement[]): Rect | null {
  const lower = name.toLowerCase();
  const editors = groups
    .filter((g) => g.frame && g.frame.h >= 60 && [g.title, g.description].some((t) => t && (t.toLowerCase() === lower || t.toLowerCase().startsWith(`${lower},`))))
    .sort((a, b) => b.frame!.w * b.frame!.h - a.frame!.w * a.frame!.h);
  for (const e of editors) {
    const box = boxes.find((b) => b.frame && b.frame.h > 0 && inside({ x: b.frame.x, y: b.frame.y + b.frame.h / 2 }, e.frame!));
    if (box) return box.frame!;
  }
  return null;
}

/** The line's frame on screen (its left edge where the text starts, one line tall), or null. */
export async function lineSpot(ax: Finder, file: string): Promise<Rect | null> {
  const name = file.split("/").pop() ?? file;
  const [groups, boxes] = await Promise.all([
    ax.find(VSCODE, { role: "AXGroup", text: name, match: "prefix" }, { limit: 8 }).catch(() => null),
    ax.find(VSCODE, { role: "AXTextArea", text: CURSOR_BOX, match: "prefix", thin: true }, { limit: 8 }).catch(() => null),
  ]);
  if (!groups || !boxes) return null;
  return pickSpot(name, groups.elements, boxes.elements);
}
