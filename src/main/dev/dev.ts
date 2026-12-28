// Development checks: run the real app, do one thing, print what happened (lines starting with a tag such as SMOKE
// or LEARNER), save screenshots, and quit. Each is switched on by an environment variable (see docs/DEVELOPMENT.md). A
// development run always uses a throwaway database (GAIDE_DB, or a temporary one) and never touches the Keychain.
import { app, BrowserWindow, clipboard, ClipboardItem, screen, webContents } from "electron";
import { execFile, execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { AxHelper } from "../../core/ax.ts";
import type { GuideDb } from "../../core/db.ts";
import type { GuideView } from "../../shared/ipc.ts";
import type { AiService } from "../ai.ts";
import { smokeAsk } from "./ask-smoke.ts";
import { smokeCard } from "./card-smoke.ts";
import { smokeNotch } from "./notch-smoke.ts";
import { smokeLesson } from "./lesson-smoke.ts";
import { smokeSpeed } from "./speed-smoke.ts";
import type { AskService } from "../ask.ts";
import { AxLocator } from "../../core/locator.ts";
import type { GuideService } from "../guide.ts";
import type { Overlay } from "../overlay.ts";
import { smokeE2E } from "./e2e-smoke.ts";
import { smokePlan } from "./plan-smoke.ts";
import type { ProjectService } from "../projects.ts";
import { runPointingBench } from "./pointing-bench.ts";
import type { TeachService } from "../teach.ts";
import { smokeSetup } from "./setup-smoke.ts";
import { smokePictures } from "./pictures-smoke.ts";
import { smokeStarter } from "./starter-smoke.ts";
import { smokeTutor } from "./tutor-smoke.ts";
import { smokeAhead } from "./ahead-smoke.ts";
import { smokeLearner } from "./learner-smoke.ts";

const env = process.env;

/** Any development check switched on. */
export const isDevRun = !!(
  env.GAIDE_SMOKE ||
  env.GAIDE_BENCH_POINTING ||
  env.GAIDE_SMOKE_SETUP ||
  env.GAIDE_SMOKE_PLAN ||
  env.GAIDE_SMOKE_E2E ||
  env.GAIDE_SMOKE_RESUME ||
  env.GAIDE_SMOKE_ASK ||
  env.GAIDE_SMOKE_COPY ||
  env.GAIDE_SMOKE_CARDCLICK ||
  env.GAIDE_SMOKE_SPACE ||
  env.GAIDE_SMOKE_CARD ||
  env.GAIDE_SMOKE_NOTCH ||
  env.GAIDE_SMOKE_LESSON ||
  env.GAIDE_SMOKE_SPEED ||
  env.GAIDE_SMOKE_PICTURES ||
  env.GAIDE_SMOKE_TUTOR ||
  env.GAIDE_SMOKE_LEARNER ||
  env.GAIDE_SMOKE_AHEAD ||
  env.GAIDE_SMOKE_STARTER ||
  env.GAIDE_SMOKE_SHOT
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
  // GAIDE_SMOKE_SHOT=<route>=<file.png>: a picture of one page (to look at a page while building it).
  if (env.GAIDE_SMOKE_SHOT) {
    const [route, file] = env.GAIDE_SMOKE_SHOT.split("=");
    done("SHOT", (async () => {
      await wait(3500); // the window loads first, or the page change is lost (1.5 s was too short on a first start)
      // GAIDE_SHOT_JS=<code>: run in the window first (for example, start a course so a project page has a project).
      if (env.GAIDE_SHOT_JS) await c.mainWindow().webContents.executeJavaScript(env.GAIDE_SHOT_JS);
      const win = c.navigate(route!);
      await wait(1500);
      writeFileSync(file!, (await win.webContents.capturePage()).toPNG());
      // And the page scrolled halfway and to its end, for what is below the fold.
      for (const [part, where] of [["middle", 0.5], ["end", 1]] as const) {
        await win.webContents.executeJavaScript(`document.querySelectorAll(".overflow-y-auto").forEach((e) => (e.scrollTop = (e.scrollHeight - e.clientHeight) * ${where}))`);
        await wait(400);
        writeFileSync(file!.replace(/\.png$/, `-${part}.png`), (await win.webContents.capturePage()).toPNG());
      }
      // GAIDE_SHOT_NEXT=<n>: and the next n pages of a flow (its bottom button clicked each time; open parts open).
      for (let n = 1; n <= Number(env.GAIDE_SHOT_NEXT ?? 0); n++) {
        await win.webContents.executeJavaScript(`document.querySelector(".flow-act button")?.click()`);
        await wait(600);
        await win.webContents.executeJavaScript(`document.querySelector(".flow details")?.setAttribute("open", "")`);
        await wait(200);
        writeFileSync(file!.replace(/\.png$/, `-next${n}.png`), (await win.webContents.capturePage()).toPNG());
      }
      console.log("SHOT", file);
    })());
  }
  if (env.GAIDE_SMOKE) done("SMOKE", smoke(c, env.GAIDE_SMOKE));
  if (env.GAIDE_SMOKE_COPY) done("COPY", smokeCopy(c, env.GAIDE_SMOKE_COPY));
  if (env.GAIDE_SMOKE_SPACE) done("SPACE", smokeSpace(c));
  if (env.GAIDE_SMOKE_CARDCLICK) setTimeout(() => done("CARDCLICK", smokeCardClick(c, env.GAIDE_SMOKE_CARDCLICK!)), 1500);
  if (env.GAIDE_BENCH_POINTING) done("BENCH", bench(c, env.GAIDE_BENCH_POINTING));
  if (env.GAIDE_SMOKE_RESUME) setTimeout(() => {
    const v = c.guide.view();
    console.log("RESUME (should stay idle) started:", v.started, "| step:", v.run?.current?.title ?? "(none)", "| done:", v.run?.steps.filter((x) => x.status !== "todo").length);
    app.quit();
  }, 5000);
  // These make project folders: only in a folder the caller names, never ~/Projects.
  const needs = (tag: string, ok: boolean, why: string) => {
    if (!ok) {
      console.log(`${tag} refused: ${why}`);
      app.quit();
    }
    return ok;
  };
  // GAIDE_SMOKE_LESSON=<dir>: pictures of the card's parts on real course steps (lesson-smoke.ts).
  if (env.GAIDE_SMOKE_LESSON) {
    mkdirSync(env.GAIDE_SMOKE_LESSON, { recursive: true });
    done("LESSON", smokeLesson(c, env.GAIDE_SMOKE_LESSON));
  }
  if (env.GAIDE_SMOKE_CARD && needs("CARD", !!projects, "set GAIDE_PROJECTS_DIR to a throwaway folder")) {
    mkdirSync(env.GAIDE_SMOKE_CARD, { recursive: true });
    done("CARD", smokeCard(c, env.GAIDE_SMOKE_CARD));
  }
  // GAIDE_SMOKE_NOTCH=<dir>: pictures of draft I in the real overlay (notch-smoke.ts).
  if (env.GAIDE_SMOKE_NOTCH) {
    mkdirSync(env.GAIDE_SMOKE_NOTCH, { recursive: true });
    done("NOTCH", smokeNotch(c, env.GAIDE_SMOKE_NOTCH));
  }
  // GAIDE_SMOKE_SPEED=<trials>: how soon the next arrow and card show after a step passes (speed-smoke.ts).
  if (env.GAIDE_SMOKE_SPEED) done("SPEED", smokeSpeed(c.overlay, Number(env.GAIDE_SMOKE_SPEED) || 10));
  if (env.GAIDE_SMOKE_SETUP && needs("SETUP", !!projects, "set GAIDE_PROJECTS_DIR to a throwaway folder")) {
    done("SETUP", smokeSetup({ dir: env.GAIDE_SMOKE_SETUP, guide: c.guide, projects: c.projects, views: c.guideViews, ax: c.ax, navigate: c.navigate, eventsFile: eventsFile("") }));
  }
  if (env.GAIDE_SMOKE_PLAN && needs("PLAN", !!projects && mock, "set GAIDE_PROJECTS_DIR and GAIDE_AI=mock")) {
    done("PLAN", smokePlan({ dir: env.GAIDE_SMOKE_PLAN, projects: c.projects, guide: c.guide, navigate: c.navigate, latestGuide: () => c.guideViews.latest }));
  }
  if (env.GAIDE_SMOKE_E2E && needs("E2E", !!projects && mock, "set GAIDE_PROJECTS_DIR and GAIDE_AI=mock")) {
    const dir = env.GAIDE_SMOKE_E2E;
    setTimeout(() => done("E2E", smokeE2E({ dir, guide: c.guide, projects: c.projects, views: c.guideViews, navigate: c.navigate, eventsFile: eventsFile(""), overlayShot: async (name) => {
        await wait(900); // the guide has walked over and the bubble is up
        const png = await c.overlay.picture();
        if (png) writeFileSync(join(dir, `${name}.png`), png);
      } })), 1500);
  }
  if (env.GAIDE_SMOKE_STARTER && needs("STARTER", !!projects, "set GAIDE_PROJECTS_DIR to a throwaway folder")) {
    const dir = env.GAIDE_SMOKE_STARTER;
    const lineMs = Number(env.GAIDE_STARTER_LINE_MS) || undefined;
    setTimeout(() => done("STARTER", smokeStarter({ dir, guide: c.guide, projects: c.projects, views: c.guideViews, navigate: c.navigate, lineMs, stopAt: env.GAIDE_STARTER_STOP_AT, everyCard: !!env.GAIDE_STARTER_SHOTS, look: env.GAIDE_STARTER_LOOK, python: env.GAIDE_STARTER_PYTHON, doTools: !!env.GAIDE_STARTER_DO_TOOLS, codingAi: env.GAIDE_STARTER_AI, overlayShot: async (name) => {
      await wait(1200); // the green check (650 ms), the old card out, the new one in
      const png = await c.overlay.picture();
      if (png) writeFileSync(join(dir, `${name}.png`), png);
    } })), 1500);
  }
  if (env.GAIDE_SMOKE_PICTURES && needs("PICTURES", !!projects, "set GAIDE_PROJECTS_DIR to a throwaway folder")) {
    const dir = env.GAIDE_SMOKE_PICTURES;
    setTimeout(() => done("PICTURES", smokePictures({ dir, db: c.db, projects: c.projects, navigate: c.navigate })), 1500);
  }
  if (env.GAIDE_SMOKE_LEARNER && needs("LEARNER", !!projects, "set GAIDE_PROJECTS_DIR to a throwaway folder")) {
    const dir = env.GAIDE_SMOKE_LEARNER;
    setTimeout(() => done("LEARNER", smokeLearner({ dir, db: c.db, projects: c.projects, guide: c.guide, overlay: c.overlay, views: c.guideViews, teach: c.teach, eventsFile: eventsFile(""), mode: env.GAIDE_SMOKE_MODE === "claude" ? "claude" : "hand", aiReady: () => c.ai.ready(), navigate: c.navigate, course: env.GAIDE_SMOKE_COURSE || undefined })), 1500);
  }
  if (env.GAIDE_SMOKE_AHEAD && needs("AHEAD", !!projects, "set GAIDE_PROJECTS_DIR to a throwaway folder")) {
    setTimeout(() => done("AHEAD", smokeAhead({ db: c.db, projects: c.projects, guide: c.guide, views: c.guideViews })), 1500);
  }
  if (env.GAIDE_SMOKE_TUTOR && needs("TUTOR", !!projects && mock, "set GAIDE_PROJECTS_DIR and GAIDE_AI=mock")) {
    const dir = env.GAIDE_SMOKE_TUTOR;
    setTimeout(() => done("TUTOR", smokeTutor({ dir, db: c.db, projects: c.projects, guide: c.guide, overlay: c.overlay, views: c.guideViews })), 1500);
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
  // The overlay: near the top of the screen, then in a corner (arrow, character and bubble flip to stay on screen).
  // Each shot is a 760×460 area around the target, big enough for the character beside it.
  const area = screen.getPrimaryDisplay().bounds;
  const shoot = (name: string, p: { x: number; y: number }) => {
    const x = Math.max(area.x, Math.min(area.x + area.width - 760, Math.round(p.x - 380)));
    const y = Math.max(area.y, Math.min(area.y + area.height - 460, Math.round(p.y - 200)));
    execFileSync("/usr/sbin/screencapture", ["-x", `-R${x},${y},760,460`, join(dir, name)]);
  };
  const top = { x: area.x + area.width / 2, y: area.y + 200 };
  await c.overlay.point(top, "This is the guide on your screen");
  await wait(250);
  shoot("character-walk-in.png", top);
  await wait(1300);
  shoot("overlay-top.png", top);
  const corner = { x: area.x + area.width - 20, y: area.y + area.height - 20 };
  const t0 = performance.now();
  await c.overlay.point(corner, "Near the corner, the bubble flips to stay on screen");
  console.log("SMOKE overlay point() returned in", Math.round(performance.now() - t0), "ms");
  await wait(1400);
  shoot("overlay-corner.png", corner);
  // The guide character: thinking, cheering for a passed step, then hopping on to the next target.
  c.overlay.think(true);
  await wait(700);
  shoot("character-think.png", corner);
  c.overlay.think(false);
  c.overlay.celebrate();
  await wait(500);
  shoot("character-cheer.png", corner);
  const left = { x: area.x + 260, y: area.y + 320 };
  await c.overlay.point(left, "Then it hops over to the next thing");
  await wait(550);
  shoot("character-hop.png", left);
  await wait(1300);
  shoot("character-point.png", left);
  // A short trip is walked; then pointing up at something high on the screen.
  const near = { x: left.x + 160, y: left.y + 40 };
  await c.overlay.point(near, "A short way: it walks");
  await wait(300);
  shoot("character-walk.png", near);
  await wait(1200);
  shoot("character-point-2.png", near);
  // Where you type (a text cursor): the guide stands below the line, so the text isn't covered.
  await c.overlay.point(near, "Type `npm run dev` here and press Return", { typing: true });
  await wait(1500);
  shoot("character-typing.png", near);
  const high = { x: area.x + 420, y: area.y + 30 };
  await c.overlay.point(high, "Something at the very top");
  await wait(1600);
  shoot("character-point-up.png", high);
  console.log("SMOKE character pointing CPU %", await cpu(3000));
  await c.overlay.point(near, "Nothing to click this time: it waves hello", { arrow: false });
  await wait(700);
  shoot("character-wave.png", near);
  // An app that isn't open: the guide goes to the way in (its Dock icon, or Spotlight when the Dock is hidden).
  const way = await new AxLocator(c.ax).opener("Terminal");
  console.log("SMOKE way into Terminal:", way ? `${way.text} at ${Math.round(way.tip.x)},${Math.round(way.tip.y)}` : "none (no Accessibility?)");
  if (way) {
    await c.overlay.point(way.tip, way.text);
    await wait(1600);
    shoot("character-opener.png", way.tip);
  }
  // The cursor on the character: it turns see-through. The cursor can't be moved from here, so the guide is: see
  // where the character stands for a target, then move the target by how far its body is from the cursor. A few
  // tries, because the character changes sides near the screen's edges.
  const mouse = screen.getCursorScreenPoint();
  let aim = { x: area.x + area.width / 2, y: area.y + area.height / 2 };
  for (let i = 0; i < 4 && !c.overlay.peeking.guy; i++) {
    await c.overlay.point(aim, "Where the cursor is, the guide turns see-through");
    await wait(1600);
    const body = c.overlay.peeking.zones.guy;
    if (!body) break;
    aim = { x: aim.x + mouse.x - (area.x + body.x + body.w / 2), y: aim.y + mouse.y - (area.y + body.y + body.h / 2) };
  }
  const p = c.overlay.peeking;
  console.log(p.zones.guy ? `SMOKE cursor on the character: ${p.guy} (false = the cursor is too near the screen's edge to stand there)` : "SMOKE see-through not checked (no character on screen)");
  shoot("character-see-through.png", mouse);
  // What the character costs while it just stands there (pointing relaxes to idle after 15 s), vs. nothing shown.
  await wait(6000);
  console.log("SMOKE character idle CPU %", await cpu(5000));
  c.overlay.hide();
  await wait(1500);
  console.log("SMOKE overlay hidden CPU %", await cpu(5000));
  console.log("SMOKE overlay screenshots saved");
}

/**
 * GAIDE_SMOKE_COPY=<dir>: the bubble's Copy button, clicked with the real mouse (it moves for a moment). A blank
 * window under the guide counts the clicks that reach it: a click on the button must copy and not reach it; a click
 * on the bubble's words must reach it (the guide never blocks clicks there). The clipboard is put back afterwards
 * (it is never printed or saved). Needs Accessibility permission for the app that runs it. Keep the mouse still while
 * it runs (about 10 s).
 */
async function smokeCopy(c: DevContext, dir: string) {
  mkdirSync(dir, { recursive: true });
  // The clipboard as it is now, read in full first (items from clipboard.read() can't be written back as they are).
  const saved = await Promise.all(
    (await clipboard.read()).map(async (item) => new ClipboardItem(Object.fromEntries(await Promise.all(item.types.map(async (t) => [t, await item.getType(t)] as const))))),
  );
  const tool = join(dir, "click");
  execFileSync("/usr/bin/swiftc", ["-O", join(app.getAppPath(), "scripts/click.swift"), "-o", tool]);
  // Run without blocking: the app must keep reading the cursor while the mouse moves and clicks, as it does for a real hand.
  const mouse = (what: "move" | "click", p: { x: number; y: number }) =>
    new Promise<string>((resolve) => execFile(tool, [what, String(Math.round(p.x)), String(Math.round(p.y))], { encoding: "utf8" }, (_e, out) => resolve(String(out).trim())));
  const home = screen.getCursorScreenPoint();
  const area = screen.getPrimaryDisplay().workArea;
  // Above other windows, under the guide (the overlay floats higher), and it takes a first click while inactive.
  const pad = new BrowserWindow({
    width: 960,
    height: 620,
    x: area.x + Math.round((area.width - 960) / 2),
    y: area.y + Math.round((area.height - 620) / 2),
    show: false,
    acceptFirstMouse: true,
    backgroundColor: "#26282b",
    title: "Gaide copy check",
  });
  pad.setAlwaysOnTop(true, "floating");
  try {
    await pad.loadURL(
      "data:text/html," +
        encodeURIComponent(
          `<body style="margin:0;height:100vh;background:#26282b;color:#999;font:13px -apple-system;padding:16px;box-sizing:border-box">Gaide copy check: clicks that reach this window are counted.<script>window.clicks=0;addEventListener("mousedown",()=>window.clicks++)</script></body>`,
        ),
    );
    pad.show();
    await wait(600);
    const clicks = () => pad.webContents.executeJavaScript("window.clicks") as Promise<number>;
    const b = pad.getBounds();
    const inside = (p: { x: number; y: number }) => p.x > b.x + 8 && p.x < b.x + b.width - 8 && p.y > b.y + 30 && p.y < b.y + b.height - 8;
    const shot = (name: string, p: { x: number; y: number }) =>
      execFileSync("/usr/sbin/screencapture", ["-x", `-R${Math.round(p.x - 300)},${Math.round(p.y - 170)},600,300`, join(dir, name)]);

    const command = `echo gaide-copy-check-${process.pid}`;
    const tip = { x: b.x + 260, y: b.y + 200 };
    await c.overlay.point(tip, "Paste the command here and press Return", { copy: { text: command } });
    await wait(1800); // the character walks in and the bubble pops in
    const d = screen.getDisplayNearestPoint(tip).bounds;
    const z = c.overlay.peeking.zones;
    if (!z.copy || !z.bubble) throw new Error("no Copy button on screen");
    const button = { x: d.x + z.copy.x + z.copy.w / 2, y: d.y + z.copy.y + z.copy.h / 2 };
    const words = { x: d.x + z.bubble.x + 22, y: d.y + z.bubble.y + 14 };
    if (!inside(button) || !inside(words)) throw new Error("the bubble isn't over the check window; nothing clicked");
    await clipboard.writeText("(not copied yet)");

    // The overlay page counts the presses that reach it, and says what is under the button's middle.
    const page = webContents.getAllWebContents().find((w) => w.getURL().includes("#/overlay"));
    const under = await page?.executeJavaScript(
      `window.__downs = 0; addEventListener("mousedown", () => window.__downs++, true);
       (() => {
         const e = document.elementFromPoint(${button.x - d.x}, ${button.y - d.y});
         const btn = document.querySelector(".guide-copy");
         const r = btn?.getBoundingClientRect();
         return JSON.stringify({ under: e ? e.tagName + "." + e.className : "nothing", button: r && [r.x, r.y, r.width, r.height].map(Math.round), pe: btn && getComputedStyle(btn).pointerEvents });
       })()`,
    );
    console.log("COPY in the overlay page:", under, "| zone:", JSON.stringify(z.copy));
    // A hand on the mouse can move it away again: try up to 3 times to have the cursor seen on the button.
    for (let i = 0; i < 3; i++) {
      await mouse("move", button);
      await wait(400);
      if (c.overlay.peeking.clickable) break;
      console.log("COPY the cursor wasn't seen on the button; trying again (keep the mouse still)");
    }
    const hover = c.overlay.peeking;
    console.log(`COPY on the button: the overlay takes clicks: ${hover.clickable} (should be true) | button lit: ${hover.copy} | bubble see-through: ${hover.bubble} (should be false)`);
    shot("copy-1-hover.png", button);
    await mouse("click", button);
    await wait(400);
    const copied = (await clipboard.readText()) === command;
    const reached1 = await clicks();
    console.log(`COPY clicked the button: clipboard has the command: ${copied} | copies: ${c.overlay.peeking.copies} | the click reached the window below: ${reached1 > 0} (should be false)`);
    console.log("COPY presses that reached the overlay page:", await page?.executeJavaScript("window.__downs"));
    shot("copy-2-copied.png", button);

    await mouse("move", words);
    await wait(400);
    const off = c.overlay.peeking;
    console.log(`COPY on the words: the overlay takes clicks: ${off.clickable} (should be false) | bubble see-through: ${off.bubble} (should be true)`);
    shot("copy-3-words.png", button);
    await mouse("click", words);
    await wait(400);
    const reached2 = (await clicks()) - reached1;
    console.log(`COPY clicked the words: the click reached the window below: ${reached2 > 0} (should be true)`);
    // A quick click: the mouse comes near the button, lands on it and clicks 40 ms later (the cursor is read faster
    // near the button, so the click must still be caught).
    await clipboard.writeText("(not copied yet)");
    const before3 = await clicks();
    await mouse("move", { x: button.x, y: button.y + 60 });
    await wait(250);
    console.log(`COPY near the button: the cursor is read every ${c.overlay.peeking.every} ms`);
    const t0 = performance.now();
    await mouse("move", button);
    while (!c.overlay.peeking.clickable && performance.now() - t0 < 500) await wait(2);
    console.log(`COPY clickable ${Math.round(performance.now() - t0)} ms after the mouse tool started (it moves the cursor, then exits)`);
    await mouse("move", { x: button.x, y: button.y + 60 });
    await wait(250);
    await mouse("click", button);
    await wait(400);
    const quickCopied = (await clipboard.readText()) === command;
    const quickThrough = (await clicks()) - before3;
    const quick = quickCopied && quickThrough === 0;
    console.log(`COPY quick click: copied: ${quickCopied} | let through to the window below: ${quickThrough > 0} | copies: ${c.overlay.peeking.copies}`);
    const pass = hover.clickable && copied && reached1 === 0 && !off.clickable && reached2 > 0 && quick;
    console.log(`COPY ${pass ? "PASS" : "FAIL"}`);
    // How a prompt for Claude Code looks (a screenshot only, with the mouse out of the way).
    await mouse("move", { x: b.x + 30, y: b.y + b.height - 30 });
    await c.overlay.point(tip, "Ask Claude Code to add the score board", { copy: { text: "Add a score board under the card table that shows wins and losses.", prompt: true } });
    await wait(1200);
    shot("copy-4-prompt.png", button);
  } finally {
    c.overlay.hide();
    pad.destroy();
    await mouse("move", home);
    clipboard.clear();
    if (saved.length) await clipboard.write(saved).catch((e: Error) => console.log("COPY couldn't put the clipboard back:", e.message));
    await wait(300);
  }
}

/**
 * GAIDE_SMOKE_SPACE=1: macOS sometimes leaves the guide's window on another Space (seen over a full-screen VS Code).
 * Here the window is taken off screen behind the guide's back; its page notices and the window must come back.
 */
async function smokeSpace(c: DevContext) {
  const area = screen.getPrimaryDisplay().workArea;
  await c.overlay.point({ x: area.x + area.width / 2, y: area.y + 300 }, "Checking that the guide comes back");
  await wait(1500);
  const win = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes("#/overlay"))!;
  const hidden = () => win.webContents.executeJavaScript("document.hidden") as Promise<boolean>;
  console.log("SPACE shown, page hidden:", await hidden());
  win.hide(); // what macOS does when it leaves the window elsewhere: out of sight, while the guide is still on
  const t0 = performance.now();
  while (!win.isVisible() && performance.now() - t0 < 4000) await wait(50);
  await wait(300);
  const back = win.isVisible() && !(await hidden());
  console.log(`SPACE taken off screen → back by itself: ${back} (${Math.round(performance.now() - t0)} ms)`);
  console.log(`SPACE ${back ? "PASS" : "FAIL"}`);
  c.overlay.hide();
  await wait(500);
}

/** Average CPU (% of one core) over `ms`, for the GPU process and all renderers, from Electron's own metrics. */
async function cpu(ms: number) {
  app.getAppMetrics(); // starts the measuring window
  await wait(ms);
  const out: Record<string, number> = {};
  for (const m of app.getAppMetrics()) out[m.type] = +((out[m.type] ?? 0) + m.cpu.percentCPUUsage).toFixed(1);
  return out;
}

/** GAIDE_BENCH_POINTING=<dir> [GAIDE_BENCH_ONLY=vscode,chrome.back]: pointing accuracy (docs/log/PLAN.md step 2). */
async function bench(c: DevContext, dir: string) {
  const helper = c.ax();
  if (!helper || !(await helper.hasPermission())) {
    console.log("BENCH no Accessibility permission for the app that launched this (System Settings → Privacy & Security → Accessibility)");
    return;
  }
  const rows = await runPointingBench(helper, c.overlay, dir, env.GAIDE_BENCH_ONLY?.split(","));
  console.log(`BENCH done: ${rows.filter((r) => r.hit?.onTarget).length}/${rows.length} on target, ${rows.filter((r) => r.found).length} found`);
}

/**
 * GAIDE_SMOKE_CARDCLICK=<dir>: the cursor card's guess choice and Done button, clicked with the real mouse (it moves
 * for a moment; keep your hand off it). Says whether each click reached the guide, and where the cursor was against
 * where the overlay thinks the button is. Needs Accessibility for the app that runs it.
 */
async function smokeCardClick(c: DevContext, dir: string) {
  mkdirSync(dir, { recursive: true });
  const tool = join(dir, "click");
  execFileSync("/usr/bin/swiftc", ["-O", join(app.getAppPath(), "scripts/click.swift"), "-o", tool]);
  const mouse = (what: "move" | "click", p: { x: number; y: number }) =>
    new Promise<string>((resolve) => execFile(tool, [what, String(Math.round(p.x)), String(Math.round(p.y))], { encoding: "utf8" }, (_e, out) => resolve(String(out).trim())));
  const home = screen.getCursorScreenPoint();
  const guesses: number[] = [];
  let dones = 0;
  c.overlay.onGuess = (i) => (guesses.push(i), true);
  c.overlay.onDone = () => void dones++;
  const area = screen.getPrimaryDisplay().bounds;
  const tip = { x: area.x + 300, y: area.y + 300 };
  try {
    await c.overlay.point(tip, "Run look.py", {
      card: {
        title: "Look at the data",
        n: 11,
        of: 37,
        say: "In VS Code's terminal, type this and press Return.",
        app: "VS Code",
        // GAIDE_CARDCLICK_NOTCH: no code on the card, so it hangs from the notch (cardHome.ts) and is clicked there.
        ...(env.GAIDE_CARDCLICK_NOTCH ? {} : { type: ".venv/bin/python look.py" }),
        guess: { about: "It counts each digit.", question: "What will the count show?", options: ["About the same", "Many more 1s", "Only some"], picked: null },
      },
    });
    await wait(2500);
    const page = webContents.getAllWebContents().find((w) => w.getURL().includes("#/overlay"));
    const z = c.overlay.peeking.zones;
    const d = screen.getDisplayNearestPoint(tip).bounds;
    // Where the page really drew the buttons (its own coordinates) against the zones the main process got.
    const real = await page?.executeJavaScript(`JSON.stringify({
      choices: [...document.querySelectorAll(".cc-pop .cc-choice")].map((b) => { const r = b.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round); }),
      done: (() => { const b = document.querySelector(".cc-pop .cc-done-btn"); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round); })(),
    })`);
    console.log("CARDCLICK zones:", JSON.stringify({ choices: z.choices, done: z.done }));
    console.log("CARDCLICK drawn:", real);
    // The card teaches in pages (feat/teach-better): Done is on the last one, after Next. A choice must be there.
    if (!z.choices.length) throw new Error("no choice zones");
    const mid = (r: { x: number; y: number; w: number; h: number }) => ({ x: d.x + r.x + r.w / 2, y: d.y + r.y + r.h / 2 });
    const drawn = JSON.parse(real ?? "{}") as { choices: number[][]; done: number[] | null };
    const drawnMid = (r: number[]) => ({ x: d.x + r[0] + r[2] / 2, y: d.y + r[1] + r[3] / 2 });
    // Without control of the real mouse (no Accessibility for this shell): a stand-in cursor, and the press sent to the
    // page itself. Tests all of Gaide's side; only macOS delivering the click is left out.
    if (env.GAIDE_CARDCLICK_FAKE) {
      const real = screen.getCursorScreenPoint.bind(screen);
      let fake: { x: number; y: number } | null = null;
      (screen as unknown as { getCursorScreenPoint: () => { x: number; y: number } }).getCursorScreenPoint = () => fake ?? real();
      await page?.executeJavaScript(`window.__downs = []; addEventListener("mousedown", (e) => window.__downs.push(e.target.className + "@" + e.clientX + "," + e.clientY), true)`);
      for (const [name, r] of [["choice 0", drawn.choices[0]], ["done", drawn.done!]] as const) {
        fake = drawnMid(r);
        await wait(300);
        console.log(`CARDCLICK (stand-in cursor) on ${name}: overlay takes clicks: ${c.overlay.peeking.clickable} | peek: choice ${c.overlay.peeking.choice}, done ${c.overlay.peeking.done}`);
        const local = { x: Math.round(r[0] + r[2] / 2), y: Math.round(r[1] + r[3] / 2) };
        page?.sendInputEvent({ type: "mouseDown", x: local.x, y: local.y, button: "left", clickCount: 1 });
        page?.sendInputEvent({ type: "mouseUp", x: local.x, y: local.y, button: "left", clickCount: 1 });
        await wait(600);
      }
      console.log("CARDCLICK presses the page got:", await page?.executeJavaScript("JSON.stringify(window.__downs)"));
      fake = null;
      console.log(`CARDCLICK guesses reached the guide: ${JSON.stringify(guesses)} | Done clicks: ${dones}`);
      console.log(`CARDCLICK ${guesses.length === 1 && dones === 1 ? "PASS" : "FAIL"} (stand-in cursor)`);
      return;
    }
    // Click where the button is drawn: that's where a learner clicks.
    const press = async (name: string, at: { x: number; y: number }) => {
      await mouse("move", at);
      await wait(400);
      console.log(`CARDCLICK cursor now ${JSON.stringify(screen.getCursorScreenPoint())}, aimed at ${JSON.stringify(at)}; display ${JSON.stringify(d)}; bubble zone ${JSON.stringify(c.overlay.peeking.zones.bubble)}; read every ${c.overlay.peeking.every} ms`);
      console.log(`CARDCLICK on ${name}: overlay takes clicks: ${c.overlay.peeking.clickable} | peek: choice ${c.overlay.peeking.choice}, done ${c.overlay.peeking.done}`);
      await mouse("click", at);
      await wait(600);
    };
    /** The first button drawn for `sel` on the card now, in screen points (null: none). */
    const drawnAt = async (sel: string) => {
      const r = (await page?.executeJavaScript(
        `(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round); })()`,
      )) as number[] | null;
      return r ? drawnMid(r) : null;
    };
    await press("choice 0", drawn.choices[0] ? drawnMid(drawn.choices[0]) : mid(z.choices[0]));
    // Next (the filled page button) until Done shows, then Done.
    for (let i = 0; i < 5; i++) {
      const done = await drawnAt(".cc-pop .cc-done-btn");
      if (done) {
        await press("done", done);
        break;
      }
      const next = await drawnAt(".cc-pop .cc-page-btn[data-primary]");
      if (!next) break;
      await press("next", next);
    }
    console.log(`CARDCLICK guesses reached the guide: ${JSON.stringify(guesses)} | Done clicks: ${dones}`);
    console.log(`CARDCLICK ${guesses.length === 1 && dones === 1 ? "PASS" : "FAIL"}`);
    // A picture of the overlay alone in notch mode (never the whole screen); the older check keeps its own.
    if (env.GAIDE_CARDCLICK_NOTCH) {
      const png = await c.overlay.picture();
      if (png) writeFileSync(join(dir, "card.png"), png);
    } else execFileSync("/usr/sbin/screencapture", ["-x", join(dir, "card.png")]);
  } finally {
    c.overlay.hide();
    await mouse("move", home);
    await wait(300);
  }
}
