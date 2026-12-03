import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, appendFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { hooksInstalled, installHooks, readEvents, removeHooks, settingsPath } from "./claudeHooks.ts";
import { AI_LOOK_MS, AiLookout, aiRunsElsewhere, appLabel, cwdsIn, foldersIn, hostApp, isSession, pidsIn, procsIn, whereFrom } from "./aiOpen.ts";
import { budgetDiff, changesBetween, diffPriority, MAX_DIFF_CHARS, snapshot } from "./snapshot.ts";
import { ProjectWatcher, throttle, type ProjectChange } from "./watch.ts";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const tmp = (p: string) => mkdtempSync(join(tmpdir(), p));
const repo = () => {
  const dir = tmp("gaide-obs-");
  execFileSync("git", ["init", "-q", dir]);
  return dir;
};
const git = (dir: string, ...a: string[]) => execFileSync("git", ["-c", "user.name=T", "-c", "user.email=t@t", ...a], { cwd: dir }).toString();

test("the watcher reports a saved file within a fraction of a second, ignoring node_modules", async () => {
  const dir = tmp("gaide-watch-");
  mkdirSync(join(dir, "node_modules"));
  const seen: ProjectChange[] = [];
  const w = new ProjectWatcher(dir, (c) => seen.push(c));
  assert.ok(w.start());
  await wait(100); // FSEvents needs a moment to start
  writeFileSync(join(dir, "node_modules", "noise.js"), "x");
  const t0 = performance.now();
  writeFileSync(join(dir, "page.tsx"), "export default 1");
  const sawPage = () => seen.some((c) => c.files.includes("page.tsx"));
  while (!sawPage() && performance.now() - t0 < 2000) await wait(5);
  const ms = performance.now() - t0;
  w.stop();
  assert.ok(sawPage(), "page.tsx not reported");
  assert.ok(ms < 500, `took ${Math.round(ms)} ms`);
  assert.ok(seen.flatMap((c) => c.files).includes("page.tsx"));
  assert.ok(!seen.flatMap((c) => c.files).some((f) => f.includes("node_modules")));
  assert.ok(!new ProjectWatcher(join(dir, "missing"), () => {}).start());
});

test("the watcher still reports during a long, steady stream of changes (at least every 500 ms)", async () => {
  const dir = tmp("gaide-storm-");
  let flushes = 0;
  const w = new ProjectWatcher(dir, () => flushes++, 40, 300);
  w.start();
  await wait(100);
  const t0 = Date.now();
  let i = 0;
  while (Date.now() - t0 < 1000) {
    writeFileSync(join(dir, "log.txt"), String(i++)); // every ~10 ms: never quiet for 40 ms
    await wait(10);
  }
  w.stop();
  assert.ok(flushes >= 2, `only ${flushes} reports in 1 s of changes`);
});

test("throttle: at most once per window, and the last call always lands", async () => {
  let n = 0;
  const t = throttle(() => n++, 50);
  for (let i = 0; i < 10; i++) t();
  assert.equal(n, 1);
  await wait(80);
  assert.equal(n, 2);
});

test("snapshots see new, changed and deleted files; .gitignore'd files and the learner's Git state are untouched", async () => {
  const dir = repo();
  writeFileSync(join(dir, ".gitignore"), "node_modules\n.env\n");
  writeFileSync(join(dir, "page.tsx"), "export default function Home() {\n  return <main>Hello</main>;\n}\n");
  writeFileSync(join(dir, "old.css"), "body{}\n");
  git(dir, "add", ".");
  git(dir, "commit", "-qm", "start");
  const before = await snapshot(dir);
  assert.ok(before);
  writeFileSync(join(dir, "page.tsx"), "export default function Home() {\n  return <main>Climbing log</main>;\n}\n");
  writeFileSync(join(dir, "Form.tsx"), "export const Form = () => null;\n");
  writeFileSync(join(dir, ".env"), "SECRET=1\n");
  execFileSync("rm", [join(dir, "old.css")]);
  const statusBefore = git(dir, "status", "--porcelain");
  const after = await snapshot(dir);
  const c = await changesBetween(dir, before!, after!);
  assert.deepEqual(
    c.files.map((f) => `${f.status} ${f.path}`).sort(),
    ["added Form.tsx", "deleted old.css", "modified page.tsx"],
  );
  assert.equal(c.files.find((f) => f.path === "page.tsx")!.added, 1);
  assert.match(c.diff, /\+  return <main>Climbing log<\/main>;/);
  assert.ok(!c.diff.includes("SECRET"), ".env is ignored");
  assert.equal(git(dir, "status", "--porcelain"), statusBefore, "the learner's staging area is untouched");
  assert.deepEqual(await changesBetween(dir, after!, after!), { files: [], diff: "", truncated: false });
  assert.equal(await snapshot(tmp("gaide-nogit-")), null);
});

test("a huge diff is cut to a size the AI can take quickly", async () => {
  const dir = repo();
  const before = await snapshot(dir);
  writeFileSync(join(dir, "big.ts"), Array.from({ length: 3000 }, (_, i) => `export const line${i} = ${i};`).join("\n"));
  const c = await changesBetween(dir, before!, (await snapshot(dir))!);
  assert.ok(c.truncated);
  assert.ok(c.diff.length <= MAX_DIFF_CHARS);
  assert.match(c.diff, /… \(rest of big\.ts cut\)/);
});

test("the AI sees the learner's code first; a lockfile is named but never quoted; each file gets a fair share", async () => {
  const dir = repo();
  const before = await snapshot(dir);
  mkdirSync(join(dir, "app"));
  writeFileSync(join(dir, "package-lock.json"), JSON.stringify({ packages: Object.fromEntries(Array.from({ length: 2000 }, (_, i) => [`node_modules/p${i}`, { version: "1.0.0" }])) }, null, 2));
  writeFileSync(join(dir, "huge.css"), Array.from({ length: 4000 }, (_, i) => `.c${i} { color: red; }`).join("\n"));
  writeFileSync(join(dir, "app", "page.tsx"), "export default function Home() {\n  return <h1>Send Log</h1>;\n}\n");
  writeFileSync(join(dir, "next.config.ts"), "export default {};\n");
  const c = await changesBetween(dir, before!, (await snapshot(dir))!);
  assert.ok(c.files.some((f) => f.path === "package-lock.json" && f.added > 1000), "the lockfile is still in the file list");
  assert.ok(!c.diff.includes('"node_modules/p1"'), "but its contents aren't in the diff");
  assert.match(c.diff, /\(package-lock\.json: lockfile changed, not shown\)/);
  assert.match(c.diff, /<h1>Send Log<\/h1>/, "the small code file survives next to a huge one");
  assert.match(c.diff, /export default \{\}/, "and so does the config");
  assert.ok(c.diff.indexOf("app/page.tsx") < c.diff.indexOf("next.config.ts"), "code before config");
  assert.ok(c.diff.length <= MAX_DIFF_CHARS);
});

test("a file of keys and passwords is named but never quoted, even when .gitignore doesn't list it", () => {
  const section = (path: string, line: string) => `diff --git a/${path} b/${path}\nnew file mode 100644\n--- /dev/null\n+++ b/${path}\n@@ -0,0 +1 @@\n+${line}\n`;
  const patch = [
    section(".env", "HF_TOKEN=hf_madeUpValue1234567890abcdefghij"),
    section("kaggle.json", '{"username":"sam","key":"0123456789abcdef0123456789abcdef"}'),
    section("config/secrets.toml", 'db = "postgres://u:p@h/d"'),
    section("train.py", "print('hi')"),
  ].join("");
  const { diff } = budgetDiff(patch);
  assert.match(diff, /\+print\('hi'\)/);
  for (const path of [".env", "kaggle.json", "config/secrets.toml"]) assert.ok(diff.includes(`(${path}: may hold keys or passwords, not shown)`), path);
  assert.ok(!/madeUpValue|0123456789abcdef|postgres:/.test(diff));
});

test("a window showing a secret file gives its name only", async () => {
  const { isSecretFile, showsSecretFile } = await import("../ai/redact.ts");
  for (const f of [".env", ".env.local", "app/.env.production", "kaggle.json", "secrets.toml", "id_ed25519", "server.pem", "service-account-123.json", "client_secret_abc.json"]) assert.ok(isSecretFile(f), f);
  for (const f of ["train.py", "env.py", ".env-tools/README.md", "metrics.json", "keys.py", "tokenizer.json"]) assert.ok(!isSecretFile(f), f);
  assert.ok(showsSecretFile("● .env — spam-catcher"));
  assert.ok(showsSecretFile("spam-catcher — nano .env — 80×24"));
  assert.ok(showsSecretFile("kaggle.json — Downloads"));
  assert.ok(!showsSecretFile("● train.py — spam-catcher"));
  assert.ok(!showsSecretFile("spam-catcher — -zsh — 80×24"));
  assert.ok(!showsSecretFile(undefined));
});

test("diff priorities: code, then config and docs, then assets, then lockfiles", () => {
  assert.equal(diffPriority("app/page.tsx"), 0);
  assert.equal(diffPriority("components/Form.jsx"), 0);
  assert.equal(diffPriority("next.config.ts"), 1);
  assert.equal(diffPriority("package.json"), 1);
  assert.equal(diffPriority("README.md"), 1);
  assert.equal(diffPriority("public/logo.svg"), 2);
  assert.equal(diffPriority("next-env.d.ts"), 2);
  assert.equal(diffPriority("yarn.lock"), 3);
  assert.equal(budgetDiff("").diff, "");
});

test("renamed files keep their line counts; paths with spaces come through exactly", async () => {
  const dir = repo();
  writeFileSync(join(dir, "old name.tsx"), "export const A = 1;\nexport const B = 2;\nexport const C = 3;\n");
  git(dir, "add", ".");
  git(dir, "commit", "-qm", "start");
  const before = await snapshot(dir);
  execFileSync("git", ["mv", "old name.tsx", "new name.tsx"], { cwd: dir });
  appendFileSync(join(dir, "new name.tsx"), "export const D = 4;\n");
  const c = await changesBetween(dir, before!, (await snapshot(dir))!);
  assert.deepEqual(c.files, [{ path: "new name.tsx", status: "renamed", added: 1, removed: 0 }]);
});

test("Claude Code hooks: installed next to the learner's own, idempotent, removable, and they really write events", async () => {
  const dir = repo();
  const events = join(tmp("gaide-ev-"), "claude events.jsonl"); // a space in the path, on purpose
  mkdirSync(join(dir, ".claude"));
  writeFileSync(settingsPath(dir), JSON.stringify({ permissions: { allow: ["Bash(npm test)"] }, hooks: { Stop: [{ hooks: [{ type: "command", command: "say done" }] }] } }));
  installHooks(dir, events);
  installHooks(dir, events); // twice: no duplicates
  const s = JSON.parse(readFileSync(settingsPath(dir), "utf8"));
  assert.deepEqual(s.permissions, { allow: ["Bash(npm test)"] });
  assert.equal(s.hooks.Stop.length, 2);
  assert.equal(s.hooks.Stop[0].hooks[0].command, "say done");
  assert.equal(s.hooks.PostToolUse[0].matcher, "Edit|Write|MultiEdit|NotebookEdit");
  assert.ok(hooksInstalled(dir));
  // Never committed: Git ignores the file in this repo, without a .gitignore change.
  writeFileSync(join(dir, "README.md"), "x");
  git(dir, "add", "-A");
  assert.ok(!git(dir, "diff", "--cached", "--name-only").includes(".claude/settings.local.json"));
  assert.equal(readFileSync(join(dir, ".git", "info", "exclude"), "utf8").match(/settings\.local\.json/g)!.length, 1); // added once
  // Run the commands the way Claude Code does (through a shell).
  for (const name of ["UserPromptSubmit", "PostToolUse", "Stop"]) execFileSync("/bin/sh", ["-c", s.hooks[name].at(-1).hooks[0].command]);
  const r = readEvents(events, 0);
  assert.deepEqual(r.events.map((e) => e.event), ["prompt", "edit", "stop"]);
  assert.ok(r.events.every((e) => Math.abs(e.at - Date.now() / 1000) < 60));
  // Reading again from the returned offset gives only new lines; a half-written line waits.
  appendFileSync(events, '{"event":"edit","at":1}\n{"event":"st');
  const more = readEvents(events, r.offset);
  assert.deepEqual(more.events, [{ event: "edit", at: 1 }]);
  removeHooks(dir);
  const after = JSON.parse(readFileSync(settingsPath(dir), "utf8"));
  assert.deepEqual(after.hooks, { Stop: [{ hooks: [{ type: "command", command: "say done" }] }] });
  assert.ok(!hooksInstalled(dir));
  writeFileSync(settingsPath(dir), "{ not json");
  assert.throws(() => installHooks(dir, events), /isn't valid JSON/);
});

test("Claude Code open in the project: its process's folder is the project or inside it", () => {
  assert.deepEqual(pidsIn("123\n456\n123\n\nx\n"), ["123", "456"]);
  assert.deepEqual(foldersIn("p123\nfcwd\nn/Users/a/Projects/x\np456\nfcwd\nn/Users/a\n"), ["/Users/a/Projects/x", "/Users/a"]);
  assert.equal(whereFrom(["/Users/a/Projects/x"], "/Users/a/Projects/x"), "here");
  assert.equal(whereFrom(["/Users/a/Projects/x/app"], "/Users/a/Projects/x"), "here");
  assert.equal(whereFrom(["/Users/a/Projects/x-2"], "/Users/a/Projects/x"), "elsewhere"); // a folder with a longer name isn't inside
  assert.equal(whereFrom(["/Users/a"], "/Users/a/Projects/x"), "elsewhere");
  assert.equal(whereFrom([], "/Users/a/Projects/x"), "none");
});

test("Claude Code's sessions: only ones in a terminal count, and each one's app is found", () => {
  const ps = [
    "  1     0 ??       /sbin/launchd",
    "38565     1 ??       /Applications/Visual Studio Code.app/Contents/MacOS/Code",
    "38608 38565 ??       /Applications/Visual Studio Code.app/Contents/Frameworks/Code Helper.app/Contents/MacOS/Code Helper",
    "39488 38608 ttys002  /bin/zsh",
    "39545 39488 ttys002  claude",
    "500     1 ??       /System/Applications/Utilities/Terminal.app/Contents/MacOS/Terminal",
    "501   500 ttys004  login -pf david",
    "502   501 ttys004  -zsh",
    "503   502 ttys004  claude --continue",
    "62529     1 ??       /Users/david/.local/bin/claude daemon run --origin transient",
  ].join("\n");
  const procs = procsIn(ps);
  assert.ok(isSession(procs.get("39545")));
  assert.ok(isSession(procs.get("503")));
  assert.ok(!isSession(procs.get("62529")), "a background helper has no terminal");
  assert.ok(!isSession(procsIn("7 1 ttys001 /Users/a/.local/bin/claude daemon run").get("7")), "nor is a daemon a session");
  assert.equal(hostApp(procs, "39545"), "Visual Studio Code");
  assert.equal(hostApp(procs, "503"), "Terminal");
  assert.equal(hostApp(procs, "62529"), null);
  assert.deepEqual([...cwdsIn("p39545\nfcwd\nn/Users/a/x\np503\nfcwd\nn/Users/a\n")], [["39545", "/Users/a/x"], ["503", "/Users/a"]]);
});

test("the prompt goes where Claude Code runs: Terminal's arrow says so when it runs in VS Code", () => {
  // The bug: Claude Code open in VS Code's terminal, Terminal in front, and the guide said to paste the prompt there.
  assert.equal(aiRunsElsewhere("terminal.input", ["Visual Studio Code"]), "Visual Studio Code");
  assert.equal(appLabel("Visual Studio Code"), "VS Code");
  assert.equal(aiRunsElsewhere("vscode.panel.terminal", ["Terminal"]), "Terminal");
  assert.equal(aiRunsElsewhere("vscode.panel.terminal", ["Cursor"]), null);
  assert.equal(aiRunsElsewhere("terminal.input", ["iTerm2"]), null, "any terminal app is a terminal");
  assert.equal(aiRunsElsewhere("terminal.input", ["Visual Studio Code", "Terminal"]), null, "one of them fits");
  assert.equal(aiRunsElsewhere("terminal.input", []), null, "app not known: no change");
  assert.equal(aiRunsElsewhere("chrome.address", ["Visual Studio Code"]), null, "not a terminal step");
});

test("the coding AI's place is remembered: a recent answer is used at once, and a change shows the step again", async () => {
  let where: "none" | "here" = "none";
  let looks = 0;
  let changed = 0;
  const lookout = new AiLookout(
    async () => {
      looks++;
      await wait(80); // a look runs a few small programs
      return { where, apps: [] };
    },
    () => void changed++,
  );
  // No answer yet: the caller waits for the look.
  assert.equal((await lookout.now("/p", "claude")).where, "none");
  // A fresh answer: no new look.
  assert.equal((await lookout.now("/p", "claude")).where, "none");
  assert.equal(looks, 1);
  await wait(AI_LOOK_MS + 50);
  where = "here"; // the learner started the coding AI meanwhile
  const t0 = performance.now();
  const [a, b] = await Promise.all([lookout.now("/p", "claude"), lookout.now("/p", "claude")]);
  assert.ok(performance.now() - t0 < 40, "the recent answer comes back at once");
  assert.deepEqual([a.where, b.where], ["none", "none"]);
  await wait(150);
  assert.equal(looks, 2, "one new look, although two callers asked");
  assert.equal(changed, 1, "the new answer differs: the step is shown again, once");
  assert.equal((await lookout.now("/p", "claude")).where, "here");
  // Another folder: nothing is known about it, so the caller waits for a look there.
  where = "none";
  assert.equal((await lookout.now("/q", "claude")).where, "none");
  assert.equal(looks, 3);
  assert.equal(changed, 1);
});
