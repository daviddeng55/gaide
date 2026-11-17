// Reads what is on the screen for `window` checks: which windows an app has open, their titles, and (for a browser)
// the address in its address bar. Plain code through the accessibility helper: no screenshot, no AI, and nothing is
// stored. Only titles and the address are read, and they are only tested against a step's pattern.
import type { AppRef, AxHelper, AxQuery } from "../ax.ts";
import type { WindowApp } from "../../shared/plan.ts";
import { APPS, TARGETS, type Target } from "../targets.ts";
import type { SeenWindow } from "./run.ts";

type Source = { app: AppRef; address?: AxQuery };

/** The part of the accessibility helper this needs (a stand-in in tests). */
export type ScreenAx = Pick<AxHelper, "hasPermission" | "find">;

const WINDOW: AxQuery = { role: "AXWindow" };

/** Each browser, with the query that finds its address bar (the same ones the arrow uses). Arc hides its own: none. */
function browsers(): Source[] {
  const t: Target = TARGETS["chrome.address"];
  return [t, ...(t.alts ?? [])].reduce<Source[]>((out, x) => {
    const had = out.find((s) => s.app.bundleId === x.app.bundleId);
    const address = x.query.role === "AXWindow" ? undefined : x.query;
    if (!had) out.push({ app: x.app, address });
    else had.address ??= address;
    return out;
  }, []);
}

const SOURCES: Record<WindowApp, Source[]> = {
  browser: browsers(),
  editor: [{ app: APPS.vscode }, { app: APPS.cursor }],
  terminal: [{ app: APPS.terminal }, { app: APPS.iterm }, { app: APPS.warp }, { app: APPS.ghostty }],
  python: [{ app: APPS.python }, { app: { bundleId: "com.apple.python3" } }, { app: { app: "Python" } }],
  simulator: [{ app: APPS.simulator }],
  docker: [{ app: APPS.docker }],
  xcode: [{ app: APPS.xcode }],
  finder: [{ app: APPS.finder }],
};

/** An answer is kept this long: a check runs several times a second, and a look into a big app can take 0.2 s. */
const KEEP_MS = 800;
const PERMISSION_KEEP_MS = 3000;

export class ScreenReader {
  private ax: () => ScreenAx | null;
  private kept = new Map<WindowApp, { at: number; windows: SeenWindow[] }>();
  private allowed: { at: number; ok: boolean } | null = null;
  private now: () => number;

  constructor(ax: () => ScreenAx | null, now: () => number = Date.now) {
    this.ax = ax;
    this.now = now;
  }

  /** The open windows of every app of this kind. null = the screen can't be read (no helper, or Accessibility is off). */
  async windows(kind: WindowApp): Promise<SeenWindow[] | null> {
    const helper = this.ax();
    if (!helper) return null;
    if (!this.allowed || this.now() - this.allowed.at > PERMISSION_KEEP_MS) {
      this.allowed = { at: this.now(), ok: await helper.hasPermission().catch(() => false) };
    }
    if (!this.allowed.ok) return null;
    const had = this.kept.get(kind);
    if (had && this.now() - had.at <= KEEP_MS) return had.windows;
    const windows: SeenWindow[] = [];
    for (const s of SOURCES[kind]) {
      // An app that isn't running (or has no window) answers with an error: it has nothing to show.
      const found = await helper.find(s.app, WINDOW, { limit: 6, maxDepth: 1 }).catch(() => null);
      // A full-screen app also lists the strip along the top of the screen: no title, no kind. Not a window to count.
      const real = (found?.elements ?? []).filter((e) => e.title || e.subrole !== "AXUnknown");
      if (!real.length) continue;
      let url: string | undefined;
      if (s.address) url = (await helper.find(s.app, s.address, { limit: 1 }).catch(() => null))?.elements[0]?.value;
      for (const e of real) windows.push({ title: e.title ?? "", ...(url !== undefined ? { url } : {}) });
    }
    this.kept.set(kind, { at: this.now(), windows });
    return windows;
  }
}
