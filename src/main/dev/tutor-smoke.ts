// GAIDE_SMOKE_TUTOR=<dir> (with GAIDE_PROJECTS_DIR and GAIDE_AI=mock): the AI tutor on the card, as a learner meets it.
// The starter, at "Write look.py": the learner types the file with one slip (the label column gets digits.data). The
// card says what Gaide's check sees, with "Why? Ask Gaide"; a click there has the tutor look at the file and answer on
// the card; "Tell Me More" goes one level deeper; "Got It" closes it. The clicks go through the overlay's own click
// path (a stand-in cursor, and the press sent to the page), so a button that can't take a click fails here.
// Prints PASS or FAIL, and saves a picture of the card at each stage.
import { screen, webContents } from "electron";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { GuideDb } from "../../core/db.ts";
import { LOOK_PY } from "../../core/setup/starter.ts";
import type { GuideView, TutorAction } from "../../shared/ipc.ts";
import type { GuideService } from "../guide.ts";
import type { Overlay } from "../overlay.ts";
import type { ProjectService } from "../projects.ts";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function smokeTutor(o: { dir: string; db: GuideDb; projects: ProjectService; guide: GuideService; overlay: Overlay; views: { latest: GuideView | null } }) {
  const log = (...a: unknown[]) => console.log("TUTOR", ...a);
  mkdirSync(o.dir, { recursive: true });
  const fails: string[] = [];
  const until = async (what: string, ok: () => boolean | Promise<boolean>, ms: number) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (await ok()) return true;
      await wait(100);
    }
    fails.push(`timed out waiting for: ${what}`);
    log(`FAIL: timed out waiting for: ${what}`);
    return false;
  };

  // The starter, with every step before "Write look.py" done.
  const id = o.projects.startStarter();
  const plan = o.db.getPlan(id)!;
  const project = plan.projectDir!;
  mkdirSync(project, { recursive: true });
  for (const s of plan.milestones.flatMap((m) => m.steps)) {
    if (s.title === "Write look.py") break;
    o.db.setStepStatus(s.id, "done");
  }
  o.projects.push();
  await o.guide.resume();
  await until("the step Write look.py", () => o.views.latest?.run?.current?.title === "Write look.py", 8000);

  const page = webContents.getAllWebContents().find((w) => w.getURL().includes("#/overlay"))!;
  const tutorText = async () => String(await page.executeJavaScript(`document.querySelector(".cc-pop .cc-tutor")?.innerText ?? ""`));
  const actions = () => o.overlay.peeking.zones.tutor.map((t) => t.action);
  const shot = async (name: string) => {
    const png = await o.overlay.picture();
    if (png) writeFileSync(join(o.dir, `${name}.png`), png);
  };
  // The overlay's own click path: the cursor on the button (the overlay starts taking clicks), then the press.
  const real = screen.getCursorScreenPoint.bind(screen);
  let fake: { x: number; y: number } | null = null;
  (screen as unknown as { getCursorScreenPoint: () => { x: number; y: number } }).getCursorScreenPoint = () => fake ?? real();
  const click = async (action: TutorAction) => {
    const z = o.overlay.peeking.zones.tutor.find((t) => t.action === action);
    if (!z) return void fails.push(`no "${action}" button on the card`);
    const d = screen.getPrimaryDisplay().bounds;
    const local = { x: Math.round(z.x + z.w / 2), y: Math.round(z.y + z.h / 2) };
    fake = { x: d.x + local.x, y: d.y + local.y };
    await wait(300);
    if (!o.overlay.peeking.clickable) fails.push(`the overlay didn't take clicks on "${action}"`);
    page.sendInputEvent({ type: "mouseDown", x: local.x, y: local.y, button: "left", clickCount: 1 });
    page.sendInputEvent({ type: "mouseUp", x: local.x, y: local.y, button: "left", clickCount: 1 });
    await wait(300);
    fake = null;
  };

  try {
    // The learner's file, with the slip on line 6.
    writeFileSync(join(project, "look.py"), `${LOOK_PY.replace('df["label"] = digits.target', 'df["label"] = digits.data')}\n`);
    await until("the check's hint, with Why? Ask Gaide", () => actions().includes("help"), 15000);
    log("card says:", o.views.latest?.run?.current?.detail);
    await shot("tutor-1-ask");

    await click("help");
    await until("the tutor's answer on the card", () => actions().includes("more"), 10000);
    const first = await tutorText();
    log("tutor answer:", JSON.stringify(first));
    if (!/Line 6/.test(first)) fails.push("the answer isn't about line 6 of their file");
    await shot("tutor-2-answer");

    await click("more");
    await until("the deeper answer", async () => /Change line 6/.test(await tutorText()) && actions().includes("close") && !actions().includes("more"), 10000);
    log("tutor, one level deeper:", JSON.stringify(await tutorText()));
    await shot("tutor-3-more");

    await click("close");
    await until("the tutor block gone", async () => !(await tutorText()) && actions().includes("help"), 5000);
    await shot("tutor-4-closed");
  } finally {
    (screen as unknown as { getCursorScreenPoint: () => { x: number; y: number } }).getCursorScreenPoint = real;
  }
  log(fails.length ? `FAIL: ${fails.join(" | ")}` : "PASS", `pictures in ${o.dir}`);
}
