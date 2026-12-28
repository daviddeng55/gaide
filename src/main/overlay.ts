// The overlay: a see-through, always-on-top, click-through window over one display. It draws only the arrow,
// the guide character and its speech bubble (src/renderer/src/Overlay.tsx). It never takes focus. It takes a click
// only on its buttons (the Copy button, and the card's guess choices), while the cursor is on one. Clicks everywhere
// else go to the apps below.
import { BUTTON_NEAR, peekNow, type PeekState } from "../shared/peek.ts";
import { BrowserWindow, clipboard, screen, type WebContents } from "electron";
import type { Copyable } from "../shared/bubble.ts";
import { DEFAULT_GUIDE_LOOK, TUTOR_ACTIONS, type GuideLook, type OverlayEvent, type OverlayZones, type StepCard, type TutorAction } from "../shared/ipc.ts";
import { within, type Point, type Rect } from "../shared/pointing.ts";

/** How long a cheer plays when nothing comes next (matches CHEER_MS in Overlay.tsx). */
const CHEER_MS = 1400;
/** While the guide is on screen, the cursor's place is read this often (one cheap call; nothing is sent unless it matters). */
const PEEK_MS = 100;
/** The cursor counts as "on" a part from this close, and as "off" it only this far away (so the edge doesn't flicker). */
const PEEK_IN = 2;
/** The longest a drag of the card can last (its end lost, the overlay would keep the whole screen's mouse). */
const DRAG_LIMIT_MS = 20_000;
const PEEK_OUT = 12;
/** This close to the Copy button, the cursor is read every PEEK_FAST_MS instead (still one cheap call). */
const COPY_APPROACH = 80;
const PEEK_FAST_MS = 25;

/** A rectangle from the overlay window, checked: four finite numbers, or nothing. */
function rect(v: unknown): Rect | null {
  const r = v as Partial<Rect> | null;
  if (!r || typeof r !== "object") return null;
  return [r.x, r.y, r.w, r.h].every((n) => typeof n === "number" && Number.isFinite(n)) ? { x: r.x!, y: r.y!, w: r.w!, h: r.h! } : null;
}

type Loader = (win: BrowserWindow, route: string) => void;

export class Overlay {
  private win: BrowserWindow | null = null;
  private display: Rect | null = null;
  private ready: Promise<void> = Promise.resolve();
  /** The overlay's page listens for steps (it has sent its zones once). */
  private heard: () => void = () => {};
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
      // The window is never active, so every click on it is a "first" click: without this, the Copy button would
      // never get one.
      acceptFirstMouse: true,
      skipTaskbar: true,
      enableLargerThanScreen: true, // may cover the menu bar too
      type: "panel", // a non-activating panel: showing it never steals focus from the user's app
      backgroundColor: "#00000000",
      webPreferences: { preload: this.preload, sandbox: true, contextIsolation: true },
    });
    win.setIgnoreMouseEvents(true); // clicks go straight through to the app underneath
    this.clickable = false;
    // The overlay has no window to open dev tools in: its warnings and errors go to Gaide's log.
    win.webContents.on("console-message", (e) => {
      if (e.level === "warning" || e.level === "error") console.log(`[overlay ${e.level}] ${e.message}`);
    });
    win.setAlwaysOnTop(true, "screen-saver");
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
    // Ready when the page listens, not when it has loaded: on a busy Mac a step sent in between was lost, and the
    // first card didn't show. (The page sends its zones right after it starts to listen. Never stuck: 5 s after the load.)
    this.ready = new Promise((resolve) => {
      this.heard = resolve;
      win.webContents.once("did-finish-load", () => setTimeout(resolve, 5000));
    });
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
   * `area`: the whole target element (global points), so the guide stands clear of it.
   * `copy`: the step's command (or link): the bubble gets a Copy button that puts it on the clipboard.
   */
  /** Settings → Guide: the cursor and its card (default), or the 3D character. Sent with every step. */
  look: GuideLook = DEFAULT_GUIDE_LOOK;

  async point(tip: Point, text: string, opts: { arrow?: boolean; typing?: boolean; area?: Rect; copy?: Copyable; card?: StepCard } = {}) {
    const display = this.coverDisplayAt(tip);
    await this.ready;
    const cursor = screen.getCursorScreenPoint();
    this.copyAction = opts.copy?.action ?? null;
    this.copyText = opts.copy?.text || (this.copyAction ? " " : null);
    this.send({
      type: "point",
      tip: { x: tip.x - display.x, y: tip.y - display.y },
      from: { x: cursor.x - display.x, y: cursor.y - display.y },
      display: { x: 0, y: 0, w: display.w, h: display.h },
      text,
      arrow: opts.arrow !== false,
      typing: !!opts.typing,
      area: opts.area ? { x: opts.area.x - display.x, y: opts.area.y - display.y, w: opts.area.w, h: opts.area.h } : null,
      copy: this.copyText ? { text: this.copyText.trim(), prompt: opts.copy?.prompt, action: opts.copy?.action } : null,
      look: this.look,
      card: opts.card ?? null,
    });
    if (!this.visible && this.live) {
      this.live.showInactive();
      this.visible = true;
    }
    this.watchCursor();
  }

  // ---------- see-through under the cursor, and the Copy button ----------

  private zones: OverlayZones = { bubble: null, guy: null, copy: null, choices: [], done: null, tutor: [], pages: [], terms: [], grip: null };
  /** The learner is dragging the card: the overlay takes the mouse until they let go (the page says when). */
  private dragging = false;
  private peek = { bubble: false, guy: false, copy: false, choice: -1, done: false };
  private peekTimer: NodeJS.Timeout | undefined;
  /** The step's command for the bubble's Copy button (null = no button). */
  private copyText: string | null = null;
  private copyAction: "show" | "do" | null = null;
  /** The bubble's button was clicked and it isn't a Copy button ("Show me", "Do it for me"). */
  onAction: ((action: "show" | "do") => void) | null = null;
  /** A guess choice on the card was clicked (true: the guess was saved). */
  onGuess: ((choice: number) => boolean) | null = null;
  /** The card's Done button was clicked: check the step now. */
  onDone: (() => void) | null = null;
  /** A button in the card's tutor block was clicked. */
  onTutor: ((action: TutorAction) => void) | null = null;
  /** The overlay takes clicks (only while the cursor is on the Copy button). */
  private clickable = false;

  /** The overlay window reports where its bubble and character are (only that window is listened to). */
  setZones(from: WebContents, zones: unknown) {
    if (from !== this.live?.webContents) return;
    this.heard();
    const z = (zones ?? {}) as Record<string, unknown>;
    const choices = Array.isArray(z.choices) ? z.choices.slice(0, 6).map(rect).filter((r): r is Rect => !!r) : [];
    const tutor = Array.isArray(z.tutor)
      ? z.tutor.slice(0, 4).flatMap((t) => {
          const r = rect(t);
          const action = (t as { action?: unknown })?.action;
          return r && TUTOR_ACTIONS.includes(action as TutorAction) ? [{ ...r, action: action as TutorAction }] : [];
        })
      : [];
    const pages = Array.isArray(z.pages) ? z.pages.slice(0, 16).map(rect).filter((r): r is Rect => !!r) : [];
    const terms = Array.isArray(z.terms) ? z.terms.slice(0, 24).map(rect).filter((r): r is Rect => !!r) : [];
    this.zones = { bubble: rect(z.bubble), guy: rect(z.guy), copy: rect(z.copy), choices, done: rect(z.done), tutor, pages, terms, grip: rect(z.grip) };
    this.watchCursor();
  }

  /** What the cursor is on right now, whether the overlay takes clicks, and how many copies (for development checks). */
  get peeking() {
    return { ...this.peek, clickable: this.clickable, copies: this.copies, every: this.peekEvery, zones: this.zones };
  }

  /** Watches the cursor only while the guide is on screen and has something that could be in the way. */
  private watchCursor() {
    if (this.visible && (this.zones.bubble || this.zones.guy)) {
      this.peekTimer ??= setInterval(() => this.checkCursor(), this.peekEvery);
      this.checkCursor();
    } else {
      clearInterval(this.peekTimer);
      this.peekTimer = undefined;
      this.peekEvery = PEEK_MS;
      this.setPeek(false, false, false);
    }
  }

  /** How often the cursor is read now: faster on the way to the Copy button. */
  private peekEvery = PEEK_MS;
  /** Where the cursor was at the last look, and since when it has rested on the card (shared/peek.ts). */
  private resting: PeekState = { restingSince: null, last: null };

  private checkCursor() {
    if (!this.display) return;
    const c = screen.getCursorScreenPoint();
    const p = { x: c.x - this.display.x, y: c.y - this.display.y };
    // Near a button, read the cursor often: a quick click must find the button ready, not go to the app below.
    // While the card is dragged, the overlay keeps the mouse (the cursor runs ahead of the card's zones).
    if (this.dragging) return this.setClickable(true);
    const near = (margin: number) => [this.zones.copy, this.zones.done, ...this.zones.choices, ...this.zones.tutor, ...this.zones.pages, ...this.zones.terms, this.zones.grip].some((b) => within(p, b, margin));
    const every = near(COPY_APPROACH) ? PEEK_FAST_MS : PEEK_MS;
    if (every !== this.peekEvery) {
      this.peekEvery = every;
      clearInterval(this.peekTimer);
      this.peekTimer = setInterval(() => this.checkCursor(), every);
    }
    const onCopy = within(p, this.zones.copy);
    // The card fades only when the cursor rests on it on purpose, never on the way to one of its buttons.
    const card = peekNow(this.resting, p, Date.now(), {
      onCard: within(p, this.zones.bubble, this.peek.bubble ? PEEK_OUT : PEEK_IN),
      nearButton: near(BUTTON_NEAR),
      faded: this.peek.bubble,
    });
    this.resting = card.state;
    this.setPeek(
      card.fade,
      within(p, this.zones.guy, this.peek.guy ? PEEK_OUT : PEEK_IN),
      onCopy,
      this.zones.choices.findIndex((b) => within(p, b)),
      within(p, this.zones.done),
      // Back and Next, and the hard words, take clicks like the tutor's buttons (the page itself handles them).
      [...this.zones.tutor, ...this.zones.pages, ...this.zones.terms, this.zones.grip].some((b) => within(p, b)),
    );
  }

  /** `tutor`: the cursor is on a button in the card's tutor block (it takes clicks; no highlight of its own). */
  private setPeek(bubble: boolean, guy: boolean, copy: boolean, choice = -1, done = false, tutor = false) {
    this.setClickable(copy || choice >= 0 || done || tutor);
    if (bubble === this.peek.bubble && guy === this.peek.guy && copy === this.peek.copy && choice === this.peek.choice && done === this.peek.done) return;
    this.peek = { bubble, guy, copy, choice, done };
    this.send({ type: "peek", bubble, guy, copy, choice, done });
  }

  /** Clicks go to the overlay (on the Copy button) or through it to the apps below (everywhere else). */
  private setClickable(on: boolean) {
    if (on === this.clickable) return;
    this.clickable = on;
    this.live?.setIgnoreMouseEvents(!on);
  }

  /** For development checks: a picture of the overlay alone (the guide and its bubble, nothing of the screen under it). */
  async picture(): Promise<Buffer | null> {
    return this.live ? (await this.live.webContents.capturePage()).toPNG() : null;
  }

  /** The Copy button was clicked: the step's command goes on the clipboard. Only the overlay window may ask. */
  async copy(from: WebContents): Promise<boolean> {
    if (from !== this.live?.webContents || !this.copyText) return false;
    // "Show me" and "Do it for me" copy nothing: the guide acts on them (and then shows other words).
    if (this.copyAction) {
      this.onAction?.(this.copyAction);
      return false;
    }
    await clipboard.writeText(this.copyText);
    this.copies++;
    return true;
  }

  private copies = 0;

  /** A guess choice on the card was clicked. Only the overlay window may say so, and only for a choice it shows. */
  guess(from: WebContents, choice: unknown): boolean {
    if (from !== this.live?.webContents || typeof choice !== "number" || !Number.isInteger(choice) || choice < 0 || choice >= this.zones.choices.length) return false;
    this.setClickable(false);
    return this.onGuess?.(choice) ?? false;
  }

  /** The card's Done button was clicked. Only the overlay window may say so, and only while it shows the button. */
  done(from: WebContents) {
    if (from !== this.live?.webContents || !this.zones.done) return;
    this.setClickable(false);
    this.onDone?.();
  }

  /** A button in the card's tutor block was clicked. Only the overlay window may say so, and only for a button it shows. */
  tutor(from: WebContents, action: unknown) {
    if (from !== this.live?.webContents || !this.zones.tutor.some((t) => t.action === action)) return;
    this.setClickable(false);
    this.onTutor?.(action as TutorAction);
  }

  /** The overlay saw the cursor leave the Copy button: clicks go through again now, not at the next look. */
  release(from: WebContents) {
    if (from !== this.live?.webContents || this.dragging) return;
    this.setClickable(false);
  }

  /** The card's top bar was pressed (drag starts) or let go (drag ends). Only the overlay window may say so. */
  drag(from: WebContents, on: boolean) {
    if (from !== this.live?.webContents) return;
    this.dragging = on;
    clearTimeout(this.dragLimit);
    // Never stuck taking the whole screen's mouse: a drag whose end never came is over after DRAG_LIMIT_MS.
    if (on) this.dragLimit = setTimeout(() => this.drag(from, false), DRAG_LIMIT_MS);
    if (on) this.setClickable(true);
    else this.checkCursor();
  }
  private dragLimit: NodeJS.Timeout | undefined;

  /**
   * The overlay's page went out of sight while the guide is on: macOS sometimes leaves the window on another Space
   * (a full-screen app's, say), although it joins all of them. Showing it again puts it on the one in use.
   */
  showAgain(from: WebContents) {
    if (from !== this.live?.webContents || !this.visible) return;
    this.live.showInactive();
  }

  /** Fades the arrow out; the window stays (hidden) for next time. A cheer that's playing finishes first. */
  hide() {
    if (!this.visible) return;
    this.send({ type: "hide" });
    this.visible = false;
    this.watchCursor();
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
