import assert from "node:assert/strict";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { doable } from "./coach.ts";
import { setupMilestone } from "./setup/milestone0.ts";
import { SetupAgent, type RunProgram } from "./setupAgent.ts";

test("Gaide does a setup step for real: the folder, then the Git repository in it", async () => {
  const home = mkdtempSync(join(tmpdir(), "gaide-agent-"));
  const project = join(home, "Projects", "send-log");
  const steps = setupMilestone("claude").steps;
  const vars = { project, home };
  const agent = new SetupAgent();
  const states: string[] = [];
  const go = (title: string, id: string) =>
    agent.do(id, doable(steps.find((s) => s.title.startsWith(title))!, vars, true)!, { dirs: { home, project }, env: process.env, changed: () => void states.push(agent.for(id)!.state) });
  assert.equal((await go("Make your project folder", "s1"))?.state, "ran");
  assert.ok(existsSync(project));
  const git = await go("Make it a Git", "s2");
  assert.equal(git?.state, "ran");
  assert.match(git!.output, /Initialized empty Git repository/);
  assert.ok(existsSync(join(project, ".git")));
  assert.deepEqual(states, ["running", "ran", "running", "ran"]);
  assert.equal(agent.for("s1"), null); // only the newest job is kept
  assert.equal(agent.for("s2")?.command, `cd ${project} && git init`.replace(home, "~"));
});

test("it stops at the first program that fails, keeps what it printed, and never runs two jobs at once", async () => {
  const ran: string[][] = [];
  let release = () => {};
  const run: RunProgram = async (argv) => {
    ran.push(argv);
    if (argv[0] === "slow") await new Promise<void>((r) => (release = r));
    return argv[0] === "bad" ? { ok: false, output: "bad: it broke\n" } : { ok: true, output: `${argv[0]} ok\n` };
  };
  const agent = new SetupAgent({ run });
  const o = { dirs: { home: "/h" }, env: {} };
  const cmd = (...names: string[]) => ({ command: names.join(" && "), runs: names.map((n) => ({ argv: [n], cwd: "home" as const })) });
  const job = await agent.do("a", cmd("one", "bad", "never"), o);
  assert.deepEqual([job?.state, job?.output], ["failed", "one ok\nbad: it broke\n"]);
  assert.deepEqual(ran, [["one"], ["bad"]]);
  // A step that needs the project folder before there is one.
  assert.equal((await agent.do("b", { command: "x", runs: [{ argv: ["x"], cwd: "project" }] }, o))?.state, "failed");
  const slow = agent.do("c", cmd("slow"), o);
  assert.equal(agent.busy, true);
  assert.equal(await agent.do("d", cmd("one"), o), null);
  agent.clear();
  assert.equal(agent.for("c")?.state, "running"); // a running job is never dropped
  assert.equal(agent.running()?.stepId, "c"); // what the card names while the next step waits
  release();
  assert.equal((await slow)?.state, "ran");
  assert.equal(agent.running(), null);
  agent.clear();
  assert.equal(agent.for("c"), null);
});
