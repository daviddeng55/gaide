// Speed check of the next arrow (GAIDE_SMOKE_SPEED=<trials>). PRD §4: under 0.5 s from a step finishing to the next step
// on screen. Real runner, real checks (a folder, then git), the app's file watchers, and the real overlay window with
// the cursor guide's card; only the spots are stand-ins (fixed places, as when the next spot was found ahead of time).
// The overlay page notes, each frame, when the arrow starts its glide to the new spot and when the new card shows
// (Date.now: the same clock as this process). Prints the median, p90 and max of each.
import { webContents } from "electron";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, watch } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runCheck } from "../../core/checks/run.ts";
import { GuideDb } from "../../core/db.ts";
import { step } from "../../core/fixtures.ts";
import { ProjectWatcher } from "../../core/observe/watch.ts";
import { StepRunner } from "../../core/runner.ts";
import type { Overlay } from "../overlay.ts";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Each step's spot on screen (far enough apart that the arrow glides). */
const SPOTS: Record<string, { x: number; y: number }> = {
  "terminal.input": { x: 420, y: 520 },
  "vscode.explorer": { x: 760, y: 300 },
  "vscode.search": { x: 380, y: 260 },
};

/** Runs in the overlay page: notes each frame's arrow place and the card on screen, when either changes. */
const PROBE = `(() => {
  window.__speed = [];
  let last = "";
  const tick = () => {
    const arrow = document.querySelector(".guide-arrow")?.parentElement?.style.transform ?? "";
    const pop = document.querySelector(".cc-pop[data-shown]");
    const title = pop?.querySelector(".cc-title")?.textContent ?? "";
    const cc = pop?.querySelector(".cc");
    const opacity = pop && cc ? Number(getComputedStyle(pop).opacity) * Number(getComputedStyle(cc).opacity) : 0;
    const now = JSON.stringify([arrow, title, opacity >= 0.9]);
    if (now !== last) window.__speed.push({ at: Date.now(), arrow, title, full: opacity >= 0.9 });
    last = now;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
})()`;

type Seen = { at: number; arrow: string; title: string; full: boolean };

export async function smokeSpeed(overlay: Overlay, trials: number) {
  overlay.look = "cursor";
  await wait(2000); // the overlay page is made at launch: let it start listening
  const root = mkdtempSync(join(tmpdir(), "gaide-speed-"));
  const rows: { kind: string; arrow: number; card: number; full: number; runner: number }[] = [];
  let page: Electron.WebContents | undefined;

  for (let i = 0; i < trials; i++) {
    const project = join(root, `p${i}`);
    const db = new GuideDb(":memory:");
    const projectId = db.createPlan({
      idea: { title: "Speed", pitch: "p", whyItFits: "", skillsTaught: [], estimatedHours: 1, finishedLooksLike: "", stack: "web" },
      profile: { interests: ["x"], dailyApps: [], skills: [], hoursPerWeek: 1 },
      projectDir: project,
      milestones: [
        {
          title: "Setup",
          goal: "",
          kind: "setup",
          steps: [
            step("Make the folder", { check: { kind: "file", path: "{project}" }, target: { name: "terminal.input" } }),
            step("Start Git here", { check: { kind: "git", is: "repo" }, target: { name: "vscode.explorer" } }),
            step("Last one", { check: { kind: "file", path: "{project}/never" }, target: { name: "vscode.search" } }),
          ],
        },
      ],
    });
    let pointedAt = 0;
    const runner = new StepRunner({
      db,
      projectId,
      pointer: {
        point: async (tip, text, opts) => {
          pointedAt = Date.now();
          if (tip) await overlay.point(tip, text, { typing: opts?.typing, area: opts?.area, copy: opts?.copy, card: opts?.card });
        },
        hide: () => overlay.hide(),
        celebrate: () => overlay.celebrate(),
      },
      locator: { locate: async (ref) => ({ tip: SPOTS[(ref as { name: string }).name] ?? { x: 300, y: 300 } }) },
      checker: (c, vars) => runCheck(c, { vars, path: process.env.PATH ?? "" }),
      vars: () => ({ project }),
    });
    await runner.start();
    page ??= webContents.getAllWebContents().find((w) => w.getURL().includes("#/overlay"));
    if (!page) throw new Error("no overlay page");
    await page.executeJavaScript(PROBE);
    const parent = watch(root, (_e, f) => String(f) === `p${i}` && runner.recheck());
    let watcher: ProjectWatcher | null = null;

    /** Does what a learner would, then waits for the next card and reads the page's notes. */
    const act = async (kind: string, next: string, doIt: () => void) => {
      await wait(900 + Math.random() * 400); // the learner takes a while; the card is long settled
      const before = (await page!.executeJavaScript("window.__speed.length")) as number;
      const t0 = Date.now();
      doIt();
      for (let n = 0; n < 100; n++) {
        await wait(50);
        const [was, ...seen] = (await page!.executeJavaScript(`window.__speed.slice(${before - 1})`)) as Seen[];
        const shown = seen.find((s) => s.title === next);
        const full = seen.find((s) => s.title === next && s.full);
        if (!shown || !full) continue;
        // The arrow's glide starts on the first frame its place changes after the action.
        const moved = seen.find((s) => s.arrow !== was!.arrow);
        rows.push({ kind, arrow: (moved?.at ?? NaN) - t0, card: shown.at - t0, full: full.at - t0, runner: pointedAt - t0 });
        return;
      }
      throw new Error(`the card "${next}" never showed`);
    };
    await act("folder made", "Start Git here", () => mkdirSync(project));
    watcher = new ProjectWatcher(project, () => runner.recheck());
    watcher.start();
    await act("git init", "Last one", () => execFileSync("git", ["init", "-q", project]));
    watcher.stop();
    parent.close();
    runner.stop();
    db.close();
    overlay.hide();
    await wait(600);
  }

  const stats = (xs: number[]) => {
    const s = [...xs].sort((a, b) => a - b);
    const q = (p: number) => s[Math.min(s.length - 1, Math.floor(p * s.length))]!;
    return `median ${q(0.5).toFixed(0)} | p90 ${q(0.9).toFixed(0)} | max ${s.at(-1)!.toFixed(0)} ms | over 500: ${s.filter((x) => x > 500).length}/${s.length}`;
  };
  console.log("SPEED runner told the overlay ", stats(rows.map((r) => r.runner)));
  console.log("SPEED arrow starts to glide   ", stats(rows.map((r) => r.arrow)));
  console.log("SPEED next card shows          ", stats(rows.map((r) => r.card)));
  console.log("SPEED next card fully in       ", stats(rows.map((r) => r.full)));
}
