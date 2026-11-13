// Development checks: run the real app, do one thing, print what happened (lines starting with a tag such as SMOKE
// or TEACH), save screenshots, and quit. Each is switched on by an environment variable (see README.md). A
// development run always uses a throwaway database (GAIDE_DB, or a temporary one) and never touches the Keychain.
import { app, screen, type BrowserWindow } from "electron";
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
import type { ProjectService } from "./projects.ts";
import { runPointingBench } from "./pointing-bench.ts";
import type { TeachService } from "./teach.ts";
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
  overlay: Overlay;
  guide: GuideService;
  ai: AiService;
  projects: ProjectService;
  teach: TeachService;
  asker: AskService;
  ax: () => AxHelper | null;
  /** The app window, shown. */
  mainWindow: () => BrowserWindow;
  /** The app window, at a page ("home", "new", "project/<id>/plan", "settings"). */
  navigate: (route: string) => BrowserWindow;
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
    done("SETUP", smokeSetup({ dir: env.GAIDE_SMOKE_SETUP, guide: c.guide, projects: c.projects, views: c.guideViews, ax: c.ax, navigate: c.navigate, eventsFile: eventsFile("") }));
  }
  if (env.GAIDE_SMOKE_PLAN && needs("PLAN", !!projects && mock, "set GAIDE_PROJECTS_DIR and GAIDE_AI=mock")) {
    done("PLAN", smokePlan({ dir: env.GAIDE_SMOKE_PLAN, projects: c.projects, guide: c.guide, navigate: c.navigate, latestGuide: () => c.guideViews.latest }));
  }
  if (env.GAIDE_SMOKE_TEACH && needs("TEACH", !!projects && mock, "set GAIDE_PROJECTS_DIR and GAIDE_AI=mock")) {
    done("TEACH", smokeTeach({ dir: env.GAIDE_SMOKE_TEACH, db: c.db, projects: c.projects, guide: c.guide, teach: c.teach, navigate: c.navigate, eventsFile: eventsFile("") }));
  }
  if (env.GAIDE_SMOKE_ASK && needs("ASK", mock, "set GAIDE_AI=mock")) {
    const dir = env.GAIDE_SMOKE_ASK;
    setTimeout(() => done("ASK", smokeAsk({ dir, asker: c.asker, win: () => c.asker.window(), ax: c.ax })), 1500);
  }
}

/** Saves a screenshot of the app window at `route`, after it has drawn. */
export async function shotPage(c: Pick<DevContext, "navigate">, dir: string, name: string, route: string, settleMs = 900) {
  const win = c.navigate(route);
  await wait(settleMs);
  writeFileSync(join(dir, `${name}.png`), (await win.webContents.capturePage()).toPNG());
}

/** GAIDE_SMOKE=<dir>: the home page, a new project, Settings, and the overlay on screen, as screenshots. */
async function smoke(c: DevContext, dir: string) {
  mkdirSync(dir, { recursive: true });
  c.mainWindow();
  await wait(1500);
  await shotPage(c, dir, "home", "home");
  await shotPage(c, dir, "new", "new");
  await shotPage(c, dir, "settings", "settings");
  console.log("SMOKE database version", c.db.version, "app_started events", c.db.events({ kinds: ["app_started"] }).length);
  console.log("SMOKE pages saved in", dir);
  // The overlay: near the top of the screen, then in a corner (the arrow and bubble flip to stay on screen).
  const shoot = (name: string, p: { x: number; y: number }) =>
    execFileSync("/usr/sbin/screencapture", ["-x", `-R${Math.round(p.x - 330)},${Math.max(0, Math.round(p.y - 120))},460,200`, join(dir, name)]);
  const area = screen.getPrimaryDisplay().bounds;
  const top = { x: area.x + area.width / 2, y: area.y + 140 };
  await c.overlay.point(top, "This is the guide on your screen");
  await wait(900);
  shoot("overlay-top.png", top);
  const corner = { x: area.x + area.width - 20, y: area.y + area.height - 20 };
  const t0 = performance.now();
  await c.overlay.point(corner, "Near the corner, the bubble flips to stay on screen");
  console.log("SMOKE overlay point() returned in", Math.round(performance.now() - t0), "ms");
  await wait(900);
  shoot("overlay-corner.png", { x: corner.x - 100, y: corner.y - 60 });
  // The guide character: thinking, cheering for a passed step, then hopping on to the next target.
  c.overlay.think(true);
  await wait(500);
  shoot("character-think.png", { x: corner.x - 100, y: corner.y - 60 });
  c.overlay.think(false);
  c.overlay.celebrate();
  await wait(220);
  shoot("character-cheer.png", { x: corner.x - 100, y: corner.y - 60 });
  const left = { x: area.x + 260, y: area.y + 300 };
  await c.overlay.point(left, "Then it hops over to the next thing");
  await wait(240);
  shoot("character-hop.png", { x: left.x + 330, y: left.y });
  await wait(900);
  shoot("character-point.png", { x: left.x + 330, y: left.y });
  // What the character costs while it just stands there (pointing relaxes to idle after 6 s), vs. nothing shown.
  await wait(6000);
  console.log("SMOKE character idle CPU %", await cpu(5000));
  c.overlay.hide();
  await wait(1500);
  console.log("SMOKE overlay hidden CPU %", await cpu(5000));
  console.log("SMOKE overlay screenshots saved");
}

/** Average CPU (% of one core) over `ms`, for the GPU process and all renderers, from Electron's own metrics. */
async function cpu(ms: number) {
  app.getAppMetrics(); // starts the measuring window
  await wait(ms);
  const by = (type: string) => app.getAppMetrics().filter((m) => m.type === type).reduce((n, m) => n + m.cpu.percentCPUUsage, 0);
  return { gpu: +by("GPU").toFixed(1), renderers: +by("Tab").toFixed(1), main: +by("Browser").toFixed(1) };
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
