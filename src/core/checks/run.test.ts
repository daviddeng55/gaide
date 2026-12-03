import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, utimesSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { checkStats, commandEnv, expand, leftEdge, LONG_QUIET_MS, pollInterval, QUIET_MS, runCheck, sectionOf, shortPath, wordCount, type CheckContext } from "./run.ts";
import { compareVersions, knownDirs, mergePaths, pathFilesStamp } from "./shellPath.ts";

const dir = mkdtempSync(join(tmpdir(), "gaide-check-"));
const ctx = (vars: CheckContext["vars"] = {}): CheckContext => ({ vars, path: process.env.PATH ?? "", home: dir });

test("templates fill {project}, {home} and ~, and report a missing value", () => {
  assert.deepEqual(expand("{project}/package.json", ctx({ project: "/p" })), { text: "/p/package.json" });
  assert.deepEqual(expand("~/x", ctx()), { text: `${dir}/x` });
  assert.deepEqual(expand("{home}/y", ctx()), { text: `${dir}/y` });
  assert.deepEqual(expand("https://api.github.com/users/{githubUser}", ctx()), { needs: "githubUser" });
  assert.deepEqual(expand("u/{githubUser}", ctx({ githubUser: "a b/../c" })), { text: "u/a%20b%2F..%2Fc" }); // can't escape the URL path
});

test("command checks: exit code, output pattern, minimum version, missing program", async () => {
  assert.ok((await runCheck({ kind: "command", argv: ["node", "--version"], minVersion: "18" }, ctx())).ok);
  const old = await runCheck({ kind: "command", argv: ["node", "--version"], minVersion: "999" }, ctx());
  assert.ok(!old.ok && /older than 999/.test(old.detail));
  // `dir` isn't a Git repository: rev-parse ends with 128.
  assert.ok((await runCheck({ kind: "command", argv: ["git", "rev-parse", "--verify", "HEAD"], exitCode: 128 }, ctx())).ok);
  assert.ok(!(await runCheck({ kind: "command", argv: ["git", "rev-parse", "--verify", "HEAD"] }, ctx())).ok);
  assert.ok((await runCheck({ kind: "command", argv: ["git", "--version"], output: "git version" }, ctx())).ok);
  const home = join(dir, "quiet-home");
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, ".gitconfig"), "[gaide]\n\tword = secret\n");
  const quiet = await runCheck({ kind: "command", argv: ["git", "config", "--global", "gaide.word"], output: "nope" }, { ...ctx(), home });
  assert.ok(!quiet.ok && !quiet.detail.includes("secret")); // output never leaks into the result
  const missing = await runCheck({ kind: "command", argv: ["vercel", "--version"] }, { ...ctx(), path: "/nonexistent" });
  assert.equal(missing.detail, "vercel isn't installed");
  assert.ok(!(await runCheck({ kind: "command", argv: ["rm", "-rf", "/nope"] } as never, ctx())).ok);
});

test("checks run with a small environment that still says who the user is (Claude Code needs USER)", () => {
  const env = commandEnv(ctx());
  assert.ok(env.USER && env.USER === env.LOGNAME);
  assert.equal(env.HOME, dir);
  assert.ok(!Object.keys(env).some((k) => k.startsWith("ELECTRON")));
  assert.equal(env.GIT_OPTIONAL_LOCKS, "0", "a check never takes Git's lock: the learner's own git add would fail");
});

test("file checks: exists, must not exist, contains", async () => {
  const p = join(dir, "proj");
  mkdirSync(p, { recursive: true });
  writeFileSync(join(p, "package.json"), '{ "name": "climb" }');
  assert.ok((await runCheck({ kind: "file", path: "{project}/package.json", contains: '"name"' }, ctx({ project: p }))).ok);
  assert.ok(!(await runCheck({ kind: "file", path: "{project}/package.json", contains: "next" }, ctx({ project: p }))).ok);
  assert.ok(!(await runCheck({ kind: "file", path: "{project}/missing" }, ctx({ project: p }))).ok);
  assert.ok((await runCheck({ kind: "file", path: "{project}/missing", exists: false }, ctx({ project: p }))).ok);
  assert.equal((await runCheck({ kind: "file", path: "{project}" }, ctx())).needs, "project");
});

test("file checks on one part of a Markdown file: its heading, its words, what it says (any case)", async () => {
  const md = "# Digits\n\n## The data\n1,797 small pictures of digits.\n\n### Why test\n___\n## Last\nThe End";
  assert.equal(sectionOf(md, "the  DATA"), "1,797 small pictures of digits.\n");
  assert.equal(sectionOf(md, "Why test"), "___");
  assert.equal(sectionOf(md, "Last"), "The End");
  assert.equal(sectionOf(md, "Nope"), null);
  assert.equal(wordCount("___"), 0);
  assert.equal(wordCount("It's 96.4% right, on 360 new pictures."), 7);
  const p = join(dir, "readme");
  mkdirSync(p, { recursive: true });
  writeFileSync(join(p, "README.md"), md);
  const c = (o: object) => runCheck({ kind: "file", path: "{project}/README.md", ...o }, ctx({ project: p }));
  assert.ok((await c({ section: "The data", minWords: 5, contains: "PICTURES" })).ok);
  assert.match((await c({ section: "Why test", minWords: 1 })).detail, /fewer than 1 words/);
  assert.match((await c({ section: "The data", contains: "pixels" })).detail, /doesn't say it yet/);
  assert.match((await c({ section: "Gone" })).detail, /no part "Gone"/);
});

test("file checks: newerThan, so a run's output counts only after the code's last change", async () => {
  const p = join(dir, "newer");
  mkdirSync(p, { recursive: true });
  writeFileSync(join(p, "net.py"), "x = 1");
  writeFileSync(join(p, "metrics.json"), "{}");
  const check = { kind: "file", path: "{project}/metrics.json", newerThan: "{project}/net.py" } as const;
  utimesSync(join(p, "net.py"), 2000, 2000);
  utimesSync(join(p, "metrics.json"), 1000, 1000); // the run was before the last edit
  const old = await runCheck(check, ctx({ project: p }));
  assert.ok(!old.ok && /older than net\.py/.test(old.detail));
  utimesSync(join(p, "metrics.json"), 3000, 3000); // run again after it
  assert.ok((await runCheck(check, ctx({ project: p }))).ok);
  assert.ok((await runCheck({ ...check, newerThan: "{project}/gone.py" }, ctx({ project: p }))).ok); // no other file: fine
});

test("git checks: repo (the folder itself), commits, clean, remote, pushed", async () => {
  const p = join(dir, "repo");
  mkdirSync(join(p, "sub"), { recursive: true });
  const git = (...a: string[]) => execFileSync("git", a, { cwd: p, env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", HOME: dir } });
  const is = (what: "repo" | "hasCommits" | "clean" | "hasRemote" | "pushed", project = p) => runCheck({ kind: "git", is: what }, ctx({ project }));
  assert.ok(!(await is("repo")).ok);
  git("init", "-q");
  assert.ok((await is("repo")).ok);
  assert.ok(!(await is("repo", join(p, "sub"))).ok); // inside a repo isn't enough
  assert.ok(!(await is("hasCommits")).ok);
  writeFileSync(join(p, "a.txt"), "a");
  assert.ok(!(await is("clean")).ok);
  git("add", ".");
  git("-c", "user.name=T", "-c", "user.email=t@t", "commit", "-qm", "first");
  assert.ok((await is("hasCommits")).ok);
  assert.ok((await is("clean")).ok);
  assert.ok(!(await is("hasRemote")).ok);
  assert.ok(!(await is("pushed")).ok);
});

test("http checks: status, contents, unreachable", async () => {
  const server = createServer((req, res) => {
    res.statusCode = req.url === "/users/octo" ? 200 : 404;
    res.end(req.url === "/users/octo" ? '{"login":"octo"}' : "no");
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as { port: number }).port;
  const url = `http://127.0.0.1:${port}/users/{githubUser}`;
  try {
    assert.ok((await runCheck({ kind: "http", url, contains: "login" }, ctx({ githubUser: "octo" }))).ok);
    assert.ok(!(await runCheck({ kind: "http", url }, ctx({ githubUser: "nobody" }))).ok);
    assert.ok((await runCheck({ kind: "http", url, status: 404 }, ctx({ githubUser: "nobody" }))).ok);
    assert.equal((await runCheck({ kind: "http", url }, ctx())).needs, "githubUser");
    // The deployed site: the address the learner gave, also in a plan saved with "https://{liveUrl}" (an old slip).
    const live = { liveUrl: `http://127.0.0.1:${port}/users/octo/` };
    assert.ok((await runCheck({ kind: "http", url: "{liveUrl}" }, ctx(live))).ok);
    const doubled = await runCheck({ kind: "http", url: "https://{liveUrl}" }, ctx(live));
    assert.ok(doubled.ok, doubled.detail);
  } finally {
    server.close();
  }
  assert.ok(!(await runCheck({ kind: "http", url: "http://127.0.0.1:1/" }, { ...ctx(), timeoutMs: 1000 })).ok);
});

test("app checks look for .app bundles; all stops at the first failure; any takes the first success", async () => {
  const apps = join(dir, "Applications");
  mkdirSync(join(apps, "Cursor.app"), { recursive: true });
  const c = { ...ctx(), appDirs: [apps] };
  assert.equal((await runCheck({ kind: "app", names: ["Visual Studio Code", "Cursor"] }, c)).detail, "Cursor is installed");
  assert.ok(!(await runCheck({ kind: "app", names: ["Visual Studio Code"] }, c)).ok);
  const started = checkStats.spawns;
  const all = await runCheck({ kind: "all", checks: [{ kind: "file", path: "{home}/nope" }, { kind: "command", argv: ["git", "--version"] }] }, c);
  assert.ok(!all.ok);
  assert.equal(checkStats.spawns, started); // the second check never ran
  assert.ok((await runCheck({ kind: "any", checks: [{ kind: "file", path: "{home}/nope" }, { kind: "app", names: ["Cursor"] }] }, c)).ok);
});

test("polling: local checks fast, network checks back off to 30 s", () => {
  assert.equal(pollInterval({ kind: "file", path: "x" }, 0, 5), 250);
  assert.equal(pollInterval({ kind: "command", argv: ["claude", "auth", "status"] }, 3, 400), 800);
  const http = { kind: "http" as const, url: "https://example.com" };
  assert.equal(pollInterval(http, 0, 100), 2000);
  assert.ok(pollInterval(http, 3, 100) > pollInterval(http, 1, 100));
  assert.equal(pollInterval(http, 50, 100), 30_000);
  assert.equal(pollInterval({ kind: "all", checks: [http] }, 0, 100), 2000);
  // The learner's dev server is on this Mac: polled fast, never backed off.
  const dev = { kind: "http" as const, url: "http://localhost:3000" };
  assert.equal(pollInterval(dev, 50, 5), 250);
  assert.equal(pollInterval({ kind: "http", url: "http://127.0.0.1:8000/api" }, 9, 5), 250);
  assert.equal(pollInterval({ kind: "any", checks: [dev, http] }, 0, 5), 2000);
  assert.equal(pollInterval({ kind: "http", url: "http://localhost.evil.com" }, 0, 5), 2000);
  // Git's checks: the project's watcher sees a commit at once, so polling them is a backup: once a second.
  const git = { kind: "git" as const, is: "hasCommits" as const };
  assert.equal(pollInterval(git, 0, 15), 1000);
  assert.equal(pollInterval({ kind: "all", checks: [{ kind: "command", argv: ["xcode-select", "-p"], cwd: "home" }, git] }, 0, 20), 1000);
  // A git command run in the project is the same: the ML project's "Save this version yourself".
  assert.equal(pollInterval({ kind: "all", checks: [{ kind: "command", argv: ["xcode-select", "-p"], cwd: "home" }, { kind: "command", argv: ["git", "rev-list", "--count", "HEAD"], cwd: "project" }] }, 0, 20), 1000);
  // Not when it also waits on something outside the project (an install in Terminal).
  assert.equal(pollInterval({ kind: "all", checks: [{ kind: "command", argv: ["node", "--version"], cwd: "home" }, git] }, 0, 20), 250);
});

test("polling: after a long quiet, local checks ease off (more for checks that cost more)", () => {
  const file = { kind: "file" as const, path: "x" };
  const claude = { kind: "command" as const, argv: ["claude", "auth", "status"] };
  // Fast while things happen: nothing changes for the first two minutes.
  assert.equal(pollInterval(file, 9, 1, QUIET_MS - 1), 250);
  assert.equal(pollInterval(claude, 9, 150, QUIET_MS - 1), 300);
  // Quiet: a check that only looks at a file stays fast; one that starts a program runs a third as often.
  assert.equal(pollInterval(file, 9, 1, QUIET_MS), 250);
  assert.equal(pollInterval(claude, 9, 150, QUIET_MS), 900);
  // A long quiet: every check slows down, within limits.
  assert.equal(pollInterval(file, 9, 1, LONG_QUIET_MS), 500);
  assert.equal(pollInterval(claude, 9, 150, LONG_QUIET_MS), 1800);
  assert.equal(pollInterval(claude, 9, 900, LONG_QUIET_MS), 4000);
  // A very slow check (a build) keeps its own pace: never more often than before.
  assert.equal(pollInterval({ kind: "command", argv: ["npm", "run", "build"] }, 2, 5000, LONG_QUIET_MS), 10_000);
});

test("a line that must start at the left edge, there but indented: the hint says so, not that it's missing", async () => {
  const d = mkdtempSync(join(tmpdir(), "gaide-indent-"));
  const check = { kind: "file" as const, path: `${d}/net.py`, contains: "^accuracy\\s*=", hint: "The line accuracy = … isn't right yet." };
  writeFileSync(join(d, "net.py"), "for epoch in range(3):\n    step()\n    accuracy = 1\n");
  const r = await runCheck(check, ctx());
  assert.ok(!r.ok && r.hinted);
  assert.equal(r.detail, "The line accuracy = … should start at the left edge, with no spaces before it (Python stops on a line indented by mistake).");
  writeFileSync(join(d, "net.py"), "for epoch in range(3):\n    step()\n");
  assert.equal((await runCheck(check, ctx())).detail, "The line accuracy = … isn't right yet.", "not there at all: the hint as it is");
  writeFileSync(join(d, "net.py"), "accuracy = 1\n");
  assert.ok((await runCheck(check, ctx())).ok);
  // A pattern that wants the indent (`^\s+…`) is never "indented by mistake".
  writeFileSync(join(d, "net.py"), "x = 1\n");
  assert.equal((await runCheck({ ...check, contains: "^\\s+json\\.dump\\(" , hint: "Indent it." }, ctx())).detail, "Indent it.");
  assert.match(leftEdge("Line 2 should be: from x import y"), /^Line 2 should be: from x import y\. It's there, but it should start at the left edge/);
});

test("PATH helpers: merge without repeats, versions compare by number", () => {
  assert.equal(mergePaths("/a:/b", "/b:/c", undefined, ":/a:"), "/a:/b:/c");
  assert.ok(knownDirs("/Users/x").includes("/Users/x/.local/bin"));
  assert.equal(compareVersions("20.11.1", "20.9"), 1);
  assert.equal(compareVersions("20.9", "20.9.0"), 0);
  assert.equal(compareVersions("18.19.0", "20.9.0"), -1);
});

test("PATH: the shell's start-up files are watched by their times, so the shell is asked again only after one changes", () => {
  const home = mkdtempSync(join(tmpdir(), "gaide-home-"));
  const before = pathFilesStamp(home);
  assert.equal(pathFilesStamp(home), before, "nothing changed");
  writeFileSync(join(home, ".zshrc"), 'export PATH="$HOME/.local/bin:$PATH"\n'); // what an installer does
  const made = pathFilesStamp(home);
  assert.notEqual(made, before);
  utimesSync(join(home, ".zshrc"), new Date(), new Date(Date.now() + 5000));
  assert.notEqual(pathFilesStamp(home), made, "changed again");
});

test("paths in check details are short: relative inside the project, ~ for home", async () => {
  assert.equal(shortPath("/Users/a/Projects/p/app/page.tsx", "/Users/a/Projects/p", "/Users/a"), "app/page.tsx");
  assert.equal(shortPath("/Users/a/Projects/p", "/Users/a/Projects/p", "/Users/a"), "~/Projects/p");
  assert.equal(shortPath("/opt/x", undefined, "/Users/a"), "/opt/x");
  const p = join(dir, "short");
  mkdirSync(p, { recursive: true });
  assert.equal((await runCheck({ kind: "file", path: "{project}/package.json" }, ctx({ project: p }))).detail, "package.json doesn't exist yet");
});


test("command checks fill {project}, {home} and {githubUser} in their arguments (there's no shell to do it)", async () => {
  const project = join(dir, "argv-project");
  mkdirSync(project, { recursive: true });
  writeFileSync(join(project, "main.py"), "print('hi from ada')\n");
  execFileSync("git", ["init", "-q", project]);
  // py_compile <file>: passes only when the file is really there and parses.
  assert.ok((await runCheck({ kind: "command", argv: ["python3", "-m", "py_compile", "{project}/main.py"] }, ctx({ project }))).ok);
  assert.ok(!(await runCheck({ kind: "command", argv: ["python3", "-m", "py_compile", "{project}/nope.py"] }, ctx({ project }))).ok);
  const grep = (who: string) => ["git", "grep", "--untracked", "-q", "-e", who, "--", "main.py"];
  assert.ok((await runCheck({ kind: "command", argv: grep("{githubUser}") }, ctx({ project, githubUser: "ada" }))).ok);
  assert.ok(!(await runCheck({ kind: "command", argv: grep("{githubUser}") }, ctx({ project, githubUser: "bob" }))).ok);
  const missing = await runCheck({ kind: "command", argv: grep("{githubUser}") }, ctx({ project }));
  assert.equal(missing.needs, "githubUser");
  // A file elsewhere on the Mac is never named, not even the home folder's.
  const home = await runCheck({ kind: "command", argv: ["python3", "-m", "py_compile", "{home}/argv-project/main.py"] }, ctx({ project }));
  assert.ok(!home.ok && /inside the project/.test(home.detail));
});

test("command checks never run a program or write a file through an option, whoever wrote them", async () => {
  const project = join(dir, "option-project");
  mkdirSync(project, { recursive: true });
  execFileSync("git", ["init", "-q", project]);
  writeFileSync(join(project, "a.txt"), "x\n");
  const marker = join(project, "ran");
  const tries = [
    ["git", "ls-remote", `--upload-pack=touch ${marker}`, "."],
    ["git", "ls-remote", "-u", `touch ${marker}`, "."],
    ["git", "grep", "--untracked", `-Otouch ${marker}`, "x"],
    ["git", "log", `--output=${marker}`],
    ["git", "log", `--outp=${marker}`],
    ["node", "-e", `require('fs').writeFileSync(${JSON.stringify(marker)}, '')`],
  ];
  for (const argv of tries) {
    const r = await runCheck({ kind: "command", argv }, ctx({ project }));
    assert.ok(!r.ok, argv.join(" "));
    assert.ok(!(await runCheck({ kind: "file", path: marker }, ctx())).ok, `${argv.join(" ")} ran`);
  }
});

test("a failing check with a hint says the hint; a passing one, or one that needs a value, doesn't", async () => {
  const p = join(dir, "hinted");
  mkdirSync(p, { recursive: true });
  writeFileSync(join(p, "Dockerfile"), "FROM python:3.13-slim\nWORKDIR /app\n");
  const c = (contains: string) => ({ kind: "file" as const, path: "{project}/Dockerfile", contains, hint: "The WORKDIR line is missing." });
  assert.deepEqual(await runCheck(c("^CMD"), ctx({ project: p })).then((r) => [r.ok, r.detail, r.hinted]), [false, "The WORKDIR line is missing.", true]);
  assert.deepEqual(await runCheck(c("^WORKDIR /app"), ctx({ project: p })).then((r) => [r.ok, r.hinted]), [true, undefined]);
  assert.deepEqual(await runCheck(c("^CMD"), ctx()).then((r) => [r.needs, r.hinted]), ["project", undefined]);
});
