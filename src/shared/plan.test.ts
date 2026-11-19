import assert from "node:assert/strict";
import { test } from "node:test";
import { CheckSchema, currentStep, nextStepAfter, ownValuesIn, ownValuesSentence, StepSchema, type Step } from "./plan.ts";
import { toFtsQuery } from "./search.ts";

const ok = (v: unknown) => CheckSchema.safeParse(v).success;

test("command checks run allowed programs only, as argv (never a shell)", () => {
  assert.ok(ok({ kind: "command", argv: ["node", "-v"], minVersion: "20" }));
  assert.ok(!ok({ kind: "command", argv: ["rm", "-rf", "~"] }));
  assert.ok(!ok({ kind: "command", argv: ["bash", "-c", "node -v"] }));
  assert.ok(!ok({ kind: "command", argv: [] }));
  assert.ok(!ok({ kind: "command", argv: ["node"], minVersion: "twenty" }));
});

test("http checks are http(s) only", () => {
  assert.ok(ok({ kind: "http", url: "https://api.github.com/users/{githubUser}" }));
  assert.ok(!ok({ kind: "http", url: "file:///etc/passwd" }));
});

test("checks combine with all / any", () => {
  assert.ok(
    ok({
      kind: "all",
      checks: [
        { kind: "git", is: "repo" },
        { kind: "any", checks: [{ kind: "app", names: ["Visual Studio Code"] }, { kind: "file", path: "{home}/x", exists: false }] },
      ],
    }),
  );
  assert.ok(!ok({ kind: "all", checks: [] }));
  assert.ok(!ok({ kind: "git", is: "maybe" }));
});

const s = (id: string, status: Step["status"] = "todo"): Step => ({
  id,
  title: id,
  instructions: "x",
  whyItMatters: "",
  doneWhen: "x",
  estimatedMinutes: 5,
  searchTerms: [],
  check: { kind: "git", is: "repo" },
  bubble: id,
  status,
});

test("every step needs a check and a bubble", () => {
  const { check: _c, ...noCheck } = s("a");
  assert.ok(!StepSchema.safeParse(noCheck).success);
  assert.ok(!StepSchema.safeParse({ ...s("a"), bubble: "" }).success);
  assert.ok(StepSchema.safeParse({ ...s("a"), target: { name: "chrome.address" } }).success);
  assert.ok(StepSchema.safeParse({ ...s("a"), target: { bundleId: "com.apple.Terminal", query: { role: "AXTextArea" }, anchor: "start" } }).success);
});

test("the current step is the first not done or skipped; the next one skips finished steps", () => {
  const plan = {
    milestones: [
      { id: "m1", title: "1", goal: "", kind: "setup" as const, steps: [s("a", "done"), s("b", "skipped")] },
      { id: "m2", title: "2", goal: "", kind: "build" as const, steps: [s("c"), s("d", "done"), s("e")] },
    ],
  };
  assert.equal(currentStep(plan)?.step.id, "c");
  assert.equal(currentStep(plan)?.milestone.id, "m2");
  assert.equal(nextStepAfter(plan, "c")?.id, "e");
  assert.equal(nextStepAfter(plan, "e"), null);
  assert.equal(currentStep({ milestones: [] }), null);
});

test("full-text queries ignore punctuation and let the last word be unfinished", () => {
  assert.equal(toFtsQuery("npm ERR! enoe"), `"npm" "ERR" "enoe"*`);
  assert.equal(toFtsQuery(`a OR b`), `"a" "OR" "b"*`); // FTS5 operators become plain words
  assert.equal(toFtsQuery(`" * !`), "");
});

test("ownValuesIn: the examples the learner must change, in order, and only the unknown ones", () => {
  const cmd = 'git config --global user.name "{gitName}" && git config --global user.email "{gitEmail}"';
  assert.deepEqual(ownValuesIn(cmd, {}).map((o) => o.example), ["Your Name", "you@example.com"]);
  assert.deepEqual(ownValuesIn(cmd, { gitName: "Ada" }), [{ example: "you@example.com", what: "your email" }]);
  assert.deepEqual(ownValuesIn(cmd, { gitName: "Ada", gitEmail: "a@b.co" }), []);
  assert.deepEqual(ownValuesIn("uv venv .venv", {}), []);
  assert.equal(ownValuesSentence(ownValuesIn(cmd, { gitName: "Ada" })), "First change `you@example.com` to your email.");
  assert.equal(ownValuesSentence(ownValuesIn(cmd, {})), "First change `Your Name` to your name and `you@example.com` to your email.");
  assert.equal(ownValuesSentence([]), "");
});
