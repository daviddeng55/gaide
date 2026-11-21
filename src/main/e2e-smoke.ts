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
import type { TeachService } from "./teach.ts";

/** train.py as the coding AI should write it for the ML project: everything but the two marked places. */
const ML_SCAFFOLD = `import json
import torch
from torch import nn
from torch.utils.data import DataLoader
from torchvision import datasets
from torchvision.transforms import ToTensor

EPOCHS = 1

device = "mps" if torch.backends.mps.is_available() else "cpu"

train_data = datasets.MNIST(root="data", train=True, download=True, transform=ToTensor())
test_data = datasets.MNIST(root="data", train=False, download=True, transform=ToTensor())
train_loader = DataLoader(train_data, batch_size=64, shuffle=True)
test_loader = DataLoader(test_data, batch_size=64)

# YOUR MODEL HERE

loss_fn = nn.CrossEntropyLoss()
optimizer = torch.optim.SGD(model.parameters(), lr=0.1)

for epoch in range(EPOCHS):
    for images, labels in train_loader:
        images, labels = images.to(device), labels.to(device)
        # YOUR TRAINING STEP HERE
    print(f"Epoch {epoch + 1}: loss {loss.item():.3f}")

correct = 0
with torch.no_grad():
    for images, labels in test_loader:
        images, labels = images.to(device), labels.to(device)
        correct += (model(images).argmax(1) == labels).sum().item()
accuracy = correct / len(test_data)
print(f"Test accuracy: {accuracy:.3f}")

torch.save(model.state_dict(), "model.pt")
with open("metrics.json", "w") as f:
    json.dump({"epochs": EPOCHS, "accuracy": accuracy, "model": str(model)}, f)
`;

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
  /** Claude's turn explained as it happens: the live card while it writes, the guess after. */
  teach?: TeachService;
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
  /** Waits for `ok`, up to `ms`; false on timeout. */
  const until = async (ok: () => boolean, ms: number) => {
    const t0 = performance.now();
    while (!ok()) {
      if (performance.now() - t0 > ms) return false;
      await wait(25);
    }
    return true;
  };
  /** `watch`: Claude writes ML code, so check the live card while it writes and the guess after the turn. */
  const claudeTurn = async (write: () => void, watch = false) => {
    const line = (event: string) => appendFileSync(o.eventsFile, `{"event":"${event}","at":${Math.floor(Date.now() / 1000)}}\n`);
    const teach = watch ? o.teach : undefined;
    line("prompt");
    await wait(300);
    write();
    line("edit");
    if (teach) {
      // One card for each part, each up at least 4 s: Claude's turn goes on until the training loop's card is up.
      const parts: string[] = [];
      const ok = await until(() => {
        const p = teach.view().live?.part;
        if (p && parts.at(-1) !== p) parts.push(p);
        return p === "train";
      }, 40_000);
      log("live cards in turn:", parts.join(" → "));
      if (!ok) throw new Error("no live card for the training loop while Claude writes it");
      const live = teach.view().live!;
      log(`live card: "${live.text}" (${live.file}:${live.line ?? "?"})`);
      await shot("e2e-ml-live-card", `project/${id}`);
    } else await wait(150);
    line("stop");
    if (teach) {
      if (!(await until(() => !!teach.view().turnGuess, 5000))) throw new Error("no guess after Claude's turn");
      const g = teach.view().turnGuess!;
      log(`turn guess on "${g.line}": ${g.question} [${g.options.join(" | ")} | Not sure yet]`);
      await shot("e2e-ml-turn-guess", `project/${id}`);
      teach.turnGuess("not sure");
      if (!(await until(() => !!teach.view().explanation?.done, 5000))) throw new Error("no explanation after the guess");
      log("after Not sure yet:", JSON.stringify(teach.view().turnGuess?.options[teach.view().turnGuess?.answer ?? -1]), "→", teach.view().explanation!.text.slice(0, 80));
    }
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

    // ---------- the ML project (GAIDE_MOCK_STACK=ml): the real Python, PyTorch and training ----------
    const coach = () => views.latest?.coach;
    const file = (path: string, body: string) => (mkdirSync(join(project, path, ".."), { recursive: true }), writeFileSync(join(project, path), body));
    const trainPy = () => readFileSync(join(project, "train.py"), "utf8");
    // Predict, then check: the learner guesses before the step (some right, some wrong), and Gaide judges after it.
    const GUESSES: Record<string, number> = { "Write your model": 0, "Write the training step": 1, "Train your model": 1, "Train again and compare": 0, "Train the deeper network": 0 };
    if (step in GUESSES) {
      const q = coach()?.predict;
      if (!q) throw new Error(`no question before "${step}"`);
      if (step === "Train your model") await shot("e2e-ml-guess", `project/${id}`);
      log(`guess at "${step}": "${q.options[GUESSES[step]]}" ->`, await guide.guess(GUESSES[step]));
    }
    if (step === "Make your project's own Python" || step === "Install PyTorch") {
      const offer = coach()?.setup;
      if (offer?.state !== "offer") throw new Error(`Gaide doesn't offer to do "${step}" (${JSON.stringify(offer)})`);
      const t1 = performance.now();
      log(`Gaide does "${step}" (${offer.command}):`, await guide.doSetup(), `${Math.round(performance.now() - t1)} ms`);
      return true;
    }
    // Not run here: it would put the real Docker Desktop (or an extension) on this Mac.
    if (step === "Install Docker Desktop" || step === "Add Python to VS Code") return log(`Gaide's offer at "${step}": ${coach()?.setup?.state} | ${coach()?.setup?.command.slice(0, 90)}`), "skip";
    if (step === "Start Docker" || step === "Build your image" || step === "Train in the container") return "skip"; // needs the Docker engine
    if (step === "Ask Claude Code for the training script") return await claudeTurn(() => (file("train.py", ML_SCAFFOLD), file("requirements.txt", "torch\ntorchvision\n"), file(".gitignore", ".venv/\ndata/\n*.pt\n__pycache__/\n")), true), true;
    if (step === "Ask Claude Code for a Dockerfile") return await claudeTurn(() => file("Dockerfile", "FROM python:3.12-slim\n")), true;
    // The learner types code under a marked line, one line at a time: Gaide's check says what is missing as they go.
    const typeUnder = async (mark: string, lines: string[], indent: string) => {
      log(`"${step}": help ${JSON.stringify(coach()?.help)}`);
      const base = trainPy();
      for (let n = 1; n <= lines.length; n++) {
        file("train.py", base.replace(`${mark}\n`, `${mark}\n${lines.slice(0, n).map((l) => indent + l).join("\n")}\n`));
        await wait(700);
        if (n < lines.length) log(`  after ${n} line(s): ${current()?.hinted ? "hint" : "detail"}: ${current()?.detail}`);
        if (n === 2 && step === "Write your model") await shot("e2e-ml-hint", `project/${id}`);
      }
    };
    if (step === "Write your model") return await typeUnder("# YOUR MODEL HERE", ["model = nn.Sequential(", "    nn.Flatten(),", "    nn.Linear(28 * 28, 128),", "    nn.ReLU(),", "    nn.Linear(128, 10),", ").to(device)"], ""), true;
    if (step === "Write the training step") return await typeUnder("# YOUR TRAINING STEP HERE", ["optimizer.zero_grad()", "loss = loss_fn(model(images), labels)", "loss.backward()", "optimizer.step()"], "        "), true;
    if (step === "Train for three rounds") return file("train.py", trainPy().replace("EPOCHS = 1", "EPOCHS = 3")), true;
    if (step === "Make your network deeper") return file("train.py", trainPy().replace("    nn.Linear(128, 10),\n", "    nn.Linear(128, 64),\n    nn.ReLU(),\n    nn.Linear(64, 10),\n")), true;
    if (/^Train (your model|again and compare|the deeper network)$/.test(step)) {
      log(`"${step}": help ${JSON.stringify(coach()?.help)}`);
      const t1 = performance.now();
      const out = execFileSync(join(project, ".venv/bin/python"), ["train.py"], { cwd: project, stdio: "pipe" }).toString();
      log(`  trained in ${Math.round(performance.now() - t1)} ms:`, out.split("\n").filter((l) => /Epoch|Test/.test(l)).join(" | "));
      return true;
    }
    if (step === "Save this version yourself") {
      log(`"${step}": help ${JSON.stringify(coach()?.help)}`);
      return git(project, "commit", "-qam", "Train longer with a deeper network"), true;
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
      if (c?.lastGuess) log(`  after "${c.lastGuess.title}": [${c.lastGuess.right}] ${c.lastGuess.text}`);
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
      const ms = await moved(step, 60_000);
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
