import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { AppRef, AxElement, AxQuery, FindResult } from "../ax.ts";
import { APPS } from "../targets.ts";
import { runCheck, type CheckContext, type SeenWindow } from "./run.ts";
import { ScreenReader, type ScreenAx } from "./screen.ts";

const home = mkdtempSync(join(tmpdir(), "gaide-screen-"));
const ctx = (more: Partial<CheckContext> = {}): CheckContext => ({ vars: {}, path: "", home, ...more });
const seeing = (windows: SeenWindow[] | null) => ({ windows: async () => windows });

/** A stand-in helper: each app (by bundle id) has window titles and maybe an address. Apps not listed aren't running. */
function helper(apps: Record<string, { titles: string[]; address?: string; strip?: boolean }>, allowed = true) {
  const asked: string[] = [];
  const ax: ScreenAx = {
    hasPermission: async () => allowed,
    find: async (app: AppRef, q: AxQuery): Promise<FindResult> => {
      const key = app.bundleId ?? app.app ?? "";
      asked.push(`${key} ${q.role}`);
      const a = apps[key];
      if (!a) throw new Error("app not running");
      const el = (e: Partial<AxElement>): AxElement => ({ ref: 1, window: 0, role: q.role ?? "", frame: null, ...e });
      const elements =
        q.role === "AXWindow"
          ? [...a.titles.map((title) => el({ title, subrole: "AXStandardWindow" })), ...(a.strip ? [el({ subrole: "AXUnknown" })] : [])]
          : a.address !== undefined
            ? [el({ value: a.address })]
            : [];
      return { elements, visited: 1, truncated: false, ms: 1 };
    },
  };
  return { ax, asked };
}

test("the screen reader lists the windows of every app of a kind, with the browser's address", async () => {
  const h = helper({ [APPS.chrome.bundleId]: { titles: ["Create Next App - Google Chrome"], address: "localhost:3000" }, [APPS.cursor.bundleId]: { titles: ["page.tsx — my-app"], strip: true } });
  const screen = new ScreenReader(() => h.ax);
  assert.deepEqual(await screen.windows("browser"), [{ title: "Create Next App - Google Chrome", url: "localhost:3000" }]);
  assert.deepEqual(await screen.windows("editor"), [{ title: "page.tsx — my-app" }], "Cursor counts as the editor; the full-screen strip is not a window");
  assert.deepEqual(await screen.windows("simulator"), [], "an app that isn't running has no windows");
});

test("the screen reader answers null when it can't look, and keeps an answer for a moment", async () => {
  assert.equal(await new ScreenReader(() => null).windows("browser"), null);
  assert.equal(await new ScreenReader(() => helper({}, false).ax).windows("browser"), null, "Accessibility is off");
  let now = 0;
  const h = helper({ [APPS.xcode.bundleId]: { titles: ["MyApp"] } });
  const screen = new ScreenReader(() => h.ax, () => now);
  await screen.windows("xcode");
  await screen.windows("xcode");
  assert.equal(h.asked.length, 1, "the second look within the moment asks nothing");
  now = 5000;
  await screen.windows("xcode");
  assert.equal(h.asked.length, 2);
});

test("window checks: an app has a window, its title matches, the browser is at an address", async () => {
  const browser = seeing([{ title: "Create Next App", url: "localhost:3000" }]);
  assert.ok((await runCheck({ kind: "window", app: "browser" }, ctx(browser))).ok);
  assert.ok((await runCheck({ kind: "window", app: "browser", url: "localhost:3000" }, ctx(browser))).ok);
  assert.ok(!(await runCheck({ kind: "window", app: "browser", url: "localhost:8501" }, ctx(browser))).ok);
  assert.ok((await runCheck({ kind: "window", app: "browser", title: "create next app" }, ctx(browser))).ok, "case doesn't matter");
  const none = await runCheck({ kind: "window", app: "simulator" }, ctx(seeing([])));
  assert.ok(!none.ok && !none.ask && /no window open/.test(none.detail));
});

test("window checks fill in the project folder's name as plain text", async () => {
  const editor = seeing([{ title: "Welcome — my.app" }]);
  const c = { kind: "window", app: "editor", title: "{projectName}" } as const;
  assert.ok((await runCheck(c, ctx({ ...editor, vars: { project: "/Users/a/Projects/my.app" } }))).ok);
  assert.ok(!(await runCheck(c, ctx({ ...editor, vars: { project: "/Users/a/Projects/myXapp" } }))).ok, "the dot is a dot, not any letter");
  assert.equal((await runCheck(c, ctx(editor))).needs, "project");
});

test("when the screen can't be read, a window check asks the learner instead of waiting for ever", async () => {
  const blind = await runCheck({ kind: "window", app: "browser", url: "localhost" }, ctx());
  assert.ok(!blind.ok && blind.ask);
  const off = await runCheck({ kind: "window", app: "browser", url: "localhost" }, ctx(seeing(null)));
  assert.ok(!off.ok && off.ask && /Accessibility/.test(off.detail));
  // Arc hides its address bar: there is a window, but no address to read.
  const arc = await runCheck({ kind: "window", app: "browser", url: "localhost" }, ctx(seeing([{ title: "Arc" }])));
  assert.ok(!arc.ok && arc.ask);
  const asked = await runCheck({ kind: "all", checks: [{ kind: "file", path: "{home}" }, { kind: "confirm" }] }, ctx());
  assert.ok(!asked.ok && asked.ask, "a confirm check never passes by itself, and says it asks");
});

test("download checks look for a finished download by name", async () => {
  const downloadsDir = join(home, "Downloads");
  const c = { kind: "download", name: "^VSCode-darwin.*\\.zip$|^Visual Studio Code.*\\.app$" } as const;
  assert.ok(!(await runCheck(c, ctx({ downloadsDir }))).ok, "no Downloads folder yet");
  mkdirSync(downloadsDir);
  writeFileSync(join(downloadsDir, "VSCode-darwin-universal.zip.download"), "");
  assert.ok(!(await runCheck(c, ctx({ downloadsDir }))).ok, "a download still under way doesn't count");
  mkdirSync(join(downloadsDir, "Visual Studio Code.app"));
  const r = await runCheck(c, ctx({ downloadsDir }));
  assert.ok(r.ok && /Visual Studio Code\.app/.test(r.detail));
});

test("coding AI checks: open in the project, or closed everywhere", async () => {
  const at = (where: "project" | "elsewhere" | "none") => ctx({ codingAi: async () => where });
  assert.ok((await runCheck({ kind: "codingAi", open: "project" }, at("project"))).ok);
  assert.match((await runCheck({ kind: "codingAi", open: "project" }, at("elsewhere"))).detail, /another folder/);
  assert.ok(!(await runCheck({ kind: "codingAi", open: "project" }, at("none"))).ok);
  assert.ok((await runCheck({ kind: "codingAi", open: "none" }, at("none"))).ok);
  assert.ok(!(await runCheck({ kind: "codingAi", open: "none" }, at("elsewhere"))).ok);
  assert.ok((await runCheck({ kind: "codingAi", open: "none" }, ctx())).ask, "nothing to look with: ask");
});
