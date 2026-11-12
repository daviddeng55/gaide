// Main process: the menu bar icon and the windows.
// (Electron's "main process" is the hidden Node program; windows are separate "renderer" processes.)
import { app, BrowserWindow, ipcMain, Menu, nativeImage, nativeTheme, screen, Tray } from "electron";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { APP_NAME, MODEL_ID } from "../shared/config.ts";
import type { AppStatus } from "../shared/ipc.ts";
import { showHere } from "./windows.ts";

const ROOT = app.getAppPath(); // the project folder while developing
const fromRoot = (...p: string[]) => join(ROOT, ...p);
const preload = join(import.meta.dirname, "../preload/index.cjs");

let tray: Tray;
let popover: BrowserWindow | null = null;
let popoverHiddenAt = 0;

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

const POPOVER = { width: 320, height: 200 };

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

// ---------- IPC ----------

function status(): AppStatus {
  return { appName: APP_NAME, version: app.getVersion(), model: MODEL_ID };
}

function registerIpc() {
  ipcMain.handle("status:get", () => status());
  ipcMain.handle("window:close", (e) => BrowserWindow.fromWebContents(e.sender)?.hide());
  ipcMain.handle("app:quit", () => app.quit());
}

// ---------- start ----------

async function smoke(dir: string) {
  mkdirSync(dir, { recursive: true });
  showPopover();
  await new Promise((r) => setTimeout(r, 1500));
  const png = (await popover!.webContents.capturePage()).toPNG();
  writeFileSync(join(dir, "popover.png"), png);
  console.log("SMOKE tray at", JSON.stringify(tray.getBounds()));
  console.log("SMOKE popover saved:", join(dir, "popover.png"), png.length, "bytes");
  app.quit();
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("window-all-closed", () => {}); // a menu bar app keeps running with no windows open
  void app.whenReady().then(() => {
    app.dock?.hide(); // menu bar only, no Dock icon
    if (process.env.PX_THEME === "light" || process.env.PX_THEME === "dark") nativeTheme.themeSource = process.env.PX_THEME;
    registerIpc();
    const icon = nativeImage.createFromPath(fromRoot("resources", "trayTemplate.png"));
    icon.setTemplateImage(true);
    tray = new Tray(icon);
    tray.setToolTip(APP_NAME);
    const menu = Menu.buildFromTemplate([
      { label: `${APP_NAME} ${app.getVersion()}`, enabled: false },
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
    if (SMOKE_DIR) void smoke(SMOKE_DIR);
  });
}
