// Main process: the app window, the menus, and the services behind them.
// (Electron's "main process" is the hidden Node program; windows are separate "renderer" processes.)
import { app, BrowserWindow, clipboard, dialog, globalShortcut, ipcMain, Menu, nativeTheme, screen, shell, systemPreferences, type MenuItemConstructorOptions } from "electron";
import { execFile } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { AxHelper } from "../core/ax.ts";
import { GuideDb } from "../core/db.ts";
import { TARGETS, type TargetName } from "../core/targets.ts";
import { APP_NAME, DEFAULT_MODEL_ID } from "../shared/config.ts";
import type { AppStatus, Dial, GuideView, HintLevel, PlanEdit } from "../shared/ipc.ts";
import { anchorPoint } from "../shared/pointing.ts";
import { AiService } from "./ai.ts";
import { AskService } from "./ask.ts";
import { eventsFile, isDevRun, runDevChecks, throwawayDb } from "./dev.ts";
import { guideAssets } from "./guide-assets.ts";
import { GuideService } from "./guide.ts";
import { Overlay } from "./overlay.ts";
import { ProjectService } from "./projects.ts";
import { TeachService } from "./teach.ts";
import { EditorTerminal } from "./editorTerminal.ts";

const preload = join(import.meta.dirname, "../preload/index.cjs");

// If whatever was reading Gaide's log goes away (a closed terminal, a broken pipe), writing to it fails. That must
// never surface as an error dialog or keep the app from quitting, so those write errors are dropped.
for (const stream of [process.stdout, process.stderr]) stream.on("error", () => {});
// An error nothing caught is logged, not shown in Electron's error box: that box blocks everything (even quitting)
// until it's clicked away, and it means nothing to the person using Gaide.
process.on("uncaughtException", (err) => console.error("Uncaught error in the main process:", err));
process.on("unhandledRejection", (err) => console.error("Unhandled rejection in the main process:", err));

/** PRD §5.8: one global hotkey to ask about what's on screen. ⌥G ("guide"). */
const ASK_SHORTCUT = "Alt+G";

let mainWin: BrowserWindow | null = null;
let quitting = false;
let overlay: Overlay;
let db: GuideDb;
let ax: AxHelper | null = null;
let guide: GuideService;
let ai: AiService;
let projects: ProjectService;
let teach: TeachService;
let editorTerminal: EditorTerminal | null = null;
let asker: AskService;
/** "<project>:<steps done>" as last sent, so Home and the plan refresh only when progress really changes. */
let lastProgress = "";
/** The latest guide view, for development checks. */
const guideViews: { latest: GuideView | null; onChange: ((v: GuideView) => void) | null } = { latest: null, onChange: null };

function load(win: BrowserWindow, route: string) {
  if (!app.isPackaged && process.env.ELECTRON_RENDERER_URL) {
    void win.loadURL(`${process.env.ELECTRON_RENDERER_URL}#/${route}`);
  } else {
    void win.loadFile(join(import.meta.dirname, "../renderer/index.html"), { hash: `/${route}` });
  }
}

/** Sends a view to every window that shows it (the main window, the ⌥G panel). The overlay ignores them. */
function broadcast(channel: string, view: unknown) {
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send(channel, view);
}

// ---------- the main window ----------

/** Where the window was last time, if that's still on a connected display. */
function savedBounds(): Electron.Rectangle | null {
  try {
    const b = JSON.parse(db.getState("window.bounds") ?? "null") as Electron.Rectangle | null;
    if (!b || b.width < 860 || b.height < 580) return null;
    const onScreen = screen.getAllDisplays().some((d) => {
      const a = d.workArea;
      return b.x < a.x + a.width - 100 && b.x + b.width > a.x + 100 && b.y >= a.y - 10 && b.y < a.y + a.height - 100;
    });
    return onScreen ? b : null;
  } catch {
    return null;
  }
}

function createMainWindow() {
  const area = screen.getPrimaryDisplay().workAreaSize;
  const saved = isDevRun ? null : savedBounds();
  const win = new BrowserWindow({
    ...(saved ?? {}),
    width: saved?.width ?? Math.min(1180, area.width - 80),
    height: saved?.height ?? Math.min(800, area.height - 60),
    minWidth: 860,
    minHeight: 580,
    show: false,
    title: APP_NAME,
    titleBarStyle: "hiddenInset",
    trafficLightPosition: { x: 18, y: 18 },
    vibrancy: "sidebar", // the frosted sidebar; the content area paints its own background
    visualEffectState: "followWindow",
    backgroundColor: "#00000000",
    // Development checks screenshot the window while it's behind others: keep it drawing (and animating) there.
    webPreferences: { preload, sandbox: true, contextIsolation: true, backgroundThrottling: !isDevRun },
  });
  // Closing the window keeps Gaide running (the arrow may still be guiding); ⌘Q quits.
  win.on("close", (e) => {
    if (!quitting && !isDevRun) {
      e.preventDefault();
      win.hide();
    }
  });
  win.on("closed", () => (mainWin = null));
  // Remember size and position (a moment after the last move, not on every pixel).
  let boundsTimer: NodeJS.Timeout | undefined;
  const remember = () => {
    clearTimeout(boundsTimer);
    boundsTimer = setTimeout(() => {
      if (!win.isDestroyed() && !win.isFullScreen() && !isDevRun) db.setState("window.bounds", JSON.stringify(win.getNormalBounds()));
    }, 400);
  };
  win.on("resize", remember);
  win.on("move", remember);
  win.once("ready-to-show", () => win.show());
  // Links in the app (a live site, GitHub) open in the browser, never inside Gaide.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e, url) => {
    if (!url.startsWith("file:") && !url.startsWith(process.env.ELECTRON_RENDERER_URL ?? "file:")) e.preventDefault();
  });
  load(win, "home");
  mainWin = win;
  return win;
}

function showMain(route?: string) {
  const win = mainWin && !mainWin.isDestroyed() ? mainWin : createMainWindow();
  if (route) win.webContents.send("app:navigate", route);
  win.show();
  win.focus();
  return win;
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

const ACCESSIBILITY_PANE = "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility";
/** The packaged app's id (scripts/package.ts): the name macOS keeps its Accessibility switch under. */
const BUNDLE_ID = "com.daviddeng.gaide";

/** Opens System Settings at Privacy & Security → Accessibility, with Gaide in the list (macOS adds it when asked). */
async function openAccessibilityPane() {
  await axHelper()?.requestPermission().catch(() => false);
  await shell.openExternal(ACCESSIBILITY_PANE);
}

/**
 * "Fix It": after an update the app's signature changes, and macOS keeps the old switch, on, but no longer for this
 * Gaide. tccutil takes away Gaide's own entry (only Gaide's: no password needed); then Gaide asks again, which adds
 * a fresh one, and System Settings opens on it. The learner turns the new switch on. In a development run the
 * permission belongs to the app that started it (Terminal), so nothing is reset.
 */
async function fixAccessibility(): Promise<boolean> {
  if (app.isPackaged) {
    await new Promise<void>((resolve) => execFile("/usr/bin/tccutil", ["reset", "Accessibility", BUNDLE_ID], () => resolve()));
  }
  await openAccessibilityPane();
  return app.isPackaged;
}

/** The apps a development run is usually started from, by the id macOS gives the launching app. */
const LAUNCHERS: Record<string, string> = {
  "com.microsoft.VSCode": "Visual Studio Code",
  "com.apple.Terminal": "Terminal",
  "com.googlecode.iterm2": "iTerm",
  "com.anthropic.claudefordesktop": "Claude",
  "com.todesktop.230313mzl4w4u92": "Cursor",
};

/**
 * Whose switch it is in System Settings: Gaide's, or in a development run the app that started it (macOS gives the
 * permission to that app, not to Electron).
 */
function accessibilityOwner(): string {
  if (app.isPackaged) return APP_NAME;
  const id = process.env.__CFBundleIdentifier ?? "";
  return LAUNCHERS[id] ?? (id || "the app that started Gaide");
}

let demoTimer: NodeJS.Timeout | undefined;

/** Guide → Test the Arrow: finds a named target and points at it for a few seconds. */
async function tryPointing(name: TargetName) {
  const helper = axHelper();
  if (!helper) return;
  if (!(await helper.hasPermission())) {
    await helper.requestPermission();
    return;
  }
  const t = TARGETS[name];
  // A demo: bring the app forward first (its windows may be on another desktop, where the accessibility API
  // can't see them). The guide itself never switches apps for the learner.
  if ((await helper.frontmost().catch(() => null))?.bundleId !== t.app.bundleId) {
    await helper.activate(t.app).catch(() => false);
    await new Promise((r) => setTimeout(r, 700));
  }
  const el = (await helper.find(t.app, t.query, { limit: 1 }).catch(() => null))?.elements[0];
  if (!el?.frame) await overlay.point(screen.getCursorScreenPoint(), `Couldn't find ${name} in ${t.appName}`, { arrow: false });
  else await overlay.point(anchorPoint(el.frame, t.anchor), `${t.appName}: ${el.title || el.description || el.role}`);
  clearTimeout(demoTimer);
  demoTimer = setTimeout(() => overlay.hide(), 4000);
}

// ---------- menus ----------

function buildMenu() {
  const byApp = new Map<string, TargetName[]>();
  for (const name of Object.keys(TARGETS) as TargetName[]) {
    const appName = TARGETS[name].appName;
    byApp.set(appName, [...(byApp.get(appName) ?? []), name]);
  }
  const template: MenuItemConstructorOptions[] = [
    {
      label: APP_NAME,
      submenu: [
        { role: "about" },
        { type: "separator" },
        { label: "Settings…", accelerator: "CmdOrCtrl+,", click: () => showMain("settings") },
        { type: "separator" },
        { role: "hide" },
        { role: "hideOthers" },
        { role: "unhide" },
        { type: "separator" },
        { role: "quit" },
      ],
    },
    {
      label: "File",
      submenu: [
        { label: "New Project…", accelerator: "CmdOrCtrl+N", click: () => showMain("new") },
        { type: "separator" },
        { role: "close" },
      ],
    },
    { role: "editMenu" }, // copy and paste in text fields need it
    {
      label: "Guide",
      submenu: [
        { label: "Start or Continue Guiding", accelerator: "CmdOrCtrl+Return", click: () => void guide.resume() },
        { label: "Pause Guiding", accelerator: "CmdOrCtrl+.", click: () => guide.pause() },
        { type: "separator" },
        { label: "Ask About the Screen", accelerator: ASK_SHORTCUT, click: () => void asker.open() },
        { type: "separator" },
        {
          label: "Test the Arrow",
          submenu: [...byApp].map(([appName, names]) => ({
            label: appName,
            submenu: names.map((n) => ({ label: n, click: () => void tryPointing(n) })),
          })),
        },
      ],
    },
    {
      label: "View",
      submenu: app.isPackaged
        ? [{ role: "togglefullscreen" }]
        : [{ role: "reload" }, { role: "toggleDevTools" }, { type: "separator" }, { role: "togglefullscreen" }],
    },
    { role: "windowMenu" },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ---------- the accent colour ----------

/** The accent colour from System Settings → Appearance, as #rrggbb (system blue if it can't be read). */
function accent(): string {
  try {
    const hex = systemPreferences.getAccentColor(); // "rrggbbaa", already right for light or dark mode
    return /^[0-9a-f]{6}/i.test(hex) ? `#${hex.slice(0, 6)}` : "";
  } catch {
    return "";
  }
}

// ---------- IPC ----------

function status(): AppStatus {
  return { appName: APP_NAME, version: app.getVersion(), model: ai?.view().model ?? DEFAULT_MODEL_ID };
}

/** Every channel the windows can call. Arguments from a window are checked or coerced here. */
function registerIpc() {
  const str = (v: unknown, max = 2000) => String(v ?? "").slice(0, max);
  ipcMain.handle("status:get", () => status());
  ipcMain.handle("app:accent", () => accent());
  ipcMain.handle("guide:assets", () => guideAssets());
  ipcMain.on("overlay:zones", (e, zones: unknown) => overlay.setZones(e.sender, zones));
  ipcMain.handle("overlay:copy", (e) => overlay.copy(e.sender));
  ipcMain.handle("overlay:guess", (e, choice: unknown) => overlay.guess(e.sender, choice));
  ipcMain.handle("overlay:done", (e) => overlay.done(e.sender));
  ipcMain.handle("overlay:tutor", (e, action) => overlay.tutor(e.sender, action));
  ipcMain.on("overlay:release", (e) => overlay.release(e.sender));
  ipcMain.on("overlay:drag", (e, on: unknown) => overlay.drag(e.sender, on === true));
  ipcMain.on("overlay:hidden", (e) => overlay.showAgain(e.sender));

  ipcMain.handle("projects:home", () => projects.home());
  ipcMain.handle("projects:skills", () => projects.skills());
  ipcMain.handle("projects:open", (_e, id: unknown) => projects.open(str(id, 100)));
  ipcMain.handle("projects:remove", (_e, id: unknown) => projects.remove(str(id, 100)));
  ipcMain.handle("projects:start-setup", () => projects.startSetupOnly());
  ipcMain.handle("projects:start-starter", () => projects.startStarter());
  ipcMain.handle("projects:test-report", async (e) => {
    const r = projects.testReport(app.getVersion());
    if (!r) return "Open a project first: the report is about the project you have open.";
    const day = new Date().toISOString().slice(0, 10);
    const name = `Gaide test report - ${r.title.replace(/[/:\\]+/g, "-").slice(0, 60)} - ${day}.md`;
    // A save panel (not a silent write) so macOS doesn't ask for Desktop access, and the tester sees where it goes.
    const win = BrowserWindow.fromWebContents(e.sender);
    const opts = { defaultPath: join(app.getPath("desktop"), name), filters: [{ name: "Markdown", extensions: ["md"] }] };
    const pick = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts);
    if (pick.canceled || !pick.filePath) return "";
    writeFileSync(pick.filePath, r.text);
    shell.showItemInFolder(pick.filePath);
    return `Saved ${pick.filePath.split("/").pop()}. Read it, then send it to the person testing Gaide with you.`;
  });

  ipcMain.handle("guide:view", () => guide.view());
  ipcMain.handle("guide:start", () => guide.resume());
  ipcMain.handle("guide:pause", () => guide.pause());
  ipcMain.handle("guide:skip", () => guide.skipClicked());
  ipcMain.handle("guide:confirm", () => guide.confirmClicked());
  ipcMain.handle("guide:recheck", () => guide.recheck());
  ipcMain.handle("guide:github-user", (_e, name: unknown) => guide.setGithubUser(str(name, 100)));
  ipcMain.handle("guide:copy", (_e, text: unknown) => clipboard.writeText(str(text, 4000)));
  ipcMain.handle("guide:reveal", () => guide.reveal());
  ipcMain.handle("guide:guess", (_e, choice: unknown) => typeof choice === "number" && guide.guess(choice));
  ipcMain.handle("guide:do-setup", (_e, always: unknown) => guide.doSetup(always === true));
  ipcMain.handle("guide:stop-auto-setup", () => guide.stopAutoSetup());
  ipcMain.handle("guide:set-look", (_e, look: unknown) => guide.setLook(look));
  ipcMain.handle("guide:check-accessibility", () => guide.checkAccessibility());
  ipcMain.handle("guide:accessibility-settings", () => openAccessibilityPane());
  ipcMain.handle("guide:fix-accessibility", () => fixAccessibility());
  ipcMain.handle("guide:accessibility-owner", () => accessibilityOwner());

  ipcMain.handle("plan:view", () => projects.view());
  ipcMain.handle("plan:ideas", (_e, profile, tweak: unknown) => projects.ideasFor(profile, typeof tweak === "string" ? tweak.slice(0, 300) : undefined));
  ipcMain.handle("plan:set-mode", (_e, mode: unknown) => projects.setMode(mode));
  ipcMain.handle("plan:pick", (_e, index: unknown, mode: unknown) => projects.pick(Number(index), mode === "claude" ? "claude" : "hand"));
  ipcMain.handle("plan:resumeWriting", () => projects.resumeWriting());
  ipcMain.handle("plan:preview", (_e, i: unknown) => projects.previewFor(Number(i)));
  ipcMain.handle("plan:pickCourse", (_e, id: unknown, mode: unknown) => projects.pickCourse(String(id), mode === "claude" ? "claude" : "hand"));
  ipcMain.handle("plan:new-ideas", () => projects.newIdeas());
  ipcMain.handle("plan:replan", (_e, milestoneId: unknown, note: unknown) => projects.replanAfter(str(milestoneId, 100), str(note, 500)));
  ipcMain.handle("plan:startChapter", () => projects.startChapter());
  ipcMain.handle("plan:edit", (_e, edit: PlanEdit) => projects.edit(edit));
  ipcMain.handle("plan:coding-ai", (_e, id: unknown) => projects.setCodingAi(str(id, 20)));
  ipcMain.handle("plan:live-url", (_e, url: unknown) => projects.setLiveUrl(str(url, 300)));

  ipcMain.handle("teach:view", () => teach.view());
  ipcMain.handle("teach:dial", (_e, d: Dial) => teach.setDial(d === "ship" || d === "line" ? d : "big"));
  ipcMain.handle("teach:hint", (_e, level: HintLevel, question?: unknown) =>
    teach.askHint(level === "nudge" || level === "show" ? level : "hint", typeof question === "string" ? question.slice(0, 600) : undefined),
  );
  ipcMain.handle("teach:prompt", () => teach.writePrompt());
  ipcMain.handle("teach:predict", (_e, option: unknown) => teach.predict(Number(option)));
  ipcMain.handle("teach:turn-guess", (_e, option: unknown) => teach.turnGuess(option === "not sure" ? "not sure" : Number(option)));
  ipcMain.handle("teach:show-me", (_e, what: unknown) => teach.showMe(what === "guess" || what === "review" ? what : "live"));
  ipcMain.handle("teach:review-ok", () => teach.reviewOk());
  ipcMain.handle("teach:decide-pick", (_e, row: unknown, option: unknown) => teach.decidePick(Number(row), Number(option)));
  ipcMain.handle("teach:decide-text", (_e, text: unknown) => teach.decideText(str(text, 4000)));
  ipcMain.handle("teach:decide-gaide", () => teach.decideGaide());
  ipcMain.handle("teach:follow", (_e, on: unknown) => teach.setFollow(on === true));
  ipcMain.handle("teach:explain-back", (_e, answer: unknown) => teach.explainBack(str(answer, 1000)));
  ipcMain.handle("teach:dismiss", (_e, what: unknown) => {
    if (what === "explanation" || what === "hint" || what === "explainBack" || what === "stuck") teach.dismiss(what);
  });

  ipcMain.handle("ask:view", () => asker.view());
  ipcMain.handle("ask:send", (_e, q: unknown) => asker.ask(str(q, 600)));
  ipcMain.handle("ask:close", () => asker.hide());

  ipcMain.handle("ai:view", () => ai.view());
  // The key arrives once, goes to the Keychain, and is never sent back to any window.
  ipcMain.handle("ai:save-key", (_e, key: unknown) => ai.saveKey(str(key, 500)));
  ipcMain.handle("ai:delete-key", () => ai.deleteKey());
  ipcMain.handle("ai:set-gemini-model", (_e, name: unknown) => ai.setGeminiModel(str(name, 100)));
}

// ---------- start ----------

// Development checks run beside a normal copy of the app; a second normal copy just brings the first one forward.
if (!isDevRun && !app.requestSingleInstanceLock()) app.quit();
else {
  app.setName(APP_NAME);
  app.on("second-instance", () => showMain());
  app.on("activate", () => showMain()); // clicking the Dock icon
  app.on("before-quit", () => (quitting = true));
  app.on("window-all-closed", () => {}); // keeps running for the overlay; ⌘Q quits
  app.on("will-quit", () => {
    // Each on its own: one part failing to stop must not leave the rest (the helper process, the database) open.
    const steps = [() => globalShortcut.unregisterAll(), () => guide?.stop(), () => teach?.stop(), () => editorTerminal?.stop(), () => ax?.close(), () => db?.close()];
    for (const step of steps) {
      try {
        step();
      } catch (err) {
        console.error("While quitting:", err);
      }
    }
  });
  void app.whenReady().then(() => {
    if (process.env.GAIDE_THEME === "light" || process.env.GAIDE_THEME === "dark") nativeTheme.themeSource = process.env.GAIDE_THEME;
    const dataDir = app.getPath("userData");
    mkdirSync(dataDir, { recursive: true });
    db = new GuideDb(throwawayDb ?? join(dataDir, "guide.db"));
    db.logEvent({ kind: "app_started", data: { version: app.getVersion() } });
    registerIpc();

    overlay = new Overlay(preload, load);
    overlay.create();
    guide = new GuideService(
      db,
      overlay,
      axHelper,
      (v) => {
        guideViews.latest = v;
        guideViews.onChange?.(v);
        broadcast("guide:view", v);
        // Steps finished while guiding change the progress shown on Home, in the sidebar and on the Plan tab.
        const progress = v.run ? `${v.run.projectId}:${v.run.steps.filter((s) => s.status !== "todo").length}` : "";
        if (progress !== lastProgress) {
          lastProgress = progress;
          projects?.push();
        }
      },
      eventsFile(dataDir),
    );
    // The bubble's own button, when it isn't Copy: "Show me" (the full help again) or "Do it for me" (the learner's yes to a setup step).
    overlay.onAction = (action) => void (action === "show" ? guide.reveal() : guide.doSetup());
    overlay.onGuess = (choice) => guide.guess(choice);
    overlay.onDone = () => void guide.doneClicked();
    overlay.onTutor = (action) => {
      if (action === "line") return void guide.showLine();
      // Decide at levels 2 and 3: the request is typed in Gaide's window, at the step.
      if (action === "decide-open") {
        const id = projects?.view().plan?.id;
        return void showMain(id ? `project/${id}/now` : undefined);
      }
      // The picture on the card, to play with: Gaide's window at the Ideas page, at that idea.
      if (action === "picture-try") {
        const id = teach?.view().picture?.id;
        if (id) showMain(`ideas/${id}`);
      }
      // The permission is off: System Settings at Accessibility, and Gaide's window at its three-step help.
      if (action === "permission") {
        const id = projects?.view().plan?.id;
        showMain(id ? `project/${id}/now` : undefined);
        return void openAccessibilityPane();
      }
      // "See it": Gaide's window, at the active project's step, where the interactive picture is.
      if (action === "see") {
        const id = projects?.view().plan?.id;
        return void showMain(id ? `project/${id}/now` : undefined);
      }
      teach?.tutorAction(action);
    };
    ai = new AiService(db, !!throwawayDb, (v) => {
      broadcast("ai:view", v);
      if (projects) projects.push(); // "AI ready" shows on the home page and in the picker
    });
    // Once the key is read: a course left half-written when Gaide quit goes on being written.
    void ai.init().then(() => projects?.resumeWriting());
    projects = new ProjectService({
      db,
      ai: ai.client,
      aiReady: () => ai.ready(),
      sendPlan: (v) => broadcast("plan:view", v),
      sendHome: (v) => broadcast("projects:home", v),
      changed: (projectId) => void guide.planChanged(projectId),
      removed: () => guide.reset(),
      setLiveUrl: (url) => guide.setLiveUrl(url),
      // A development run keeps its pictures next to its throwaway database, never with the real ones.
      picturesDir: join(throwawayDb ? dirname(throwawayDb) : dataDir, "pictures"),
    });
    // Not in development checks: they must leave the editor on this Mac as it is.
    // While guiding, it also puts Gaide's helper into VS Code (and Cursor) when it isn't there yet (David said yes, 2026-11-17).
    if (!isDevRun) editorTerminal = new EditorTerminal(app.isPackaged ? { helperDir: join(process.resourcesPath, "gaide-vscode") } : {});
    teach = new TeachService({ db, ai: ai.client, aiReady: () => ai.ready(), guide, send: (v) => broadcast("teach:view", v), thinking: (on) => overlay.think(on), ax: axHelper, editor: editorTerminal ?? undefined });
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
      checkNow: () => guide.view().run?.current?.detail,
      dial: () => teach.dial(),
      thinking: (on) => overlay.think(on),
    });
    if (!globalShortcut.register(ASK_SHORTCUT, () => void asker.toggle())) console.error(`Couldn't register ${ASK_SHORTCUT} (another app uses it)`);

    buildMenu();
    createMainWindow();
    // Follow the person's accent colour (and light/dark mode, which changes its shade) while Gaide is open.
    const sendAccent = () => broadcast("app:accent", accent());
    systemPreferences.on("accent-color-changed", sendAccent);
    nativeTheme.on("updated", sendAccent);
    // At launch the guide stays idle: guiding starts only when the person clicks Start or Continue.
    if (isDevRun) {
      runDevChecks({
        db,
        overlay,
        guide,
        ai,
        projects,
        teach,
        asker,
        ax: axHelper,
        mainWindow: () => showMain(),
        navigate: (route: string) => showMain(route),
        guideViews,
      });
    }
  });
}
