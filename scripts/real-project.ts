// The guide's plumbing against a real Next.js project (not tiny fake files): the watcher during an npm install, the
// size and speed of snapshots, and the checks a plan uses (files, Git, the dev server, a build).
// Run: node scripts/real-project.ts <empty folder>      (downloads create-next-app and its packages: ~1–2 min)
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { runCheck } from "../src/core/checks/run.ts";
import { userPath } from "../src/core/checks/shellPath.ts";
import { changesBetween, snapshot } from "../src/core/observe/snapshot.ts";
import { ProjectWatcher, throttle } from "../src/core/observe/watch.ts";

const dir = process.argv[2];
if (!dir) throw new Error("Usage: node scripts/real-project.ts <empty folder>");
mkdirSync(dir, { recursive: true });
execFileSync("git", ["init", "-q", dir]);
const path = await userPath();
const ctx = { vars: { project: dir }, path };
const ms = (t0: number) => `${Math.round(performance.now() - t0)} ms`;
const wait = (n: number) => new Promise((r) => setTimeout(r, n));

let flushes = 0;
let files = 0;
let activity = 0;
const onActivity = throttle(() => activity++, 100);
const watcher = new ProjectWatcher(dir, (c) => {
  flushes++;
  files += c.files.length;
  onActivity();
});
watcher.start();
await wait(200);

let t = performance.now();
const before = await snapshot(dir);
console.log(`empty snapshot: ${ms(t)}`);

console.log("create-next-app (with npm install)…");
t = performance.now();
execFileSync("npx", ["--yes", "create-next-app@16.4.3", ".", "--yes", "--use-npm", "--disable-git"], { cwd: dir, stdio: "ignore", env: { ...process.env, PATH: path } });
const installMs = performance.now() - t;
await wait(500);
console.log(`  took ${(installMs / 1000).toFixed(0)} s; watcher: ${flushes} batches, ${files} paths outside node_modules/.next; checks it would trigger (throttled): ${activity}`);

t = performance.now();
const after = await snapshot(dir);
console.log(`snapshot of the new project: ${ms(t)}`);
t = performance.now();
const c = await changesBetween(dir, before!, after!);
console.log(`diff: ${c.files.length} files, ${c.diff.length} chars${c.truncated ? " (cut to the cap)" : ""}, ${ms(t)}; e.g. ${c.files.slice(0, 5).map((f) => f.path).join(", ")}`);
console.log(`  node_modules in the diff? ${c.files.some((f) => f.path.startsWith("node_modules"))}`);

for (const check of [
  { kind: "file" as const, path: "{project}/package.json", contains: '"next"' },
  { kind: "git" as const, is: "repo" as const },
  { kind: "git" as const, is: "clean" as const },
]) {
  const r = await runCheck(check, ctx);
  console.log(`check ${JSON.stringify(check)} → ${r.ok} (${r.detail}) ${r.ms} ms`);
}

// A small edit, like Claude Code adding a heading: how fast is it seen, and how big is the turn's diff?
const page = join(dir, "app", "page.tsx");
const base = await snapshot(dir);
flushes = 0;
t = performance.now();
writeFileSync(page, readFileSync(page, "utf8").replace(/<main([^>]*)>/, '<main$1>\n      <h1>Send Log</h1>'));
while (!flushes && performance.now() - t < 3000) await wait(2);
console.log(`edit seen by the watcher after ${ms(t)}`);
t = performance.now();
const turn = await changesBetween(dir, base!, (await snapshot(dir))!);
console.log(`turn diff: ${turn.files.map((f) => `${f.path} +${f.added} -${f.removed}`).join(", ")} in ${ms(t)}`);

// The dev server: how long until "the page shows Send Log" passes.
console.log("npm run dev…");
const dev = spawn("npm", ["run", "dev"], { cwd: dir, env: { ...process.env, PATH: path, PORT: "3917" }, stdio: "ignore", detached: true });
t = performance.now();
let ok = false;
while (!ok && performance.now() - t < 60_000) {
  ok = (await runCheck({ kind: "http", url: "http://localhost:3917", contains: "Send Log" }, { ...ctx, timeoutMs: 15_000 })).ok;
  if (!ok) await wait(300);
}
console.log(`  page shows "Send Log": ${ok} after ${ms(t)}`);
process.kill(-dev.pid!, "SIGTERM");

t = performance.now();
const build = await runCheck({ kind: "command", argv: ["npm", "run", "build"] }, { ...ctx, timeoutMs: 180_000 });
console.log(`check npm run build → ${build.ok} (${build.detail}) ${(build.ms / 1000).toFixed(1)} s`);
watcher.stop();
