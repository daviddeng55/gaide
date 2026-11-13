// The global hotkey (PRD §5.8): a small panel by the cursor to ask about what's on screen. The focused app's text is
// read first (before the panel takes focus), so the learner never pastes an error or a file.
import { BrowserWindow, screen } from "electron";
import type { AiClient } from "../core/ai/client.ts";
import type { AxHelper, Focused } from "../core/ax.ts";
import type { GuideDb } from "../core/db.ts";
import { memoryFor, memoryText } from "../core/memory.ts";
import { askAboutScreen, firstAskMessage } from "../core/teach.ts";
import type { AskView, Dial } from "../shared/ipc.ts";
import type { Plan, Step } from "../shared/plan.ts";
import { showHere } from "./windows.ts";

/** Apps whose on-screen text the guide may read: the stack's terminal, editor and browser (PRD §7), plus common terminals. */
export const READABLE_APPS = [
  "com.apple.Terminal",
  "com.googlecode.iterm2",
  "com.mitchellh.ghostty",
  "dev.warp.Warp-Stable",
  "com.microsoft.VSCode",
  "com.todesktop.230313mzl4w4u92", // Cursor
  "com.google.Chrome",
  "com.apple.Safari",
];

const SIZE = { width: 440, height: 340 };

type Turn = AskView["turns"][number];

export class AskService {
  private win: BrowserWindow | null = null;
  private screenNow: Focused | null = null;
  private turns: Turn[] = [];
  private history: { role: "user" | "assistant"; content: string }[] = [];
  private readonly o: {
    preload: string;
    load: (w: BrowserWindow, route: string) => void;
    ax: () => AxHelper | null;
    ai: AiClient;
    aiReady: () => boolean;
    db: GuideDb;
    plan: () => Plan | null;
    step: () => Step | null;
    dial: () => Dial;
    /** The AI started/finished an answer (the guide character thinks meanwhile). */
    thinking?: (on: boolean) => void;
  };

  constructor(o: AskService["o"]) {
    this.o = o;
  }

  private create() {
    const win = new BrowserWindow({
      ...SIZE,
      show: false,
      frame: false,
      roundedCorners: true,
      resizable: false,
      movable: true,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      vibrancy: "popover",
      visualEffectState: "active",
      backgroundColor: "#00000000",
      webPreferences: { preload: this.o.preload, sandbox: true, contextIsolation: true },
    });
    win.on("blur", () => {
      if (!process.env.GAIDE_SMOKE_ASK) this.hide();
    });
    this.o.load(win, "ask");
    this.win = win;
  }

  view(): AskView {
    const s = this.screenNow;
    return {
      screen: s ? { app: s.app, window: s.window, hasText: !!(s.text || s.selected) } : null,
      turns: this.turns,
      aiReady: this.o.aiReady(),
    };
  }

  private push() {
    if (this.win && !this.win.isDestroyed()) this.win.webContents.send("ask:view", this.view());
  }

  /** For development screenshots. */
  window() {
    return this.win;
  }

  get visible() {
    return !!this.win && !this.win.isDestroyed() && this.win.isVisible();
  }

  async toggle() {
    if (this.visible) return this.hide();
    await this.open();
  }

  /** Reads the screen, then opens the panel just below-right of the cursor (kept on that display). */
  async open() {
    const ax = this.o.ax();
    this.screenNow = ax ? await ax.focused({ textFrom: READABLE_APPS, maxChars: 4000 }).catch(() => null) : null;
    this.turns = [];
    this.history = [];
    if (!this.win || this.win.isDestroyed()) this.create();
    const c = screen.getCursorScreenPoint();
    const area = screen.getDisplayNearestPoint(c).workArea;
    const x = Math.min(Math.max(c.x + 12, area.x + 8), area.x + area.width - SIZE.width - 8);
    const y = Math.min(Math.max(c.y + 16, area.y + 8), area.y + area.height - SIZE.height - 8);
    this.win!.setPosition(Math.round(x), Math.round(y));
    this.push();
    this.win!.webContents.send("ask:open");
    showHere(this.win!);
  }

  hide() {
    if (this.win && !this.win.isDestroyed()) this.win.hide();
  }

  async ask(question: string) {
    const q = question.trim().slice(0, 600);
    if (!q || !this.o.aiReady() || this.turns.some((t) => !t.done)) return;
    const plan = this.o.plan();
    const step = this.o.step();
    const memory = plan ? memoryText(memoryFor(this.o.db, plan.id)) : "";
    const s = this.screenNow ?? { app: "unknown", bundleId: "" };
    const turn: Turn = { question: q, answer: "", done: false };
    this.turns.push(turn);
    this.push();
    this.o.db.logEvent({ projectId: plan?.id ?? null, stepId: step?.id ?? null, kind: "question_asked", text: q, data: { app: s.app, screenText: !!s.text } });
    let timer: NodeJS.Timeout | undefined;
    this.o.thinking?.(true);
    try {
      const r = await askAboutScreen(this.o.ai, {
        plan,
        step,
        dial: this.o.dial(),
        memory,
        screen: s,
        question: q,
        history: this.history,
        onText: (piece) => {
          turn.answer += piece;
          if (!timer)
            timer = setTimeout(() => {
              timer = undefined;
              this.push();
            }, 40);
        },
      });
      turn.firstMs = r.timing.firstPieceMs ?? undefined;
      // Follow-ups see the whole conversation (the first question with its screen text).
      if (!this.history.length) this.history.push({ role: "user", content: firstAskMessage({ plan, step, memory, screen: s, question: q }) });
      else this.history.push({ role: "user", content: q });
      this.history.push({ role: "assistant", content: r.text });
    } catch (e) {
      turn.error = (e as Error).message;
    } finally {
      this.o.thinking?.(false);
      clearTimeout(timer);
      turn.done = true;
      this.push();
    }
  }
}
