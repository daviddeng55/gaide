// GAIDE_SMOKE_PICTURES=<dir> (with GAIDE_PROJECTS_DIR): the starter, with each step that draws a picture done in turn.
// Before each one, a new picture is "drawn" (a stand-in plot made here, as the learner's matplotlib would make it).
// Prints what Gaide kept for each step, checks that a later run didn't overwrite an earlier one, and saves the Now and
// Finish tabs as screenshots.
import { BrowserWindow } from "electron";
import { mkdirSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { GuideDb } from "../../core/db.ts";
import { pictureFiles } from "../../core/pictures.ts";
import type { ProjectService } from "../projects.ts";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A loss curve as plot.py would draw it: `ys` from round 0 on. */
function lossSvg(ys: number[], top: number): string {
  const w = 640, h = 480, l = 80, r = 20, t = 30, b = 60;
  const x = (i: number) => l + (i / (ys.length - 1)) * (w - l - r);
  const y = (v: number) => t + (1 - v / top) * (h - t - b);
  const ticks = [0, top / 2, top].map((v) => `<text x="${l - 10}" y="${y(v) + 5}" text-anchor="end" font-size="14">${+v.toFixed(1)}</text>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" font-family="Helvetica"><rect width="100%" height="100%" fill="white"/>
    <rect x="${l}" y="${t}" width="${w - l - r}" height="${h - t - b}" fill="none" stroke="black"/>${ticks}
    <polyline fill="none" stroke="#1f77b4" stroke-width="2" points="${ys.map((v, i) => `${x(i)},${y(v)}`).join(" ")}"/>
    <text x="${w / 2}" y="${h - 15}" text-anchor="middle" font-size="15">round</text>
    <text x="22" y="${h / 2}" text-anchor="middle" font-size="15" transform="rotate(-90 22 ${h / 2})">loss</text></svg>`;
}

/** Digits as 8×8 grey squares (stand-ins for the real scans), each titled. */
function digitsSvg(titles: string[]): string {
  const cell = 14, size = cell * 8, gap = 30;
  const w = titles.length * (size + gap) + gap;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const one = (title: string, k: number) => {
    const ox = gap + k * (size + gap);
    let px = "";
    for (let i = 0; i < 64; i++) {
      const [cx, cy] = [i % 8, Math.floor(i / 8)];
      const ring = Math.abs(Math.hypot(cx - 3.5, cy - 3.5) - 2.6) < 1.1 ? 0.85 : 0.05;
      const v = Math.min(1, Math.max(0, ring + (rnd() - 0.5) * 0.4));
      px += `<rect x="${ox + cx * cell}" y="${40 + cy * cell}" width="${cell}" height="${cell}" fill="rgb(${255 * (1 - v)},${255 * (1 - v)},${255 * (1 - v)})"/>`;
    }
    return `${px}<text x="${ox + size / 2}" y="28" text-anchor="middle" font-size="15">${title}</text>`;
  };
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${size + 60}" font-family="Helvetica"><rect width="100%" height="100%" fill="white"/>${titles.map(one).join("")}</svg>`;
}

/** An SVG as PNG bytes, drawn in a hidden window. */
async function png(svg: string, win: BrowserWindow): Promise<Buffer> {
  const [w, h] = [/width="(\d+)"/, /height="(\d+)"/].map((re) => Number(re.exec(svg)![1]));
  win.setContentSize(w, h);
  await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(`<body style="margin:0">${svg}</body>`)}`);
  await wait(150);
  return (await win.webContents.capturePage({ x: 0, y: 0, width: w, height: h })).toPNG();
}

const curve = (n: number, f: (i: number) => number) => Array.from({ length: n }, (_, i) => f(i));
/** What each picture step's run draws (the shapes docs/log/PLAN.md's real runs gave). */
const DRAWN: Record<string, () => string> = {
  "See one digit": () => digitsSvg(["label: 0"]),
  "See the loss curve": () => lossSvg(curve(100, (i) => 0.07 + 2.23 * Math.exp(-i / 12)), 2.5),
  "Train with the big learning rate": () => lossSvg(curve(100, (i) => (i === 4 ? 118 : i === 5 ? 40 : 2.3 + Math.sin(i) * 0.05)), 120),
  "Train for 10 rounds": () => lossSvg(curve(10, (i) => 0.4 + 1.93 * Math.exp(-i / 5)), 2.5),
  "Back to 100 rounds": () => lossSvg(curve(100, (i) => 0.07 + 2.23 * Math.exp(-i / 12)), 2.5),
  "See its mistakes": () => digitsSvg(["9, then 5", "1, then 8", "7, then 2", "4, then 9", "3, then 8", "8, then 1"]),
};

export async function smokePictures(o: { dir: string; db: GuideDb; projects: ProjectService; navigate: (route: string) => BrowserWindow }) {
  const log = (...a: unknown[]) => console.log("PICTURES", ...a);
  const id = o.projects.startStarter();
  const plan = o.db.getPlan(id)!;
  const project = plan.projectDir!;
  const steps = plan.milestones.flatMap((m) => m.steps);
  mkdirSync(project, { recursive: true }); // the setup steps make it; they aren't done here
  const draw = new BrowserWindow({ show: false, frame: false, webPreferences: { offscreen: true } });
  let t = Date.now() - 30 * 60_000;
  let fails = 0;
  for (const step of steps) {
    const file = pictureFiles(step.check)[0];
    if (!file) continue;
    const svg = DRAWN[step.title];
    if (!svg) {
      log(`FAIL: no stand-in picture for "${step.title}"`);
      fails++;
      continue;
    }
    writeFileSync(join(project, file), await png(svg(), draw));
    // Each run a few minutes after the last, and the step done right after it.
    t += 3 * 60_000;
    utimesSync(join(project, file), new Date(t), new Date(t));
    o.db.db.prepare("UPDATE steps SET status = 'done', completed_at = ? WHERE id = ?").run(new Date(t + 2000).toISOString(), step.id);
    const kept = o.projects.view().pictures;
    log(`"${step.title}" drew ${file}: Gaide keeps ${kept.length} picture(s)`);
  }
  draw.destroy();
  o.projects.push();

  const pics = o.projects.view().pictures;
  const loss = pics.filter((p) => p.file === "loss.png");
  log(`kept: ${pics.map((p) => `${p.title} (${p.file}, ${Math.round(p.src.length / 1024)} KB)`).join(" | ")}`);
  if (pics.length !== 6) (fails++, log(`FAIL: ${pics.length} pictures kept, not 6`));
  if (new Set(loss.map((p) => p.src)).size !== 3) (fails++, log("FAIL: the loss runs don't each keep their own picture")); // the first and last are drawn the same
  if (pics.some((p) => !p.look)) (fails++, log("FAIL: a picture has nothing to look for"));

  const shot = async (name: string, route: string) => {
    const win = o.navigate(route);
    await wait(1200);
    writeFileSync(join(o.dir, `${name}.png`), (await win.webContents.capturePage()).toPNG());
  };
  await shot("pictures-now", `project/${id}`);
  await shot("pictures-home", "home");
  await shot("pictures-new", "new");
  await shot("pictures-finish", `project/${id}/finish`);
  // The loss runs, side by side, with the big learning rate's run picked.
  const win = o.navigate(`project/${id}/finish`);
  await win.webContents.executeJavaScript(`(() => {
    const b = [...document.querySelectorAll("button[aria-pressed]")].find((x) => x.textContent.includes("big learning rate"));
    b?.click();
    b?.closest("section")?.scrollIntoView();
    return !!b;
  })()`).then((ok) => ok || (fails++, log("FAIL: no run to pick on Finish")));
  await wait(600);
  writeFileSync(join(o.dir, "pictures-compare.png"), (await win.webContents.capturePage()).toPNG());
  log(fails ? `FAIL (${fails})` : "PASS", `screenshots in ${o.dir}`);
}
