// Development check of the cursor guide (GAIDE_SMOKE_CARD=<dir> GAIDE_PROJECTS_DIR=<throwaway dir>): the card with each
// kind of step, the green check and the next card, then the real starter project through the real runner up to the
// one-approval setup step (which it doesn't run: it would install Python). Saves pictures of the overlay alone.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { LOOK_PY } from "../core/setup/starter.ts";
import type { DevContext } from "./dev.ts";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function smokeCard(c: DevContext, dir: string) {
  const shot = async (name: string) => {
    const png = await c.overlay.picture();
    if (png) writeFileSync(join(dir, name), png);
    console.log("CARD saved", name);
  };
  c.overlay.look = "cursor";
  await wait(2000); // the overlay page is made at launch: let it start listening, as it has long before guiding starts
  // 1. A step with lines to type, pointed at a spot near the top left (the card goes below right of it).
  await c.overlay.point({ x: 260, y: 160 }, "Make look.py: hover your folder's name here, click New File, type look.py. Then type the lines and press ⌘S", {
    copy: { text: "", action: "show" },
    card: {
      title: "Write look.py",
      n: 12,
      of: 20,
      say: "Write look.py: type the lines Gaide shows into the file yourself, then press ⌘S",
      type: LOOK_PY,
      why: "Every ML project starts by looking at the data: how much there is, what one example looks like, and whether each answer comes up about as often.",
      note: "Before you start: make a guess in Gaide's window",
    },
  });
  await wait(1200);
  await shot("card-type.png");
  // 2. The check passed: a green check, then the next step slides in (near the bottom right: the card flips).
  c.overlay.celebrate();
  await wait(300);
  await shot("card-checked.png");
  await c.overlay.point({ x: 1100, y: 700 }, "In VS Code's terminal (the bottom panel): click its empty line, type this and press Return", {
    card: {
      title: "Look at the data",
      n: 13,
      of: 20,
      say: "Look at the data: type `.venv/bin/python look.py` yourself, then press Return",
      type: ".venv/bin/python look.py",
      why: "Running it is how you find out what the data really is, before any model sees it.",
    },
  });
  await wait(150);
  await shot("card-sliding.png");
  await wait(1100);
  await shot("card-next.png");

  // 3. The real starter, through the real runner: steps already done on this Mac tick off; Gaide makes the folder.
  const id = c.projects.startStarter();
  await c.guide.resume();
  for (let i = 0; i < 6; i++) {
    await wait(1500);
    const v = c.guide.view();
    const cur = v.run?.current;
    console.log("CARD step", cur?.title ?? "(none)", "| setup offer:", v.coach.setup?.state ?? "-");
    if (!cur || cur.title === "Install Python and the ML tools") break;
    if (v.coach.setup?.state === "offer") await c.guide.doSetup();
  }
  await wait(1200);
  await shot("card-starter.png");
  const v = c.guide.view();
  console.log("CARD project", id, "look", v.look, "done", v.run?.steps.filter((s) => s.status === "done").map((s) => s.title).join(" · "));
  c.guide.pause();
}
