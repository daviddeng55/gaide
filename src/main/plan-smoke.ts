// Development check of the picker and editor with the pretend AI:
//   GAIDE_AI=mock GAIDE_DB=<tmp.db> GAIDE_PROJECTS_DIR=<tmp dir> GAIDE_SMOKE_PLAN=<out dir> npx electron-vite preview
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { BrowserWindow } from "electron";
import type { GuideView } from "../shared/ipc.ts";
import type { GuideService } from "./guide.ts";
import type { PlanService } from "./plan.ts";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function smokePlan(o: { dir: string; planner: PlanService; guide: GuideService; open: () => BrowserWindow; latestGuide: () => GuideView | null }) {
  mkdirSync(o.dir, { recursive: true });
  const log = (...a: unknown[]) => console.log("PLAN", ...a);
  const win = o.open();
  const shot = async (name: string) => {
    await wait(800);
    writeFileSync(join(o.dir, `${name}.png`), (await win.webContents.capturePage()).toPNG());
  };
  await wait(1500);
  await shot("plan-picker");
  await o.planner.ideasFor({ interests: ["rock climbing", "film photography"], dailyApps: ["Strava", "Spotify"], hoursPerWeek: 5 });
  log("ideas:", o.planner.view().ideas.map((i) => i.title).join(" | "));
  await shot("plan-ideas");
  await o.planner.pick(0);
  const plan = o.planner.view().plan!;
  log("picked:", plan.idea.title, "| milestones:", plan.milestones.map((m) => `${m.kind}:${m.title}(${m.steps.length})`).join(", "));
  await shot("plan-editor");
  // An edit: move the build milestone's last step to the top, then open it.
  const first = plan.milestones.find((m) => m.kind === "build")!;
  o.planner.edit({ op: "moveStep", stepId: first.steps.at(-1)!.id, milestoneId: first.id, position: 0 });
  log("after move:", o.planner.view().plan!.milestones.find((m) => m.id === first.id)!.steps.map((s) => s.title).join(" | "));
  // A bad edit is refused with a message, nothing saved.
  o.planner.edit({ op: "updateStep", stepId: first.steps[0].id, patch: { check: { kind: "command", argv: ["rm", "-rf", "/"] } as never } });
  log("bad edit refused:", o.planner.view().error.slice(0, 60));
  await win.webContents.executeJavaScript(`[...document.querySelectorAll("li button")].find(b => b.textContent.includes("commit"))?.click()`);
  await shot("plan-step-open");
  await wait(500);
  log("guide current step:", o.latestGuide()?.run?.current?.title ?? "(none)", "| hasBuild:", o.latestGuide()?.run?.hasBuild);

  // Finish line: a live link (a neutral public site), then the README and bullet.
  const { mkdirSync: mk, existsSync } = await import("node:fs");
  mk(o.planner.view().plan!.projectDir!, { recursive: true });
  log("live link ok:", await o.planner.setLiveUrl("example.com"), "-", o.planner.view().wrapup.liveNote);
  await o.planner.draftWrapUp();
  log("bullet:", o.planner.view().wrapup.draft?.bullet);
  o.planner.saveReadme(false);
  log("README saved:", existsSync(join(o.planner.view().plan!.projectDir!, "README.md")));
  o.planner.saveReadme(false);
  log("second save refused:", o.planner.view().error.slice(0, 50));
  await win.webContents.executeJavaScript(`[...document.querySelectorAll(".eyebrow")].find(e => e.textContent === "Finish line")?.scrollIntoView()`);
  await shot("plan-wrapup");
}
