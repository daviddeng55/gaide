// GAIDE_SMOKE_AHEAD=<dir> (with GAIDE_PROJECTS_DIR): setup with "Always Do Setup for Me", in the real app.
// A tested course starts; the learner clicks Always at the first step Gaide can do. Gaide must then install Python
// and the ML tools ahead (beside the step on screen), only once (not again when the learner reaches that step), and
// the step must tick off by itself. Really installs them into the throwaway project (1 to 3 minutes the first time).
// Prints PASS or FAIL.
import type { GuideDb } from "../../core/db.ts";
import type { GuideView } from "../../shared/ipc.ts";
import type { GuideService } from "../guide.ts";
import type { ProjectService } from "../projects.ts";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const TOOLS = "Install Python and the ML tools";

export async function smokeAhead(o: { db: GuideDb; projects: ProjectService; guide: GuideService; views: { latest: GuideView | null } }) {
  const log = (...a: unknown[]) => console.log("AHEAD", ...a);
  const fails: string[] = [];
  const id = (await o.projects.pickCourse("car-mpg", "hand"))!;
  await o.guide.resume();
  await wait(1500);
  const run = () => o.views.latest?.run;
  log("at start:", run()?.current?.title, "| done:", run()?.steps.filter((s) => s.status !== "todo").map((s) => s.title).join(", "));
  if (!o.views.latest?.coach.setup) fails.push(`no "Do It for Me" at ${run()?.current?.title}`);
  const t = performance.now();
  await o.guide.doSetup(true);
  // Until the tools step is done (or 6 minutes).
  while (performance.now() - t < 6 * 60_000) {
    const tools = run()?.steps.find((s) => s.title === TOOLS);
    if (tools && tools.status !== "todo") break;
    await wait(2000);
  }
  const tools = run()?.steps.find((s) => s.title === TOOLS);
  log(`"${TOOLS}": ${tools?.status} after ${Math.round((performance.now() - t) / 1000)} s; now at: ${run()?.current?.title}`);
  if (tools?.status !== "done") fails.push(`"${TOOLS}" isn't done`);
  const did = o.db.events({ projectId: id, kinds: ["gaide_did"] });
  for (const e of did) log("  Gaide did:", e.text.slice(0, 70), JSON.stringify(e.data));
  const toolsId = o.db.getPlan(id)?.milestones.flatMap((m) => m.steps).find((s) => s.title === TOOLS)?.id;
  const installs = did.filter((e) => e.stepId === toolsId);
  if (installs.length !== 1) fails.push(`the ML tools were installed ${installs.length} times, not once`);
  if (!installs.some((e) => (e.data as { ahead?: boolean } | null)?.ahead)) fails.push("the ML tools weren't installed ahead");
  for (const f of fails) log("FAIL:", f);
  log(fails.length ? "FAIL" : "PASS");
}
