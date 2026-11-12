// Development checks: run the real app, do one thing, print what happened (lines starting with a tag such as SMOKE
// or TEACH), save screenshots, and quit. Each is switched on by an environment variable (see README.md). A
// development run always uses a throwaway database (GAIDE_DB, or a temporary one) and never touches the Keychain.
import { app, screen, type BrowserWindow, type Tray } from "electron";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { AxHelper } from "../core/ax.ts";
import type { GuideDb } from "../core/db.ts";
import type { GuideView } from "../shared/ipc.ts";
import type { AiService } from "./ai.ts";
import { smokeAsk } from "./ask-smoke.ts";
import type { AskService } from "./ask.ts";
import type { GuideService } from "./guide.ts";
import type { Overlay } from "./overlay.ts";
import { smokePlan } from "./plan-smoke.ts";
import type { PlanService } from "./plan.ts";
import { runPointingBench } from "./pointing-bench.ts";
import { smokeSetup } from "./setup-smoke.ts";
import { smokeTeach } from "./teach-smoke.ts";

const env = process.env;

/** Any development check switched on. */
export const isDevRun = !!(
  env.GAIDE_SMOKE ||
  env.GAIDE_BENCH_POINTING ||
  env.GAIDE_SMOKE_SETUP ||
  env.GAIDE_SMOKE_SPEED ||
  env.GAIDE_SMOKE_PLAN ||
  env.GAIDE_SMOKE_TEACH ||
  env.GAIDE_SMOKE_RESUME ||
  env.GAIDE_SMOKE_ASK
);

/** Throwaway data: GAIDE_DB, or a fresh temporary database for any development run. Null = the real one. */
export const throwawayDb: string | null = env.GAIDE_DB ?? (isDevRun ? join(mkdtempSync(join(tmpdir(), "gaide-dev-")), "guide.db") : null);

/** Claude Code's events file for this run (next to a throwaway database, so tests never mix with real use). */
export function eventsFile(dataDir: string): string {
  return throwawayDb ? join(dirname(throwawayDb), "claude-events.jsonl") : join(dataDir, "claude-events.jsonl");
}

export type DevContext = {
  db: GuideDb;
  tray: Tray;
  overlay: Overlay;
  guide: GuideService;
  ai: AiService;
  planner: PlanService;
  teach: import("./teach.ts").TeachService;
  asker: AskService;
  ax: () => AxHelper | null;
  popover: () => BrowserWindow;
  planWindow: () => BrowserWindow;
  load: (w: BrowserWindow, route: string) => void;
  hidePopover: () => void;
  guideViews: { latest: GuideView | null; onChange: ((v: GuideView) => void) | null };
};

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const done = (tag: string, p: Promise<unknown>) =>
  void p.catch((e) => console.log(`${tag} failed:`, (e as Error).message)).finally(() => app.quit());

/** Starts whichever development check is switched on. */
export function runDevChecks(c: DevContext) {
  const mock = env.GAIDE_AI === "mock";
  const projects = env.GAIDE_PROJECTS_DIR;
  if (env.GAIDE_SMOKE) done("SMOKE", smoke(c, env.GAIDE_SMOKE));
  if (env.GAIDE_BENCH_POINTING) done("BENCH", bench(c, env.GAIDE_BENCH_POINTING));
  if (env.GAIDE_SMOKE_RESUME) setTimeout(() => {
    const v = c.guide.view();
    console.log("RESUME started:", v.started, "| step:", v.run?.current?.title ?? "(none)", "| done:", v.run?.steps.filter((x) => x.status !== "todo").length);
    app.quit();
  }, 5000);
  if (env.GAIDE_SMOKE_SPEED === "ollama") {
    c.ai.setProvider("ollama");
    done("SPEED", c.ai.runSpeedTest().then(() => {
      console.log("SPEED", JSON.stringify(c.ai.view().lastSpeed));
      console.log("SPEED ai_call events", c.db.events({ kinds: ["ai_call"] }).length);
    }));
  }
  // These make project folders: only in a folder the caller names, never ~/Projects.
  const needs = (tag: string, ok: boolean, why: string) => {
    if (!ok) {
      console.log(`${tag} refused: ${why}`);
      app.quit();
    }
    return ok;
  };
  if (env.GAIDE_SMOKE_SETUP && needs("SETUP", !!projects, "set GAIDE_PROJECTS_DIR to a throwaway folder")) {
    done("SETUP", smokeSetup({ dir: env.GAIDE_SMOKE_SETUP, guide: c.guide, views: c.guideViews, ax: c.ax, showPopover: c.popover, eventsFile: eventsFile("") }));
  }
  if (env.GAIDE_SMOKE_PLAN && needs("PLAN", !!projects && mock, "set GAIDE_PROJECTS_DIR and GAIDE_AI=mock")) {
    done("PLAN", smokePlan({ dir: env.GAIDE_SMOKE_PLAN, planner: c.planner, guide: c.guide, open: c.planWindow, latestGuide: () => c.guideViews.latest }));
  }
  if (env.GAIDE_SMOKE_TEACH && needs("TEACH", !!projects && mock, "set GAIDE_PROJECTS_DIR and GAIDE_AI=mock")) {
    done("TEACH", smokeTeach({ dir: env.GAIDE_SMOKE_TEACH, db: c.db, planner: c.planner, guide: c.guide, teach: c.teach, popover: c.popover, eventsFile: eventsFile("") }));
  }
  if (env.GAIDE_SMOKE_ASK && needs("ASK", mock, "set GAIDE_AI=mock")) {
    const dir = env.GAIDE_SMOKE_ASK;
    setTimeout(() => done("ASK", smokeAsk({ dir, asker: c.asker, win: () => c.asker.window() })), 1500);
  }
}

/** GAIDE_SMOKE=<dir>: the popover, Settings, and the overlay (at the menu bar icon and in a corner), as screenshots. */
async function smoke(c: DevContext, dir: string) {
  mkdirSync(dir, { recursive: true });
  const pop = c.popover();
  await wait(1500);
  const png = (await pop.webContents.capturePage()).toPNG();
  writeFileSync(join(dir, "popover.png"), png);
  c.load(pop, "popover/settings");
  await wait(1200);
  writeFileSync(join(dir, "settings.png"), (await pop.webContents.capturePage()).toPNG());
  c.load(pop, "popover");
  console.log("SMOKE tray at", JSON.stringify(c.tray.getBounds()));
  console.log("SMOKE database version", c.db.version, "app_started events", c.db.events({ kinds: ["app_started"] }).length);
  console.log("SMOKE popover saved:", join(dir, "popover.png"), png.length, "bytes");
  c.hidePopover();
  const shoot = (name: string, p: { x: number; y: number }) =>
    execFileSync("/usr/sbin/screencapture", ["-x", `-R${Math.round(p.x - 330)},${Math.max(0, Math.round(p.y - 120))},460,200`, join(dir, name)]);
  const b = c.tray.getBounds();
  const icon = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  await c.overlay.point(icon, "This is the guide's menu bar icon");
  await wait(900);
  shoot("overlay-tray.png", icon);
  const area = screen.getPrimaryDisplay().bounds;
  const corner = { x: area.x + area.width - 20, y: area.y + area.height - 20 };
  const t0 = performance.now();
  await c.overlay.point(corner, "Near the corner, the bubble flips to stay on screen");
  console.log("SMOKE overlay point() returned in", Math.round(performance.now() - t0), "ms");
  await wait(900);
  shoot("overlay-corner.png", { x: corner.x - 100, y: corner.y - 60 });
  c.overlay.hide();
  console.log("SMOKE overlay screenshots saved");
}

/** GAIDE_BENCH_POINTING=<dir> [GAIDE_BENCH_ONLY=vscode,chrome.back]: pointing accuracy (PLAN.md step 2). */
async function bench(c: DevContext, dir: string) {
  const helper = c.ax();
  if (!helper || !(await helper.hasPermission())) {
    console.log("BENCH no Accessibility permission for the app that launched this (System Settings → Privacy & Security → Accessibility)");
    return;
  }
  const rows = await runPointingBench(helper, c.overlay, dir, env.GAIDE_BENCH_ONLY?.split(","));
  console.log(`BENCH done: ${rows.filter((r) => r.hit?.onTarget).length}/${rows.length} on target, ${rows.filter((r) => r.found).length} found`);
}
