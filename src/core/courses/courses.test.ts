import assert from "node:assert/strict";
import { test } from "node:test";
import { DATASET_URLS, urlsIn } from "../datasets.ts";
import { courseProblems, guessFrom, ownNumbers, planProblems, recallFrom, toTutorMilestones } from "../tutorPlan.ts";
import { checkedExpect, COURSES, importsOf, missingNumbers } from "./index.ts";

test("every tested course passes the plan checks, is a full course, and loads only listed data", () => {
  assert.ok(COURSES.length > 0);
  for (const c of COURSES) {
    const steps = c.milestones.flatMap((m) => m.steps);
    assert.deepEqual(planProblems(c.milestones, new Map(), false, importsOf(c)).flatMap((p, i) => (p ? [`${i + 1} ${steps[i]!.title}: ${p}`] : [])), [], c.id);
    assert.deepEqual(courseProblems(c.milestones), [], c.id);
    for (const s of steps) for (const u of urlsIn(s.code ?? "")) assert.ok(DATASET_URLS.has(u), `${c.id}: ${u}`);
    // Both ways of writing the code make the same number of steps.
    for (const mode of ["hand", "claude"] as const) assert.equal(toTutorMilestones(c.milestones, new Map(), mode).flatMap((m) => m.steps).length, steps.length, `${c.id} ${mode}`);
  }
});

test("missingNumbers: a run's text may promise only the decimals and percents the run printed", () => {
  const out = "epoch 2950: train 1.3, test 9.6\nNetwork error: 2.14 mpg";
  assert.deepEqual(missingNumbers("Near the end: train 1.3, test 10.2. Network error: 2.25 mpg.", out), ["10.2", "2.25"]);
  assert.deepEqual(missingNumbers("train 1.3, test 9.6, 2.14 mpg, epoch 2,950", out), []);
  // An earlier run's score may be named; whole numbers aren't checked.
  assert.deepEqual(missingNumbers("2.14: worse than the line (2.23), 313 cars", out, ["Line error: 2.23 mpg"]), []);
  // A percent printed as a share, or rounded from a longer number.
  assert.deepEqual(missingNumbers("82.6% right, shirts 56%", "accuracy 0.826\nshirt 0.56"), []);
  assert.deepEqual(missingNumbers("1.9 mpg", "error 1.91"), []);
  assert.deepEqual(missingNumbers("about 44.7%, then 85%, energy 0.66 to 0.91", "44.67%\n85.35%\n0.657 0.907"), []);
  assert.deepEqual(missingNumbers("90%", "accuracy 0.826"), ["90%"]);
  assert.deepEqual(missingNumbers("2.25 mpg", "2.14 mpg"), ["2.25"]);
});

test("every guess before a run in a tested course is one the guide asks: sound, on a run, and kept with its step", () => {
  const car = COURSES.find((c) => c.id === "car-mpg")!;
  const guesses = car.milestones.flatMap((m) => m.steps).filter((s) => s.guess);
  assert.ok(guesses.length >= 10, "the flagship course guesses before its key runs");
  for (const c of COURSES)
    for (const s of c.milestones.flatMap((m) => m.steps).filter((x) => x.guess)) {
      const p = guessFrom(s);
      assert.ok(p, `${c.id}: ${s.title}`);
      assert.equal(p.answer.kind, "fixed");
    }
  // The guess goes into the app's step with the rest of the course data (the guide reads it from there).
  const steps = toTutorMilestones(car.milestones, new Map(), "hand").flatMap((m) => m.steps);
  const baseline = steps.find((s) => s.title === "Get the baseline score")!;
  assert.equal(guessFrom(JSON.parse(baseline.tutor!))?.options[1], "About 6 mpg");
});

test("guessFrom refuses a guess the learner can't fairly make", () => {
  const run = { type: "run" as const, title: "Train", file: "t.py", why: "Train it.", expect: "Error: 2.50 mpg", makes: "t.json" };
  const g = (guess: object) => guessFrom({ ...run, guess: { question: "How far off will it be?", choices: ["About 1", "About 2.5", "About 6"], answer: 1, explain: "2.50 mpg.", ...guess } });
  assert.ok(g({}));
  assert.equal(g({ answer: 3 }), null); // no such choice
  assert.equal(g({ choices: ["Yes"], answer: 0 }), null); // one choice is no guess
  assert.equal(g({ question: "Will it be about 2.5 mpg, the right one?", answer: 1 }), null); // gives it away
  assert.equal(guessFrom({ ...run, type: "write", guess: { question: "How far off will it be?", choices: ["A", "B"], answer: 0, explain: "x" } }), null); // only before a run
});

test("a write step's \"N lines in colour\" is its real number of lines (blank lines too, as the editor shows them)", () => {
  const words = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty twenty-one twenty-two twenty-three twenty-four twenty-five".split(" ");
  for (const c of COURSES)
    for (const s of c.milestones.flatMap((m) => m.steps)) {
      const said = /^(\S+?)(?: more)? lines? in colour/i.exec(s.expect)?.[1]?.toLowerCase();
      if (!said || !s.code) continue;
      assert.equal(words.indexOf(said), s.code.split("\n").length, `${c.id}: ${s.title}`);
    }
  // A pasted step's "is in your folder, with N lines".
  for (const c of COURSES)
    for (const s of c.milestones.flatMap((m) => m.steps).filter((x) => x.type === "given" && x.code)) {
      const n = /with (\d+) lines/.exec(s.expect)?.[1];
      if (n) assert.equal(Number(n), s.code!.split("\n").length, `${c.id}: ${s.title}`);
    }
});

test("every check of every tested course fits the plan's limits (a contains pattern is at most 200 characters)", async () => {
  const { toTutorMilestones } = await import("../tutorPlan.ts");
  const long: string[] = [];
  const walk = (c: { contains?: string; checks?: unknown[] } | undefined, where: string) => {
    if (!c) return;
    if (c.contains && c.contains.length > 200) long.push(`${where}: ${c.contains.length}`);
    for (const x of c.checks ?? []) walk(x as typeof c, where);
  };
  for (const c of COURSES)
    for (const m of toTutorMilestones(c.milestones, new Map(), "hand")) for (const s of m.steps) walk(s.check as never, `${c.id}: ${s.title}`);
  assert.deepEqual(long, []);
  // And every check parses as the database will parse it, in both modes (a course that fails here can't be started).
  const { CheckSchema } = await import("../../shared/plan.ts");
  for (const c of COURSES)
    for (const mode of ["hand", "claude"] as const)
      for (const m of toTutorMilestones(c.milestones, new Map(), mode)) for (const s of m.steps) assert.ok(CheckSchema.safeParse(s.check).success, `${c.id} (${mode}): ${s.title}`);
});

test("no word is typed twice in a row in a tested course's words (\"missing missing values\"), outside code and quotes", () => {
  const prose = ["title", "why", "expect", "explain", "question", "hint", "goal", "summary"];
  const found: string[] = [];
  const walk = (o: unknown, key: string, id: string) => {
    if (typeof o === "string") {
      if (!prose.includes(key)) return;
      // Code (`…`) and quoted text ("win win win", a song's lyrics) may repeat a word on purpose.
      const words = o.replace(/`[^`]*`/g, " ").replace(/"[^"]*"/g, " ");
      // A name in capitals may too (the band Yeah Yeah Yeahs).
      const m = words.match(/\b([a-z][A-Za-z]*) \1\b/i);
      if (m && /^[A-Z]/.test(m[1]!) && /^[A-Z]/.test(m[0].split(" ")[1]!)) return;
      if (m) found.push(`${id} ${key}: ${m[0]}`);
    } else if (Array.isArray(o)) o.forEach((v) => walk(v, key, id));
    else if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) walk(v, k, id);
  };
  for (const c of COURSES) walk(c.milestones, "", c.id);
  assert.deepEqual(found, []);
});

test("every recall question in a tested course is one the guide asks (a long answer is dropped without a word)", () => {
  for (const c of COURSES) for (const s of c.milestones.flatMap((m) => m.steps).filter((x) => x.recall)) assert.ok(recallFrom(s), `${c.id}: ${s.title}`);
});

test("checkedExpect: a tested course's run text is checked; a write step's, or an AI plan's own, is not", () => {
  const run = COURSES[0]!.milestones.flatMap((m) => m.steps).find((s) => s.type === "run" && s.expect)!;
  assert.ok(checkedExpect(run.expect!));
  assert.ok(checkedExpect(`  ${run.expect!}\n`));
  const write = COURSES[0]!.milestones.flatMap((m) => m.steps).find((s) => s.type === "write" && s.expect)!;
  assert.ok(!checkedExpect(write.expect!));
  assert.ok(!checkedExpect("The accuracy, about 95%."));
});

test("no tested course shows an empty chapter, and no two of its find steps end on the same page (an open tab would tick the later one off at once)", () => {
  for (const c of COURSES) {
    for (const ch of c.chapters) assert.ok(ch.milestones.length > 0, `${c.id}: ${ch.title}`);
    const finds = c.milestones.flatMap((m) => m.steps).filter((s) => s.type === "find");
    for (const a of finds) for (const b of finds) if (a !== b && b.link) assert.doesNotMatch(b.link, new RegExp(a.page!, "i"), `${c.id}: "${b.title}" ends on the page of "${a.title}"`);
  }
});

test("With Claude, a run's text says its numbers are the course's; By Hand it stays the checked text", () => {
  const runs = (mode: "hand" | "claude") => COURSES.flatMap((c) => toTutorMilestones(c.milestones, new Map(), mode, "claude", importsOf(c)).flatMap((m) => m.steps)).filter((s) => s.copyText?.startsWith(".venv/bin/python "));
  const hand = runs("hand");
  assert.ok(hand.length > 100);
  for (const s of hand) assert.ok(checkedExpect(s.expect!), s.title);
  const said = runs("claude").filter((s) => /the course's numbers: Claude Code's code may print others\.$/.test(s.expect!));
  assert.ok(said.length >= hand.length - 1, "all but a text too long to add to");
  assert.equal(ownNumbers("x".repeat(390), "Claude Code"), "x".repeat(390), "too long: left as it is");
});
