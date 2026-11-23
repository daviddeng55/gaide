// Plays each tested course (src/core/courses) the way a learner would: it types every file, makes every change and
// runs every run step with a real Python and the real data. A step fails when its script fails, or doesn't write the
// file its run waits for. This is what "tested" means for a course: run it before a course ships, and after any edit.
// Run: GAIDE_PYTHON=<a Python with pandas, scikit-learn, PyTorch, matplotlib> npm run check:courses [course id]
// (A Gaide project's .venv/bin/python works.) It needs the internet: the data is downloaded, as for a learner.
import { execFile } from "node:child_process";
import { mkdtempSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { COURSES } from "../src/core/courses/index.ts";
import { courseProblems, planProblems } from "../src/core/tutorPlan.ts";

const python = process.env.GAIDE_PYTHON;
if (!python) throw new Error("Set GAIDE_PYTHON to a Python with pandas, scikit-learn, PyTorch and matplotlib (a Gaide project's .venv/bin/python).");
const only = process.argv[2];

const runPy = (dir: string, file: string) =>
  new Promise<{ ok: boolean; out: string }>((resolve) => {
    execFile(python, [file], { cwd: dir, timeout: 5 * 60_000, maxBuffer: 20 * 1024 * 1024, env: { ...process.env, MPLBACKEND: "Agg" } }, (err, stdout, stderr) =>
      resolve({ ok: !err, out: `${stdout}${stderr}`.trim() }),
    );
  });

let failed = 0;
for (const course of COURSES.filter((c) => !only || c.id === only)) {
  const dir = mkdtempSync(join(tmpdir(), `gaide-course-${course.id}-`));
  console.log(`\n${course.id}: ${course.idea.title} (${dir})`);
  const plain = planProblems(course.milestones).flatMap((p, i) => (p ? [`step ${i + 1}: ${p}`] : []));
  for (const p of [...plain, ...courseProblems(course.milestones)]) (failed++, console.log(`FAIL plan: ${p}`));
  const files = new Map<string, string>();
  let n = 0;
  for (const m of course.milestones) {
    for (const s of m.steps) {
      n++;
      if (s.type === "write" || s.type === "given") {
        files.set(s.file, [files.get(s.file), s.code!].filter((t) => t !== undefined && t !== "").join("\n"));
        writeFileSync(join(dir, s.file), `${files.get(s.file)}\n`);
      } else if (s.type === "change") {
        const text = files.get(s.file)!;
        files.set(s.file, text.split("\n").map((l) => (l.trim() === s.replaces!.trim() ? l.replace(l.trim(), s.line!.trim()) : l)).join("\n"));
        writeFileSync(join(dir, s.file), `${files.get(s.file)}\n`);
      } else {
        const t0 = Date.now();
        const r = await runPy(dir, s.file);
        const made = (() => {
          try {
            return statSync(join(dir, s.makes!)).mtimeMs >= t0 - 1000;
          } catch {
            return false;
          }
        })();
        const tail = r.out.split("\n").slice(-2).join(" | ").slice(0, 200);
        const secs = ((Date.now() - t0) / 1000).toFixed(1);
        if (r.ok && made) console.log(`ok   ${n} ${s.title} (${secs} s): ${tail}`);
        else {
          failed++;
          console.log(`FAIL ${n} ${s.title}: ${r.ok ? `no new ${s.makes}` : "the script failed"}\n${r.out.split("\n").slice(-12).join("\n")}`);
        }
      }
    }
  }
}
console.log(failed ? `\n${failed} problem(s)` : "\nevery course runs, step by step");
process.exit(failed ? 1 : 0);
