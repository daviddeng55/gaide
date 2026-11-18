// A whole project, start to finish, in the real app (development only):
//   GAIDE_AI=mock GAIDE_PROJECTS_DIR=<tmp dir> GAIDE_SMOKE_E2E=<out dir> npx electron-vite preview
// New project → pick → every step of setup, tools and the plan → finish (live link, README, test report). It plays
// the user for each step (makes files, runs git, starts a small local server on port 3000, plays Claude Code's
// hooks) and times how long until the guide moves on. Steps this Mac has already done should tick off by themselves.
// The remote is a bare repository in the throwaway folder; nothing is pushed anywhere real.
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import type { BrowserWindow } from "electron";
import type { GuideView } from "../shared/ipc.ts";
import type { GuideService } from "./guide.ts";
import type { ProjectService } from "./projects.ts";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=Gaide Test", "-c", "user.email=test@example.com", ...args], { cwd, stdio: "pipe" }).toString();

const portFree = (port: number) =>
  new Promise<boolean>((resolve) => {
    const s = createServer().once("error", () => resolve(false)).once("listening", () => s.close(() => resolve(true)));
    s.listen(port, "127.0.0.1");
  });

export async function smokeE2E(o: {
  dir: string;
  guide: GuideService;
  projects: ProjectService;
  views: { latest: GuideView | null };
  navigate: (route: string) => BrowserWindow;
  eventsFile: string;
  /** A picture of the guide on screen (the bubble and its button). */
  overlayShot?: (name: string) => Promise<void>;
}) {
  const { guide, projects, views } = o;
  mkdirSync(o.dir, { recursive: true });
  const log = (...a: unknown[]) => console.log("E2E", ...a);
  const run = () => views.latest?.run ?? null;
  const current = () => run()?.current ?? null;
  const title = () => current()?.title ?? (run()?.finished ? "(finished)" : "(none)");
  const shot = async (name: string, route: string) => {
    const win = o.navigate(route);
    await wait(800);
    writeFileSync(join(o.dir, `${name}.png`), (await win.webContents.capturePage()).toPNG());
  };
  /** Waits until the current step is no longer `from`; returns ms, or null on timeout. */
  const moved = async (from: string, timeoutMs: number) => {
    const t0 = performance.now();
    while (performance.now() - t0 < timeoutMs) {
      if (title() !== from) return Math.round(performance.now() - t0);
      await wait(25);
    }
    return null;
  };
  const claudeTurn = async (write: () => void) => {
    const line = (event: string) => appendFileSync(o.eventsFile, `{"event":"${event}","at":${Math.floor(Date.now() / 1000)}}\n`);
    line("prompt");
    await wait(300);
    write();
    line("edit");
    await wait(150);
    line("stop");
  };

  if (!(await portFree(3000))) throw new Error("port 3000 is in use on this Mac: stop that server first");

  // ---------- the picker ----------
  let t = performance.now();
  await projects.ideasFor({ interests: ["rock climbing"], dailyApps: ["Strava"], skills: [], hoursPerWeek: 5 });
  log(`ideas in ${Math.round(performance.now() - t)} ms:`, projects.view().ideas.map((i) => i.title).join(" | "));
  t = performance.now();
  const id = await projects.pick(0);
  if (!id) throw new Error(`pick failed: ${projects.view().error}`);
  const plan = projects.view().plan!;
  const project = plan.projectDir!;
  log(`plan in ${Math.round(performance.now() - t)} ms:`, plan.milestones.map((m) => `${m.kind}:${m.title}(${m.steps.length})`).join(", "));
  if (projects.view().error) log("note after pick:", projects.view().error);

  // ---------- guiding ----------
  guide.setGithubUser("octocat"); // a well-known public account: nothing about this Mac's user is sent anywhere
  t = performance.now();
  await guide.resume();
  log(`start guiding in ${Math.round(performance.now() - t)} ms; at: ${title()}`);
  log("already done at start:", run()!.steps.filter((s) => s.status !== "todo").map((s) => s.title).join(" | ") || "(none)");
  await shot("e2e-start", `project/${id}`);

  const box: { server: ChildProcess | null } = { server: null };
  const remote = join(o.dir, "remote.git");
  const page = join(project, "app", "page.tsx");
  const writePage = (body: string) => {
    mkdirSync(join(project, "app"), { recursive: true });
    writeFileSync(page, body);
  };

  /** What the user does for a step (by title). Returns false when this run can't do it. */
  const act = async (step: string): Promise<boolean | "ask" | "skip"> => {
    // One-time setup: the user says yes, and Gaide does the step itself (the real thing: it runs mkdir and git init).
    if (step === "Make your project folder" || step === "Make it a Git repository") {
      const offer = views.latest?.coach.setup;
      if (offer?.state !== "offer") throw new Error(`Gaide doesn't offer to do "${step}" (${JSON.stringify(offer)})`);
      if (step === "Make your project folder") {
        await shot("e2e-setup-offer", `project/${id}`);
        await o.overlayShot?.("e2e-bubble-do");
      }
      log(`Gaide does "${step}" (${offer.command}):`, await guide.doSetup());
      return true;
    }
    // The pre-written start. What create-next-app would leave: the app's files, with its packages installed.
    if (step === "Create the Next.js app") {
      if (existsSync(join(project, ".claude"))) throw new Error("Gaide wrote .claude into the empty project folder: create-next-app would refuse it");
      writeFileSync(join(project, "package.json"), JSON.stringify({ name: "send-log", private: true, scripts: { dev: "next dev" }, dependencies: { next: "16.0.0", react: "19.0.0" } }, null, 2));
      mkdirSync(join(project, "node_modules", "next"), { recursive: true });
      writeFileSync(join(project, "node_modules", "next", "package.json"), '{"name":"next"}');
      writePage("export default function Home() {\n  return <main>Hello</main>;\n}\n");
      writeFileSync(join(project, ".gitignore"), "node_modules\n.next\n");
      return true;
    }
    // These need the real apps (VS Code with the folder, a browser at localhost, the coding AI in Terminal): not played.
    if (step === "Open your project in VS Code" || step === "Look at your website" || /^Start (Claude Code|Codex) in your project$/.test(step)) return "skip";
    if (step === "Save your first version") return git(project, "add", "-A"), git(project, "commit", "-qm", "Start my project"), true;
    if (/starter page into a Send Log page/i.test(step))
      return await claudeTurn(() => writePage("export default function Home() {\n  return <main>Send Log</main>;\n}\n")), true;
    if (step === "Start your website") {
      // A stand-in for `next dev`: serves app/page.tsx's text, read fresh on every request.
      const code = `require("http").createServer((q, s) => { let b = ""; try { b = require("fs").readFileSync(${JSON.stringify(page)}, "utf8"); } catch {} s.end("<html><body>" + b + "</body></html>"); }).listen(3000, "127.0.0.1");`;
      box.server = spawn(process.execPath, ["-e", code], { env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" }, stdio: "ignore" });
      return true;
    }
    if (/commit/i.test(step)) return git(project, "add", "-A"), git(project, "commit", "-qm", step), true;
    if (/form with route, grade and date/i.test(step))
      return await claudeTurn(() => writePage("export default function Home() {\n  // Send Log\n  return <form><input name=\"route\" /><input name=\"grade\" /><input name=\"date\" /></form>;\n}\n")), true;
    if (/after a refresh/i.test(step))
      return await claudeTurn(() => writePage(readFileSync(page, "utf8") + "// saved with localStorage.setItem('climbs', ...)\n")), true;
    // The page already shows "Send Log", so the check was true before the step: Gaide must ask, not jump over it.
    if (/^Try it/.test(step)) return "ask";
    if (step === "Connect GitHub") {
      if (!existsSync(remote)) execFileSync("git", ["init", "-q", "--bare", remote]);
      return git(project, "remote", "add", "origin", remote), true;
    }
    if (step === "Push your code") return git(project, "push", "-q", "-u", "origin", "HEAD"), true;
    if (/Deploy on Vercel/.test(step)) return "ask"; // vercel.com answers before the learner did anything

    // ---------- the ML project (GAIDE_MOCK_STACK=ml) ----------
    const coach = () => views.latest?.coach;
    const file = (path: string, body: string) => (mkdirSync(join(project, path, ".."), { recursive: true }), writeFileSync(join(project, path), body));
    if (step === "Install Docker Desktop") {
      // Gaide offers to install it. Not run here: it would put the real Docker Desktop on this Mac.
      log(`Gaide's offer at "${step}":`, JSON.stringify(coach()?.setup?.state), coach()?.setup?.command.slice(0, 120));
      return "skip";
    }
    // These need the Docker engine: what the learner is shown is logged, then the step is skipped.
    if (step === "Start Docker" || step === "Run your first container" || step === "Build your image" || step === "Build the new image") {
      log(`"${step}": help ${JSON.stringify(coach()?.help)} | check: ${current()?.detail}`);
      return "skip";
    }
    if (step === "Ask Claude Code for the training script")
      return await claudeTurn(() => {
        file("train.py", "from sklearn.datasets import load_digits\nfrom sklearn.linear_model import LogisticRegression\n# fit(...), joblib.dump(...)\n");
        file("requirements.txt", "scikit-learn\njoblib\n");
        file(".gitignore", "*.joblib\n__pycache__/\n");
      }), true;
    if (step === "Write your Dockerfile") {
      // The learner types it line by line: Gaide's check says what is missing as they go.
      const lines = ["FROM python:3.13-slim", "WORKDIR /app", "COPY requirements.txt .", "RUN pip install --no-cache-dir -r requirements.txt", "COPY train.py .", 'CMD ["python", "train.py"]'];
      log(`"${step}": help ${JSON.stringify(coach()?.help)}`);
      for (let n = 1; n < lines.length; n++) {
        file("Dockerfile", lines.slice(0, n).join("\n") + "\n");
        await wait(700);
        log(`  after ${n} line(s): ${current()?.hinted ? "hint" : "detail"}: ${current()?.detail}`);
        if (n === 2) await shot("e2e-ml-hint", `project/${id}`);
      }
      file("Dockerfile", lines.join("\n") + "\n");
      return true;
    }
    if (step === "Train your model in the sandbox") return file("models/model.joblib", "x"), file("models/metrics.json", '{"model": "LogisticRegression", "accuracy": 0.969}'), true;
    if (step === "Ask Claude Code for a stronger model") return await claudeTurn(() => file("train.py", readFileSync(join(project, "train.py"), "utf8").replace("LogisticRegression", "RandomForestClassifier"))), true;
    if (step === "Train again and compare") return file("models/metrics.json", '{"model": "RandomForestClassifier", "accuracy": 0.978}'), true;
    if (step === "Save this version yourself") {
      log(`"${step}": help ${JSON.stringify(coach()?.help)}`);
      return git(project, "commit", "-qam", "Try a random forest"), true;
    }
    // The stand-in plan's own steps: a file the check names, with what it looks for.
    const own = plan.milestones.flatMap((m) => m.steps).find((x) => x.title === step);
    if (own?.check.kind === "file" && own.check.contains) return await claudeTurn(() => file(own.check.kind === "file" ? own.check.path.replace("{project}/", "") : "x", own.check.kind === "file" ? (own.check.contains ?? "").replace(/\\/g, "") : "")), true;
    return false;
  };

  const timings: { step: string; how: string; ms: number | null }[] = [];
  const coached: string[] = [];
  let revealedOnce = false;
  const seen = new Set<string>();
  try {
    for (let i = 0; i < 60 && !run()?.finished; i++) {
      const step = title();
      if (seen.has(step)) {
        log(`BUG? back at a step already done: "${step}"`);
        break;
      }
      seen.add(step);
      await wait(120); // the view of the new step (the coach's part of it) is on its way
      const c = views.latest?.coach;
      coached.push(`${step}: ${c?.setup ? `Gaide can do it (${c.setup.state})` : c?.help ? `${c.help.level}${c.help.revealed ? ", shown" : ""} [${c.help.skill}]` : "as written"}`);
      // The first step that comes without its answer: a picture, then "Show me" once (it must count as help).
      if (c?.help && c.help.level !== "show" && !revealedOnce) {
        revealedOnce = true;
        await shot("e2e-coach", `project/${id}`);
        await o.overlayShot?.("e2e-bubble-show");
        await guide.reveal();
        await wait(150);
        log(`"Show me" at "${step}":`, JSON.stringify(views.latest?.coach.help));
      }
      const t0 = performance.now();
      const how = await act(step);
      if (how === "skip") {
        timings.push({ step, how: "not played", ms: null });
        await guide.skip();
        await moved(step, 3000);
        continue;
      }
      if (how === "ask") {
        // Gaide must not move on by itself; it asks, and "Done" moves on.
        const alone = await moved(step, 1500);
        const asked = current()?.ask === true;
        if (alone !== null || !asked) log(`BUG? "${step}" ${alone !== null ? "was jumped over" : "doesn't ask for Done"} (${current()?.detail})`);
        if (step.startsWith("Try it")) await shot("e2e-ask", `project/${id}`);
        const ok = alone === null && (await guide.confirm());
        timings.push({ step, how: ok ? "asked, Done" : "NOT ASKED", ms: ok ? await moved(step, 3000) : null });
        continue;
      }
      if (how === false) {
        // Already done on this Mac (it passes during the wait), or a step this run can't do (skipped).
        const ms = await moved(step, 6000);
        if (ms !== null) timings.push({ step, how: "passed by itself", ms });
        else {
          log(`skipping "${step}" (${current()?.detail})`);
          timings.push({ step, how: "skipped", ms: null });
          await guide.skip();
          await moved(step, 3000);
        }
        continue;
      }
      const ms = await moved(step, 20_000);
      const total = ms === null ? null : Math.round(performance.now() - t0);
      timings.push({ step, how: "acted", ms: total });
      if (ms === null) {
        log(`STUCK at "${step}": ${current()?.detail}`);
        await guide.skip();
      }
      if (step === "Start your website") await shot("e2e-mid", `project/${id}`);
    }
  } finally {
    box.server?.kill();
  }
  for (const x of timings) log(`${x.ms === null ? "   —  " : String(x.ms).padStart(5) + " ms"}  ${x.how.padEnd(16)} ${x.step}`);
  for (const x of coached) log("coach:", x);
  log("skills:", JSON.stringify(views.latest?.coach.skills));
  log("finished:", run()?.finished, "| statuses:", JSON.stringify(run()?.steps.map((s) => s.status)));
  log("last change seen:", JSON.stringify(views.latest?.lastChange?.files.map((f) => `${f.status} ${f.path}`)));
  await shot("e2e-done", `project/${id}`);

  // ---------- the finish line ----------
  log("live link ok:", await projects.setLiveUrl("example.com"), "-", projects.view().wrapup.liveNote);
  await projects.draftWrapUp();
  log("bullet:", projects.view().wrapup.draft?.bullet ?? `(none: ${projects.view().error})`);
  projects.saveReadme(false);
  log("README saved:", existsSync(join(project, "README.md")));
  await shot("e2e-finish", `project/${id}/finish`);
  const report = projects.testReport("e2e");
  if (report) writeFileSync(join(o.dir, "report.md"), report.text ?? JSON.stringify(report));
  log("report:", report ? join(o.dir, "report.md") : "(none)");
  const home = projects.home().projects.find((p) => p.id === id);
  log(`home: ${home?.done}/${home?.total} done`);
}
