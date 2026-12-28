// Named things the guide can point at, in the apps the project types use (PRD §7).
// Plan steps refer to these by name (or carry their own query, or name any app to point at its window). Labels of
// the VS Code, Terminal and Chrome targets were checked against the live accessibility trees with `ax-helper dump`;
// see docs/log/PLAN.md for how well each one points. Other apps' targets are best guesses that fall back to the app's window.
import type { AxQuery, AppRef } from "./ax.ts";
import type { Anchor } from "../shared/pointing.ts";
import type { TargetRef } from "../shared/plan.ts";

export type Target = {
  app: AppRef;
  appName: string;
  query: AxQuery;
  anchor?: Anchor;
  /** When it isn't showing (a closed panel): the target that brings it up, and what to say while pointing there. */
  reveal?: { name: string; say: string };
  /**
   * The same thing in other apps that do the same job (iTerm for Terminal, Safari for Chrome, Cursor for VS Code).
   * The app in front is tried first, then the others in order, so the guide follows the app the learner uses.
   */
  alts?: Target[];
};

export const APPS = {
  vscode: { bundleId: "com.microsoft.VSCode" },
  cursor: { bundleId: "com.todesktop.230313mzl4w4u92" },
  terminal: { bundleId: "com.apple.Terminal" },
  iterm: { bundleId: "com.googlecode.iterm2" },
  warp: { bundleId: "dev.warp.Warp-Stable" },
  ghostty: { bundleId: "com.mitchellh.ghostty" },
  chrome: { bundleId: "com.google.Chrome" },
  safari: { bundleId: "com.apple.Safari" },
  arc: { bundleId: "company.thebrowser.Browser" },
  edge: { bundleId: "com.microsoft.edgemac" },
  brave: { bundleId: "com.brave.Browser" },
  firefox: { bundleId: "org.mozilla.firefox" },
  python: { bundleId: "org.python.python" },
  docker: { bundleId: "com.docker.docker" },
  xcode: { bundleId: "com.apple.dt.Xcode" },
  simulator: { bundleId: "com.apple.iphonesimulator" },
  finder: { bundleId: "com.apple.finder" },
} satisfies Record<string, AppRef>;

/** An app's front window: what the arrow points at when nothing more exact is known or found. */
const WINDOW: AxQuery = { role: "AXWindow" };
const windowOf = (app: AppRef, appName: string): Target => ({ app, appName, query: WINDOW, anchor: "center" });
/** A best-guess label (not checked against the live tree yet): if it isn't found, the app's window. */
const orWindow = (t: Target): Target => ({ ...t, alts: [windowOf(t.app, t.appName)] });

/** VS Code's twin: Cursor is built from VS Code, so the same labels work there. */
const cursorToo = (query: AxQuery, anchor?: Anchor): Target[] => [{ app: APPS.cursor, appName: "Cursor", query, anchor }];
const vscode = (query: AxQuery, anchor?: Anchor, reveal?: Target["reveal"]): Target => ({
  app: APPS.vscode,
  appName: "VS Code",
  query,
  anchor,
  reveal,
  alts: cursorToo(query, anchor),
});
/** VS Code's terminal lives in the panel at the bottom, which can be closed. */
const OPEN_PANEL = { name: "vscode.togglePanel", say: "First open VS Code's panel: click here (or press ⌘J)" };

/** Other terminals: iTerm and Ghostty show a text area like Terminal's; Warp draws its own, so its window. */
const otherTerminals = (query: AxQuery, anchor?: Anchor): Target[] => [
  { app: APPS.iterm, appName: "iTerm", query, anchor },
  windowOf(APPS.iterm, "iTerm"),
  { app: APPS.ghostty, appName: "Ghostty", query, anchor },
  windowOf(APPS.ghostty, "Ghostty"),
  windowOf(APPS.warp, "Warp"),
];
const terminal = (query: AxQuery, anchor?: Anchor, alts?: Target[]): Target => ({ app: APPS.terminal, appName: "Terminal", query, anchor, alts });

/**
 * Other browsers. Edge and Brave are built from Chrome (same labels). Safari's labels are its controls' identifiers,
 * checked live (Safari 26, 2026-11-13). Firefox's address bar is a guess. Arc hides its address bar, so its window.
 */
function otherBrowsers(query: AxQuery, anchor: Anchor | undefined, own: { safari?: AxQuery; firefox?: AxQuery }): Target[] {
  const out: Target[] = [
    { app: APPS.edge, appName: "Edge", query, anchor },
    { app: APPS.brave, appName: "Brave", query, anchor },
  ];
  if (own.safari) out.push({ app: APPS.safari, appName: "Safari", query: own.safari, anchor });
  out.push(windowOf(APPS.safari, "Safari"));
  if (own.firefox) out.push({ app: APPS.firefox, appName: "Firefox", query: own.firefox, anchor });
  out.push(windowOf(APPS.firefox, "Firefox"), windowOf(APPS.arc, "Arc"));
  return out;
}
const chrome = (query: AxQuery, anchor?: Anchor, own: { safari?: AxQuery; firefox?: AxQuery } | false = {}): Target => ({
  app: APPS.chrome,
  appName: "Chrome",
  query,
  anchor,
  alts: own === false ? undefined : otherBrowsers(query, anchor, own),
});
const ADDRESS_FIELD = { safari: { role: "AXTextField", text: "WEB_BROWSER_ADDRESS_AND_SEARCH_FIELD", match: "exact" }, firefox: { role: "AXComboBox", text: "address", match: "contains" } } as const;
const PAGE = { safari: { role: "AXWebArea" }, firefox: { role: "AXWebArea" } } as const;

/**
 * Not on the page yet (still on the last step's site, or a new tab): the address bar, to open it. The card's Copy
 * button holds the address. A tester saw "Click sms.tsv" while still on UCI's page, with nothing to point at.
 */
export const OPEN_PAGE = { name: "chrome.address", say: "First open the page: click here, paste the address and press Return" } as const;

/**
 * A part of the page in the browser (a link, a search box), found by its role and text, in any browser. While it
 * isn't on the page, the arrow points at the address bar (OPEN_PAGE), never at the browser's window.
 */
export const webTarget = (query: AxQuery): Target => {
  const t = chrome(query, "center", { safari: query, firefox: query });
  const isWindow = (q: AxQuery) => q.role === "AXWindow" && !q.text;
  return { ...t, reveal: OPEN_PAGE, alts: t.alts?.filter((a) => !isWindow(a.query)).map((a) => ({ ...a, reveal: OPEN_PAGE })) };
};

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
  "terminal.input": terminal({ role: "AXTextArea", caret: true }, "center", otherTerminals({ role: "AXTextArea", caret: true }, "center")),
  "terminal.menu.shell": terminal({ role: "AXMenuBarItem", text: "Shell", match: "exact", menuBar: true }),
  "terminal.menu.edit": terminal({ role: "AXMenuBarItem", text: "Edit", match: "exact", menuBar: true }),
  "terminal.close": terminal({ subrole: "AXCloseButton" }),
  "terminal.minimize": terminal({ subrole: "AXMinimizeButton" }),
  "terminal.zoom": terminal({ subrole: "AXFullScreenButton" }),

  // Chrome: toolbar, tab strip, menu bar, page.
  // Each of these also works in Safari, Edge, Brave, Firefox and Arc (see otherBrowsers).
  "chrome.address": chrome({ role: "AXTextField", text: "Address and search bar", match: "exact" }, undefined, ADDRESS_FIELD),
  "chrome.back": chrome({ role: "AXButton", text: "Back", match: "exact" }, undefined, { safari: { role: "AXButton", text: "BackButton", match: "exact" } }),
  "chrome.forward": chrome({ role: "AXButton", text: "Forward", match: "exact" }, undefined, { safari: { role: "AXButton", text: "ForwardButton", match: "exact" } }),
  "chrome.reload": chrome({ role: "AXButton", text: "Reload", match: "exact" }, undefined, { safari: { role: "AXButton", text: "ReloadButton", match: "exact" } }),
  "chrome.newTab": chrome({ role: "AXButton", text: "New Tab", match: "exact" }, undefined, { safari: { role: "AXButton", text: "NewTabButton", match: "exact" } }),
  "chrome.bookmark": chrome({ text: "Bookmark this tab", match: "prefix" }),
  // Chrome only: extensions are a Chrome thing here (the extension project type).
  "chrome.extensions": chrome({ role: "AXPopUpButton", text: "Extensions", match: "exact" }, undefined, false),
  "chrome.menu.file": chrome({ role: "AXMenuBarItem", text: "File", match: "exact", menuBar: true }, undefined, {
    safari: { role: "AXMenuBarItem", text: "File", match: "exact", menuBar: true },
    firefox: { role: "AXMenuBarItem", text: "File", match: "exact", menuBar: true },
  }),
  "chrome.page": chrome({ role: "AXWebArea" }, "start", PAGE),

  // A window that Python opens: a matplotlib chart, a pygame game, a tkinter app. It opens when their code runs.
  // python.org's and Homebrew's Python are org.python.python; Apple's (command line tools) is com.apple.python3,
  // checked live with a tkinter window. Any other build: by its name.
  "python.window": { ...windowOf(APPS.python, "Python"), alts: [windowOf({ bundleId: "com.apple.python3" }, "Python"), windowOf({ app: "Python" }, "Python")] },

  // Docker Desktop: its window and the Containers list (where a running container shows up).
  "docker.window": windowOf(APPS.docker, "Docker"),
  "docker.containers": orWindow({ app: APPS.docker, appName: "Docker", query: { text: "Containers", match: "exact" } }),

  // Xcode: the Run button (builds and opens the app in the Simulator), its window, and the Simulator.
  "xcode.run": orWindow({ app: APPS.xcode, appName: "Xcode", query: { role: "AXButton", text: "Run", match: "prefix" } }),
  "xcode.window": windowOf(APPS.xcode, "Xcode"),
  "simulator.window": windowOf(APPS.simulator, "Simulator"),

  // Finder: for files they find, open or drag (a downloaded installer, the project folder).
  "finder.window": windowOf(APPS.finder, "Finder"),
} satisfies Record<string, Target>;

export type TargetName = keyof typeof TARGETS;

export const isTargetName = (s: string): s is TargetName => Object.hasOwn(TARGETS, s);

/** VS Code's sidebar views: where you look at files and changes, not where you type to Claude Code. */
const SIDEBAR = new Set(["vscode.explorer", "vscode.search", "vscode.sourceControl", "vscode.extensions", "vscode.runAndDebug"]);
/** A step whose words start "Ask Claude…" or "Ask Codex…": they type that to the coding AI. */
const ASKS_CLAUDE = /^\W*ask (claude|codex)\b/i;

/**
 * Where the arrow points for a step. Plans (the AI's, saved ones too) often aim "Ask Claude Code to …" steps at VS
 * Code's file list or Source Control; the learner types that request where Claude Code runs, so those point at the
 * terminal instead. Everything else is the step's own target.
 */
export function targetFor(step: { bubble: string; instructions: string; target?: TargetRef }): TargetRef | undefined {
  const t = step.target;
  if (t && "name" in t && SIDEBAR.has(t.name) && (ASKS_CLAUDE.test(step.bubble) || ASKS_CLAUDE.test(step.instructions))) return { name: "terminal.input" };
  return t;
}

/** Any app's front window, by the app's name as macOS shows it ("Docker", "Postman", "Godot"). */
export const appWindow = (name: string): Target => windowOf({ app: name }, name);

/** Apps that open by themselves when the learner's code runs: no Dock icon or Spotlight to point at. */
export const OPENED_BY_CODE = new Set(["Python", "Simulator"]);

// ---------- ways into an app that isn't open ----------

/** Each app's full name, as shown in the Dock and typed into Spotlight. */
export const APP_TITLES: Record<string, string> = {
  "VS Code": "Visual Studio Code",
  Terminal: "Terminal",
  Chrome: "Google Chrome",
  Docker: "Docker",
  Xcode: "Xcode",
  Finder: "Finder",
};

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
    ? `${verb} ${appName}: click the ${appName} icon in the Dock`
    : `${verb} ${appName}: click Spotlight here (or press ⌘ Space), type ${title}, press Return`;
}
