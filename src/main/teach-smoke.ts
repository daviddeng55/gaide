// Development check of the teaching layer with the pretend AI:
//   GAIDE_AI=mock GAIDE_DB=<tmp.db> GAIDE_PROJECTS_DIR=<tmp dir> GAIDE_SMOKE_TEACH=<out dir> npx electron-vite preview
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import type { BrowserWindow } from "electron";
import type { GuideDb } from "../core/db.ts";
import type { GuideService } from "./guide.ts";
import type { ProjectService } from "./projects.ts";
import type { TeachService } from "./teach.ts";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function smokeTeach(o: { dir: string; db: GuideDb; projects: ProjectService; guide: GuideService; teach: TeachService; navigate: (route: string) => BrowserWindow; eventsFile: string }) {
  mkdirSync(o.dir, { recursive: true });
  const log = (...a: unknown[]) => console.log("TEACH", ...a);
  const shot = async (name: string) => {
    const win = o.navigate(`project/${o.guide.activePlan()?.id}`);
    await wait(900);
    writeFileSync(join(o.dir, `${name}.png`), (await win.webContents.capturePage()).toPNG());
  };
  const cur = () => o.guide.view().run?.current?.title ?? "(none)";
  const until = async (what: string, ok: () => boolean, ms = 8000) => {
    const t0 = Date.now();
    while (!ok()) {
      if (Date.now() - t0 > ms) throw new Error(`timed out: ${what} (at "${cur()}": ${o.guide.view().run?.current?.detail || "no detail"}${o.guide.view().run?.paused ? ", paused" : ""})`);
      await wait(50);
    }
  };

  // A picked project with setup already done.
  await o.projects.ideasFor({ interests: ["climbing"], dailyApps: ["Strava"], skills: [], hoursPerWeek: 5 });
  await o.projects.pick(0);
  await o.projects.whenWritten();
  const plan = o.guide.activePlan()!;
  const project = plan.projectDir!;
  mkdirSync(project, { recursive: true });
  execFileSync("git", ["init", "-q", project]);
  // What the project's start leaves before the coding AI is started (create-next-app's files): Gaide's hooks go into a
  // project only once it has its first file, so a turn in an empty folder would never be seen.
  writeFileSync(join(project, "package.json"), JSON.stringify({ name: "send-log", private: true }, null, 2));
  mkdirSync(join(project, "app"), { recursive: true });
  writeFileSync(join(project, "app", "page.tsx"), "export default function Home() {\n  return <main>Hello</main>;\n}\n");
  // Setup, the tools and the project's start are pre-written (no teaching there), and so is the ML practice after them
  // (no request to the coding AI): begin at the first step that asks the coding AI for something.
  const steps = plan.milestones.flatMap((m) => m.steps.map((s) => ({ s, setup: m.kind === "setup" })));
  const firstAsk = steps.findIndex(({ s, setup }) => !setup && /^Ask /.test(s.title));
  for (const { s } of steps.slice(0, firstAsk)) o.db.setStepStatus(s.id, "done");
  await o.guide.planChanged(plan.id);
  // The app window opens on Home, and Home puts the guide back to idle when it loads: be on the project's page first.
  o.navigate(`project/${plan.id}`);
  await wait(1500);
  await o.guide.resume();
  log("current step:", cur());
  await until("prompt help", () => !!o.teach.view().prompt?.prompt);
  log("prompt for this step:", o.teach.view().prompt!.prompt!.slice(0, 70) + "…");
  await o.teach.askHint("nudge");
  log("nudge:", o.teach.view().hint?.text);
  await shot("teach-step");

  // A Claude Code turn: the hooks' lines and the files it writes.
  await until("claude connected", () => o.guide.view().aiConnected);
  const line = (event: string) => appendFileSync(o.eventsFile, `{"event":"${event}","at":${Math.floor(Date.now() / 1000)}}\n`);
  line("prompt");
  await wait(300);
  writeFileSync(join(project, "package.json"), JSON.stringify({ name: "send-log", dependencies: { next: "16.0.0" } }, null, 2));
  mkdirSync(join(project, "app"), { recursive: true });
  writeFileSync(join(project, "app", "page.tsx"), "export default function Home() {\n  return <main>Send Log</main>;\n}\n");
  line("edit");
  line("stop");
  await until("explanation", () => !!o.teach.view().explanation?.done);
  log("explained:", o.teach.view().explanation!.text.slice(0, 80) + "…");
  await until("step advanced", () => cur() === "Ask Claude Code to commit your first screen");
  log("check passed by itself → now:", cur());
  // Predict before you run: only steps where something runs get a question.
  await wait(1500);
  if (o.teach.view().predict) {
    log("predict:", o.teach.view().predict!.question);
    o.teach.predict(0);
    log("picked 0; right answer was", o.teach.view().predict!.answer);
  } else log("predict: no question for this step");
  await shot("teach-explained");

  // Finish the milestone: explain it back.
  // (The milestone the current step is in: setup and the tools for this kind of project come first.)
  const onNow = o.guide.activePlan()!.milestones.find((m) => m.steps.some((s) => s.title === cur()))!;
  for (const s of onNow.steps) if (s.status === "todo") o.db.setStepStatus(s.id, "done");
  await o.guide.planChanged(plan.id);
  await until("explain-back question", () => !!o.teach.view().explainBack?.question);
  log("explain back:", o.teach.view().explainBack!.question);
  await o.teach.explainBack("It runs my site on my laptop so I can see it.");
  log("verdict:", o.teach.view().explainBack!.verdict, "-", o.teach.view().explainBack!.reply);
  await shot("teach-explain-back");
  const kinds = o.db.events({ projectId: plan.id, limit: 100 }).map((e) => e.kind);
  log("events logged:", [...new Set(kinds)].join(", "));
}
