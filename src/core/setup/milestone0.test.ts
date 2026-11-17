import assert from "node:assert/strict";
import { test } from "node:test";
import { fillText, StepSchema, type Check } from "../../shared/plan.ts";
import { GuideDb } from "../db.ts";
import { isTargetName } from "../targets.ts";
import { codingAiStepRole, GIT_EMAIL_SET, GIT_NAME_SET, OPEN_APP_HINT, setupMilestone, slugify } from "./milestone0.ts";
import { momentary } from "../runner.ts";
import { wordingProblem } from "../stepRules.ts";
import { githubIdentity } from "./gitIdentity.ts";
import { TARGETS } from "../targets.ts";

const m = setupMilestone();

test("milestone 0 covers the PRD's setup list, in order", () => {
  assert.equal(m.kind, "setup");
  assert.deepEqual(
    m.steps.map((s) => s.title),
    [
      "Install Apple's command line tools",
      "Download VS Code",
      "Move VS Code to Applications",
      "Create a GitHub account",
      "Tell Git your name and email",
      "Install Claude Code",
      "Sign in to Claude Code",
      "Leave Claude Code",
      "Make your project folder",
      "Make it a Git repository",
    ],
  );
});

test("every step says in which app, what to do there and what shows after", () => {
  for (const s of m.steps) {
    assert.equal(wordingProblem(s), null, s.title);
    assert.ok(s.expect && fillText(s.expect, { project: "/Users/a/Projects/my-climbing-log", home: "/Users/a" }).length <= 400, s.title);
  }
});

test("a download counts as done when the app is already installed (nobody downloads what they have)", () => {
  const download = m.steps.find((s) => s.title === "Download VS Code")!;
  assert.deepEqual(download.check, {
    kind: "any",
    checks: [{ kind: "app", names: ["Visual Studio Code", "Cursor"] }, { kind: "download", name: "^VSCode-darwin.*\\.zip$|^Visual Studio Code.*\\.app$" }],
  });
  const name = new RegExp("^VSCode-darwin.*\\.zip$|^Visual Studio Code.*\\.app$", "i");
  for (const ok of ["VSCode-darwin-universal.zip", "VSCode-darwin-arm64 (1).zip", "Visual Studio Code.app", "Visual Studio Code 2.app"]) assert.ok(name.test(ok), ok);
  for (const no of ["VSCode-darwin-universal.zip.crdownload", "VSCode-darwin-universal.zip.download", "notes.zip"]) assert.ok(!name.test(no), no);
});

test("leaving the coding AI is its own step: checked, and never ticked off before its turn", () => {
  const titles = m.steps.map((s) => s.title);
  const leave = m.steps.find((s) => codingAiStepRole(s) === "leave")!;
  assert.equal(titles.indexOf(leave.title), titles.indexOf("Sign in to Claude Code") + 1, "right after signing in");
  assert.deepEqual(leave.check, { kind: "codingAi", open: "none" });
  assert.ok(momentary(leave.check));
  assert.equal(leave.copyText, "/exit");
});

test("installing Claude Code also makes Terminal find it (its folder isn't searched on a new Mac)", () => {
  const install = m.steps.find((s) => codingAiStepRole(s) === "install")!;
  assert.ok(install.copyText!.startsWith("curl -fsSL https://claude.ai/install.sh | bash && "));
  assert.match(install.copyText!, /grep -qs '\\\.local\/bin' ~\/\.zshrc \|\| echo 'export PATH="\$HOME\/\.local\/bin:\$PATH"' >> ~\/\.zshrc/);
  assert.ok(!install.copyText!.includes("\n"), "one line: one paste, one Return");
  const codex = setupMilestone("codex").steps.find((s) => codingAiStepRole(s) === "install")!;
  assert.equal(codex.copyText, "curl -fsSL https://chatgpt.com/codex/install.sh | sh");
});

test("every step is valid, has a check, a known target with an app hint, and a bubble that fits", () => {
  for (const s of m.steps) {
    StepSchema.parse({ ...s, id: "x", status: "todo" });
    assert.ok(s.target && "name" in s.target && isTargetName(s.target.name), s.title);
    assert.ok(OPEN_APP_HINT[TARGETS[(s.target as { name: keyof typeof TARGETS }).name].appName], s.title);
    assert.ok(fillText(s.bubble, { project: "/Users/a/Projects/my-climbing-log", home: "/Users/a" }).length <= 140, s.title);
  }
});

const runsGit = (c: Check): boolean =>
  (c.kind === "command" && c.argv[0] === "git") || c.kind === "git" || ((c.kind === "all" || c.kind === "any") && c.checks.some(runsGit));

test("every check that runs git confirms Apple's command line tools first (no surprise install dialog)", () => {
  for (const s of m.steps.filter((s) => runsGit(s.check))) {
    assert.equal(s.check.kind, "all", s.title);
    const first = (s.check as { checks: Check[] }).checks[0];
    assert.deepEqual(first.kind === "command" && first.argv, ["xcode-select", "-p"], s.title);
  }
});

test("project folder commands are filled in with a ~ path", () => {
  const folder = m.steps.find((s) => s.title === "Make it a Git repository")!;
  assert.equal(fillText(folder.copyText!, { project: "/Users/a/Projects/climb", home: "/Users/a" }), "cd ~/Projects/climb && git init");
  assert.equal(fillText("{project}", {}), "{project}"); // unknown stays visible
});

test("folder names are safe in a shell command", () => {
  assert.equal(slugify("My Climbing Log!"), "my-climbing-log");
  assert.equal(slugify("Café · Tracker"), "cafe-tracker");
  assert.equal(slugify("$(rm -rf ~)"), "rm-rf");
  assert.equal(slugify("!!!"), "my-first-project");
});

test("milestone 0 saves to the database and reads back with its copy text", () => {
  const db = new GuideDb(":memory:");
  const id = db.createPlan({
    idea: { title: "My first project", pitch: "x", whyItFits: "", skillsTaught: [], estimatedHours: 1, finishedLooksLike: "", stack: "web" },
    profile: { interests: ["x"], dailyApps: [], skills: [], hoursPerWeek: 3 },
    milestones: [setupMilestone()],
  });
  const steps = db.getPlan(id)!.milestones[0].steps;
  assert.equal(steps.length, 10);
  assert.match(steps[0].expect!, /Install/, "what you should see is saved too");
  assert.equal(steps[0].copyText, "xcode-select --install");
});

test("Git's name and email: one line to paste, filled in shell-safe, or with the examples", () => {
  const git = m.steps.find((s) => s.title === "Tell Git your name and email")!;
  assert.ok(!git.copyText!.includes("\n"), "one line: one paste, one Return");
  assert.equal(
    fillText(git.copyText!, { gitName: "Ada Lovelace", gitEmail: "1+ada@users.noreply.github.com" }),
    'git config --global user.name "Ada Lovelace" && git config --global user.email "1+ada@users.noreply.github.com"',
  );
  // A name can't break out of its quotes.
  assert.equal(fillText('"{gitName}"', { gitName: 'Bob "B" $(rm -rf ~) `x` \\' }), '"Bob \\"B\\" \\$(rm -rf ~) \\`x\\` \\\\"');
  // Unknown: the examples, which the learner changes (and the check refuses).
  assert.equal(fillText(git.copyText!, {}), 'git config --global user.name "Your Name" && git config --global user.email "you@example.com"');
});

test("Git's name and email check refuses the examples", () => {
  const name = new RegExp(GIT_NAME_SET, "i");
  const email = new RegExp(GIT_EMAIL_SET, "i");
  for (const ok of ["Ada Lovelace\n", "ada\n", "Your Name Here\n"]) assert.ok(name.test(ok), ok);
  for (const no of ["Your Name\n", "your name", "  Your Name  \n", "", "\n"]) assert.ok(!name.test(no), JSON.stringify(no));
  for (const ok of ["ada@lovelace.dev\n", "1+ada@users.noreply.github.com\n"]) assert.ok(email.test(ok), ok);
  for (const no of ["you@example.com\n", "YOU@EXAMPLE.COM", "ada\n", "ada@\n", ""]) assert.ok(!email.test(no), JSON.stringify(no));
});

test("GitHub's private email for the account, from its public profile; nothing when GitHub can't say", async () => {
  const fake = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;
  assert.deepEqual(await githubIdentity("ada", fake(200, { id: 583231, login: "ada", name: "Ada Lovelace" })), {
    email: "583231+ada@users.noreply.github.com",
    name: "Ada Lovelace",
  });
  assert.deepEqual(await githubIdentity("ada", fake(200, { id: 7, login: "Ada", name: null })), { email: "7+Ada@users.noreply.github.com", name: undefined });
  assert.equal(await githubIdentity("nobody", fake(404, { message: "Not Found" })), undefined);
  assert.equal(await githubIdentity("ada", fake(200, { id: "7", login: "ada" })), undefined);
  assert.equal(await githubIdentity("ada", fake(200, { id: 7, login: "a d a" })), undefined);
  assert.equal(await githubIdentity("ada", (async () => { throw new Error("offline"); }) as typeof fetch), undefined);
});
