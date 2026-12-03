// Gaide doing a setup step itself (core/coach.ts says which steps, and what to run). It runs only after the learner
// said yes: for this one step (the button), or for every step like it ("always"). It runs the programs one after
// the other, without a shell unless the line is one of Gaide's own fixed lines, and keeps the end of what they
// printed. It never decides that the step is done: the step's own check does, as for a step the learner did.
import { execFile } from "node:child_process";
import type { Doable } from "./coach.ts";

export type Job = {
  stepId: string;
  /** The command as the learner would have typed it. */
  command: string;
  /** "ran": every program ended well (the step's check has the last word). "failed": one did not; the learner does the step. */
  state: "running" | "ran" | "failed";
  /** The end of what the programs printed (for the window, when something went wrong). */
  output: string;
  /** When it started (ms since 1970): the card and the window count up from it while it runs. */
  since: number;
};

export type RunProgram = (argv: string[], o: { cwd: string; env: NodeJS.ProcessEnv; timeoutMs: number }) => Promise<{ ok: boolean; output: string }>;

const KEEP = 2000;

/** Runs one program. No terminal is attached, so a program that asks a question gets no answer and ends. */
export const runProgram: RunProgram = (argv, o) =>
  new Promise((resolve) => {
    const child = execFile(argv[0], argv.slice(1), { cwd: o.cwd, env: o.env, timeout: o.timeoutMs, maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) => {
      const output = `${stdout}${stderr}`.slice(-KEEP);
      resolve({ ok: !err, output: err && !output.trim() ? String(err.message).slice(-KEEP) : output });
    });
    child.stdin?.end();
  });

export class SetupAgent {
  private job: Job | null = null;
  private readonly run: RunProgram;
  private readonly timeoutMs: number;

  constructor(o: { run?: RunProgram; timeoutMs?: number } = {}) {
    this.run = o.run ?? runProgram;
    this.timeoutMs = o.timeoutMs ?? 15 * 60_000;
  }

  /** What Gaide is doing, or did last, for `stepId` (null: nothing for this step). */
  for(stepId: string | undefined): Job | null {
    return this.job && this.job.stepId === stepId ? this.job : null;
  }

  /** The job running now, for any step (null: none). */
  running(): Job | null {
    return this.busy ? this.job : null;
  }

  get busy(): boolean {
    return this.job?.state === "running";
  }

  /** Forgets a job that ended (the step moved on, or the learner does it now). A running one is never dropped. */
  clear() {
    if (!this.busy) this.job = null;
  }

  /**
   * Does the step: each program in turn, stopping at the first that fails. `dirs`: where "home" and "project" are.
   * `changed` is called when the state changes (so the bubble and the window follow). One job at a time.
   */
  async do(stepId: string, what: Doable, o: { dirs: { home: string; project?: string }; env: NodeJS.ProcessEnv; changed?: () => void }): Promise<Job | null> {
    if (this.busy) return null;
    const job: Job = { stepId, command: what.command, state: "running", output: "", since: Date.now() };
    this.job = job;
    o.changed?.();
    let ok = true;
    for (const r of what.runs) {
      const cwd = r.cwd === "project" ? o.dirs.project : o.dirs.home;
      if (!cwd) {
        ok = false;
        job.output = "The project folder isn't there yet.";
        break;
      }
      const res = await this.run(r.argv, { cwd, env: o.env, timeoutMs: this.timeoutMs }).catch((e) => ({ ok: false, output: String((e as Error).message ?? e) }));
      job.output = `${job.output}${res.output}`.slice(-KEEP);
      if (!res.ok) {
        ok = false;
        break;
      }
    }
    job.state = ok ? "ran" : "failed";
    o.changed?.();
    return job;
  }
}
