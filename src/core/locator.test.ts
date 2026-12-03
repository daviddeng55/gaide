import assert from "node:assert/strict";
import { test } from "node:test";
import type { AppRef, AxElement, AxQuery, FindResult, HitResult } from "./ax.ts";
import { AxLocator, type Ax } from "./locator.ts";
import { APPS } from "./targets.ts";
import type { Rect } from "../shared/pointing.ts";

const display = { x: 0, y: 0, w: 1440, h: 900 };

/** What the stand-in helper answers for each app (by bundle id or name): an element, nothing, or an error. */
type World = {
  front?: string;
  found?: Record<string, Rect | null | Error | ((q: AxQuery) => Partial<AxElement> | null)>;
  /** Who owns the screen at a point (default: the element asked about). */
  at?: (x: number, y: number) => Partial<HitResult>;
  now?: Record<number, Rect | null>;
};

function helper(w: World) {
  const asked: string[] = [];
  const hits: { x: number; y: number }[] = [];
  let ref = 0;
  const ax: Ax = {
    frontmost: async () => ({ name: "", bundleId: w.front ?? "", pid: 1 }),
    find: async (app: AppRef, q: AxQuery): Promise<FindResult> => {
      const key = app.bundleId ?? app.app ?? "";
      asked.push(key);
      if (!w.found || !(key in w.found)) throw new Error("app not running");
      const v = w.found[key];
      if (v instanceof Error) throw v;
      const el = typeof v === "function" ? v(q) : v ? { frame: v } : null;
      const elements = el ? [{ ref: ++ref, window: 0, role: q.role ?? "AXButton", frame: null, ...el } as AxElement] : [];
      return { elements, visited: 1, truncated: false, ms: 1 };
    },
    elementAt: async (x: number, y: number): Promise<HitResult> => {
      hits.push({ x, y });
      return { hit: { role: "AXGroup", frame: null }, app: "", pid: 2, same: true, ...(w.at?.(x, y) ?? {}) };
    },
    frameOf: async (r: number) => {
      const f = w.now?.[r];
      if (!f) throw new Error("element gone");
      return f;
    },
  };
  return { ax, asked, hits };
}

const locator = (w: World, displays: Rect[] = [display]) => {
  const h = helper(w);
  return { ...h, loc: new AxLocator(() => h.ax, { displays: () => displays, ownPid: 999 }) };
};

const other = { same: false, inside: false, bundleId: "com.apple.Notes", app: "Notes" };

test("a button is pointed at in its middle, with the element to follow", async () => {
  const { loc } = locator({ found: { [APPS.vscode.bundleId]: { x: 8, y: 72, w: 36, h: 36 } } });
  const r = await loc.locate({ name: "vscode.explorer" });
  assert.deepEqual(r, { tip: { x: 26, y: 90 }, area: { x: 8, y: 72, w: 36, h: 36 }, watch: { ref: 1, frame: { x: 8, y: 72, w: 36, h: 36 } } });
});

test("a button under another app's window is covered", async () => {
  const { loc, hits } = locator({ found: { [APPS.vscode.bundleId]: { x: 8, y: 72, w: 36, h: 36 } }, at: () => other });
  assert.deepEqual(await loc.locate({ name: "vscode.explorer" }), { missing: "covered", appName: "VS Code" });
  assert.equal(hits.length, 1); // a button has one place to point at
});

test("a window that is partly covered is pointed at where it shows", async () => {
  // Another app's window lies over the middle of the Python window; its corners show.
  const frame = { x: 100, y: 100, w: 800, h: 600 };
  const { loc } = locator({
    found: { [APPS.python.bundleId]: frame },
    at: (x, y) => (x > 300 && x < 700 && y > 200 && y < 600 ? other : {}),
  });
  const r = await loc.locate({ name: "python.window" });
  assert.ok("tip" in r);
  assert.deepEqual(r.tip, { x: 164, y: 156 }); // well inside the top-left corner, clear of the window's buttons
  assert.deepEqual(r.area, frame);
});

test("a window that is covered everywhere is covered", async () => {
  const { loc, hits } = locator({ found: { [APPS.python.bundleId]: { x: 100, y: 100, w: 800, h: 600 } }, at: () => other });
  assert.deepEqual(await loc.locate({ name: "python.window" }), { missing: "covered", appName: "Python" });
  assert.equal(hits.length, 5); // the middle and the four corners
});

test("an app known by its name only: another app's window on top counts as covered too", async () => {
  const frame = { x: 100, y: 100, w: 800, h: 600 };
  const covered = locator({ found: { Godot: frame }, at: () => ({ same: false, inside: false, bundleId: "com.apple.Notes", app: "Notes" }) });
  assert.deepEqual(await covered.loc.locate({ app: "Godot" }), { missing: "covered", appName: "Godot" });
  // Something else of Godot's own at that place (a dialog): still Godot, so the arrow goes there.
  const own = locator({ found: { Godot: frame }, at: () => ({ same: false, inside: false, bundleId: "org.godotengine.godot", app: "godot" }) });
  assert.ok("tip" in (await own.loc.locate({ app: "Godot" })));
});

test("Gaide's own window over the target does not count as covered", async () => {
  const { loc } = locator({ found: { [APPS.vscode.bundleId]: { x: 8, y: 72, w: 36, h: 36 } }, at: () => ({ ...other, pid: 999 }) });
  assert.ok("tip" in (await loc.locate({ name: "vscode.explorer" })));
});

test("a window that hangs off the screen is pointed at in the part that shows", async () => {
  // Three quarters of the window are past the right edge: its middle is off screen.
  const { loc } = locator({ found: { [APPS.python.bundleId]: { x: 1240, y: 200, w: 800, h: 400 } } });
  const r = await loc.locate({ name: "python.window" });
  assert.ok("tip" in r);
  assert.deepEqual(r.tip, { x: 1340, y: 400 }); // the middle of the 200 px that show
  // No displays known: the frame is used as it is.
  const blind = locator({ found: { [APPS.python.bundleId]: { x: 1240, y: 200, w: 800, h: 400 } } }, []);
  const b = await blind.loc.locate({ name: "python.window" });
  assert.ok("tip" in b && b.tip.x === 1640);
});

test("a running app with no window is treated like an app that isn't open", async () => {
  // Finder always runs; with no window open, only its desktop is in the tree.
  const { loc } = locator({ found: { [APPS.finder.bundleId]: null } });
  assert.deepEqual(await loc.locate({ name: "finder.window" }), { missing: "app", appName: "Finder" });
  // A button that isn't showing in an open app is something else: the app is there.
  const open = locator({ found: { [APPS.vscode.bundleId]: null, [APPS.cursor.bundleId]: new Error("app not running") } });
  assert.deepEqual(await open.loc.locate({ name: "vscode.explorer" }), { missing: "element", appName: "VS Code" });
});

test("the app in front is asked first; an app that isn't running is passed over", async () => {
  const { loc, asked } = locator({ front: APPS.iterm.bundleId, found: { [APPS.iterm.bundleId]: { x: 300, y: 400, w: 2, h: 16 } } });
  const r = await loc.locate({ name: "terminal.input" });
  assert.ok("tip" in r && r.typing);
  assert.equal(asked[0], APPS.iterm.bundleId);
});

test("where you type: the arrow is at the text cursor, and the whole text area is followed", async () => {
  const box = { x: 0, y: 30, w: 700, h: 500 };
  const { loc } = locator({ found: { [APPS.terminal.bundleId]: () => ({ frame: { x: 120, y: 480, w: 2, h: 16 }, caret: true, box }) } });
  const r = await loc.locate({ name: "terminal.input" });
  assert.ok("tip" in r);
  assert.deepEqual(r.tip, { x: 121, y: 488 });
  assert.deepEqual(r.watch, { ref: 1, frame: box });
});

test("a closed panel: the button that opens it, said in the panel's words", async () => {
  const { loc } = locator({
    found: { [APPS.vscode.bundleId]: (q) => (q.text === "Toggle Panel" ? { frame: { x: 1410, y: 41, w: 22, h: 22 } } : null), [APPS.cursor.bundleId]: new Error("app not running") },
  });
  const r = await loc.locate({ name: "vscode.newTerminal" });
  assert.ok("tip" in r);
  assert.deepEqual(r.tip, { x: 1421, y: 52 });
  assert.match(r.say ?? "", /open VS Code's panel/);
  assert.ok(r.watch);
});

test("frameOf: where the element is now, or null when it's gone", async () => {
  const { loc } = locator({ now: { 1: { x: 1, y: 2, w: 3, h: 4 } } });
  assert.deepEqual(await loc.frameOf({ ref: 1, frame: { x: 0, y: 0, w: 3, h: 4 } }), { x: 1, y: 2, w: 3, h: 4 });
  assert.equal(await loc.frameOf({ ref: 2, frame: { x: 0, y: 0, w: 3, h: 4 } }), null);
});

test("a spot by its name: in the app in front first (a window the step opened), then in the step's own app, never in Gaide", async () => {
  const installer = "com.apple.dt.CommandLineTools.installondemand";
  const button = (q: AxQuery) => (q.text === "Install" && q.match === "prefix" ? { frame: { x: 600, y: 400, w: 80, h: 24 } } : null);
  const a = locator({ front: installer, found: { [installer]: button } });
  const r = await a.loc.locateLabel("Install", { name: "terminal.input" });
  assert.deepEqual("tip" in r && r.tip, { x: 640, y: 412 });
  assert.equal(a.asked[0], installer, "the installer's window is in front");
  // Not in the app in front: Finder's sidebar, the step's own app.
  const b = locator({ front: "com.apple.Safari", found: { "com.apple.Safari": null, [APPS.finder.bundleId]: { x: 10, y: 100, w: 90, h: 20 } } });
  assert.ok("tip" in (await b.loc.locateLabel("Downloads", { name: "finder.window" })));
  assert.deepEqual(b.asked, ["com.apple.Safari", APPS.finder.bundleId]);
  // Gaide in front: its own windows don't count.
  const c = helper({ front: APPS.finder.bundleId, found: { [APPS.finder.bundleId]: null } });
  const own = new AxLocator(() => c.ax, { displays: () => [display], ownPid: 1 });
  assert.deepEqual(await own.locateLabel("Downloads", { name: "finder.window" }), { missing: "element", appName: "Finder" });
  assert.deepEqual(c.asked, [APPS.finder.bundleId], "asked the step's app only");
});

test("a hidden app (⌘H) or one with every window minimized counts as covered: the guide asks to switch to it", async () => {
  for (const msg of ["app is hidden", "all windows minimized"]) {
    const { loc } = locator({ found: { [APPS.vscode.bundleId]: new Error(msg) } });
    assert.deepEqual(await loc.locate({ name: "vscode.explorer" }), { missing: "covered", appName: "VS Code" }, msg);
  }
});

test("another window of the same app on top of the target counts as covered; the same window doesn't", async () => {
  const frame = { x: 8, y: 72, w: 36, h: 36 };
  const vscode = { same: false, inside: false, bundleId: APPS.vscode.bundleId, app: "Code" };
  const on = locator({ found: { [APPS.vscode.bundleId]: frame }, at: () => ({ ...vscode, sameWindow: false }) });
  assert.deepEqual(await on.loc.locate({ name: "vscode.explorer" }), { missing: "covered", appName: "VS Code" });
  const same = locator({ found: { [APPS.vscode.bundleId]: frame }, at: () => ({ ...vscode, sameWindow: true }) });
  assert.ok("tip" in (await same.loc.locate({ name: "vscode.explorer" })));
});

test("a part of a web page: found in the browser in front; not on the page yet, the address bar, to open it (never the window)", async () => {
  const search = { x: 400, y: 128, w: 240, h: 26 };
  const bar = { x: 160, y: 50, w: 900, h: 30 };
  const page = (on: boolean) => (q: AxQuery) => (q.text === "Search datasets" ? (on ? { frame: search } : null) : q.text === "Address and search bar" ? { frame: bar } : { frame: { x: 0, y: 0, w: 1440, h: 900 } });
  const web = { web: { text: "Search datasets", match: "contains" as const } };
  // On the page: the search box itself.
  const on = await locator({ front: APPS.chrome.bundleId, found: { [APPS.chrome.bundleId]: page(true) } }).loc.locate(web);
  assert.ok("tip" in on && !on.say);
  assert.deepEqual(on.area, search);
  // Still on another site: the address bar, with words that say to open the page first.
  const off = await locator({ front: APPS.chrome.bundleId, found: { [APPS.chrome.bundleId]: page(false) } }).loc.locate(web);
  assert.ok("tip" in off);
  assert.deepEqual(off.area, bar);
  assert.match(off.say ?? "", /^First open the page/);
  // In Safari: its own address bar, not the middle of its window.
  const safariBar = { x: 300, y: 40, w: 700, h: 28 };
  const safari = (q: AxQuery) => (q.text === "WEB_BROWSER_ADDRESS_AND_SEARCH_FIELD" ? { frame: safariBar } : q.role === "AXWindow" ? { frame: { x: 0, y: 0, w: 1440, h: 900 } } : null);
  const s = await locator({ front: APPS.safari.bundleId, found: { [APPS.safari.bundleId]: safari } }).loc.locate(web);
  assert.ok("tip" in s);
  assert.deepEqual(s.area, safariBar);
});
