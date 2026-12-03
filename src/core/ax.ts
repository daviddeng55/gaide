// Talks to bin/ax-helper (helper/ax-helper.swift) over stdin/stdout, one JSON object per line.
// Same pattern as Gloss's vision helper bridge. Frames are global points, top-left origin (Electron's space).
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { existsSync } from "node:fs";
import { createInterface } from "node:readline";
import { showsSecretFile } from "./ai/redact.ts";
import { fileURLToPath } from "node:url";

export const AX_HELPER_PATH = fileURLToPath(new URL("../../bin/ax-helper", import.meta.url));

import type { Rect } from "../shared/pointing.ts";
export type { Rect };

/** What to look for. `text` matches the title, description, value, identifier or help (case-insensitive). */
export type AxQuery = {
  role?: string;
  subrole?: string;
  text?: string;
  match?: "exact" | "prefix" | "contains";
  /** Search the app's menu bar instead of its windows. */
  menuBar?: boolean;
  /** Search from the app itself instead of its windows (the Dock's icons hang off the app). */
  fromApp?: boolean;
  /** Search the menu bar's status icons (Spotlight, Wi-Fi, …) that the app owns. */
  extras?: boolean;
  /** A text area: its frame is where the text cursor is (where you type), not the whole area. */
  caret?: boolean;
  /** Keep elements 0 points wide too (VS Code's text box at the cursor of an editor that doesn't have the keyboard). */
  thin?: boolean;
};

export type AxElement = {
  ref: number;
  window: number;
  role: string;
  subrole?: string;
  title?: string;
  description?: string;
  value?: string;
  identifier?: string;
  enabled?: boolean;
  /** Where it is. For a `caret` query that found the text cursor: the cursor's rectangle (and `caret` is true). */
  frame: Rect | null;
  caret?: boolean;
  /** With `caret`: the element's own frame (the whole text area). */
  box?: Rect;
};

export type FindResult = { elements: AxElement[]; visited: number; truncated: boolean; ms: number };
export type HitResult = { hit: Omit<AxElement, "ref" | "window">; app: string; bundleId?: string; pid: number; same?: boolean; inside?: boolean;
  /** Set when both are in a window: false = another window of the same app is on top of the target. */
  sameWindow?: boolean };
export type AppRef = { bundleId?: string; app?: string; pid?: number };
export type Focused = { app: string; bundleId: string; window?: string; role?: string; label?: string; text?: string; selected?: string };

type Pending = { resolve: (v: any) => void; reject: (e: Error) => void };

export class AxHelper {
  private proc: ChildProcessWithoutNullStreams;
  private nextId = 1;
  private pending = new Map<number, Pending>();
  private clickListeners = new Set<(p: { x: number; y: number }) => void>();

  constructor(opts: { helperPath?: string } = {}) {
    const path = opts.helperPath ?? AX_HELPER_PATH;
    if (!existsSync(path)) throw new Error("Accessibility helper not built. Run: npm run build:helper");
    this.proc = spawn(path);
    createInterface({ input: this.proc.stdout }).on("line", (line) => this.onLine(line));
    this.proc.stderr.on("data", (d) => process.stderr.write(`[ax-helper] ${d}`));
    this.proc.on("exit", (code) => {
      for (const p of this.pending.values()) p.reject(new Error(`ax-helper exited (${code})`));
      this.pending.clear();
    });
  }

  private onLine(line: string) {
    let msg: any;
    try {
      msg = JSON.parse(line);
    } catch {
      return;
    }
    if (msg.event === "click") {
      for (const fn of this.clickListeners) fn({ x: msg.x, y: msg.y });
      return;
    }
    const p = this.pending.get(msg.id);
    if (!p) return;
    this.pending.delete(msg.id);
    if (msg.ok) p.resolve(msg);
    else p.reject(new Error(msg.error ?? "ax-helper error"));
  }

  /** Rejects after `timeoutMs` so an app that stops answering can't freeze the guide. */
  private request<T>(cmd: string, args: Record<string, unknown> = {}, timeoutMs = 5000): Promise<T> {
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`ax-helper did not answer "${cmd}" within ${timeoutMs / 1000}s`));
      }, timeoutMs);
      const done = (fn: (v: any) => void) => (v: any) => {
        clearTimeout(timer);
        fn(v);
      };
      this.pending.set(id, { resolve: done(resolve), reject: done(reject) });
      this.proc.stdin.write(JSON.stringify({ id, cmd, ...args }) + "\n");
    });
  }

  /** The helper's process id (for measuring what it costs). */
  get pid(): number | undefined {
    return this.proc.pid;
  }

  async hasPermission(): Promise<boolean> {
    return (await this.request<{ granted: boolean }>("permission")).granted;
  }

  /** Shows macOS's Accessibility prompt (once) and adds the responsible app to the list in System Settings. */
  async requestPermission(): Promise<boolean> {
    return (await this.request<{ granted: boolean }>("requestPermission")).granted;
  }

  /**
   * Calls `fn` with where each left click lands (global points) while subscribed. The helper watches mouse presses
   * only, with a listen-only tap (no keys; the click itself is untouched), and only while someone listens. Returns
   * the function that stops listening.
   */
  onClick(fn: (p: { x: number; y: number }) => void): () => void {
    if (!this.clickListeners.size) this.request("watchClicks", { on: true }).catch(() => {});
    this.clickListeners.add(fn);
    return () => {
      if (this.clickListeners.delete(fn) && !this.clickListeners.size) this.request("watchClicks", { on: false }).catch(() => {});
    };
  }

  async frontmost(): Promise<{ name: string; bundleId: string; pid: number }> {
    return this.request("frontmost");
  }

  async activate(app: AppRef): Promise<boolean> {
    return (await this.request<{ activated: boolean }>("activate", app)).activated;
  }

  /** Best matches first: exact text, then frontmost window, then the smallest (most specific) element. */
  find(app: AppRef, query: AxQuery, opts: { limit?: number; maxNodes?: number; maxDepth?: number } = {}): Promise<FindResult> {
    return this.request("find", { ...app, query, ...opts });
  }

  /**
   * The first query to a running app costs 0.3–0.5 s (macOS connects to it); later ones ~1 ms, and it stays that way.
   * One tiny query to each app early (in the background) keeps that cost off the first arrow. Apps not running: free.
   * One at a time: the helper answers in order, so a real lookup waits for one app at most, not for all of them.
   */
  async warm(apps: AppRef[]): Promise<void> {
    for (const a of apps) await this.find(a, { role: "AXWindow" }, { limit: 1, maxNodes: 1, maxDepth: 1 }).catch(() => null);
  }

  /**
   * Where an element from an earlier `find` is now (its own frame, never the text cursor's). About 1 ms: two reads,
   * no walk through the tree. Rejects when the element is gone. The helper keeps the newest 256 refs.
   */
  async frameOf(ref: number): Promise<Rect> {
    return (await this.request<{ frame: Rect }>("frame", { ref })).frame;
  }

  /** What is on screen at (x, y). With `ref` (from the last `find`), also whether it's that element or inside it. */
  elementAt(x: number, y: number, ref?: number): Promise<HitResult> {
    return this.request("elementAt", { x, y, ref });
  }

  /**
   * The frontmost app and the text of its focused element (the end of it, up to `maxChars`), plus any selected text.
   * Text is only read when the app's bundle id is in `textFrom`; otherwise just the app's name comes back.
   */
  async focused(opts: { textFrom: string[]; maxChars?: number }): Promise<Focused> {
    const f = await this.request<Focused>("focused", opts);
    // A window showing a file of keys and passwords (.env, kaggle.json): its name only, never its text.
    if (!showsSecretFile(f.window)) return f;
    const { text: _text, selected: _selected, ...rest } = f;
    return rest;
  }

  /** Part of an app's tree as indented text, for writing targets. */
  async dump(app: AppRef, opts: { maxDepth?: number; maxNodes?: number; menuBar?: boolean } = {}): Promise<string> {
    return (await this.request<{ tree: string }>("dump", { ...app, ...opts }, 20_000)).tree;
  }

  close() {
    this.proc.stdin.end();
  }
}
