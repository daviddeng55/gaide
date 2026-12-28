// End-to-end check of milestone 0 on this Mac (development only):
//   GAIDE_DB=<tmp.db> GAIDE_PROJECTS_DIR=<tmp dir> GAIDE_SMOKE_SETUP=<out dir> npx electron-vite preview
// Starts setup for real (real checks, real accessibility helper, real overlay). Steps this Mac has already done tick
// off by themselves; "Tell Git your name and email" is skipped (the check would need this Mac's global Git config
// changed). Then it plays the user: makes the project folder and runs git init, timing how long until the next arrow.
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { BrowserWindow } from "electron";
import type { AxHelper } from "../../core/ax.ts";
import type { GuideView } from "../../shared/ipc.ts";
import type { GuideService } from "../guide.ts";
import type { ProjectService } from "../projects.ts";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function smokeSetup(o: {
  dir: string;
  guide: GuideService;
  views: { latest: GuideView | null; onChange: ((v: GuideView) => void) | null };
  ax: () => AxHelper | null;
  navigate: (route: string) => BrowserWindow;
  projects: ProjectService;
  eventsFile: string;
}) {
  const { dir, guide, views } = o;
  mkdirSync(dir, { recursive: true });
  const log = (...a: unknown[]) => console.log("SETUP", ...a);
  const current = () => views.latest?.run?.current?.title ?? (views.latest?.run?.finished ? "(finished)" : "(none)");
  /** Resolves when the current step's title becomes `title`; returns ms waited. */
  const until = (title: string, timeoutMs = 15_000) =>
    new Promise<number>((resolve, reject) => {
      const t0 = performance.now();
      if (current() === title) return resolve(0);
      const timer = setTimeout(() => reject(new Error(`timed out waiting for "${title}" (at "${current()}")`)), timeoutMs);
      views.onChange = () => {
        if (current() === title) {
          clearTimeout(timer);
          views.onChange = null;
          resolve(Math.round(performance.now() - t0));
        }
      };
    });
  const shot = async (name: string) => {
    const win = o.navigate(`project/${views.latest?.run?.projectId}`);
    await wait(700);
    writeFileSync(join(dir, `${name}.png`), (await win.webContents.capturePage()).toPNG());
  };

  // The GitHub check uses a well-known public account, so nothing about this Mac's user is sent anywhere.
  guide.setGithubUser("octocat");
  const t0 = performance.now();
  o.projects.startSetupOnly(); // Home → "Get my Mac ready first"
  // The app window opens on Home, and Home puts the guide back to idle when it loads: be on the project's page first.
  o.navigate(`project/${guide.activePlan()?.id}`);
  await wait(1500);
  await guide.resume(); // "Start guiding"
  log("start took", Math.round(performance.now() - t0), "ms; now at:", current());
  log("statuses:", JSON.stringify(views.latest?.run?.steps.map((s) => `${s.status}:${s.title}`)));
  await shot("setup-start");

  if (current() === "Tell Git your name and email") {
    log("skipping the Git identity step (would change this Mac's global Git config)");
    await guide.skip();
  }
  await until("Make your project folder", 20_000);
  log("at:", current(), "| project:", views.latest?.projectDir);

  // Bring Terminal forward so the arrow has something real to point at, then screenshot the arrow.
  await o.ax()?.activate({ bundleId: "com.apple.Terminal" }).catch(() => false);
  await wait(1500);
  guide.recheck();
  await wait(600);
  execFileSync("/usr/sbin/screencapture", ["-x", join(dir, "setup-arrow.png")]);

  // Play the user: make the folder, time until the next step's arrow is up.
  const project = views.latest!.projectDir!;
  const made = performance.now();
  mkdirSync(project, { recursive: true });
  const folderMs = await until("Make it a Git repository");
  log(`folder made → next step shown in ${folderMs} ms (runner's own pass→arrow: ${views.latest?.run?.lastAdvanceMs} ms)`);
  void made;

  execFileSync("git", ["init", "-q", project]);
  const initMs = await until("(finished)");
  log(`git init → setup finished in ${initMs} ms`);
  await shot("setup-done");
  const home = o.projects.home().projects[0];
  log(`home progress after setup: ${home.done}/${home.total}`);
  log("final statuses:", JSON.stringify(views.latest?.run?.steps.map((s) => s.status)));

  // Play one Claude Code turn: the same lines its hooks write, plus the files it would change. First what a project's
  // start leaves (its first file): Gaide's hooks go into a project only once it has one, as before any real turn.
  writeFileSync(join(project, "package.json"), JSON.stringify({ name: "climbing-log", private: true }, null, 2));
  guide.setGithubUser("octocat"); // any update of the guide (in the app: picking the project) puts the hooks in
  await wait(800);
  log("claude connected:", views.latest?.aiConnected);
  const events = o.eventsFile;
  const { appendFileSync } = await import("node:fs");
  const line = (event: string) => appendFileSync(events, `{"event":"${event}","at":${Math.floor(Date.now() / 1000)}}\n`);
  line("prompt");
  await wait(400);
  writeFileSync(join(project, "page.tsx"), "export default function Home() {\n  return <main>Climbing log</main>;\n}\n");
  mkdirSync(join(project, "components"), { recursive: true });
  writeFileSync(join(project, "components", "ClimbForm.tsx"), "export function ClimbForm() {\n  return <form />;\n}\n");
  line("edit");
  await wait(200);
  line("stop");
  for (let i = 0; i < 40 && !views.latest?.lastChange; i++) await wait(100);
  log("last change:", JSON.stringify(views.latest?.lastChange?.files.map((f) => `${f.status} ${f.path} +${f.added}`)));
  await shot("setup-claude-change");
}
