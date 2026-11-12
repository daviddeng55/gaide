// Showing a window on the desktop (macOS "Space") you're using right now — including over a full-screen app —
// instead of macOS jumping you to the desktop where the guide was started (e.g. VS Code's) or where the window
// was last open.
import { app, type BrowserWindow } from "electron";

/**
 * Shows `win` here and brings the guide to the front. The window joins every desktop for a moment, which puts it on
 * the current one, then goes back to being a normal window that stays there. The guide is brought to the front only
 * after the window is here; doing it first is what makes macOS switch desktops.
 */
export function showHere(win: BrowserWindow, opts: { focus?: boolean } = {}) {
  if (win.isDestroyed()) return;
  // skipTransformProcessType: the app has no Dock icon, and switching process types would flash one.
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
  win.show();
  if (opts.focus !== false) {
    app.focus({ steal: true });
    win.focus();
  }
  setTimeout(() => {
    if (!win.isDestroyed()) win.setVisibleOnAllWorkspaces(false, { visibleOnFullScreen: true, skipTransformProcessType: true });
  }, 300);
}
