// The starter project, start to finish, in the real app (development only):
//   GAIDE_PROJECTS_DIR=<tmp dir> GAIDE_SMOKE_STARTER=<out dir> npx electron-vite preview
// It plays the learner for each step: it types each file one line at a time (saving after each line, as a learner
// presses ⌘S), stands in for Python's output (digits.csv and metrics.json, with the numbers of real runs), makes a
// guess before each question, and commits. It times each step, from the last save to the next step, and prints the
// hints seen while typing. Nothing is installed: Gaide only runs its own setup for the project folder and `git init`
// (both in the throwaway folder). Steps that need a real app or an install outside the project are skipped.
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { BrowserWindow } from "electron";
import { LOOK_PY, MODEL_PY, NET_DATA, NET_LOOP, NET_MODEL, NET_SCORE } from "../../core/setup/starter.ts";
import type { GuideView } from "../../shared/ipc.ts";
import type { GuideService } from "../guide.ts";
import type { ProjectService } from "../projects.ts";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** What the learner's file holds after each starter step that writes it. */
const FILES: Record<string, { file: string; code: string; base?: string }> = {
  "Write look.py": { file: "look.py", code: LOOK_PY },
  "Write model.py": { file: "model.py", code: MODEL_PY },
  "Get the data ready for PyTorch": { file: "net.py", code: NET_DATA },
  "Write your network": { file: "net.py", code: NET_MODEL, base: NET_DATA },
  "Write the training loop": { file: "net.py", code: NET_LOOP, base: `${NET_DATA}\n\n${NET_MODEL}` },
  "Score your network": { file: "net.py", code: NET_SCORE, base: `${NET_DATA}\n\n${NET_MODEL}\n\n${NET_LOOP}` },
};

/** The guess before each question (some right, some wrong), by the step's title. */
const GUESSES: Record<string, number> = { "Look at the data": 1, "Train your first model": 2, "Write the training loop": 0, "Train your neural network": 0 };

export async function smokeStarter(o: {
  dir: string;
  guide: GuideService;
  projects: ProjectService;
  views: { latest: GuideView | null };
  navigate: (route: string) => BrowserWindow;
  /** Milliseconds between saves while typing (default 300). */
  lineMs?: number;
  /** A picture of the overlay alone (the cursor guide's card). */
  overlayShot?: (name: string) => Promise<void>;
  /** A Python with pandas, scikit-learn and PyTorch: the run steps run the learner's files with it. */
  python?: string;
  /** The coding AI picked last ("claude", "codex"). */
  codingAi?: string;
  /** Say yes at the install step: Gaide runs the real line. */
  doTools?: boolean;
  /** Settings → Guide: "cursor" (the default) or "character". */
  look?: string;
  /** A picture of the card at every step. */
  everyCard?: boolean;
  /** Stop when this step comes up (to quit halfway; run again with the same GAIDE_DB to go on from there). */
  stopAt?: string;
}) {
  const { guide, projects, views } = o;
  const lineMs = o.lineMs ?? 300;
  mkdirSync(o.dir, { recursive: true });
  const log = (...a: unknown[]) => console.log("STARTER", ...a);
  const run = () => views.latest?.run ?? null;
  const current = () => run()?.current ?? null;
  const title = () => current()?.title ?? (run()?.finished ? "(finished)" : "(none)");
  const shot = async (name: string, route: string) => {
    const win = o.navigate(route);
    await wait(800);
    writeFileSync(join(o.dir, `${name}.png`), (await win.webContents.capturePage()).toPNG());
  };
  const moved = async (from: string, timeoutMs: number) => {
    const t0 = performance.now();
    while (performance.now() - t0 < timeoutMs) {
      if (title() !== from) return Math.round(performance.now() - t0);
      await wait(10);
    }
    return null;
  };

  // Warnings and errors from the app's pages (React, the overlay): they don't reach this log otherwise.
  const { webContents } = await import("electron");
  for (const w of webContents.getAllWebContents())
    w.on("console-message", (e) => {
      const level = String((e as unknown as { level?: string | number }).level);
      if (/warn|error|^[23]$/.test(level)) log(`PAGE ${level}: ${String((e as unknown as { message?: string }).message).slice(0, 300)}`);
    });
  if (o.look) await guide.setLook(o.look);
  // The coding AI picked last (the starter takes it over, though it uses none): "codex" has no hooks.
  if (o.codingAi) projects.setCodingAi(o.codingAi);
  let t = performance.now();
  const id = projects.startStarter();
  log(`startStarter in ${Math.round(performance.now() - t)} ms (project ${id})`);
  const plan = projects.view().plan ?? null;
  const project = plan?.projectDir ?? guide.activePlan()?.projectDir;
  if (!project) throw new Error("the starter has no project folder");
  t = performance.now();
  await guide.resume();
  log(`start guiding in ${Math.round(performance.now() - t)} ms; at: ${title()}`);
  log("already done at start:", run()!.steps.filter((s) => s.status !== "todo").map((s) => s.title).join(" | ") || "(none)");
  await shot("starter-start", `project/${id}`);

  const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=Gaide Test", "-c", "user.email=test@example.com", ...args], { cwd: project, stdio: "pipe" }).toString();
  const write = (file: string, body: string) => writeFileSync(join(project, file), body);

  const act = async (step: string): Promise<true | "skip" | "wait"> => {
    if (step === "Make your project folder" || step === "Make it a Git repository") {
      const offer = views.latest?.coach.setup;
      if (offer?.state !== "offer") throw new Error(`Gaide doesn't offer to do "${step}" (${JSON.stringify(offer)})`);
      const t1 = performance.now();
      log(`Gaide does "${step}" (${offer.command}):`, await guide.doSetup(), `${Math.round(performance.now() - t1)} ms`);
      return true;
    }
    // Gaide offers to run the one line (not said yes to here: it would get uv and PyTorch). What the line leaves, as
    // the learner who pasted it would have: .venv's Python (a stand-in that only answers --version) and requirements.txt.
    if (step === "Install Python and the ML tools") {
      const offer = views.latest?.coach.setup;
      log(`Gaide's offer at "${step}": ${offer?.state} | ${offer?.command.slice(0, 80)}…`);
      // GAIDE_STARTER_DO_TOOLS: say yes, and Gaide runs the real line (run it with HOME set to a throwaway folder:
      // the line puts uv in ~/.local/bin and its downloads in ~/.cache).
      // Only with a throwaway HOME: the line writes to ~/.local/bin and ~/.cache, and this is a test.
      const realHome = (await import("node:os")).userInfo().homedir;
      if (o.doTools && process.env.HOME === realHome) log(`  not running the real line: HOME is your real home folder (set HOME to a throwaway folder)`);
      if (o.doTools && process.env.HOME !== realHome) {
        const t1 = performance.now();
        const job = guide.doSetup();
        await wait(1500);
        log(`  while it runs: ${views.latest?.coach.setup?.state} | ${current()?.detail}`);
        const ran = await job;
        log(`  Gaide ran it: ${ran} in ${Math.round(performance.now() - t1)} ms`);
        if (!ran) {
          await shot("starter-tools-failed", `project/${id}`); // what the learner sees when it didn't work
          await o.overlayShot?.("starter-tools-failed-card");
        }
        return true;
      }
      mkdirSync(join(project, ".venv/bin"), { recursive: true });
      writeFileSync(join(project, ".venv/bin/python"), "#!/bin/sh\necho Python 3.12.7\n", { mode: 0o755 });
      await wait(400); // uv takes its time; the list comes last
      write("requirements.txt", "jupyter==1.1.1\nmatplotlib==3.9.2\npandas==2.2.3\nscikit-learn==1.5.2\ntorch==2.5.1\n");
      return true;
    }
    if (step in GUESSES) {
      const q = views.latest?.coach.predict;
      if (!q) log(`BUG? no question before "${step}"`);
      else log(`guess at "${step}": "${q.options[GUESSES[step]]}" ->`, guide.guess(GUESSES[step]));
    }
    const typed = FILES[step];
    if (typed) {
      const lines = typed.code.split("\n");
      const head = typed.base ? `${typed.base}\n\n` : "";
      const hints: string[] = [];
      for (let n = 1; n <= lines.length; n++) {
        write(typed.file, `${head}${lines.slice(0, n).join("\n")}\n`);
        if (n === lines.length) break; // the last save: timed from here
        await wait(lineMs);
        if (n < lines.length && title() === step) {
          const d = current()?.detail ?? "";
          if (hints.at(-1) !== d) hints.push(`${n}: ${d}`);
        }
        if (title() !== step && n < lines.length) {
          log(`BUG? "${step}" passed after ${n} of ${lines.length} lines`);
          break;
        }
      }
      log(`"${step}" hints while typing:`, hints.join(" || ") || "(none)");
      return true;
    }
    // With a real Python (GAIDE_STARTER_PYTHON): the learner's own files, run for real, timed.
    const RUNS: Record<string, string> = { "Look at the data": "look.py", "Train your first model": "model.py", "Train your neural network": "net.py" };
    if (o.python && RUNS[step]) {
      const t1 = performance.now();
      const out = execFileSync(o.python, [RUNS[step]], { cwd: project, stdio: "pipe" }).toString();
      log(`  ran ${RUNS[step]} in ${Math.round(performance.now() - t1)} ms: ${out.trim().split("\n").slice(-2).join(" | ")}`);
      return true;
    }
    // Python's output, as real runs of the starter's code make it (docs/log/PLAN.md, "The starter project").
    if (step === "Look at the data") return write("digits.csv", `${Array.from({ length: 64 }, (_, i) => i).join(",")},label\n0,0,5,13,9,1\n`), true;
    if (step === "Train your first model") return write("metrics.json", JSON.stringify({ model: "logistic regression", accuracy: 0.9638888888888889 })), true;
    if (step === "Train your neural network") return write("metrics.json", JSON.stringify({ model: "neural network", accuracy: 0.9611111111111111 })), true;
    if (step === "Save your project in Git") return git("add", "."), git("commit", "-qm", "My first ML project"), true;
    // Needs a real app (VS Code with the folder), or installs outside the project (Git's global name, uv, VS Code).
    return "wait";
  };

  const timings: { step: string; how: string; ms: number | null }[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < 40 && !run()?.finished; i++) {
    const step = title();
    if (step === o.stopAt) {
      log(`stopping at "${step}" (guess saved: ${views.latest?.coach.predict?.guess ?? "none"})`);
      break;
    }
    if (seen.has(step)) {
      log(`BUG? back at a step already done: "${step}"`);
      break;
    }
    seen.add(step);
    await wait(120);
    const c = views.latest?.coach;
    if (c?.lastGuess) log(`  after "${c.lastGuess.title}": [${c.lastGuess.right}] ${c.lastGuess.text}`);
    // The card right after a guess says how it went.
    if (step === "Write model.py" || step === "Save your project in Git") await o.overlayShot?.(`starter-result-${step.split(" ")[0].toLowerCase()}`);
    // GAIDE_STARTER_SHOTS=1: the card at every step, before the learner does anything (starter-card-NN.png).
    if (o.everyCard) await o.overlayShot?.(`starter-card-${String(i + 1).padStart(2, "0")}`);
    const t0 = performance.now();
    const how = await act(step);
    if (how === "wait") {
      const ms = await moved(step, 4000);
      if (ms !== null) timings.push({ step, how: "passed by itself", ms });
      else {
        log(`skipping "${step}" (${current()?.detail})`);
        timings.push({ step, how: "skipped", ms: null });
        await guide.skip();
        await moved(step, 3000);
      }
      continue;
    }
    const after = performance.now();
    const ms = await moved(step, 20_000);
    timings.push({ step, how: "acted", ms: ms === null ? null : Math.round(performance.now() - after) });
    if (ms === null) {
      log(`STUCK at "${step}" after ${Math.round(performance.now() - t0)} ms: ${current()?.detail}`);
      await guide.skip();
      await moved(step, 3000);
    }
  }
  const c = views.latest?.coach;
  if (c?.lastGuess) log(`  after "${c.lastGuess.title}": [${c.lastGuess.right}] ${c.lastGuess.text}`);
  for (const x of timings) log(`${x.ms === null ? "   —  " : String(x.ms).padStart(5) + " ms"}  ${x.how.padEnd(16)} ${x.step}`);
  log("finished:", run()?.finished, "| statuses:", JSON.stringify(run()?.steps.map((s) => s.status)));
  await shot("starter-done", `project/${id}`);
  if (run()?.finished) {
    const report = projects.testReport("starter");
    if (report) writeFileSync(join(o.dir, "report.md"), report.text ?? JSON.stringify(report));
    log("report:", report ? join(o.dir, "report.md") : "(none)");
    await shot("starter-plan", `project/${id}/plan`);
    await shot("starter-finish", `project/${id}/finish`);
    await shot("starter-home", "home");
  }
}
