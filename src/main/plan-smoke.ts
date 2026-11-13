// Development check of the new-project flow, the plan editor and the finish line, with the pretend AI:
//   GAIDE_AI=mock GAIDE_PROJECTS_DIR=<tmp dir> GAIDE_SMOKE_PLAN=<out dir> npx electron-vite preview
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { BrowserWindow } from "electron";
import type { GuideView } from "../shared/ipc.ts";
import type { GuideService } from "./guide.ts";
import type { ProjectService } from "./projects.ts";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function smokePlan(o: { dir: string; projects: ProjectService; guide: GuideService; navigate: (route: string) => BrowserWindow; latestGuide: () => GuideView | null }) {
  mkdirSync(o.dir, { recursive: true });
  const log = (...a: unknown[]) => console.log("PLAN", ...a);
  let win = o.navigate("home");
  const shot = async (name: string, route?: string) => {
    if (route) win = o.navigate(route);
    await wait(900);
    writeFileSync(join(o.dir, `${name}.png`), (await win.webContents.capturePage()).toPNG());
  };
  await wait(1500);
  await shot("home-empty");
  await shot("new-empty", "new");
  await o.projects.ideasFor({ interests: ["rock climbing", "film photography"], dailyApps: ["Strava", "Spotify"], skills: [], hoursPerWeek: 5 });
  log("ideas:", o.projects.view().ideas.map((i) => i.title).join(" | "));
  await shot("new-ideas");
  const id = await o.projects.pick(0);
  const plan = o.projects.view().plan!;
  log("picked:", plan.idea.title, "| id returned:", id === plan.id, "| milestones:", plan.milestones.map((m) => `${m.kind}:${m.title}(${m.steps.length})`).join(", "));
  await shot("project-now", `project/${id}`);
  // Keyboard: focus the selected tab, press →, the Plan tab should open (and have focus).
  const keyed = await win.webContents.executeJavaScript(`(async () => {
    const tab = document.querySelector('[role=tab][aria-selected=true]'); tab.focus();
    tab.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    await new Promise((r) => setTimeout(r, 300));
    return location.hash + " | focused: " + document.activeElement?.textContent;
  })()`);
  log("arrow key on tabs →", keyed);
  await shot("project-plan", `project/${id}/plan`);
  // An edit: move the first build milestone's last step to the top.
  const first = plan.milestones.find((m) => m.kind === "build")!;
  o.projects.edit({ op: "moveStep", stepId: first.steps.at(-1)!.id, milestoneId: first.id, position: 0 });
  log("after move:", o.projects.view().plan!.milestones.find((m) => m.id === first.id)!.steps.map((s) => s.title).join(" | "));
  // A bad edit is refused with a message, nothing saved.
  o.projects.edit({ op: "updateStep", stepId: first.steps[0].id, patch: { check: { kind: "command", argv: ["rm", "-rf", "/"] } as never } });
  log("bad edit refused:", o.projects.view().error.slice(0, 60));
  await win.webContents.executeJavaScript(`[...document.querySelectorAll("[data-step] button")].find(b => b.textContent.includes("commit"))?.click()`);
  await shot("project-plan-step-open");

  // Finish: a live link (a neutral public site), then the README and bullet.
  mkdirSync(plan.projectDir!, { recursive: true });
  log("live link ok:", await o.projects.setLiveUrl("example.com"), "-", o.projects.view().wrapup.liveNote);
  o.projects.open(id!);
  await o.projects.draftWrapUp();
  log("bullet:", o.projects.view().wrapup.draft?.bullet ?? `(none: ${o.projects.view().error})`);
  o.projects.saveReadme(false);
  log("README saved:", existsSync(join(plan.projectDir!, "README.md")));
  o.projects.saveReadme(false);
  log("second save refused:", o.projects.view().error.slice(0, 50));
  await shot("project-finish", `project/${id}/finish`);

  // A second project with the same idea gets its own folder; home lists both.
  await o.projects.ideasFor({ interests: ["rock climbing"], dailyApps: [], skills: [], hoursPerWeek: 3 });
  const id2 = await o.projects.pick(0);
  const dir2 = o.projects.view().plan!.projectDir;
  log("second project folder:", dir2?.split("/").pop(), "| home lists:", o.projects.home().projects.length);
  await shot("home-two", "home");
  o.projects.remove(id2!);
  log("after remove:", o.projects.home().projects.length, "project(s); active:", o.projects.home().projects.find((p) => p.active)?.title ?? "(none)");
}
