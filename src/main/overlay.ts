// The overlay: a see-through, always-on-top, click-through window over one display. It draws only the arrow
// and the bubble (src/renderer/src/Overlay.tsx). It never takes focus and never receives clicks.
import { BrowserWindow, screen } from "electron";
import type { OverlayEvent } from "../shared/ipc.ts";
import type { Point, Rect } from "../shared/pointing.ts";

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
   */
  async point(tip: Point, text: string, opts: { arrow?: boolean } = {}) {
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
    });
    if (!this.visible && this.live) {
      this.live.showInactive();
      this.visible = true;
    }
  }

  /** Fades the arrow out; the window stays (hidden) for next time. */
  hide() {
    if (!this.visible) return;
    this.send({ type: "hide" });
    this.visible = false;
    setTimeout(() => {
      if (!this.visible) this.live?.hide();
    }, 220);
  }

  get pid(): number | null {
    return this.live?.webContents.getOSProcessId() ?? null;
  }
}
