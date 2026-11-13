// The overlay: a see-through, always-on-top, click-through window over one display. It draws only the arrow,
// the guide character and its speech bubble (src/renderer/src/Overlay.tsx). It never takes focus and never receives clicks.
import { BrowserWindow, screen } from "electron";
import type { OverlayEvent } from "../shared/ipc.ts";
import type { Point, Rect } from "../shared/pointing.ts";

/** How long a cheer plays when nothing comes next (matches CHEER_MS in Overlay.tsx). */
const CHEER_MS = 1400;

type Loader = (win: BrowserWindow, route: string) => void;

export class Overlay {
  private win: BrowserWindow | null = null;
  private display: Rect | null = null;
  private ready: Promise<void> = Promise.resolve();
  private visible = false;
  private readonly preload: string;
  private readonly load: Loader;

  constructor(preload: string, load: Loader) {
    this.preload = preload;
    this.load = load;
  }

  /** Made ahead of time (hidden), so the first arrow appears instantly. */
  create(display = screen.getPrimaryDisplay().bounds) {
    if (this.win && !this.win.isDestroyed()) return;
    const win = new BrowserWindow({
      x: display.x,
      y: display.y,
      width: display.width,
      height: display.height,
      show: false,
      frame: false,
      transparent: true,
      hasShadow: false,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      focusable: false,
      skipTaskbar: true,
      enableLargerThanScreen: true, // may cover the menu bar too
      type: "panel", // a non-activating panel: showing it never steals focus from the user's app
      backgroundColor: "#00000000",
      webPreferences: { preload: this.preload, sandbox: true, contextIsolation: true },
    });
    win.setIgnoreMouseEvents(true); // clicks go straight through to the app underneath
    // The overlay has no window to open dev tools in: its warnings and errors go to Gaide's log.
    win.webContents.on("console-message", (e) => {
      if (e.level === "warning" || e.level === "error") console.log(`[overlay ${e.level}] ${e.message}`);
    });
    win.setAlwaysOnTop(true, "screen-saver");
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
    this.ready = new Promise((resolve) => win.webContents.once("did-finish-load", () => resolve()));
    this.load(win, "overlay");
    this.win = win;
    this.display = { x: display.x, y: display.y, w: display.width, h: display.height };
  }

  /** Puts the overlay over the display that holds `p` (it moves when the target is on another monitor). */
  private coverDisplayAt(p: Point) {
    const b = screen.getDisplayNearestPoint({ x: Math.round(p.x), y: Math.round(p.y) }).bounds;
    if (!this.win || this.win.isDestroyed()) this.create(b);
    const d = this.display!;
    if (d.x !== b.x || d.y !== b.y || d.w !== b.width || d.h !== b.height) {
      this.win!.setBounds({ x: b.x, y: b.y, width: b.width, height: b.height });
      this.display = { x: b.x, y: b.y, w: b.width, h: b.height };
      this.send({ type: "reset" });
    }
    return this.display!;
  }

  /** The window, while it exists (it's gone once the app is quitting, when a last "hide" may still arrive). */
  private get live(): BrowserWindow | null {
    return this.win && !this.win.isDestroyed() ? this.win : null;
  }

  private send(ev: OverlayEvent) {
    this.live?.webContents.send("overlay:event", ev);
  }

  /**
   * Glides the arrow (from the cursor, or from where it was) to `tip` (global points) and shows `text`.
   * `arrow: false` shows only the bubble, at `tip` (used near the cursor when there's nothing to point at).
   * `typing`: `tip` is where you type, so the guide stands clear of that line.
   */
  async point(tip: Point, text: string, opts: { arrow?: boolean; typing?: boolean } = {}) {
    const display = this.coverDisplayAt(tip);
    await this.ready;
    const cursor = screen.getCursorScreenPoint();
    this.send({
      type: "point",
      tip: { x: tip.x - display.x, y: tip.y - display.y },
      from: { x: cursor.x - display.x, y: cursor.y - display.y },
      display: { x: 0, y: 0, w: display.w, h: display.h },
      text,
      arrow: opts.arrow !== false,
      typing: !!opts.typing,
    });
    if (!this.visible && this.live) {
      this.live.showInactive();
      this.visible = true;
    }
  }

  /** Fades the arrow out; the window stays (hidden) for next time. A cheer that's playing finishes first. */
  hide() {
    if (!this.visible) return;
    this.send({ type: "hide" });
    this.visible = false;
    const cheering = Math.max(0, this.cheerUntil - performance.now());
    setTimeout(() => {
      if (!this.visible) this.live?.hide();
    }, cheering + 220);
  }

  private cheerUntil = 0;

  /** A step passed: the character cheers where it stands. Fire-and-forget; the next point() isn't held up. */
  celebrate() {
    if (!this.visible) return;
    this.cheerUntil = performance.now() + CHEER_MS;
    this.send({ type: "celebrate" });
  }

  /** The AI started (true) or finished (false) an answer: the character thinks meanwhile (only while shown). */
  think(on: boolean) {
    // Counted: a hint and a ⌥G question can overlap; the pose ends when the last one does.
    const was = this.thinking > 0;
    this.thinking = Math.max(0, this.thinking + (on ? 1 : -1));
    if (was !== this.thinking > 0) this.send({ type: "think", on: this.thinking > 0 });
  }

  private thinking = 0;

  get pid(): number | null {
    return this.live?.webContents.getOSProcessId() ?? null;
  }
}
