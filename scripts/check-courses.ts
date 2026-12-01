// Plays each tested course (src/core/courses) the way a learner would: it types every file, makes every change and
// runs every run step with a real Python and the real data. A step fails when its script fails, or doesn't write the
// file its run waits for, or when its "what you'll see" has a number the run didn't print (missingNumbers). This is what "tested" means for a course: run it before a course ships, and after any edit.
// Run: GAIDE_PYTHON=<a Python with pandas, scikit-learn, PyTorch, matplotlib> npm run check:courses [course id]
// (A Gaide project's .venv/bin/python works.) It needs the internet: the data is downloaded, as for a learner.
import { execFile } from "node:child_process";
import { mkdtempSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { COURSES, importsOf, missingNumbers } from "../src/core/courses/index.ts";
import { courseProblems, planProblems } from "../src/core/tutorPlan.ts";

const python = process.env.GAIDE_PYTHON;
if (!python) throw new Error("Set GAIDE_PYTHON to a Python with pandas, scikit-learn, PyTorch and matplotlib (a Gaide project's .venv/bin/python).");
const only = process.argv[2];

const runPy = (dir: string, file: string) =>
  new Promise<{ ok: boolean; out: string; why: string }>((resolve) => {
    execFile(python, [file], { cwd: dir, timeout: 5 * 60_000, maxBuffer: 20 * 1024 * 1024, env: { ...process.env, MPLBACKEND: "Agg" } }, (err, stdout, stderr) => {
      // Why it failed: an exit code, a signal (killed: the 5-minute limit, also when the Mac sleeps mid-run), or too much output.
      const e = err as (NodeJS.ErrnoException & { killed?: boolean; signal?: string | null }) | null;
      const why = !e ? "" : e.killed ? `stopped after 5 minutes (signal ${e.signal})` : e.signal ? `ended by signal ${e.signal}` : `exit code ${e.code}`;
      resolve({ ok: !err, out: `${stdout}${stderr}`.trim(), why });
    });
  });

let failed = 0;
for (const course of COURSES.filter((c) => !only || c.id === only)) {
  const dir = mkdtempSync(join(tmpdir(), `gaide-course-${course.id}-`));
  console.log(`\n${course.id}: ${course.idea.title} (${dir})`);
  const plain = planProblems(course.milestones, new Map(), false, importsOf(course)).flatMap((p, i) => (p ? [`step ${i + 1}: ${p}`] : []));
  for (const p of [...plain, ...courseProblems(course.milestones)]) (failed++, console.log(`FAIL plan: ${p}`));
  const files = new Map<string, string>();
  const outs: string[] = [];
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
      } else if (s.type === "find") {
        // A find step's pages must be there today: where it starts, and the page it ends on.
        const bad: string[] = [];
        for (const url of [s.open, s.link].filter((u): u is string => !!u)) {
          const res = await fetch(url, { redirect: "follow", headers: { "user-agent": "Mozilla/5.0 (course check)" } }).catch((e: Error) => ({ ok: false, status: e.message }) as const);
          if (!res.ok) bad.push(`${url} (${res.status})`);
        }
        if (bad.length) (failed++, console.log(`FAIL ${n} ${s.title}: ${bad.join(", ")} didn't load`));
        else console.log(`ok   ${n} ${s.title}: ${[s.open, s.link].filter(Boolean).join(" → ")}`);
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
        // Every decimal and percent the text promises must be in a real output (this run's or an earlier one's).
        // So must a guess's explanation: it tells the learner what really happened.
        const wrong = r.ok ? [...missingNumbers(s.expect ?? "", r.out, outs), ...missingNumbers(s.guess?.explain ?? "", r.out, outs)] : [];
        outs.push(r.out);
        if (r.ok && made && !wrong.length) console.log(`ok   ${n} ${s.title} (${secs} s): ${tail}`);
        else if (r.ok && made) {
          failed++;
          console.log(`FAIL ${n} ${s.title}: the text says ${wrong.join(", ")}, the run didn't print it\n  text: ${s.expect}\n  run:  ${r.out.split("\n").slice(-6).join(" | ")}`);
        } else {
          failed++;
          console.log(`FAIL ${n} ${s.title}: ${r.ok ? `no new ${s.makes}` : `the script failed: ${r.why}`}\n${r.out.split("\n").slice(-12).join("\n")}`);
        }
      }
    }
  }
}
console.log(failed ? `\n${failed} problem(s)` : "\nevery course runs, step by step");
process.exit(failed ? 1 : 0);
