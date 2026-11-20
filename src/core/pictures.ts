// The pictures the learner's own code draws (a loss curve, its mistakes): a step whose check waits for a .png in the
// project makes one. When the step is done, Gaide keeps a copy, so the next run can't overwrite it: the learner can put
// one experiment's picture next to another's. Plain code: no AI looks at the pictures.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import type { Picture } from "../shared/ipc.ts";
import type { Check, Plan } from "../shared/plan.ts";

/** Biggest picture Gaide copies and shows. A plot from matplotlib is far under this. */
const MAX_BYTES = 4 * 1024 * 1024;
/** A file changed later than this after its step was done belongs to a later run, not to that step. */
const SLACK_MS = 60_000;


/** The project's .png files a check waits for, as paths under the project ("loss.png"). */
export function pictureFiles(check: Check): string[] {
  if (check.kind === "all" || check.kind === "any") return [...new Set(check.checks.flatMap(pictureFiles))];
  if (check.kind !== "file") return [];
  const m = /^\{project\}\/([\w.-]+\.png)$/i.exec(check.path);
  return m ? [m[1]!] : [];
}

/** The kept copy's name: one per step and per time it was done, so a step done again gets a new one. */
const keptName = (stepId: string, completedAt: string, file: string) => `${stepId}-${completedAt.replace(/\D/g, "")}-${file}`;

export class Pictures {
  /** Data URLs of kept copies, read once each. */
  private cache = new Map<string, string>();

  private dir: string;

  constructor(dir: string) {
    this.dir = dir;
  }

  /**
   * Keeps a copy of each done step's pictures (if it has none yet), and returns them in plan order. A picture changed
   * well after its step was done came from a later run, so it isn't kept for that step.
   */
  forPlan(plan: Plan): Picture[] {
    const folder = join(this.dir, plan.id);
    const out: Picture[] = [];
    for (const step of plan.milestones.flatMap((m) => m.steps)) {
      if (step.status !== "done" || !step.completedAt) continue;
      for (const file of pictureFiles(step.check)) {
        const kept = join(folder, keptName(step.id, step.completedAt, file));
        if (!existsSync(kept) && plan.projectDir) this.keep(join(plan.projectDir, file), kept, Date.parse(step.completedAt), step.id, file);
        const src = this.read(kept);
        if (src) out.push({ stepId: step.id, title: step.title, file, look: step.look ?? step.expect ?? "", src });
      }
    }
    return out;
  }

  private keep(from: string, to: string, doneAt: number, stepId: string, file: string) {
    try {
      const st = statSync(from);
      if (!st.isFile() || st.size > MAX_BYTES || st.mtimeMs > doneAt + SLACK_MS) return;
      const folder = join(to, "..");
      mkdirSync(folder, { recursive: true });
      // An older copy for the same step and file is from a time the step was done before (and then done again).
      for (const old of readdirSync(folder)) if (old.startsWith(`${stepId}-`) && old.endsWith(`-${file}`)) rmSync(join(folder, old), { force: true });
      copyFileSync(from, to);
    } catch {
      // No picture (the run failed, or the file was removed): nothing to keep.
    }
  }

  private read(path: string): string | null {
    const hit = this.cache.get(path);
    if (hit) return hit;
    try {
      const bytes = readFileSync(path);
      // Only a real PNG (its first 8 bytes say so) becomes a picture on the page.
      if (bytes.length > MAX_BYTES || bytes.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") return null;
      const src = `data:image/png;base64,${bytes.toString("base64")}`;
      this.cache.set(path, src);
      return src;
    } catch {
      return null;
    }
  }

  /** A project was removed: its kept pictures go too. */
  remove(planId: string) {
    rmSync(join(this.dir, planId), { recursive: true, force: true });
    for (const k of this.cache.keys()) if (k.startsWith(join(this.dir, planId))) this.cache.delete(k);
  }
}
