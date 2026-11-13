// Named things the guide can point at, in the apps of the one supported stack (PRD §7).
// Plan steps refer to these by name (or carry their own query). Labels were checked against the live
// accessibility trees with `ax-helper dump`; see PLAN.md for how well each one points.
import type { AxQuery, AppRef } from "./ax.ts";
import type { Anchor } from "../shared/pointing.ts";

export type Target = {
  app: AppRef;
  appName: string;
  query: AxQuery;
  anchor?: Anchor;
  /** When it isn't showing (a closed panel): the target that brings it up, and what to say while pointing there. */
  reveal?: { name: string; say: string };
};

export const APPS = {
  vscode: { bundleId: "com.microsoft.VSCode" },
  terminal: { bundleId: "com.apple.Terminal" },
  chrome: { bundleId: "com.google.Chrome" },
} satisfies Record<string, AppRef>;

const vscode = (query: AxQuery, anchor?: Anchor, reveal?: Target["reveal"]): Target => ({
  app: APPS.vscode,
  appName: "VS Code",
  query,
  anchor,
  reveal,
});
/** VS Code's terminal lives in the panel at the bottom, which can be closed. */
const OPEN_PANEL = { name: "vscode.togglePanel", say: "First open VS Code's panel: click here (or press ⌘J)" };
const terminal = (query: AxQuery, anchor?: Anchor): Target => ({ app: APPS.terminal, appName: "Terminal", query, anchor });
const chrome = (query: AxQuery, anchor?: Anchor): Target => ({ app: APPS.chrome, appName: "Chrome", query, anchor });

export const TARGETS = {
  // VS Code: activity bar, layout controls, the panel's terminal, menu bar.
  "vscode.explorer": vscode({ role: "AXRadioButton", text: "Explorer", match: "prefix" }),
  "vscode.search": vscode({ role: "AXRadioButton", text: "Search", match: "prefix" }),
  "vscode.sourceControl": vscode({ role: "AXRadioButton", text: "Source Control", match: "prefix" }),
  "vscode.runAndDebug": vscode({ role: "AXRadioButton", text: "Run and Debug", match: "prefix" }),
  "vscode.extensions": vscode({ role: "AXRadioButton", text: "Extensions", match: "prefix" }),
  "vscode.accounts": vscode({ role: "AXPopUpButton", text: "Accounts", match: "exact" }),
  "vscode.manage": vscode({ role: "AXPopUpButton", text: "Manage", match: "prefix" }),
  "vscode.togglePanel": vscode({ role: "AXCheckBox", text: "Toggle Panel", match: "exact" }),
  "vscode.panel.terminal": vscode({ role: "AXRadioButton", text: "Terminal", match: "exact" }, undefined, OPEN_PANEL),
  "vscode.newTerminal": vscode({ role: "AXButton", text: "New Terminal", match: "prefix" }, undefined, OPEN_PANEL),
  "vscode.menu.terminal": vscode({ role: "AXMenuBarItem", text: "Terminal", match: "exact", menuBar: true }),
  "vscode.menu.file": vscode({ role: "AXMenuBarItem", text: "File", match: "exact", menuBar: true }),

  // Terminal: where to type, its menus and window buttons.
  // Where you type: the text cursor after the prompt (the text area itself is the whole window, scrollback and all).
  "terminal.input": terminal({ role: "AXTextArea", caret: true }, "center"),
  "terminal.menu.shell": terminal({ role: "AXMenuBarItem", text: "Shell", match: "exact", menuBar: true }),
  "terminal.menu.edit": terminal({ role: "AXMenuBarItem", text: "Edit", match: "exact", menuBar: true }),
  "terminal.close": terminal({ subrole: "AXCloseButton" }),
  "terminal.minimize": terminal({ subrole: "AXMinimizeButton" }),
  "terminal.zoom": terminal({ subrole: "AXFullScreenButton" }),

  // Chrome: toolbar, tab strip, menu bar, page.
  "chrome.address": chrome({ role: "AXTextField", text: "Address and search bar", match: "exact" }),
  "chrome.back": chrome({ role: "AXButton", text: "Back", match: "exact" }),
  "chrome.forward": chrome({ role: "AXButton", text: "Forward", match: "exact" }),
  "chrome.reload": chrome({ role: "AXButton", text: "Reload", match: "exact" }),
  "chrome.newTab": chrome({ role: "AXButton", text: "New Tab", match: "exact" }),
  "chrome.bookmark": chrome({ text: "Bookmark this tab", match: "prefix" }),
  "chrome.extensions": chrome({ role: "AXPopUpButton", text: "Extensions", match: "exact" }),
  "chrome.menu.file": chrome({ role: "AXMenuBarItem", text: "File", match: "exact", menuBar: true }),
  "chrome.page": chrome({ role: "AXWebArea" }, "start"),
} satisfies Record<string, Target>;

export type TargetName = keyof typeof TARGETS;

export const isTargetName = (s: string): s is TargetName => Object.hasOwn(TARGETS, s);

// ---------- ways into an app that isn't open ----------

/** Each app's full name, as shown in the Dock and typed into Spotlight. */
export const APP_TITLES: Record<string, string> = { "VS Code": "Visual Studio Code", Terminal: "Terminal", Chrome: "Google Chrome" };

/** The app's icon in the Dock (only there if it's kept in the Dock or running). */
export const dockIcon = (appName: string): Target => ({
  app: { bundleId: "com.apple.dock" },
  appName: "Dock",
  query: { role: "AXDockItem", text: APP_TITLES[appName] ?? appName, match: "exact", fromApp: true },
});

/** The Spotlight icon in the menu bar: works for any app. */
export const SPOTLIGHT: Target = {
  app: { bundleId: "com.apple.Spotlight" },
  appName: "Spotlight",
  query: { role: "AXMenuBarItem", text: "Spotlight", match: "exact", extras: true },
};

/** What the bubble says while the guide points at the way in. */
export function openerText(appName: string, via: "dock" | "spotlight", why: "open" | "switch" = "open"): string {
  const title = APP_TITLES[appName] ?? appName;
  const verb = why === "open" ? "Open" : "Switch to";
  return via === "dock"
    ? `${verb} ${appName}: click its icon in the Dock`
    : `${verb} ${appName}: click Spotlight here (or press ⌘ Space), type ${title}, press Return`;
}
