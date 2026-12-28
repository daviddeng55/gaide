// Development check of how the cursor card teaches (GAIDE_SMOKE_LESSON=<dir>): real Spam Catcher steps on the card,
// each of its parts in turn (Next clicked in the overlay page), saved as pictures of the card alone (never the screen).
import { webContents, type WebContents } from "electron";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { courseById } from "../../core/courses/index.ts";
import { toTutorMilestones } from "../../core/tutorPlan.ts";
import { notesFromExplain } from "../../shared/lineNotes.ts";
import type { StepCard } from "../../shared/ipc.ts";
import type { DevContext } from "./dev.ts";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The overlay window's page (the card is drawn there). */
function overlayPage(): WebContents | null {
  return webContents.getAllWebContents().find((w) => /overlay/i.test(w.getURL())) ?? null;
}

export async function smokeLesson(c: DevContext, dir: string) {
  c.overlay.look = "cursor";
  await wait(2000);
  const course = courseById("spam-filter")!;
  const tutor = course.milestones[0]!.steps;
  const steps = toTutorMilestones(course.milestones.slice(0, 1)).flatMap((m) => m.steps);
  const of = steps.length;
  const at = (title: string) => steps.findIndex((s) => s.title === title);

  /** Every part of the card, one picture each: Next is clicked until it is gone (or `max` parts). */
  const parts = async (name: string, max = 8) => {
    const page = overlayPage();
    if (!page) throw new Error("no overlay page");
    for (let i = 0; i < max; i++) {
      // A busy Mac shows the first card late: wait for it (up to 10 s), then let it settle.
      for (let k = 0; k < 50 && !(await page.executeJavaScript(`!!document.querySelector(".cc")`)); k++) await wait(200);
      await wait(700);
      const r = (await page.executeJavaScript(`(() => { const b = document.querySelector(".cc")?.getBoundingClientRect(); return b && { x: Math.max(0, Math.floor(b.x) - 12), y: Math.max(0, Math.floor(b.y) - 12), width: Math.ceil(b.width) + 24, height: Math.ceil(b.height) + 24 }; })()`)) as Electron.Rectangle | null;
      if (!r) throw new Error(`no card; the overlay page (${page.getURL()}, ${page.isLoading() ? "still loading" : "loaded"}) holds: ${String(await page.executeJavaScript(`document.body.innerHTML`)).slice(0, 600)}`);
      writeFileSync(join(dir, `${name}-${i + 1}.png`), (await page.capturePage(r)).toPNG());
      console.log("LESSON saved", `${name}-${i + 1}.png`);
      const next = await page.executeJavaScript(`(() => { const b = document.querySelector(".cc-page-btn[data-primary]"); if (!b) return false; b.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })); return true; })()`);
      if (!next) return;
    }
  };

  // 1. A write step: the idea, then the lines a few at a time, each with its note.
  const w = steps[at("Look at the messages before you use them")]!;
  const wType = w.copyText!;
  const card1: StepCard = {
    title: w.title,
    n: at(w.title) + 1,
    of,
    say: w.bubble ?? "",
    app: "VS Code",
    type: wType,
    why: w.whyItMatters,
    explain: w.explain!,
    notes: notesFromExplain(wType, w.explain, w.solution) ?? undefined,
    think: w.think!,
  };
  await c.overlay.point({ x: 260, y: 160 }, card1.say, { copy: { text: wType }, card: card1 });
  await parts("write");

  // 2. A run step with a guess: the idea, the guess (Next waits for a pick), then what to do.
  const r = steps[at("Look at the messages")]!;
  const g = tutor.find((s) => s.title === r.title)!.guess!;
  const runCard = (picked: number | null): StepCard => ({
    title: r.title,
    n: at(r.title) + 1,
    of,
    say: r.bubble ?? "",
    app: "VS Code",
    type: r.copyText!,
    why: r.whyItMatters,
    guess: { about: "You are about to run look.py on the 5,572 messages.", question: g.question, options: g.choices, picked },
  });
  await c.overlay.point({ x: 260, y: 160 }, runCard(null).say, { copy: { text: r.copyText! }, card: runCard(null) });
  await parts("guess", 3);
  await c.overlay.point({ x: 260, y: 160 }, runCard(1).say, { copy: { text: r.copyText! }, card: runCard(1) });
  await parts("guessed", 3);

  // 3. The step after: how the guess went comes first, then the next idea.
  const n = steps[at("Remove the repeats and mark spam as 1")]!;
  await c.overlay.point({ x: 260, y: 160 }, n.bubble ?? "", {
    copy: { text: n.copyText! },
    card: {
      title: n.title,
      n: at(n.title) + 1,
      of,
      say: n.bubble ?? "",
      app: "VS Code",
      type: n.copyText!,
      why: n.whyItMatters,
      explain: n.explain!,
      notes: notesFromExplain(n.copyText!, n.explain) ?? undefined,
      result: { title: r.title, text: g.explain, right: true },
    },
  });
  await parts("after");

  // 4. A new part's first step: its goal, then a question about an earlier step on the same first page (Next waits
  // for it), then its answer right there.
  const q = tutor.find((s) => s.recall && s.recallChoices)!;
  const part = { part: "Part 2 of 9 · A first model", goal: "By the end of this part you will have a filter that scores better than saying no every time." };
  const first: StepCard = { title: n.title, n: at(n.title) + 1, of, say: n.bubble ?? "", app: "VS Code", type: n.copyText!, why: n.whyItMatters, intro: part };
  const about = "A new part. First, one question about something you did earlier: remembering it is what makes it stick.";
  await c.overlay.point({ x: 260, y: 160 }, first.say, { copy: { text: n.copyText! }, card: { ...first, guess: { label: "From earlier", about, question: q.recall!, options: q.recallChoices!, picked: null } } });
  await parts("review", 2);
  await c.overlay.point({ x: 260, y: 160 }, first.say, { copy: { text: n.copyText! }, card: { ...first, result: { title: "From earlier", text: `You were right. ${q.recallExplain}`, right: true } } });
  await parts("reviewed", 2);
}
