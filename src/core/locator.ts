// Where a step's target is on screen, from the accessibility helper. Plain rules, no AI:
//  - the app in front is tried first, then the apps that do the same job;
//  - only the part of the element that is on a display is pointed at;
//  - a place that another app's window covers is not pointed at: on a big element another place is tried;
//  - a closed panel: the button that opens it. A closed app, or one with no window: its Dock icon (or Spotlight).
// It never switches apps: if it can't see the target, it says so.
import type { AxHelper, AxQuery } from "./ax.ts";
import type { Located, Locator, Opener, Watch } from "./runner.ts";
import { APPS, appWindow, dockIcon, isTargetName, OPENED_BY_CODE, openerText, SPOTLIGHT, TARGETS, type Target, webTarget } from "./targets.ts";
import type { TargetRef } from "../shared/plan.ts";
import { anchorPoint, spots, visiblePart, type Point, type Rect } from "../shared/pointing.ts";

/** The part of the helper the locator uses (tests give it a stand-in). */
export type Ax = Pick<AxHelper, "find" | "elementAt" | "frontmost" | "frameOf">;

export type LocatorOptions = {
  /** The displays' bounds (global points). Without them, nothing is known to be off screen. */
  displays?: () => Rect[];
  /** Gaide's own process: its windows never count as covering a target. */
  ownPid?: number;
};

/** A query for the app's window itself, not for something in it. */
const isWindow = (q: AxQuery) => q.role === "AXWindow" && !q.text;

export class AxLocator implements Locator {
  private ax: () => Ax | null;
  private displays: () => Rect[];
  private ownPid: number;

  constructor(ax: () => Ax | null, opts: LocatorOptions = {}) {
    this.ax = ax;
    this.displays = opts.displays ?? (() => []);
    this.ownPid = opts.ownPid ?? process.pid;
  }

  private resolve(ref: TargetRef): Target | null {
    if ("name" in ref) return isTargetName(ref.name) ? TARGETS[ref.name] : null;
    if ("app" in ref) return appWindow(ref.app);
    if ("web" in ref) return webTarget(ref.web);
    const appName = Object.entries(APPS).find(([, a]) => a.bundleId === ref.bundleId)?.[0];
    const names: Record<string, string> = { vscode: "VS Code", terminal: "Terminal", chrome: "Chrome" };
    return { app: { bundleId: ref.bundleId }, appName: appName ? (names[appName] ?? appName) : ref.bundleId, query: ref.query, anchor: ref.anchor };
  }

  async locate(ref: TargetRef, depth = 0): Promise<Located> {
    const t = this.resolve(ref);
    if (!t) return { missing: "element", appName: "" };
    const helper = this.ax();
    if (!helper) return { missing: "element", appName: t.appName };
    if (!t.alts?.length) return this.locateIn(helper, t, depth);
    // The same job in other apps (iTerm, Safari, Cursor…): the app in front first, so the guide follows the learner's choice.
    const front = (await helper.frontmost().catch(() => null))?.bundleId;
    const all = [t, ...t.alts];
    const order = [...all.filter((c) => c.app.bundleId === front), ...all.filter((c) => c.app.bundleId !== front)];
    let open: Located | null = null;
    for (const c of order) {
      const r = await this.locateIn(helper, c, depth);
      if ("tip" in r) return r;
      if (r.missing !== "app") open ??= r; // running, but covered or without the element: say so for that app
    }
    return open ?? { missing: "app", appName: t.appName };
  }

  private async locateIn(helper: Ax, t: Target, depth: number): Promise<Located> {
    try {
      const el = (await helper.find(t.app, t.query, { limit: 1 })).elements[0];
      if (el?.frame) {
        // A window can hang off the screen's edge: only the part on a display can be pointed at.
        const seen = visiblePart(el.frame, this.displays());
        const tip = await this.clearSpot(helper, t, spots(seen, t.anchor), el.ref);
        if (!tip) return { missing: "covered", appName: t.appName };
        const area = { x: el.frame.x, y: el.frame.y, w: el.frame.w, h: el.frame.h };
        const watch: Watch = { ref: el.ref, frame: el.box ?? area };
        return t.query.caret ? { tip, typing: true, area, watch } : { tip, area, watch };
      }
      // Not showing (a closed panel): point at what brings it up, if we know.
      if (t.reveal && depth < 2) {
        const r = await this.locate({ name: t.reveal.name }, depth + 1);
        if ("tip" in r) return { tip: r.tip, say: t.reveal.say, area: r.area, watch: r.watch };
        if (r.missing === "covered") return r;
      }
      // The app runs, but has no window (Finder with only the desktop; any app after its last window is closed):
      // the way in is the same as for an app that isn't open.
      if (isWindow(t.query)) return { missing: "app", appName: t.appName };
      return { missing: "element", appName: t.appName };
    } catch (e) {
      // Open but out of sight (hidden with ⌘H, every window minimized): point at the way to switch to it.
      if (/app is hidden|all windows minimized/.test((e as Error).message)) return { missing: "covered", appName: t.appName };
      // Not running, or no window on this desktop (macOS hides other desktops' windows).
      const app = /not running|no windows|no menu bar/.test((e as Error).message);
      return { missing: app ? "app" : "element", appName: t.appName };
    }
  }

  /**
   * A button or item by the name written on it (one of a step's spots: "Downloads", "Install"). In the app in front
   * first: a step often opens another app's window (the installer's "Install", VS Code's "Yes, I trust…"). Then in the
   * app of `near`, the step's own target. Gaide's own windows don't count.
   */
  async locateLabel(label: string, near: TargetRef): Promise<Located> {
    const t = this.resolve(near);
    const helper = this.ax();
    if (!helper) return { missing: "element", appName: t?.appName ?? "" };
    const query: AxQuery = { text: label, match: "prefix" };
    const front = await helper.frontmost().catch(() => null);
    const apps: Target[] = [];
    if (front?.bundleId && front.pid !== this.ownPid) apps.push({ app: { bundleId: front.bundleId }, appName: front.name, query, anchor: "center" });
    for (const c of t ? [t, ...(t.alts ?? [])] : []) {
      if (!apps.some((a) => a.app.bundleId && a.app.bundleId === c.app.bundleId)) apps.push({ app: c.app, appName: c.appName, query, anchor: "center" });
    }
    for (const a of apps) {
      const r = await this.locateIn(helper, a, 2);
      if ("tip" in r) return r;
    }
    return { missing: "element", appName: t?.appName ?? "" };
  }

  /** The first of `points` that no other app's window covers (null = each one is covered). */
  private async clearSpot(helper: Ax, t: Target, points: Point[], ref: number): Promise<Point | null> {
    for (const p of points) if (!(await this.covered(helper, t, p, ref))) return p;
    return null;
  }

  /**
   * Whether another window covers `tip` (the element is found, but you couldn't see or click it): another app's, or
   * another window of the same app (two Terminal windows). Gaide's own windows don't count: the overlay sits over
   * everything and lets clicks through.
   */
  private async covered(helper: Ax, t: Target, tip: Point, ref: number): Promise<boolean> {
    const hit = await helper.elementAt(tip.x, tip.y, ref).catch(() => null);
    if (!hit || hit.same || hit.inside || hit.pid === this.ownPid) return false;
    if (hit.sameWindow === false) return true;
    if (t.app.bundleId) return !!hit.bundleId && hit.bundleId !== t.app.bundleId;
    // An app known by its name only ("Postman", "Godot").
    if (t.app.app) return !!hit.app && hit.app.toLowerCase() !== t.app.app.toLowerCase();
    return false;
  }

  /** Where the found element is now: a cheap look (no search). null = it's gone. */
  async frameOf(watch: Watch): Promise<Rect | null> {
    const helper = this.ax();
    if (!helper) return null;
    return helper.frameOf(watch.ref).catch(() => null);
  }

  /** The app's Dock icon if it's in the Dock, else the Spotlight icon in the menu bar. */
  async opener(appName: string, why: "open" | "switch" = "open"): Promise<Opener | null> {
    const helper = this.ax();
    // A Python or Simulator window opens when their code runs: there's nothing to click to open it.
    if (!helper || !appName || OPENED_BY_CODE.has(appName)) return null;
    for (const [t, via] of [
      [dockIcon(appName), "dock"],
      [SPOTLIGHT, "spotlight"],
    ] as const) {
      const el = await helper
        .find(t.app, t.query, { limit: 1 })
        .then((r) => r.elements[0])
        .catch(() => undefined);
      if (el?.frame) return { tip: anchorPoint(el.frame), text: openerText(appName, via, why), area: { x: el.frame.x, y: el.frame.y, w: el.frame.w, h: el.frame.h } };
    }
    return null;
  }
}
