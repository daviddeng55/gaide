// Pointing benchmark (docs/log/PLAN.md step 2): for every named target in VS Code, Terminal and Chrome, find it in the
// accessibility tree, check what's really at the arrow's tip, show the arrow there and screenshot it.
// Run: GAIDE_BENCH_POINTING=<dir> npx electron-vite preview   (the apps must be open with a window each)
import { execFile } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import type { AxHelper, AxElement } from "../../core/ax.ts";
import { TARGETS, type TargetName } from "../../core/targets.ts";
import { anchorPoint, type Point } from "../../shared/pointing.ts";
import type { Overlay } from "../overlay.ts";

const run = promisify(execFile);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export type BenchRow = {
  target: TargetName;
  app: string;
  found: boolean;
  findMs: number;
  element?: Pick<AxElement, "role" | "title" | "description" | "frame">;
  tip?: Point;
  /** What the accessibility hit test says is at the tip. */
  hit?: { role: string; label: string; app: string; onTarget: boolean };
  error?: string;
  shot?: string;
};

const label = (e: { title?: string; description?: string; value?: string }) => e.title || e.description || e.value || "";

export async function runPointingBench(ax: AxHelper, overlay: Overlay, outDir: string, only?: string[]): Promise<BenchRow[]> {
  mkdirSync(outDir, { recursive: true });
  const rows: BenchRow[] = [];
  const names = (Object.keys(TARGETS) as TargetName[]).filter((n) => !only?.length || only.some((o) => n.startsWith(o)));
  let currentApp = "";
  for (const name of names) {
    const t = TARGETS[name];
    if (t.app.bundleId !== currentApp) {
      overlay.hide();
      currentApp = t.app.bundleId!;
      try {
        await ax.activate(t.app);
      } catch (e) {
        console.log(`BENCH ${t.appName}: ${(e as Error).message}`);
      }
      await wait(900); // let the app come to the front and its menu bar appear
    }
    const row: BenchRow = { target: name, app: t.appName, found: false, findMs: 0 };
    rows.push(row);
    const t0 = performance.now();
    try {
      const res = await ax.find(t.app, t.query, { limit: 1 });
      row.findMs = Math.round(performance.now() - t0);
      const el = res.elements[0];
      if (!el?.frame) {
        row.error = "not found";
        console.log(`BENCH ${name}: not found (${res.visited} nodes, ${row.findMs} ms)`);
        continue;
      }
      row.found = true;
      row.element = { role: el.role, title: el.title, description: el.description, frame: el.frame };
      const tip = anchorPoint(el.frame, t.anchor);
      row.tip = { x: Math.round(tip.x), y: Math.round(tip.y) };
      // Hit test before the arrow shows, so the overlay can't be what's "at" the point.
      overlay.hide();
      await wait(240);
      const hit = await ax.elementAt(tip.x, tip.y, el.ref);
      row.hit = { role: hit.hit.role, label: label(hit.hit), app: hit.app, onTarget: !!(hit.same || hit.inside) };
      await overlay.point(tip, `${t.appName}: ${label(el) || el.role}`);
      await wait(620);
      const shot = join(outDir, `${name}.png`);
      const r = { x: Math.round(tip.x - 150), y: Math.round(tip.y - 70), w: 420, h: 170 };
      await run("/usr/sbin/screencapture", ["-x", `-R${r.x},${r.y},${r.w},${r.h}`, shot]);
      row.shot = shot;
      console.log(`BENCH ${name}: ${row.hit.onTarget ? "ON TARGET" : "MISS"} ${el.role} "${label(el)}" → hit ${hit.hit.role} "${row.hit.label}" (${hit.app}) find ${row.findMs} ms`);
    } catch (e) {
      row.findMs ||= Math.round(performance.now() - t0);
      row.error = (e as Error).message;
      console.log(`BENCH ${name}: error ${row.error}`);
    }
  }
  overlay.hide();
  writeFileSync(join(outDir, "results.json"), JSON.stringify(rows, null, 2));
  return rows;
}
