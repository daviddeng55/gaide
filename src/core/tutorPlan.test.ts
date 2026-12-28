import assert from "node:assert/strict";
import { test } from "node:test";
import { AiClient } from "./ai/client.ts";
import { toGeminiSchema } from "./ai/gemini-schema.ts";
import { MockProvider } from "./ai/provider.ts";
import { samePython } from "./checks/run.ts";
import { DATASETS, loadsRealData, urlsIn } from "./datasets.ts";
import { TUTOR_PLAN_SYSTEM } from "./prompts/tutorPlan.ts";
import { DIGIT_PY, DIGIT_PY_BLANKS, LOOK_PY, NET_LOOP } from "./setup/starter.ts";
import { twice, writeCourse } from "./planner.ts";
import { courseProblems, cutPoints, linePattern, linesWanted, type Outline, OutlineSchema, outlineProblems, TutorPartSchema, planProblems, readsIn, writes, recallFrom, settleTutorPlan, toTutorMilestones, type TutorMilestone, TutorPlanSchema, type TutorStep, withoutComment } from "./tutorPlan.ts";
import { TUTOR_OUTLINE, TUTOR_PLAN } from "../main/dev/mock-ai.ts";
import { CheckSchema } from "../shared/plan.ts";
import { spotsIn } from "../shared/strip.ts";

const matches = (line: string, typed: string) => new RegExp(linePattern(line), "m").test(samePython(typed));

test("a line's pattern takes other spacing, other quotes and a comment, not other code", () => {
  assert.ok(matches('df.to_csv("digits.csv", index=False)', "df.to_csv( 'digits.csv',index = False )  # save it"));
  assert.ok(matches("model = nn.Linear(64, 10)", "model=nn.Linear(64,10)"));
  assert.ok(!matches("model = nn.Linear(64, 10)", "model = nn.Linear(64, 11)"));
  assert.ok(!matches("import pandas as pd", "importpandas as pd"), "words need a space between them");
  assert.ok(!matches("x = 1", "    x = 1"), "a left-edge line indented is not the line");
  assert.ok(matches("    optimizer.step()", "        optimizer.step()"));
  assert.ok(matches("print(f\"loss {x:.3f}\")", "print(f'loss {x:.3f}')"));
  assert.equal(withoutComment('s = "a # b"  # note'), 's = "a # b"');
});

test("every line of the starter's code passes its own pattern, and the patterns are valid checks", () => {
  for (const code of [LOOK_PY, NET_LOOP, DIGIT_PY]) {
    for (const [p, hint] of linesWanted(code)) {
      assert.ok(new RegExp(p, "m").test(samePython(code)), `${p} on its own code`);
      assert.ok(CheckSchema.safeParse({ kind: "file", path: "{project}/a.py", contains: p, hint }).success, p);
    }
  }
  const long = `x = some_function(${"argument_name, ".repeat(20)}last)`;
  assert.ok(linePattern(long).length <= 200);
  assert.ok(matches(long, long));
});

test("a line with ___ is checked twice: there at all, then the right answer", () => {
  const want = linesWanted(DIGIT_PY, DIGIT_PY_BLANKS);
  const n = want.filter(([, hint]) => /n = ___/.test(hint));
  assert.equal(n.length, 2);
  assert.ok(new RegExp(n[0]![0], "m").test("n = 999"), "the skeleton takes any answer");
  assert.ok(new RegExp(n[1]![0], "m").test("n = 0"));
  assert.ok(!new RegExp(n[1]![0], "m").test("n = 999"));
});

test("a ___ line that is in the code twice: the other copy doesn't pass for it (clothes course, nn.MaxPool2d)", () => {
  const code = "nn.ReLU(),\nnn.MaxPool2d(2),\nnn.ReLU(),\nnn.MaxPool2d(2),";
  const want = linesWanted(code, code.replace("nn.MaxPool2d(2),", "nn.___(2),"));
  const answer = want.find(([, hint]) => hint.startsWith("Look again"))![0];
  assert.ok(!new RegExp(answer, "m").test("nn.ReLU(),\nnn.___(2),\nnn.ReLU(),\nnn.MaxPool2d(2),"), "the ___ left in");
  assert.ok(new RegExp(answer, "m").test("nn.ReLU(),\nnn.MaxPool2d(2),\nnn.ReLU(),\nnn.MaxPool2d(2),"));
});

const write = (file: string, code: string, extra: Partial<TutorStep> = {}): TutorStep => ({ type: "write", title: `Write ${file}`, file, code, explain: "What it does.", why: "Why.", expect: "Saved.", ...extra });
const run = (file: string, makes: string): TutorStep => ({ type: "run", title: `Run ${file}`, file, makes, why: "Why.", expect: "It prints." });
const ms = (...steps: TutorStep[]): TutorMilestone[] => [{ title: "M", goal: "By the end…", steps }];

test("plain-code rules: files in order, what is installed, runs that save a file, changes to real lines", () => {
  const ok = 'import json\nx = 1\nwith open("out.json", "w") as f:\n    json.dump(x, f)';
  assert.deepEqual(planProblems(ms(write("a.py", ok), run("a.py", "out.json"))), [null, null]);
  assert.match(planProblems(ms(run("a.py", "out.json")))[0]!, /isn't written by an earlier step/);
  assert.match(planProblems(ms(write("a.py", ok), run("a.py", "other.json")))[1]!, /never writes other\.json/);
  assert.match(planProblems(ms(write("a.py", "import requests")))[0]!, /isn't installed/);
  assert.match(planProblems(ms(write("a.py", "x = input()")))[0]!, /input/);
  assert.match(planProblems(ms(write("a.py", "plt.show()")))[0]!, /savefig/);
  assert.match(planProblems(ms(write("A file.py", "x = 1")))[0]!, /file name/);
  assert.match(planProblems(ms(write("a.py", "x = 1", { blanks: "x = ___" })))[0]!, /think/);
  assert.match(planProblems(ms(write("a.py", "x = 1", { blanks: "y = ___", think: "?" })))[0]!, /isn't line 1/);
  const change = (replaces: string, line: string): TutorStep => ({ type: "change", title: "Change", file: "a.py", replaces, line, why: "W", expect: "E" });
  assert.deepEqual(planProblems(ms(write("a.py", ok), change("x = 1", "x = 2"))), [null, null]);
  assert.match(planProblems(ms(write("a.py", ok), change("x = 5", "x = 2")))[1]!, /no line "x = 5"/);
  assert.match(planProblems(ms(write("a.py", ok), change("x = 1", "x = 1")))[1]!, /already has/);
  // A step after a change sees the changed file.
  assert.match(planProblems(ms(write("a.py", ok), change("x = 1", "x = 2"), change("x = 1", "x = 3")))[2]!, /no line "x = 1"/);
});

test("a run waits only for a file its script writes, not one it reads", () => {
  assert.ok(writes('df.to_csv("a.csv", index=False)', "a.csv"));
  assert.ok(writes('plt.savefig("loss.png")', "loss.png"));
  assert.ok(writes('with open("m.json", "w") as f:\n    json.dump(m, f)', "m.json"));
  assert.ok(writes('OUT = "m.json"\nwith open(OUT, mode="w") as f:\n    f.write("x")', "m.json"), "through a variable");
  assert.ok(!writes('df = pd.read_csv("raw.csv")\nprint(df.shape)', "raw.csv"), "read, not written: the Spotify plan's bug");
  assert.ok(!writes('with open("m.json") as f:\n    m = json.load(f)', "m.json"));
  // The real case: inspect_data.py reads raw_spotify.csv; its run can't wait for it.
  const inspect = 'import pandas as pd\n\ndf = pd.read_csv("raw_spotify.csv")\nprint(df.shape)';
  assert.match(planProblems(ms(write("inspect_data.py", inspect), run("inspect_data.py", "raw_spotify.csv")))[1]!, /never writes raw_spotify\.csv/);
});

test("a run fails when its script reads a file no earlier step saves (a real course's cleaned_spotify.csv)", () => {
  const clean = 'import pandas as pd\ndf = pd.DataFrame({"a": [1]})\ndf.to_csv("clean_spotify.csv", index=False)';
  const use = (name: string) => `import pandas as pd\ndf = pd.read_csv("${name}")\ndf.to_csv("out.csv")`;
  assert.deepEqual(planProblems(ms(write("clean.py", clean), run("clean.py", "clean_spotify.csv"), write("f.py", use("clean_spotify.csv")), run("f.py", "out.csv"))), [null, null, null, null]);
  assert.match(planProblems(ms(write("clean.py", clean), run("clean.py", "clean_spotify.csv"), write("f.py", use("cleaned_spotify.csv")), run("f.py", "out.csv")))[3]!, /reads cleaned_spotify\.csv/);
  assert.deepEqual(readsIn('with open("m.json") as f:\n    m = json.load(f)\nwith open("o.json", "w") as g:\n    g.write("x")'), ["m.json"]);
});

test("given steps: the AI's lines may not hold the ML the learner is there to learn", () => {
  const given = (code: string, extra: Partial<TutorStep> = {}): TutorStep => ({ ...write("data.py", code), type: "given", ...extra });
  assert.deepEqual(planProblems(ms(given('import pandas as pd\ndf = pd.DataFrame({"a": [1]})\ndf.to_csv("d.csv")'))), [null]);
  assert.match(planProblems(ms(given("import torch.nn as nn\nnet = nn.Linear(4, 3)")))[0]!, /the network.*write step/);
  assert.match(planProblems(ms(given("model.fit(X, y)")))[0]!, /fitting the model/);
  assert.match(planProblems(ms(given("loss.backward()")))[0]!, /the training step/);
  assert.match(planProblems(ms(given("from sklearn.metrics import accuracy_score")))[0]!, /the score/);
  assert.match(planProblems(ms(given("x = 1", { blanks: "x = ___", think: "?" })))[0]!, /no ___/);
  assert.match(planProblems(ms(given(Array.from({ length: 41 }, (_, i) => `x${i} = ${i}`).join("\n"))))[0]!, /at most 40/);
  assert.deepEqual(planProblems(ms(given(Array.from({ length: 30 }, (_, i) => `x${i} = ${i}`).join("\n")))), [null], "longer than a typed step");
});

test("the pretend AI's tutor plan passes every rule and becomes steps with checks", async () => {
  assert.deepEqual(
    planProblems(TUTOR_PLAN.milestones),
    TUTOR_PLAN.milestones.flatMap((m) => m.steps).map(() => null),
  );
  const ai = new AiClient({ provider: () => new MockProvider(() => "{}"), model: () => "m" });
  const r = await settleTutorPlan(ai, structuredClone(TUTOR_PLAN.milestones), TUTOR_PLAN_SYSTEM);
  assert.deepEqual(r.dropped, []);
  const steps = r.milestones.flatMap((m) => m.steps);
  assert.equal(steps.length, 8);
  for (const s of steps) assert.ok(CheckSchema.safeParse(s.check).success, s.title);
  const look = steps[0]!;
  assert.match(look.instructions, /New File/);
  assert.equal(look.copyText, TUTOR_PLAN.milestones[0]!.steps[0]!.blanks);
  assert.ok(look.solution && look.think);
  assert.equal(steps[1]!.copyText, ".venv/bin/python look.py");
  assert.match(steps[6]!.instructions, /max_depth=1.*max_depth=3/);
  // The AI's lines: pasted, marked as the AI's, with the same kind of check as typed lines.
  const plot = steps[2]!;
  assert.equal(plot.owner, "ai");
  assert.match(plot.instructions, /The AI wrote these lines/);
  assert.match(plot.doneWhen, /^plot\.py has the lines, saved\.$/);
  assert.equal(steps.filter((s) => s.owner === "ai").length, 1, "the learner's own steps have no owner");
  for (const s of steps) assert.ok(s.bubble.length <= 140, s.bubble);
});

test("a step still wrong after the repair is left out, and so are the steps that needed it", async () => {
  const bad = ms(write("a.py", "import requests\nwith open('o.txt', 'w') as f:\n    f.write('x')"), run("a.py", "o.txt"), write("b.py", 'with open("b.txt", "w") as f:\n    f.write("b")'), run("b.py", "b.txt"));
  const ai = new AiClient({ provider: () => new MockProvider(() => '{"fixes": []}'), model: () => "m" });
  const r = await settleTutorPlan(ai, bad, TUTOR_PLAN_SYSTEM);
  assert.deepEqual(r.dropped, ["Write a.py", "Run a.py"]);
  assert.deepEqual(r.milestones[0]!.steps.map((s) => s.title), ["Write b.py", "Run b.py"]);
});

test("the repair's fixed step is used", async () => {
  const bad = ms(write("a.py", "x = input()\nopen('o.txt', 'w').write('x')"), run("a.py", "o.txt"));
  const fixed = write("a.py", "x = 1\nopen('o.txt', 'w').write('x')");
  const ai = new AiClient({ provider: () => new MockProvider(() => JSON.stringify({ fixes: [{ id: 0, step: fixed }] })), model: () => "m" });
  const r = await settleTutorPlan(ai, bad, TUTOR_PLAN_SYSTEM);
  assert.deepEqual(r.dropped, []);
  assert.equal(r.milestones[0]!.steps[0]!.copyText, fixed.code);
});

const save = 'with open("o.txt", "w") as f:\n    f.write("x")';

test("only the step that is wrong itself goes to the repair, not the run that needs its file", async () => {
  const bad = ms(write("a.py", `import requests\n${save}`), run("a.py", "o.txt"));
  const prompts: string[] = [];
  const ai = new AiClient({ provider: () => new MockProvider((req) => (prompts.push(req.messages.map((m) => m.content).join("\n")), '{"fixes": []}')), model: () => "m" });
  const r = await settleTutorPlan(ai, bad, TUTOR_PLAN_SYSTEM);
  assert.equal(prompts.length, 2, "two repairs before a step is left out");
  for (const p of prompts) {
    assert.match(p, /id 0:/);
    assert.doesNotMatch(p, /id 1:/);
  }
  assert.deepEqual(r.dropped, ["Write a.py", "Run a.py"]);
});

test("a second repair can fix what the first one didn't", async () => {
  const bad = ms(write("a.py", `x = input()\n${save}`), run("a.py", "o.txt"));
  let n = 0;
  const ai = new AiClient({ provider: () => new MockProvider(() => (n++ === 0 ? '{"fixes": []}' : JSON.stringify({ fixes: [{ id: 0, step: write("a.py", `x = load_iris()\n${save}`) }] }))), model: () => "m" });
  const r = await settleTutorPlan(ai, bad, TUTOR_PLAN_SYSTEM);
  assert.deepEqual(r.dropped, []);
  assert.equal(r.gutted, false);
});

test("plain code saves steps without the AI: ML in pasted code is typed, bad ___ come out, long code is cut", async () => {
  const none = new AiClient({ provider: () => new MockProvider(() => { throw new Error("no AI call wanted"); }), model: () => "m" });
  // A given step with a model: the learner types it instead.
  const net = `import torch.nn as nn\nnet = nn.Linear(4, 3)\n${save}`;
  let r = await settleTutorPlan(none, ms({ ...write("a.py", net), type: "given" }, run("a.py", "o.txt")), TUTOR_PLAN_SYSTEM);
  assert.deepEqual(r.dropped, []);
  assert.notEqual(r.milestones[0]!.steps[0]!.owner, "ai");
  // ___ that don't line up with the code: the full lines stay.
  r = await settleTutorPlan(none, ms(write("a.py", `x = 1\n${save}`, { blanks: "y = ___", think: "?" }), run("a.py", "o.txt")), TUTOR_PLAN_SYSTEM);
  assert.deepEqual(r.dropped, []);
  assert.ok(!r.milestones[0]!.steps[0]!.think);
  // 40 lines in one write step: cut at statement edges, never inside the with block.
  const long = [...Array.from({ length: 38 }, (_, i) => `x${i} = ${i}`), save].join("\n");
  r = await settleTutorPlan(none, ms(write("a.py", long), run("a.py", "o.txt")), TUTOR_PLAN_SYSTEM);
  assert.deepEqual(r.dropped, []);
  const titles = r.milestones[0]!.steps.map((s) => s.title);
  assert.deepEqual(titles, ["Write a.py", "Write a.py (part 2)", "Run a.py"]);
});

test("cut points fall between statements only", () => {
  assert.deepEqual(cutPoints("a = 1\nb = f(\n    2,\n)\nfor i in x:\n    y()\nelse:\n    z()\n@d\ndef g():\n    pass\nc = 3"), [1, 4, 8, 11]);
});

test("a plan that lost its model is gutted, and is written once more", async () => {
  const bad = ms(write("a.py", `import requests\nimport torch.nn as nn\nnet = nn.Linear(4, 3)\n${save}`), run("a.py", "o.txt"), write("b.py", save), run("b.py", "o.txt"));
  const ai = new AiClient({ provider: () => new MockProvider(() => '{"fixes": []}'), model: () => "m" });
  const r = await settleTutorPlan(ai, bad, TUTOR_PLAN_SYSTEM);
  assert.equal(r.gutted, true);
  const good = { milestones: [], dropped: [], gutted: false };
  let calls = 0;
  assert.equal(await twice(async () => (calls++ === 0 ? r : good)), good);
  assert.equal(calls, 2);
  calls = 0;
  assert.equal(await twice(async () => (calls++ === 0 ? r : Promise.reject(new Error("down")))), r, "the first is kept if the second fails");
});

test("real data: only a listed URL, and a plan whose data is made up is gutted", async () => {
  const url = DATASETS.find((d) => d.id === "penguins")!.urls[0]!;
  const given = (code: string): TutorStep => ({ ...write("data.py", code), type: "given" });
  const load = `import pandas as pd\ndf = pd.read_csv("${url}")\ndf.to_csv("penguins.csv")`;
  assert.deepEqual(planProblems(ms(given(load))), [null]);
  assert.match(planProblems(ms(given('import pandas as pd\ndf = pd.read_csv("https://example.com/penguins.csv")')))[0]!, /isn't in REAL DATASETS/);
  assert.match(planProblems(ms(given(`import pandas as pd\ndf = pd.read_csv("${url}x")`)))[0]!, /isn't in REAL DATASETS/, "word for word");
  const none = new AiClient({ provider: () => new MockProvider(() => { throw new Error("no AI call wanted"); }), model: () => "m" });
  const madeUp = 'import random\nimport pandas as pd\ndf = pd.DataFrame({"goals": [random.randint(0, 5) for _ in range(100)]})\ndf.to_csv("o.csv")';
  assert.equal((await settleTutorPlan(none, ms(given(madeUp), run("data.py", "o.csv")), TUTOR_PLAN_SYSTEM)).gutted, true);
  assert.equal((await settleTutorPlan(none, ms(given(load), run("data.py", "penguins.csv")), TUTOR_PLAN_SYSTEM)).gutted, false);
  // A re-plan: the data came in an earlier milestone.
  const later = ms(write("b.py", 'import pandas as pd\ndf = pd.read_csv("penguins.csv")\ndf.to_csv("o.csv")'), run("b.py", "o.csv"));
  assert.equal((await settleTutorPlan(none, later, TUTOR_PLAN_SYSTEM, new Map([["data.py", load]]))).gutted, false);
});

test("the dataset list: https links, each once, in the plan prompt word for word; what counts as real data", () => {
  const urls = DATASETS.flatMap((d) => d.urls);
  assert.equal(new Set(urls).size, urls.length);
  assert.equal(new Set(DATASETS.map((d) => d.id)).size, DATASETS.length);
  for (const u of urls) {
    assert.match(u, /^https:\/\//);
    assert.deepEqual(urlsIn(`pd.read_csv("${u}")`), [u], "the URL finder reads the whole link");
    assert.ok(TUTOR_PLAN_SYSTEM.includes(`"${u}"`), u);
  }
  assert.ok(loadsRealData("X, y = load_wine(return_X_y=True)"));
  assert.ok(loadsRealData('train = datasets.MNIST(root="data", download=True)'));
  assert.ok(!loadsRealData("df = pd.DataFrame(np.random.rand(100, 3))"));
  assert.ok(!loadsRealData('pd.read_csv("https://example.com/a.csv")'));
});

const fullOutline = (kinds: string[], steps = 5): Outline => ({
  milestones: kinds.map((kind, i) => ({ kind: kind as Outline["milestones"][number]["kind"], title: `M${i + 1}`, goal: "g", teaches: "t", steps: Array.from({ length: steps }, (_, j) => `step ${j + 1}`) })),
});
const COURSE_KINDS = ["data", "baseline", "model", "errors", "features", "network", "tuning", "transfer"];

test("the outline is a course: real data first, transfer last, the kinds it needs, enough steps", () => {
  assert.deepEqual(outlineProblems(fullOutline(COURSE_KINDS), "ml"), []);
  assert.deepEqual(outlineProblems(fullOutline(COURSE_KINDS.filter((k) => k !== "network")), "data"), [], "a data project may skip the network");
  assert.match(outlineProblems(fullOutline(COURSE_KINDS.filter((k) => k !== "network")), "ml").join("\n"), /no "network"/);
  assert.match(outlineProblems(fullOutline(["model", ...COURSE_KINDS.slice(1)]), "ml").join("\n"), /first milestone is "data"/);
  assert.match(outlineProblems(fullOutline(COURSE_KINDS.slice(0, -1)), "ml").join("\n"), /no "transfer"/);
  assert.match(outlineProblems(fullOutline(COURSE_KINDS, 4), "ml").join("\n"), /32 steps in all/);
  assert.match(outlineProblems(fullOutline(["data", "baseline", "model", "errors", "network", "transfer"], 12), "ml").join("\n"), /12 steps: 4 to 9/);
  assert.doesNotThrow(() => toGeminiSchema(OutlineSchema));
  assert.doesNotThrow(() => toGeminiSchema(TutorPartSchema));
});

test("a short plan is short of a course: few milestones, steps or experiments, no score typed", () => {
  const short = courseProblems(TUTOR_PLAN.milestones);
  assert.ok(short.includes("2 milestones") && short.includes("8 steps") && short.includes("fewer than 2 experiments"), short.join(", "));
  assert.ok(!short.includes("no score the learner types"), "tree.py's score is typed");
  assert.ok(!short.includes("no real data"));
});

test("a course: the outline, then each milestone on its own, seeing the files before it; a gutted one is written again", async () => {
  const prompts: string[] = [];
  let part1 = 0;
  const ai = new AiClient({
    provider: () =>
      new MockProvider((req) => {
        const system = req.messages[0]!.content;
        const prompt = req.messages.at(-1)!.content;
        if (/You plan the course/.test(system)) return JSON.stringify(TUTOR_OUTLINE);
        prompts.push(prompt);
        const n = Number(/Write milestone (\d+) of/.exec(prompt)?.[1]);
        if (!n) return '{"fixes": []}';
        // Milestone 1 comes back first with code that isn't allowed (gutted: it loses its steps), then right.
        if (n === 1 && part1++ === 0) return JSON.stringify({ milestone: { ...TUTOR_PLAN.milestones[0], steps: TUTOR_PLAN.milestones[0]!.steps.map((s) => ({ ...s, code: s.code ? "import requests" : undefined })) } });
        return JSON.stringify({ milestone: TUTOR_PLAN.milestones[n - 1] });
      }),
    model: () => "m",
  });
  const r = await writeCourse(ai, { title: "Iris", pitch: "p", whyItFits: "", skillsTaught: [], estimatedHours: 6, finishedLooksLike: "", stack: "ml" }, { interests: [], dailyApps: [], skills: [], hoursPerWeek: 5 });
  const parts = prompts.filter((p) => /Write milestone/.test(p));
  assert.equal(parts.filter((p) => /Write milestone 1 of 2/.test(p)).length, 2, "milestone 1 written again");
  const second = parts.find((p) => /Write milestone 2 of 2/.test(p))!;
  assert.match(second, /--- look\.py\n/, "milestone 2 sees milestone 1's files");
  assert.match(second, /<- THIS ONE/);
  assert.deepEqual(r.dropped, []);
  assert.equal(r.milestones.flatMap((m) => m.steps).length, 8);
  assert.equal(r.gutted, true, "the pretend course is short of a real one");
  assert.ok(r.short.includes("2 milestones"));
});

test("the tutor plan's schema can be sent to Gemini", () => {
  assert.doesNotThrow(() => toGeminiSchema(TutorPlanSchema));
});

test("a run step's check (output newer than the script) is never ticked off ahead of time", async () => {
  const { ordered } = await import("./runner.ts");
  const ai = new AiClient({ provider: () => new MockProvider(() => "{}"), model: () => "m" });
  const r = await settleTutorPlan(ai, structuredClone(TUTOR_PLAN.milestones), TUTOR_PLAN_SYSTEM);
  const steps = r.milestones.flatMap((m) => m.steps);
  const runs = steps.filter((s) => s.copyText?.startsWith(".venv/bin/python"));
  assert.ok(runs.length >= 2);
  for (const s of runs) assert.ok(ordered(s.check), s.title);
  for (const s of steps.filter((x) => !runs.includes(x))) assert.ok(!ordered(s.check), s.title);
});

test("empty lines at the start or end of a step's code are left out, from the ___ version too", async () => {
  const { tidy } = await import("./tutorPlan.ts");
  const s = tidy(write("a.py", "\n\nx = 1\ny = 2\n\n", { blanks: "\n\nx = ___\ny = 2\n\n", think: "?" }));
  assert.equal(s.code, "x = 1\ny = 2");
  assert.equal(s.blanks, "x = ___\ny = 2");
  assert.equal(tidy(write("a.py", "x = 1\n\ny = 2")).code, "x = 1\n\ny = 2", "an empty line inside stays");
});

test("what a step's lines do: kept with the step, and read from the instructions of a step made before that", async () => {
  const { explainOf } = await import("./runner.ts");
  const ai = new AiClient({ provider: () => new MockProvider(() => "{}"), model: () => "m" });
  const r = await settleTutorPlan(ai, structuredClone(TUTOR_PLAN.milestones), TUTOR_PLAN_SYSTEM);
  const look = r.milestones[0]!.steps[0]!;
  assert.equal(look.explain, TUTOR_PLAN.milestones[0]!.steps[0]!.explain);
  // A learner's step from before (2026-11-20): the explanation only inside the instructions.
  const old = {
    doneWhen: "train_rf.py has the lines, saved.",
    instructions:
      "In VS Code's file list on the left, move the pointer over your folder's name and click the **New File** icon (a page with a +). Type `train_rf.py` and press Return: the empty file opens. Type the lines yourself, and put your own answer where it says ___. What decimal value sets aside 20% of the dataset for testing? Stuck? **Show me** shows the answer. `train_test_split` splits data into training inputs/labels and test inputs/labels using the specified split ratio. Then press ⌘S. A white dot on the file's tab means it isn't saved yet.",
  };
  assert.equal(explainOf(old), "`train_test_split` splits data into training inputs/labels and test inputs/labels using the specified split ratio.");
  assert.equal(explainOf({ doneWhen: "x.csv is in your project.", instructions: "Run it." }), undefined);
});

test("a note for each line: kept lined up with the code, or left out when they don't line up", async () => {
  const { tidy } = await import("./tutorPlan.ts");
  const kept = tidy(write("a.py", "\nx = 1\ny = 2", { notes: ["", "sets x", "sets y"] }));
  assert.deepEqual(kept.notes, ["sets x", "sets y"], "the empty first line and its note go together");
  assert.equal(tidy(write("a.py", "x = 1\ny = 2", { notes: ["sets x"] })).notes, undefined, "one note short: none");
  const ai = new AiClient({ provider: () => new MockProvider(() => "{}"), model: () => "m" });
  const r = await settleTutorPlan(ai, structuredClone(TUTOR_PLAN.milestones), TUTOR_PLAN_SYSTEM);
  const look = r.milestones[0]!.steps[0]!;
  assert.equal(look.notes!.length, look.copyText!.split("\n").length);
});

test("a review question is kept only when plain code finds nothing wrong, and its right answer moves about", () => {
  const run: TutorStep = { type: "run", title: "Train the tree", file: "tree.py", makes: "tree.json", why: "w", expect: "e" };
  const good = { ...run, recall: "Why is the tree scored on flowers it never saw?", recallChoices: ["They are easier", "To see how it does on new ones", "The others are used up"], recallAnswer: 1, recallExplain: "New ones show if it learned." };
  const r = recallFrom(good)!;
  assert.equal(r.options[r.answer], "To see how it does on new ones");
  assert.deepEqual([...r.options].sort(), [...good.recallChoices].sort());
  // On the step that goes into the plan.
  assert.deepEqual(toTutorMilestones([{ title: "m", goal: "g", steps: [good] }])[0]!.steps[0]!.recall, r);
  // Not fit: no question mark, two answers, the same answer twice, answer out of range, no explain, a given step, a giveaway.
  for (const bad of [
    { ...good, recall: "Why is the tree scored on flowers it never saw" },
    { ...good, recallChoices: ["a choice", "b choice"], recallAnswer: 0 },
    { ...good, recallChoices: ["Same", "same", "Other"] },
    { ...good, recallAnswer: 3 },
    { ...good, recallExplain: " " },
    { ...good, type: "given" as const, code: "x = 1", explain: "x" },
    { ...good, recall: "Is it to see how it does on new ones, or not?" },
  ])
    assert.equal(recallFrom(bad), null);
  // Over many questions the right answer isn't always in the first place.
  const places = new Set(Array.from({ length: 20 }, (_, i) => recallFrom({ ...good, recall: `Question number ${i}, why?`, recallAnswer: 0 })!.answer));
  assert.ok(places.size > 1);
});

test("the pretend plan's review question survives into the plan", () => {
  const steps = toTutorMilestones(TUTOR_PLAN.milestones).flatMap((m) => m.steps);
  assert.ok(steps.some((s) => s.title === "Train the tree" && s.recall));
});

// ---------- "claude" mode ----------

const change = (file: string, replaces: string, line: string): TutorStep => ({ type: "change", title: "Change it", file, replaces, line, why: "Why.", expect: "Saved." });
const PLOT = 'import matplotlib.pyplot as plt\nfrom sklearn.datasets import load_digits\n\ndigits = load_digits()\nn = 0\nplt.imshow(digits.images[n], cmap="gray_r")\nplt.savefig("digit.png")';

test("claude mode: Claude writes the pieces, the learner still runs and changes them", () => {
  const out = toTutorMilestones(ms(write("digit.py", PLOT), run("digit.py", "digit.png"), change("digit.py", "n = 0", "n = 42")), new Map(), "claude", "claude");
  const [ask, ran, changed] = out[0]!.steps;
  assert.equal(ask!.owner, "codingAi");
  assert.deepEqual(ask!.target, { name: "terminal.input" });
  assert.match(ask!.title, /^Ask Claude Code: write digit\.py$/);
  // The request, made in plain code: what it does and why, the file the run waits for, the line the change needs.
  assert.match(ask!.copyText!, /^Create digit\.py in this project: What it does\./);
  assert.match(ask!.copyText!, /save digit\.png/);
  assert.match(ask!.copyText!, /`n = 0`/);
  assert.match(ask!.copyText!, /don't run it/);
  // Taught before the turn: the card's words come from the step.
  assert.equal(ask!.explain, "What it does.");
  assert.equal(ask!.whyItMatters, "Why.");
  assert.ok(CheckSchema.safeParse(ask!.check).success);
  assert.equal(ran!.owner, undefined, "the learner runs it");
  assert.equal(changed!.owner, undefined, "and makes the change");
  assert.match(changed!.instructions, /^Claude Code wrote digit\.py; this change is yours\./);
  // By hand, the same plan is typed.
  assert.equal(toTutorMilestones(ms(write("digit.py", PLOT)))[0]!.steps[0]!.owner, undefined);
});

test("claude mode: the request gives the data's address, word for word (every course's download script)", () => {
  const url = "https://raw.githubusercontent.com/mwaskom/seaborn-data/master/mpg.csv";
  const [ask] = toTutorMilestones(ms(write("fetch_data.py", `import pandas as pd\nurl = "${url}"\ndf = pd.read_csv(url)\ndf.to_csv("raw_cars.csv", index=False)`)), new Map(), "claude")[0]!.steps;
  assert.ok(ask!.copyText!.includes(`Load the data from ${url}, word for word.`));
  const [plot] = toTutorMilestones(ms(write("digit.py", PLOT)), new Map(), "claude")[0]!.steps;
  assert.doesNotMatch(plot!.copyText!, /Load the data from/);
});

test("claude mode: a line changed after the file's next piece is still asked for word for word, by the piece that has it", () => {
  // spotify-genres: model.py's model line, then the piece that scores it, then the change of the model line.
  const out = toTutorMilestones(ms(write("model.py", "from sklearn.linear_model import LogisticRegression\nmodel = LogisticRegression()"), write("model.py", 'print("ok")\nopen("m.txt", "w").write("1")'), run("model.py", "m.txt"), change("model.py", "model = LogisticRegression()", "model = LogisticRegression(max_iter=1000)")), new Map(), "claude")[0]!.steps;
  assert.match(out[0]!.copyText!, /exactly as shown.*`model = LogisticRegression\(\)`/);
  assert.doesNotMatch(out[1]!.copyText!, /exactly as shown/, "not the piece without it");
});

test("claude mode: a kept line inside a list keeps its indent for the check (found by the learner check on spam-filter)", () => {
  const code = 'texts = [\n    "Hi there",\n    "WINNER! Call now",\n]\nprint(texts)';
  const [ask] = toTutorMilestones(ms(write("try_it.py", code), change("try_it.py", '"WINNER! Call now",', '"W1NN3R! Call now",')), new Map(), "claude")[0]!.steps;
  assert.match(ask!.copyText!, /`"WINNER! Call now",`/);
  const contains: string[] = [];
  JSON.stringify(ask!.check, (k, v) => (k === "contains" && String(v).includes("WINNER") && contains.push(v), v));
  assert.equal(contains.length, 1);
  assert.ok(new RegExp(contains[0]!, "m").test(code), "Claude's file, with the line indented in the list, passes");
});

test("claude mode: a piece with a training loop asks for one metrics.jsonl line per epoch (the live loss chart); others don't", () => {
  const loop = "import torch\nfor epoch in range(5):\n    loss = step()";
  const [ask] = toTutorMilestones(ms(write("train.py", loop)), new Map(), "claude")[0]!.steps;
  assert.match(ask!.copyText!, /After each epoch, add one line to metrics\.jsonl/);
  const [plot] = toTutorMilestones(ms(write("digit.py", PLOT)), new Map(), "claude")[0]!.steps;
  assert.doesNotMatch(plot!.copyText!, /metrics\.jsonl/);
});

test("claude mode: done only when Claude has stopped and the file has the piece, in its own words", async () => {
  const { mkdtempSync, writeFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { runCheck } = await import("./checks/run.ts");
  const dir = mkdtempSync(join(tmpdir(), "gaide-claude-"));
  const check = toTutorMilestones(ms(write("digit.py", PLOT), run("digit.py", "digit.png"), change("digit.py", "n = 0", "n = 42")), new Map(), "claude")[0]!.steps[0]!.check;
  let turning = false;
  const c = () => runCheck(check, { vars: { project: dir }, path: process.env.PATH ?? "", aiTurning: () => turning });
  assert.match((await c()).detail, /No digit\.py yet/);
  // Claude's own version: other names and spacing, comments, the same calls.
  writeFileSync(join(dir, "digit.py"), '# Draw one digit\nimport matplotlib.pyplot as plt\nfrom sklearn.datasets import load_digits\n\ndata = load_digits()\nn = 0  # which picture\nplt.imshow(data.images[n], cmap="gray_r")\n');
  assert.match((await c()).detail, /doesn't save digit\.png/);
  writeFileSync(join(dir, "digit.py"), 'import matplotlib.pyplot as plt\nfrom sklearn.datasets import load_digits\n\ndata = load_digits()\nidx = 0\nplt.imshow(data.images[idx])\nplt.savefig("digit.png")\n');
  assert.match((await c()).detail, /on its own line/, "the line the later change needs");
  writeFileSync(join(dir, "digit.py"), 'import matplotlib.pyplot as plt\nfrom sklearn.datasets import load_digits\n\ndata = load_digits()\nn = 0\nplt.imshow(data.images[n])\nplt.savefig("digit.png")\n');
  assert.ok((await c()).ok);
  turning = true;
  assert.match((await c()).detail, /still working/, "never while Claude is still writing");
});

test("claude mode: a piece added to a file looks for its own new calls", () => {
  const before = new Map([["digit.py", PLOT]]);
  const more = write("digit.py", 'plt.title(str(digits.target[n]))\nplt.savefig("digit2.png")');
  const check = JSON.stringify(toTutorMilestones(ms(more), before, "claude")[0]!.steps[0]!.check);
  assert.match(check, /title/);
  assert.doesNotMatch(check, /imshow/, "a call the file had already proves nothing");
  // Nothing new to look for: the learner says when it's done.
  const same = write("digit.py", "n = 1");
  assert.match(JSON.stringify(toTutorMilestones(ms(same), before, "claude")[0]!.steps[0]!.check), /"confirm"/);
});

test("claude mode: the pretend AI's whole plan converts to valid steps", () => {
  const plan = TutorPlanSchema.parse(TUTOR_PLAN);
  for (const m of toTutorMilestones(plan.milestones, new Map(), "claude"))
    for (const s of m.steps) {
      assert.ok(CheckSchema.safeParse(s.check).success, s.title);
      assert.ok((s.copyText ?? "").length <= 2000);
    }
});

test("model.eval() is allowed (PyTorch's method); Python's own eval and exec are not", () => {
  const step = (code: string) => planProblems([{ title: "M", goal: "G", steps: [write("net.py", code)] }])[0];
  assert.equal(step("model.eval()\nwith torch.no_grad():\n    out = model(x)"), null);
  assert.match(step("x = eval(text)") ?? "", /no commands, deleting or eval/);
  assert.match(step("exec(code)") ?? "", /no commands, deleting or eval/);
});

test("a long file name never makes a check's hint too long (a tester's plan failed on a 40-character chart name)", () => {
  const name = "predicted_vs_actual_marathon_finishes.png".slice(0, 40);
  const code = `import matplotlib.pyplot as plt\nplt.plot([1, 2])\nplt.savefig("${name}")`;
  for (const mode of ["hand", "claude"] as const) {
    const out = toTutorMilestones(ms(write("a_rather_long_file_name_for_charts.py", code), run("a_rather_long_file_name_for_charts.py", name)), new Map(), mode, "claude");
    for (const s of out.flatMap((m) => m.steps)) assert.doesNotThrow(() => CheckSchema.parse(s.check), s.title);
  }
});

test("the transfer part keeps no line notes on its write steps (less help), whatever the AI wrote", async () => {
  const { lessHelp } = await import("./tutorPlan.ts");
  const ms = [{ title: "New data", goal: "g", steps: [
    { type: "write", title: "Load", why: "w", file: "wine.py", code: "import pandas as pd", notes: ["pandas reads tables"] },
    { type: "run", title: "Run", why: "w", file: "wine.py", makes: "out.txt" },
  ] }] as unknown as Parameters<typeof lessHelp>[0];
  const out = lessHelp(ms);
  assert.equal("notes" in out[0]!.steps[0]!, false);
  assert.equal(out[0]!.steps[0]!.code, "import pandas as pd");
  assert.deepEqual(out[0]!.steps[1], ms[0]!.steps[1]);
});

test("a change to an indented line (in a list): its check keeps the file's indentation, so the learner's change passes", async () => {
  const { changedLine } = await import("./tutorPlan.ts");
  const file = 'texts = [\n    "WINNER! A FREE prize",\n    "see you later",\n]';
  const line = changedLine(file, '"WINNER! A FREE prize",', '"W1NNER! A FR33 pr1ze",');
  assert.equal(line, '    "W1NNER! A FR33 pr1ze",');
  const after = "texts = [\n    'W1NNER! A FR33 pr1ze',\n    'see you later',\n]";
  assert.ok(new RegExp(linePattern(line), "m").test(after), "passes, single quotes too");
  assert.equal(new RegExp(linePattern('"W1NNER! A FR33 pr1ze",'), "m").test(after), false, "the bare line never would");
  // A line at the left edge stays there.
  assert.equal(changedLine("threshold = 0.5", "threshold = 0.5", "threshold = 0.99"), "threshold = 0.99");
});

test("a ___ past the end of a long line's check is refused: the line would pass with the ___ left in", async () => {
  const { stepProblem } = await import("./tutorPlan.ts");
  const code = 'x = pd.get_dummies(df[["year", "age", "male", "oxygen_used", "hired", "solo", "season", "peak"]], columns=["season", "peak"]).astype(int)';
  const late = { type: "write" as const, title: "t", file: "a.py", why: "w", expect: "e", explain: "x", think: "t", code, blanks: code.replace('"peak"]).astype', '"___"]).astype') };
  assert.match(stepProblem(late, new Map()) ?? "", /too far along a long line/);
  const early = { ...late, blanks: code.replace("pd.get_dummies", "pd.___") };
  assert.equal(stepProblem(early, new Map()), null);
});

test("a run of a script that hasn't changed since its last run is refused: its check would already be true", () => {
  const w = { type: "write" as const, title: "w", file: "a.py", why: "w", expect: "e", explain: "x", code: 'open("o.txt", "w").write("1")' };
  const r = { type: "run" as const, title: "r", file: "a.py", why: "w", expect: "e", makes: "o.txt" };
  const c = { type: "change" as const, title: "c", file: "a.py", why: "w", expect: "e", replaces: 'open("o.txt", "w").write("1")', line: 'open("o.txt", "w").write("2")' };
  const p = planProblems([{ title: "m", goal: "g", steps: [w, r, { ...r, title: "again" }] }] as TutorMilestone[]);
  assert.match(p[2] ?? "", /hasn't changed since its last run/);
  assert.deepEqual(planProblems([{ title: "m", goal: "g", steps: [w, r, c, { ...r, title: "after a change" }] }] as TutorMilestone[]), [null, null, null, null]);
});

test("a find step: on a site Gaide guides, ends on a page it can check, and becomes a browser step with the link kept back", () => {
  const find = (o: Partial<TutorStep>): TutorStep => ({ type: "find", title: "Find the data", file: "fetch_data.py", why: "Find the SMS Spam Collection on UCI.", expect: "Its page, with 5,574 instances.", open: "https://archive.ics.uci.edu/", page: "archive\\.ics\\.uci\\.edu/dataset/228", link: "https://archive.ics.uci.edu/dataset/228/sms+spam+collection", ...o }) as TutorStep;
  const ms = (s: TutorStep) => [{ title: "Get the data", goal: "g", steps: [s] }];
  assert.deepEqual(planProblems(ms(find({}))), [null]);
  assert.match(planProblems(ms(find({ open: "https://example.com/data" })))[0]!, /isn't on a site Gaide guides/);
  assert.match(planProblems(ms(find({ open: "http://archive.ics.uci.edu/" })))[0]!, /isn't on a site Gaide guides/, "https only");
  assert.match(planProblems(ms(find({ page: undefined })))[0]!, /needs "page"/);
  assert.match(planProblems(ms(find({ link: "https://archive.ics.uci.edu/dataset/380/youtube" })))[0]!, /"link" must be a page "page" matches/);
  assert.match(planProblems(ms(find({ code: "x = 1" })))[0]!, /no code/);
  const [step] = toTutorMilestones(ms(find({ think: "Search for spam", point: { text: "SMS Spam Collection" } })))[0]!.steps;
  assert.deepEqual(step!.check, { kind: "window", app: "browser", url: "archive\\.ics\\.uci\\.edu/dataset/228" });
  assert.deepEqual(step!.target, { web: { role: undefined, text: "SMS Spam Collection", match: "contains" } });
  assert.equal(step!.copyText, "https://archive.ics.uci.edu/", "Copy gives where to start");
  // The why keeps its first letter: a name stays a name ("Then uCI's…" was on a card).
  assert.match(toTutorMilestones(ms(find({ why: "UCI's Download button gives a .zip." })))[0]!.steps[0]!.instructions, /press Return\. UCI's Download button gives a \.zip\.$/);
  assert.equal(step!.solution, "https://archive.ics.uci.edu/dataset/228/sms+spam+collection", "the exact page only after a try");
  // With an arrow, the way there is the card's words (its named links are spots for the arrow), not a riddle too.
  assert.equal(step!.bubble, "Search for spam");
  assert.equal(step!.think, undefined);
  assert.deepEqual(spotsIn("Click the search box, type spam and press Return. Then click SMS Spam Collection.").labels, ["SMS Spam Collection"]);
  assert.equal(toTutorMilestones(ms(find({ point: { text: "Search datasets" } })))[0]!.steps[0]!.bubble, "Click Search datasets");
  // Later, with no arrow: the address bar, and the hint stays a hint.
  const later = toTutorMilestones(ms(find({ think: "Search UCI for youtube." })))[0]!.steps[0]!;
  assert.deepEqual(later.target, { name: "chrome.address" });
  assert.equal(later.think, "Search UCI for youtube.");
});
