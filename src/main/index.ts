// Main process: the menu bar icon and the windows.
// (Electron's "main process" is the hidden Node program; windows are separate "renderer" processes.)
import { app, BrowserWindow, clipboard, globalShortcut, ipcMain, Menu, nativeImage, nativeTheme, screen, shell, Tray } from "electron";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { APP_NAME, MODEL_ID } from "../shared/config.ts";
import type { AiView, AppStatus, Dial, GuideView, HintLevel, PlanEdit, PlanView, TeachView } from "../shared/ipc.ts";
import { anchorPoint } from "../shared/pointing.ts";
import { AxHelper } from "../core/ax.ts";
import { GuideDb } from "../core/db.ts";
import { TARGETS, type TargetName } from "../core/targets.ts";
import { AiService } from "./ai.ts";
import { GuideService } from "./guide.ts";
import { PlanService } from "./plan.ts";
import { TeachService } from "./teach.ts";
import { AskService } from "./ask.ts";
import { smokeAsk } from "./ask-smoke.ts";
import { smokeTeach } from "./teach-smoke.ts";
import { smokePlan } from "./plan-smoke.ts";
import { Overlay } from "./overlay.ts";
import { smokeSetup } from "./setup-smoke.ts";
import { runPointingBench } from "./pointing-bench.ts";
import { showHere } from "./windows.ts";

const ROOT = app.getAppPath(); // the project folder while developing
const fromRoot = (...p: string[]) => join(ROOT, ...p);
const preload = join(import.meta.dirname, "../preload/index.cjs");

let tray: Tray;
let popover: BrowserWindow | null = null;
let popoverHiddenAt = 0;
let overlay: Overlay;
let db: GuideDb;
let ax: AxHelper | null = null;
let guide: GuideService;
let ai: AiService;
let planner: PlanService;
let teach: TeachService;
let asker: AskService;
/** PRD §5.8: one global hotkey to ask about what's on screen. ⌥G ("guide"). */
const ASK_SHORTCUT = "Alt+G";
let planWin: BrowserWindow | null = null;
/** The latest guide view, for development checks. */
const guideViews: { latest: GuideView | null; onChange: ((v: GuideView) => void) | null } = { latest: null, onChange: null };

/** Development screenshots: PX_SMOKE=<dir> opens the popover, saves it as a PNG, and quits. */
const SMOKE_DIR = process.env.PX_SMOKE;

function load(win: BrowserWindow, route: string) {
  if (!app.isPackaged && process.env.ELECTRON_RENDERER_URL) {
    void win.loadURL(`${process.env.ELECTRON_RENDERER_URL}#/${route}`);
  } else {
    void win.loadFile(join(import.meta.dirname, "../renderer/index.html"), { hash: `/${route}` });
  }
}

// ---------- the popover (left-click the menu bar icon) ----------

const POPOVER = { width: 360, height: 520 };

/** Made (hidden) when the app starts, so it opens instantly. */
function createPopover() {
  popover = new BrowserWindow({
    ...POPOVER,
    show: false,
    frame: false,
    roundedCorners: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    vibrancy: "popover", // the frosted macOS look; follows light/dark mode by itself
    visualEffectState: "active",
    backgroundColor: "#00000000",
    webPreferences: { preload, sandbox: true, contextIsolation: true },
  });
  popover.on("blur", () => {
    if (!SMOKE_DIR) hidePopover();
  });
  load(popover, "popover");
}

/** Drops the popover down from the menu bar icon, kept on screen, fading in. */
function showPopover() {
  if (!popover) createPopover();
  const win = popover!;
  const b = tray.getBounds();
  const area = screen.getDisplayNearestPoint({ x: b.x, y: b.y }).workArea;
  const x = Math.min(Math.max(Math.round(b.x + b.width / 2 - POPOVER.width / 2), area.x + 8), area.x + area.width - POPOVER.width - 8);
  win.setPosition(x, Math.round(area.y + 6));
  win.setOpacity(0);
  showHere(win);
  let step = 0;
  const fade = setInterval(() => {
    step++;
    if (win.isDestroyed() || step >= 8) clearInterval(fade);
    if (!win.isDestroyed()) win.setOpacity(Math.min(1, step / 8));
  }, 16);
}

function hidePopover() {
  if (!popover?.isVisible()) return;
  popover.hide();
  popoverHiddenAt = Date.now();
}

function togglePopover() {
  if (popover?.isVisible()) return hidePopover();
  // Clicking the icon while the popover is open first takes focus away (which closes it): don't reopen.
  if (Date.now() - popoverHiddenAt < 300) return;
  showPopover();
}

// ---------- pointing ----------

/** The accessibility helper, started on first use. Null (with a reason logged) if it isn't built. */
function axHelper(): AxHelper | null {
  if (ax) return ax;
  try {
    // Packaged: the helper sits in Contents/Resources (it can't run from inside the app archive).
    ax = new AxHelper(app.isPackaged ? { helperPath: join(process.resourcesPath, "ax-helper") } : {});
  } catch (e) {
    console.error((e as Error).message);
  }
  return ax;
}

let hideTimer: NodeJS.Timeout | undefined;

/** Finds a named target and points at it for a few seconds (menu bar "Try pointing"). */
async function tryPointing(name: TargetName) {
  const helper = axHelper();
  if (!helper) return;
  if (!(await helper.hasPermission())) {
    await helper.requestPermission();
    return;
  }
  const t = TARGETS[name];
  // A demo from the menu: bring the app forward first (its windows may be on another desktop, where the
  // accessibility API can't see them). The real guide never switches apps for the user.
  if ((await helper.frontmost().catch(() => null))?.bundleId !== t.app.bundleId) {
    await helper.activate(t.app).catch(() => false);
    await new Promise((r) => setTimeout(r, 700));
  }
  const res = await helper.find(t.app, t.query, { limit: 1 }).catch(() => null);
  const el = res?.elements[0];
  if (!el?.frame) return void overlay.point(screen.getCursorScreenPoint(), `Couldn't find ${name} in ${t.appName}`);
  await overlay.point(anchorPoint(el.frame, t.anchor), `${t.appName}: ${el.title || el.description || el.role}`);
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => overlay.hide(), 4000);
}

// ---------- the plan window (picker + editor) ----------

function openPlanWindow() {
  if (planWin && !planWin.isDestroyed()) return showHere(planWin);
  planWin = new BrowserWindow({
    width: 820,
    height: 760,
    minWidth: 640,
    minHeight: 520,
    show: false,
    title: "Your project",
    titleBarStyle: "hiddenInset",
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#1e1e1e" : "#f6f6f6",
    webPreferences: { preload, sandbox: true, contextIsolation: true },
  });
  planWin.on("closed", () => (planWin = null));
  planWin.once("ready-to-show", () => planWin && showHere(planWin));
  load(planWin, "plan");
}

function sendPlanView(view: PlanView) {
  if (planWin && !planWin.isDestroyed()) planWin.webContents.send("plan:view", view);
}

// ---------- IPC ----------

function status(): AppStatus {
  return { appName: APP_NAME, version: app.getVersion(), model: MODEL_ID };
}

function registerIpc() {
  ipcMain.handle("status:get", () => status());
  ipcMain.handle("window:close", (e) => BrowserWindow.fromWebContents(e.sender)?.hide());
  ipcMain.handle("app:quit", () => app.quit());
  ipcMain.handle("guide:view", () => guide.view());
  ipcMain.handle("guide:start", (_e, name: string) => guide.startSetup(String(name ?? "")));
  ipcMain.handle("guide:resume", () => guide.resume());
  ipcMain.handle("guide:pause", () => guide.pause());
  ipcMain.handle("guide:skip", () => guide.skip());
  ipcMain.handle("guide:recheck", () => guide.recheck());
  ipcMain.handle("guide:github-user", (_e, name: string) => guide.setGithubUser(String(name ?? "")));
  ipcMain.handle("guide:reset", () => guide.reset());
  ipcMain.handle("guide:copy", (_e, text: string) => clipboard.writeText(String(text ?? "").slice(0, 4000)));
  ipcMain.handle("ask:view", () => asker.view());
  ipcMain.handle("ask:send", (_e, q: string) => asker.ask(String(q ?? "")));
  ipcMain.handle("ask:close", () => asker.hide());
  ipcMain.handle("teach:view", () => teach.view());
  ipcMain.handle("teach:dial", (_e, d: Dial) => teach.setDial(d === "ship" || d === "line" ? d : "big"));
  ipcMain.handle("teach:hint", (_e, level: HintLevel, question?: string) =>
    teach.askHint(level === "nudge" || level === "show" ? level : "hint", typeof question === "string" ? question.slice(0, 600) : undefined),
  );
  ipcMain.handle("teach:prompt", () => teach.writePrompt());
  ipcMain.handle("teach:predict", (_e, option: number) => teach.predict(Number(option)));
  ipcMain.handle("teach:explain-back", (_e, answer: string) => teach.explainBack(String(answer ?? "").slice(0, 1000)));
  ipcMain.handle("teach:dismiss", (_e, what: string) => {
    if (what === "explanation" || what === "hint" || what === "explainBack" || what === "stuck") teach.dismiss(what);
  });
  ipcMain.handle("plan:view", () => planner.view());
  ipcMain.handle("plan:live-url", (_e, url: string) => planner.setLiveUrl(String(url ?? "").slice(0, 300)));
  ipcMain.handle("plan:wrapup", () => planner.draftWrapUp());
  ipcMain.handle("plan:save-readme", (_e, overwrite: boolean) => planner.saveReadme(!!overwrite));
  ipcMain.handle("plan:ideas", (_e, profile, tweak) => planner.ideasFor(profile, typeof tweak === "string" ? tweak : undefined));
  ipcMain.handle("plan:pick", (_e, index: number) => planner.pick(Number(index)));
  ipcMain.handle("plan:new-ideas", () => planner.newIdeas());
  ipcMain.handle("plan:replan", (_e, milestoneId: string, note: string) => planner.replanAfter(String(milestoneId), String(note ?? "")));
  ipcMain.handle("plan:edit", (_e, edit: PlanEdit) => planner.edit(edit));
  ipcMain.handle("plan:open", () => openPlanWindow());
  ipcMain.handle("ai:view", () => ai.view());
  // The key arrives once, goes to the Keychain, and is never sent back to any window.
  ipcMain.handle("ai:save-key", (_e, key: string) => ai.saveKey(String(key ?? "")));
  ipcMain.handle("ai:delete-key", () => ai.deleteKey());
  ipcMain.handle("ai:set-provider", (_e, p: string) => ai.setProvider(p === "ollama" ? "ollama" : "gemini"));
  ipcMain.handle("ai:set-ollama-model", (_e, name: string) => ai.setOllamaModel(String(name ?? "")));
  ipcMain.handle("ai:speed-test", () => ai.runSpeedTest());
  ipcMain.handle("guide:accessibility-settings", () =>
    shell.openExternal("x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility"),
  );
}

function sendTeachView(view: TeachView) {
  if (popover && !popover.isDestroyed()) popover.webContents.send("teach:view", view);
}

function sendAiView(view: AiView) {
  if (popover && !popover.isDestroyed()) popover.webContents.send("ai:view", view);
}

function sendGuideView(view: GuideView) {
  guideViews.latest = view;
  guideViews.onChange?.(view);
  if (popover && !popover.isDestroyed()) popover.webContents.send("guide:view", view);
}

// ---------- start ----------

async function smoke(dir: string) {
  mkdirSync(dir, { recursive: true });
  showPopover();
  await new Promise((r) => setTimeout(r, 1500));
  const png = (await popover!.webContents.capturePage()).toPNG();
  writeFileSync(join(dir, "popover.png"), png);
  // Settings → AI (the popover opened at #/popover/settings).
  load(popover!, "popover/settings");
  await new Promise((r) => setTimeout(r, 1200));
  writeFileSync(join(dir, "settings.png"), (await popover!.webContents.capturePage()).toPNG());
  load(popover!, "popover");
  console.log("SMOKE tray at", JSON.stringify(tray.getBounds()));
  console.log("SMOKE database version", db.version, "app_started events", db.events({ kinds: ["app_started"] }).length);
  console.log("SMOKE popover saved:", join(dir, "popover.png"), png.length, "bytes");
  hidePopover();
  // The overlay, without the accessibility helper: point at the menu bar icon, then at the bottom-right corner
  // (the arrow and bubble must flip to stay on screen), screenshotting each with macOS's screencapture.
  const { execFileSync } = await import("node:child_process");
  const shoot = (name: string, p: { x: number; y: number }) =>
    execFileSync("/usr/sbin/screencapture", ["-x", `-R${Math.round(p.x - 330)},${Math.max(0, Math.round(p.y - 120))},460,200`, join(dir, name)]);
  const b = tray.getBounds();
  const icon = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  await overlay.point(icon, "This is the guide's menu bar icon");
  await new Promise((r) => setTimeout(r, 900));
  shoot("overlay-tray.png", icon);
  const area = screen.getPrimaryDisplay().bounds;
  const corner = { x: area.x + area.width - 20, y: area.y + area.height - 20 };
  const t0 = performance.now();
  await overlay.point(corner, "Near the corner, the bubble flips to stay on screen");
  console.log("SMOKE overlay point() returned in", Math.round(performance.now() - t0), "ms");
  await new Promise((r) => setTimeout(r, 900));
  shoot("overlay-corner.png", { x: corner.x - 100, y: corner.y - 60 });
  overlay.hide();
  console.log("SMOKE overlay screenshots saved");
  app.quit();
}

/** PX_BENCH_POINTING=<dir> [PX_BENCH_ONLY=vscode,chrome.back]: measure pointing, then quit. */
async function bench(dir: string) {
  const helper = axHelper();
  if (!helper || !(await helper.hasPermission())) {
    console.log("BENCH no Accessibility permission for the app that launched this (System Settings → Privacy & Security → Accessibility)");
    return app.quit();
  }
  const rows = await runPointingBench(helper, overlay, dir, process.env.PX_BENCH_ONLY?.split(","));
  const on = rows.filter((r) => r.hit?.onTarget).length;
  console.log(`BENCH done: ${on}/${rows.length} on target, ${rows.filter((r) => r.found).length} found`);
  app.quit();
}

// Development screenshots and benchmarks run beside a normal copy of the app.
const devRun = !!(SMOKE_DIR || process.env.PX_BENCH_POINTING || process.env.PX_SMOKE_SETUP || process.env.PX_SMOKE_SPEED || process.env.PX_SMOKE_PLAN || process.env.PX_SMOKE_TEACH || process.env.PX_SMOKE_RESUME || process.env.PX_SMOKE_ASK);
if (!devRun && !app.requestSingleInstanceLock()) app.quit();
else {
  app.on("window-all-closed", () => {}); // a menu bar app keeps running with no windows open
  app.on("will-quit", () => {
    globalShortcut.unregisterAll();
    guide?.stop();
    teach?.stop();
    ax?.close();
    db?.close();
  });
  void app.whenReady().then(() => {
    app.dock?.hide(); // menu bar only, no Dock icon
    if (process.env.PX_THEME === "light" || process.env.PX_THEME === "dark") nativeTheme.themeSource = process.env.PX_THEME;
    // PX_DB=<file> uses a throwaway database (development checks).
    const dataDir = app.getPath("userData");
    mkdirSync(dataDir, { recursive: true });
    db = new GuideDb(process.env.PX_DB ?? join(dataDir, "guide.db"));
    db.logEvent({ kind: "app_started", data: { version: app.getVersion() } });
    registerIpc();
    const icon = nativeImage.createFromPath(fromRoot("resources", "trayTemplate.png"));
    icon.setTemplateImage(true);
    tray = new Tray(icon);
    tray.setToolTip(APP_NAME);
    const byApp = new Map<string, TargetName[]>();
    for (const name of Object.keys(TARGETS) as TargetName[]) {
      const appName = TARGETS[name].appName;
      byApp.set(appName, [...(byApp.get(appName) ?? []), name]);
    }
    const menu = Menu.buildFromTemplate([
      { label: `${APP_NAME} ${app.getVersion()}`, enabled: false },
      { type: "separator" },
      { label: "Your Project…", click: () => openPlanWindow() },
      { label: "Ask About the Screen", accelerator: ASK_SHORTCUT, click: () => void asker.open() },
      {
        label: "Try Pointing",
        submenu: [...byApp].map(([appName, names]) => ({
          label: appName,
          submenu: names.map((n) => ({ label: n, click: () => void tryPointing(n) })),
        })),
      },
      { type: "separator" },
      { label: `Quit ${APP_NAME}`, role: "quit" },
    ]);
    // Left click: the popover. Right click: the text menu.
    tray.on("click", togglePopover);
    tray.on("right-click", () => {
      hidePopover();
      tray.popUpContextMenu(menu);
    });
    createPopover();
    overlay = new Overlay(preload, load);
    overlay.create();
    guide = new GuideService(db, overlay, axHelper, sendGuideView, process.env.PX_DB ? join(dirname(process.env.PX_DB), "claude-events.jsonl") : join(dataDir, "claude-events.jsonl"));
    ai = new AiService(db, (v) => {
      sendAiView(v);
      if (planner) sendPlanView(planner.view()); // "AI ready" shows in the picker too
    });
    void ai.init();
    planner = new PlanService({
      db,
      ai: ai.client,
      aiReady: () => ai.ready(),
      send: sendPlanView,
      changed: (projectId) => void guide.planChanged(projectId),
      setLiveUrl: (url) => guide.setLiveUrl(url),
    });
    teach = new TeachService({ db, ai: ai.client, aiReady: () => ai.ready(), guide, send: sendTeachView });
    asker = new AskService({
      preload,
      load,
      ax: axHelper,
      ai: ai.client,
      aiReady: () => ai.ready(),
      db,
      plan: () => guide.activePlan(),
      step: () => {
        const id = guide.view().run?.current?.id;
        return guide.activePlan()?.milestones.flatMap((m) => m.steps).find((s) => s.id === id) ?? null;
      },
      dial: () => teach.dial(),
    });
    if (!globalShortcut.register(ASK_SHORTCUT, () => void asker.toggle())) console.error(`Couldn't register ${ASK_SHORTCUT} (another app uses it)`);
    if (!devRun || process.env.PX_SMOKE_RESUME) setTimeout(() => void guide.resumeIfGuiding(), 800);
    // PX_SMOKE_RESUME=1 (with PX_DB): report where the guide picked up, then quit.
    if (process.env.PX_SMOKE_RESUME && process.env.PX_DB) {
      setTimeout(() => {
        const v = guide.view();
        console.log("RESUME started:", v.started, "| step:", v.run?.current?.title ?? "(none)", "| done:", v.run?.steps.filter((x) => x.status !== "todo").length);
        app.quit();
      }, 5000);
    }
    if (SMOKE_DIR) void smoke(SMOKE_DIR);
    if (process.env.PX_BENCH_POINTING) void bench(process.env.PX_BENCH_POINTING);
    if (process.env.PX_SMOKE_PLAN && process.env.PX_DB && process.env.PX_PROJECTS_DIR && process.env.PX_AI === "mock") {
      void smokePlan({
        dir: process.env.PX_SMOKE_PLAN,
        planner,
        guide,
        open: () => (openPlanWindow(), planWin!),
        latestGuide: () => guideViews.latest,
      })
        .catch((e) => console.log("PLAN failed:", (e as Error).message))
        .finally(() => app.quit());
    }
    if (process.env.PX_SMOKE_TEACH && process.env.PX_DB && process.env.PX_PROJECTS_DIR && process.env.PX_AI === "mock") {
      void smokeTeach({
        dir: process.env.PX_SMOKE_TEACH,
        db,
        planner,
        guide,
        teach,
        popover: () => (showPopover(), popover!),
        eventsFile: join(dirname(process.env.PX_DB), "claude-events.jsonl"),
      })
        .catch((e) => console.log("TEACH failed:", (e as Error).message))
        .finally(() => app.quit());
    }
    if (process.env.PX_SMOKE_ASK && process.env.PX_DB && process.env.PX_AI === "mock") {
      const dir = process.env.PX_SMOKE_ASK;
      setTimeout(() => {
        void smokeAsk({ dir, asker, win: () => asker.window() })
          .catch((e) => console.log("ASK failed:", (e as Error).message))
          .finally(() => app.quit());
      }, 1500);
    }
    // PX_SMOKE_SPEED=ollama: the in-app speed test with the local model (no key involved), then quit.
    if (process.env.PX_SMOKE_SPEED === "ollama" && process.env.PX_DB) {
      ai.setProvider("ollama");
      void ai.runSpeedTest().then(() => {
        console.log("SPEED", JSON.stringify(ai.view().lastSpeed));
        console.log("SPEED ai_call events", db.events({ kinds: ["ai_call"] }).length);
        app.quit();
      });
    }
    if (process.env.PX_SMOKE_SETUP && !(process.env.PX_DB && process.env.PX_PROJECTS_DIR)) {
      console.log("SETUP refused: set PX_DB and PX_PROJECTS_DIR to throwaway paths");
      app.quit();
    } else if (process.env.PX_SMOKE_SETUP) {
      void smokeSetup({
        dir: process.env.PX_SMOKE_SETUP,
        guide,
        views: guideViews,
        ax: axHelper,
        showPopover: () => (showPopover(), popover!),
        eventsFile: join(dirname(process.env.PX_DB!), "claude-events.jsonl"),
      })
        .catch((e) => console.log("SETUP failed:", (e as Error).message))
        .finally(() => app.quit());
    }
  });
}
