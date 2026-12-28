// GAIDE_SMOKE_LEARNER=<dir> (with GAIDE_PROJECTS_DIR): a whole AI-made tutor plan, done the way a learner does it.
// It picks an ML idea (GAIDE_AI=mock: the pretend AI's plan; without it: the AI set in Settings, so a real plan), then
// goes through every step of the plan in order:
//   - setup: really installs Python and the ML tools in the project (the setup step's own line; fast after the first
//     time, uv keeps its downloads); the other setup steps (VS Code, Git…) count as done;
//   - write: first the lines with the ___ still in them (Gaide must not pass that), then the answer, typed the way a
//     learner might (no spaces around =, single quotes): Gaide's line checks must take it;
//   - run: really runs the command (the AI's code must run, and save the file its step waits for);
//   - change: changes the line.
// GAIDE_SMOKE_COURSE=<id>: tested course <id> (src/core/courses) in place of an AI idea; no AI key needed.
// GAIDE_SMOKE_STEPS=<n>: only the first n steps. GAIDE_SMOKE_FILM=<n>: step n is typed a line at a time, and pictures of
// the overlay are saved all through it and into the next step (<dir>/film/<ms>.png), to make a short film from.
// GAIDE_SMOKE_VENV=<.venv>: use the ML tools an earlier run installed.
// GAIDE_SMOKE_MODE=claude: the same plan With Claude Code. Each piece Claude writes is played as Claude Code's hooks
// (its turn starts, it writes the step's code, it stops): the card must say what it will write before the request, the
// step must not tick while Claude is still writing, a live card must come while it writes the ML, and a guess after
// the turn only about a card that was up long enough to read ("Not sure yet" is picked, then the explanation comes).
// A guess on the card is answered through the overlay's own click path. Each step must tick off by itself, in order:
// a step that never ticks, is skipped, or a run that fails is a FAIL. Typing goes straight to the file (not through
// VS Code's keys). Prints PASS or FAIL and saves a picture of the card at each step.
import { screen, webContents } from "electron";
import { execFile } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { GuideDb } from "../../core/db.ts";
import { ML_TOOLS_LINE } from "../../core/setup/starter.ts";
import { linePattern } from "../../core/tutorPlan.ts";
import type { GuideView } from "../../shared/ipc.ts";
import type { Step } from "../../shared/plan.ts";
import type { Mode } from "../../shared/mode.ts";
import { READ_MS } from "../../core/observe/liveParts.ts";
import type { TeachService } from "../teach.ts";
import type { GuideService } from "../guide.ts";
import type { Overlay } from "../overlay.ts";
import type { ProjectService } from "../projects.ts";

import { learnerStyle } from "../learnerStyle.ts";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const sh = (cmd: string, cwd: string, ms: number) =>
  new Promise<{ ok: boolean; out: string }>((resolve) =>
    execFile("/bin/bash", ["-c", cmd], { cwd, timeout: ms, maxBuffer: 16 * 1024 * 1024, encoding: "utf8" }, (e, stdout, stderr) =>
      resolve({ ok: !e, out: `${stdout}${stderr}`.trim() }),
    ),
  );

export async function smokeLearner(o: { dir: string; db: GuideDb; projects: ProjectService; guide: GuideService; overlay: Overlay; views: { latest: GuideView | null }; teach?: TeachService; eventsFile?: string; mode?: Mode; aiReady?: () => boolean; navigate?: (route: string) => unknown; course?: string }) {
  const mode = o.mode ?? "hand";
  const log = (...a: unknown[]) => console.log("LEARNER", ...a);
  mkdirSync(o.dir, { recursive: true });
  const fails: string[] = [];
  const fail = (why: string) => (fails.push(why), log(`FAIL: ${why}`));
  const until = async (ok: () => boolean | Promise<boolean>, ms: number) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (await ok()) return true;
      await wait(150);
    }
    return false;
  };
  const current = () => o.views.latest?.run?.current ?? null;
  const shot = async (name: string) => {
    const png = await o.overlay.picture();
    if (png) writeFileSync(join(o.dir, `${name}.png`), png);
  };
  // The overlay's own click path (as in tutor-smoke.ts): a stand-in cursor on the choice, then the press.
  const real = screen.getCursorScreenPoint.bind(screen);
  let fake: { x: number; y: number } | null = null;
  (screen as unknown as { getCursorScreenPoint: () => { x: number; y: number } }).getCursorScreenPoint = () => fake ?? real();
  const stopAfter = Number(process.env.GAIDE_SMOKE_STEPS) || Infinity;
  const filmStep = Number(process.env.GAIDE_SMOKE_FILM) || 0;
  let filming = false;
  const film = async () => {
    const to = join(o.dir, "film");
    mkdirSync(to, { recursive: true });
    filming = true;
    for (const t0 = Date.now(); filming; await wait(60)) {
      const at = Date.now() - t0;
      const png = await o.overlay.picture();
      if (png) writeFileSync(join(to, `${String(at).padStart(6, "0")}.png`), png);
    }
  };
  const page = () => webContents.getAllWebContents().find((w) => w.getURL().includes("#/overlay"));
  const answerGuess = async (title: string) => {
    // The card must hold still before the click (as for Next below): it settles after it comes in.
    let z = o.overlay.peeking.zones.choices[0];
    for (let tries = 0; z && tries < 20; tries++) {
      await wait(250);
      const again = o.overlay.peeking.zones.choices[0];
      if (again && JSON.stringify(z) === JSON.stringify(again)) break;
      z = again;
    }
    if (!z) return;
    const d = screen.getPrimaryDisplay().bounds;
    const local = { x: Math.round(z.x + z.w / 2), y: Math.round(z.y + z.h / 2) };
    fake = { x: d.x + local.x, y: d.y + local.y };
    await wait(300);
    if (!o.overlay.peeking.clickable) fail(`"${title}": the card's guess didn't take clicks`);
    page()?.sendInputEvent({ type: "mouseDown", x: local.x, y: local.y, button: "left", clickCount: 1 });
    page()?.sendInputEvent({ type: "mouseUp", x: local.x, y: local.y, button: "left", clickCount: 1 });
    await wait(400);
    fake = null;
    log(`  answered the guess on the card`);
  };

  let planId = "";
  /** Clicks Next (through the overlay's own click path) until the card's last part, with a picture of each part. */
  const pageThrough = async (name: string, tag: string) => {
    for (let part = 1; part <= 8; part++) {
      // A guess waits on its page (no Next until it is picked): answered here, as a learner would.
      if (await page()?.executeJavaScript(`!!document.querySelector(".cc-pop .cc-page-wait")`)) {
        await answerGuess(tag);
        await wait(500);
      }
      await shot(`${name}-${part}`);
      const hasNext = await page()?.executeJavaScript(`!!document.querySelector(".cc-pop .cc-page-btn[data-primary]")`);
      if (!hasNext) return part;
      // The card must hold still before the click (a learner aims at where it is): its Next in the same place twice.
      let z = o.overlay.peeking.zones.pages.at(-1);
      for (let tries = 0; tries < 20; tries++) {
        await wait(250);
        const again = o.overlay.peeking.zones.pages.at(-1);
        if (z && again && JSON.stringify(z) === JSON.stringify(again)) break;
        z = again;
      }
      if (!z) return fail(`${tag}: the card has Next, but Gaide doesn't know where it is`), part;
      const d = screen.getPrimaryDisplay().bounds;
      const local = { x: Math.round(z.x + z.w / 2), y: Math.round(z.y + z.h / 2) };
      fake = { x: d.x + local.x, y: d.y + local.y };
      await wait(300);
      if (!o.overlay.peeking.clickable) {
        const dom = await page()?.executeJavaScript(`(() => { const r = document.querySelector(".cc-pop .cc-page-btn[data-primary]")?.getBoundingClientRect(); return r ? [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)] : null; })()`);
        log(`  Next's zone ${JSON.stringify(z)}, zones now ${JSON.stringify(o.overlay.peeking.zones.pages)}, button in the page ${JSON.stringify(dom)}, display ${JSON.stringify(d)}`);
        fail(`${tag}: Next didn't take clicks`);
      }
      const before = await page()?.executeJavaScript(`document.querySelector(".cc-pop .cc-dots i[data-on]") ? [...document.querySelectorAll(".cc-pop .cc-dots i")].findIndex((i) => i.hasAttribute("data-on")) : -1`);
      page()?.sendInputEvent({ type: "mouseDown", x: local.x, y: local.y, button: "left", clickCount: 1 });
      page()?.sendInputEvent({ type: "mouseUp", x: local.x, y: local.y, button: "left", clickCount: 1 });
      await wait(400);
      fake = null;
      const after = await page()?.executeJavaScript(`[...document.querySelectorAll(".cc-pop .cc-dots i")].findIndex((i) => i.hasAttribute("data-on"))`);
      if (after !== before + 1) return fail(`${tag}: a click on Next didn't move to the next part (${before} → ${after})`), part;
    }
    return 8;
  };

  /** Drags the card by its top bar (through the overlay's own path), then double-clicks it to give placing back. */
  const dragCard = async (tag: string): Promise<void> => {
    const g = o.overlay.peeking.zones.grip;
    const before = o.overlay.peeking.zones.bubble;
    if (!g || !before) return fail(`${tag}: the card has no top bar to drag by`);
    const d = screen.getPrimaryDisplay().bounds;
    // Toward the middle of the screen: a card at an edge is kept on the screen, so it can't move past it.
    const dy = before.y > d.height / 2 ? -100 : 100;
    const from = { x: Math.round(g.x + 40), y: Math.round(g.y + g.h / 2) };
    fake = { x: d.x + from.x, y: d.y + from.y };
    await wait(300);
    if (!o.overlay.peeking.clickable) fail(`${tag}: the card's top bar didn't take the press`);
    const under = await page()?.executeJavaScript(`(() => {
      const box = (q) => { const r = document.querySelector(q)?.getBoundingClientRect(); return r ? q + " " + [r.x, r.y, r.right, r.bottom].map(Math.round).join(",") : q + " none"; };
      const e = document.elementFromPoint(${from.x}, ${from.y});
      return (e ? e.tagName + "." + e.className : "nothing") + " (" + box(".cc") + "; " + box(".cc-bar") + "; " + box(".cc-title") + ")";
    })()`);
    // The overlay takes the mouse during a drag, so the Mac's own pointer (somewhere else: someone using the Mac) sends
    // its events to the page too, and would end the drag. Only this drag's own events go on; the others are counted.
    const points = [0, 1, 2, 3, 4, 5].map((k) => `${from.x - 30 * k},${from.y + (dy / 5) * k}`);
    await page()?.executeJavaScript(`(() => {
      const own = new Set(${JSON.stringify(points)}), kinds = ["mousedown", "mousemove", "mouseup", "mouseleave"];
      const d = (window.__drag = { own: [], other: [] });
      const see = (e) => {
        const at = e.clientX + "," + e.clientY, mine = own.has(at);
        (mine ? d.own : d.other).push(e.type + " " + at);
        if (!mine) e.stopImmediatePropagation();
      };
      for (const k of kinds) window.addEventListener(k, see, true);
      d.stop = () => { for (const k of kinds) window.removeEventListener(k, see, true); return { own: d.own, other: d.other }; };
    })()`);
    page()?.sendInputEvent({ type: "mouseDown", x: from.x, y: from.y, button: "left", clickCount: 1 });
    for (let k = 1; k <= 5; k++) {
      const p = { x: from.x - 30 * k, y: from.y + (dy / 5) * k };
      fake = { x: d.x + p.x, y: d.y + p.y };
      page()?.sendInputEvent({ type: "mouseMove", x: p.x, y: p.y, button: "left" });
      await wait(60);
    }
    page()?.sendInputEvent({ type: "mouseUp", x: from.x - 150, y: from.y + dy, button: "left", clickCount: 1 });
    fake = { x: d.x + 5, y: d.y + d.height - 5 }; // away from the card
    await wait(500);
    const seen: { own: string[]; other: string[] } | undefined = await page()?.executeJavaScript(`window.__drag.stop()`);
    const after = o.overlay.peeking.zones.bubble;
    const moved = after ? { x: after.x - before.x, y: after.y - before.y } : null;
    // A tall card stops at the screen's edge (8 points from it): it never leaves the screen.
    const stopY = Math.max(8, Math.min(d.height - before.h - 8, before.y + dy)) - before.y;
    const wrong = !moved || Math.abs(moved.x + 150) > 4 || Math.abs(moved.y - stopY) > 4;
    if (seen?.other.length) log(`  the Mac's own pointer sent ${seen.other.length} event(s) during the drag, left out: ${seen.other.slice(0, 3).join("; ")}`);
    if (wrong) log(`  the drag's events: pressed on ${under}; ${seen?.own.join("; ")}`);
    if (wrong) fail(`${tag}: the drag moved the card by ${JSON.stringify(moved)}, not (-150, ${stopY})`);
    if (o.overlay.peeking.clickable) fail(`${tag}: after the drag the overlay still takes the mouse`);
    log(`  dragged the card by ${JSON.stringify(moved)}`);
    fake = null;
  };
  const undrag = async () => {
    const g = o.overlay.peeking.zones.grip;
    if (!g) return;
    const d = screen.getPrimaryDisplay().bounds;
    const at = { x: Math.round(g.x + 40), y: Math.round(g.y + g.h / 2) };
    fake = { x: d.x + at.x, y: d.y + at.y };
    await wait(300);
    page()?.sendInputEvent({ type: "mouseDown", x: at.x, y: at.y, button: "left", clickCount: 2 });
    page()?.sendInputEvent({ type: "mouseUp", x: at.x, y: at.y, button: "left", clickCount: 2 });
    await wait(300);
    fake = null;
  };

  try {
    // 0. A real-AI run: a development run never reads the Keychain, so the key is pasted in Settings (memory only).
    // A tested course needs no AI to start.
    if (!o.course && o.aiReady && !o.aiReady()) {
      o.navigate?.("settings");
      log("waiting for a Gemini key: paste it in Settings (up to 5 minutes)");
      for (let i = 0; i < 300 && !o.aiReady(); i++) await wait(1000);
      if (!o.aiReady()) return fail("no Gemini key pasted in Settings within 5 minutes");
      log("key pasted");
    }
    // Gaide's window opens on the start page, and that page pauses the guide: wait until it has loaded, or its pause
    // can come after the guide has started (a learner can't start before the page is there).
    const shell = () => webContents.getAllWebContents().find((w) => !w.getURL().includes("#/overlay") && /index\.html|localhost/.test(w.getURL()));
    if (!(await until(async () => !!(await shell()?.executeJavaScript(`document.body.innerText.length > 20`)), 20_000))) return fail("Gaide's window didn't load");
    await wait(1000);
    // 1. Pick an ML idea (the plan comes from the AI), or start tested course `o.course` (GAIDE_SMOKE_COURSE).
    const t0 = Date.now();
    let id: string | null;
    if (o.course) {
      id = await o.projects.pickCourse(o.course, mode);
      if (!id) return fail(`no tested course "${o.course}"`);
    } else {
      await o.projects.ideasFor({ interests: ["machine learning"], dailyApps: [], skills: ["Machine learning"], hoursPerWeek: 3 });
      const ideas = o.projects.view().ideas;
      if (!ideas.length) return fail(`no ideas: ${o.projects.view().error}`);
      id = await o.projects.pick(0, mode);
      await o.projects.whenWritten();
      if (!id) return fail(`no plan: ${o.projects.view().error}`);
    }
    planId = id;
    const plan = o.db.getPlan(id)!;
    const project = plan.projectDir!;
    let build = plan.milestones.filter((m) => m.kind === "build").flatMap((m) => m.steps);
    log(`${mode === "claude" ? "With Claude Code: " : ""}plan for "${plan.idea.title}" in ${Math.round((Date.now() - t0) / 1000)} s: ${plan.milestones.filter((m) => m.kind === "build").map((m) => `${m.title} (${m.steps.length})`).join(", ")}`);
    if (o.projects.view().error) log(`  note: ${o.projects.view().error}`);

    // 2. Setup: Python and the ML tools for real; the rest of the Mac's setup counts as done.
    mkdirSync(project, { recursive: true });
    // Claude Code's changes are seen in a Git repository (the setup's own step makes it).
    if (mode === "claude") await sh("git init -q", project, 10_000);
    const setup = plan.milestones.filter((m) => m.kind === "setup").flatMap((m) => m.steps);
    for (const s of setup) if (process.env.GAIDE_SMOKE_VENV || s.title !== "Install Python and the ML tools") o.db.setStepStatus(s.id, "done");
    // Every course installs the same tools: GAIDE_SMOKE_VENV uses a .venv an earlier run installed (macOS scans a new
    // one for a minute or two at its first import).
    const ready = process.env.GAIDE_SMOKE_VENV;
    if (ready) symlinkSync(ready, join(project, ".venv"));
    log(ready ? `the ML tools from an earlier run: ${ready}` : "installing Python and the ML tools (1 to 3 minutes the first time)…");
    const tools = ready ? await sh(`.venv/bin/python -c "import pandas, matplotlib, torch, sklearn"`, project, 60_000) : await sh(ML_TOOLS_LINE, project, 15 * 60_000);
    if (!tools.ok) return fail(`the ML tools didn't install:\n${tools.out.split("\n").slice(-8).join("\n")}`);
    o.projects.push();
    await o.guide.resume();
    // GAIDE_SMOKE_README=1: pictures for the README, without the note that this terminal has no Accessibility.
    if (process.env.GAIDE_SMOKE_README) await page()?.insertCSS(`.cc-hint[role="alert"] { display: none }`);

    // 3. Every build step, in order, as a learner. A course in chapters: at the end of each chapter, the Now page
    // must say so; then Start Chapter adds the next one, and its steps are done the same way.
    let todo = build.map((step, i) => [i, step] as const);
    let chapter = 1;
    while (todo.length) {
    for (const [i, step] of todo) {
      const tag = `${i + 1}/${build.length} "${step.title}"`;
      if (!(await until(() => current()?.id === step.id, 20_000))) {
        const st = o.db.getPlan(planId)!.milestones.flatMap((m) => m.steps).find((x) => x.id === step.id);
        fail(`${tag}: Gaide never got to it (it shows "${current()?.title ?? "nothing"}"; the step is ${st?.status}${st?.completedAt ? ` since ${st.completedAt}` : ""}; finished: ${o.views.latest?.run?.finished})`);
        break;
      }
      log(tag);
      if (i + 1 === filmStep) void film();
      await wait(1500); // the card has slid in (and a guess, if the step has one)
      await answerGuess(step.title);
      if (i === 0) {
        // Gaide's own window too: the Now page for the first step (its short instruction first, the rest folded).
        // Without bringing the window forward: Gaide in front moves the card (it follows the front app).
        const main = webContents.getAllWebContents().find((w) => !w.getURL().includes("#/overlay") && /index\.html|localhost/.test(w.getURL()));
        await main?.executeJavaScript(`location.hash = "#/project/${planId}"`);
        await wait(1500);
        const png = main?.getURL().includes(`#/project/${planId}`) && (await main.capturePage()).toPNG();
        if (png) writeFileSync(join(o.dir, "00-now-page.png"), png);
        else log("  no picture of the Now page (Gaide's window isn't on it)");
      }
      if (i === 1) {
        await dragCard(tag);
        await undrag();
      }
      const parts = await pageThrough(`${String(i + 1).padStart(2, "0")}-${step.title.replace(/\W+/g, "-").toLowerCase()}`, tag);
      log(`  the card in ${parts} part(s)`);
      // The whole card is on the screen (its buttons too).
      const box = o.overlay.peeking.zones.bubble;
      const screenH = screen.getPrimaryDisplay().bounds.height;
      if (box && (box.y < 0 || box.y + box.h > screenH)) fail(`${tag}: the card goes off the screen (top ${box.y}, bottom ${box.y + box.h}, screen ${screenH})`);
      // The AI's lines: the card says the AI wrote them and gives a Copy button. The learner's own: neither.
      if (/ has the lines, saved\.$/.test(step.doneWhen)) {
        // The Copy button comes once the app is in front (while the card says "Open VS Code", there is none): wait for it.
        // (A card that shows the way to the app first, "Open VS Code", has no Copy yet, on purpose: not a failure.)
        const look = async () => (await page()?.executeJavaScript(`(() => { const t = document.querySelector(".cc-pop")?.textContent ?? ""; return { ai: /The AI wrote these lines/.test(t), copy: !!document.querySelector(".cc-pop .guide-copy"), way: /^Open\\b|Open VS Code|^Switch to\\b/.test(document.querySelector(".cc-pop .cc-say")?.textContent ?? "") }; })()`)) as { ai: boolean; copy: boolean; way: boolean } | undefined;
        let seen = await look();
        for (let t = 0; step.owner === "ai" && !seen?.copy && t < 16; t++) {
          await wait(500);
          seen = await look();
        }
        if (step.owner === "ai" && !seen?.ai) fail(`${tag}: the AI's lines, but the card doesn't say the AI wrote them`);
        else if (step.owner === "ai" && !seen?.copy && !seen?.way) fail(`${tag}: the AI's lines, but the card has no Copy button`);
        else if (step.owner === "ai" && !seen?.copy) log(`  the card says the AI wrote these lines; Copy not checked (it shows the way to VS Code first)`);
        if (step.owner !== "ai" && seen?.ai) fail(`${tag}: the learner's own lines, but the card says the AI wrote them`);
        if (step.owner === "ai" && seen?.ai && seen.copy) log(`  the card says the AI wrote these lines, with a Copy button`);
      }
      const ok = await act(step, project, tag);
      if (!ok) break;
      if (!(await until(() => o.db.getPlan(id)!.milestones.flatMap((m) => m.steps).find((s) => s.id === step.id)?.status === "done", 20_000))) {
        fail(`${tag}: didn't tick off. Gaide says: ${current()?.detail ?? "(nothing)"}`);
        break;
      }
      if (i + 1 === filmStep) {
        await wait(5000); // the green check, then the next card
        filming = false;
      }
      if (i + 1 >= stopAfter) {
        // Gaide's own window, partway through the course: its progress.
        const main = webContents.getAllWebContents().find((w) => !w.getURL().includes("#/overlay") && /index\.html|localhost/.test(w.getURL()));
        await main?.executeJavaScript(`location.hash = "#/project/${planId}"`);
        await wait(2000);
        if (process.env.GAIDE_SMOKE_README) await main?.insertCSS(`[role="alert"].bg-orange-soft { display: none }`), await wait(300);
        if (main) writeFileSync(join(o.dir, "zz-now-page.png"), (await main.capturePage()).toPNG());
        break;
      }
    }
    todo = [];
    if (stopAfter < Infinity) break;
    const next = o.projects.view().chapters?.[chapter];
    if (fails.length || !next?.written) break;
    // The chapter's end on the Now page, then its Start Chapter button (the same call the button makes).
    const main = webContents.getAllWebContents().find((w) => !w.getURL().includes("#/overlay") && /index\.html|localhost/.test(w.getURL()));
    await main?.executeJavaScript(`location.hash = "#/project/${planId}"`);
    if (!(await until(async () => /is done/.test((await main?.executeJavaScript(`document.body.innerText`)) ?? ""), 10_000))) fail(`chapter ${chapter}: the Now page doesn't say the chapter is done`);
    if (main) writeFileSync(join(o.dir, `chapter-${chapter}-done.png`), (await main.capturePage()).toPNG());
    o.projects.startChapter();
    const all = o.db.getPlan(id)!.milestones.filter((m) => m.kind === "build").flatMap((m) => m.steps);
    if (all.length === build.length) {
      fail(`chapter ${chapter + 1}: Start Chapter added nothing`);
      break;
    }
    chapter++;
    log(`chapter ${chapter}: "${next.title}", ${all.length - build.length} steps`);
    todo = all.slice(build.length).map((step, k) => [build.length + k, step] as const);
    build = all;
    o.projects.push();
    await o.guide.resume();
    }

    // 4. Everything done, nothing skipped.
    const after = o.db.getPlan(id)!.milestones.filter((m) => m.kind === "build").flatMap((m) => m.steps);
    const notDone = after.filter((s) => s.status !== "done");
    if (stopAfter < Infinity) log(`stopped after step ${stopAfter} (GAIDE_SMOKE_STEPS)`);
    else if (notDone.length && !fails.length) fail(`not done: ${notDone.map((s) => `${s.title} (${s.status})`).join(", ")}`);
    log(`done ${after.length - notDone.length} of ${after.length} build steps; project in ${project}`);
  } finally {
    filming = false;
    (screen as unknown as { getCursorScreenPoint: () => { x: number; y: number } }).getCursorScreenPoint = real;
    o.guide.pause();
  }
  log(fails.length ? `FAIL: ${fails.length} problem(s)` : "PASS", `pictures in ${o.dir}`);

  /** Does the step like a learner. False: stop here (the rest can't work). */
  async function act(step: Step, project: string, tag: string): Promise<boolean> {
    if (step.owner === "codingAi") return claudeWrites(step, project, tag);
    // A find step needs a real browser on a real website: the check sees the step and its card, then marks it done.
    // (GAIDE_SMOKE_BROWSER=1: opens its page in the browser instead, and waits for the step to tick off.)
    if (step.tutor && (JSON.parse(step.tutor) as { type: string }).type === "find") {
      const page = (JSON.parse(step.tutor) as { link?: string; open?: string }).link ?? step.copyText!;
      if (process.env.GAIDE_SMOKE_BROWSER) await sh(`open ${JSON.stringify(page)}`, project, 20_000);
      else {
        o.db.setStepStatus(step.id, "done");
        await o.guide.planChanged(planId);
        log(`  find step: not driven in a real browser (marked done; GAIDE_SMOKE_BROWSER=1 opens ${page})`);
      }
      return true;
    }
    // A chapter's install step (setup/starter.ts packagesStep): its line, run as the learner pastes it.
    if (!step.tutor && step.copyText) {
      const r = await sh(step.copyText.replace("{project}", project), project, 10 * 60_000);
      if (!r.ok) fail(`${tag}: the install failed:\n${r.out.split("\n").slice(-6).join("\n")}`);
      return r.ok;
    }
    const fileOf = /\{project\}\/([\w.-]+\.py)$/;
    if (step.target && "name" in step.target && step.target.name === "vscode.explorer" && / has the lines, saved\.$/.test(step.doneWhen)) {
      const file = join(project, fileOf.exec(JSON.stringify(step.check).match(/\{project\}\/[\w.-]+\.py/)?.[0] ?? "")?.[1] ?? "");
      const before = existsSync(file) ? readFileSync(file, "utf8") : "";
      const sep = before ? "\n\n" : "";
      if (step.solution) {
        // The ___ still in: Gaide must not count it as done.
        writeFileSync(file, `${before}${sep}${step.copyText}\n`);
        await wait(2500);
        const s = o.db.getPlan(planId)!.milestones.flatMap((m) => m.steps).find((x) => x.id === step.id);
        if (s?.status === "done") fail(`${tag}: passed with the ___ still in it`);
        else log(`  with the ___ left in, Gaide says: ${current()?.detail}`);
      }
      // The AI's lines are pasted as they are; the learner's own are typed their way.
      const lines = (step.owner === "ai" ? step.copyText! : learnerStyle(step.solution ?? step.copyText!)).split("\n");
      for (let n = filming ? 1 : lines.length; n <= lines.length; n++) {
        writeFileSync(file, `${before}${sep}${lines.slice(0, n).join("\n")}\n`);
        if (filming) await wait(900);
      }
      return true;
    }
    if (/ has the change, saved\.$/.test(step.doneWhen)) {
      const m = /Find the line `(.+?)` and change it to `(.+?)`\./.exec(step.instructions);
      const file = join(project, fileOf.exec(JSON.stringify(step.check).match(/\{project\}\/[\w.-]+\.py/)?.[0] ?? "")?.[1] ?? "");
      if (!m || !existsSync(file)) return fail(`${tag}: can't tell what to change`), false;
      // Found the way Gaide's checks find a line: the learner may have typed it with other spacing or quotes.
      const text = readFileSync(file, "utf8");
      // (At any indentation: the instructions show the line trimmed, and it may be inside a list or a loop.)
      // (To the line's end: a long line's pattern is cut at 200 characters, and the rest of the line must go too.)
      const changed = text.replace(new RegExp(`${linePattern(m[1]!).replace(/^\^(?:\\s\+)?/, "^\\s*")}.*`, "m"), (old) => old.replace(old.trim(), m[2]!));
      if (changed === text) return fail(`${tag}: the line \`${m[1]}\` isn't in ${file}`), false;
      writeFileSync(file, changed);
      return true;
    }
    if (step.copyText?.startsWith(".venv/bin/python ")) {
      const t = Date.now();
      const r = await sh(step.copyText, project, 10 * 60_000);
      appendFileSync(join(o.dir, "runs.txt"), `$ ${step.copyText}\n${r.out}\n\n`);
      if (!r.ok) return fail(`${tag}: the code doesn't run:\n${r.out.split("\n").slice(-6).join("\n")}`), false;
      log(`  ran in ${((Date.now() - t) / 1000).toFixed(1)} s: ${r.out.split("\n").slice(-2).join(" | ").slice(0, 160)}`);
      return true;
    }
    fail(`${tag}: a step the learner check doesn't know how to do`);
    return false;
  }

  /**
   * A piece Claude Code writes: the card teaches it first, then Claude's turn is played as its hooks would tell it. The
   * code is the step's own (Claude is asked to keep the plan's names), with a comment of Claude's own on top.
   */
  async function claudeWrites(step: Step, project: string, tag: string): Promise<boolean> {
    if (!o.eventsFile || !o.teach) return fail(`${tag}: a Claude Code step, but the check has no hooks file or teaching to watch`), false;
    // Decide (step 5): after a few requests the help fades and Copy waits for the learner's own words. This learner
    // takes the way out, Gaide's version (it doesn't count toward the next level).
    const d = o.teach.view().decide;
    if (d && !d.ok) {
      log(`  Decide at "${d.level}": Copy waits for ${d.checks.filter((c) => !c.ok).map((c) => c.label).join(", ") || "the gaps"}; this learner takes Gaide's version`);
      o.teach.decideGaide();
      await wait(800);
    } else if (d) log(`  Decide at "${d.level}"${d.choices.length ? `: ${d.choices.map((c) => `${c.name} ${c.options.join("/")}`).join(", ")}` : ""}`);
    const text = (await page()?.executeJavaScript(`document.querySelector(".cc-pop")?.textContent ?? ""`)) as string | undefined;
    if (!/What it will write/.test(text ?? "")) fail(`${tag}: the card doesn't say what Claude will write`);
    if (!/Your request/.test(text ?? "")) fail(`${tag}: the card has no request to copy`);
    const src = JSON.parse(step.tutor ?? "{}") as { file?: string; code?: string };
    if (!src.file || !src.code) return fail(`${tag}: no code to play for Claude`), false;
    const hook = (event: string) => appendFileSync(o.eventsFile!, `{"event":"${event}","at":${Math.floor(Date.now() / 1000)}}\n`);
    const file = join(project, src.file);
    const before = existsSync(file) ? readFileSync(file, "utf8") : "";
    hook("prompt");
    await wait(400);
    writeFileSync(file, `${before}${before ? "\n\n" : ""}# Written by Claude Code\n${src.code}\n`);
    hook("edit");
    // While Claude writes: a live card if the piece holds an ML part, and never a tick.
    const live = await until(() => !!o.teach!.view().live, 6000);
    if (live) {
      const l = o.teach.view().live!;
      log(`  live card: "${l.text}" (${l.file}:${l.line ?? "?"})`);
      await shot(`${tag.replace(/\W+/g, "-")}-live`);
    } else log("  no live card (no ML part in this piece)");
    await wait(READ_MS + 500); // long enough to read it
    if (o.db.getPlan(planId)!.milestones.flatMap((m) => m.steps).find((s) => s.id === step.id)?.status === "done") fail(`${tag}: ticked off while Claude was still writing`);
    else log(`  while Claude writes, Gaide says: ${current()?.detail}`);
    // The last turn's guess and explanation stay up until this turn's end replaces them: wait for this turn's own.
    const lastExplained = o.teach.view().explanation?.at;
    hook("stop");
    if (live) {
      // First Claude's parts, one at a time: this learner reads each and presses Next.
      if (await until(() => !!o.teach!.view().walk, 2000)) {
        const parts = o.teach.view().walk!.parts;
        log(`  walk: ${parts.map((p) => `${p.what}${p.words ? ` [${p.words}]` : ""}`).join(" → ")}`);
        for (let i = 0; i < 20 && o.teach.view().walk; i++) o.teach.tutorAction("walk-next");
      }
      const asked = await until(() => !!o.teach!.view().review || o.teach!.view().turnGuess?.picked === null || (!!o.teach!.view().explanation?.done && o.teach!.view().explanation?.at !== lastExplained), 8000);
      // The review found a problem in Claude's code (a tested course should have none): shown, then Got It.
      const r = o.teach.view().review;
      if (r) {
        log(`  review: ${r.title} at ${r.file}:${r.line}: ${r.code}`);
        o.teach.reviewOk();
      } else if (asked && o.teach.view().turnGuess?.picked === null) {
        const g = o.teach.view().turnGuess!;
        log(`  guess on "${g.line}": ${g.question} [${g.options.join(" | ")} | Not sure yet]`);
        o.teach.turnGuess("not sure");
      } else log("  no guess after the turn (none fair to ask)");
      if (!(await until(() => !!o.teach!.view().explanation?.done && o.teach!.view().explanation?.at !== lastExplained, 10_000))) fail(`${tag}: no explanation after Claude's turn`);
      else log(`  explained: ${o.teach.view().explanation!.text.slice(0, 120)}`);
    }
    return true;
  }
}
