// The starter project (PRD §5.1): every learner's first ML project, fully scripted, no AI. It reads handwritten
// digits from the small dataset that ships with scikit-learn (1,797 pictures of 8 by 8 pixels: nothing to download).
// The learner types every line: pandas to look at the data, scikit-learn for a first model, PyTorch for a first neural
// network, then Git to save it. Each step says what to type, what shows after, and has a check of the code in plain code.
//
// Setup is one approval: one line installs Python 3.12 and the ML tools in the project's .venv, with uv (no password,
// no admin rights). The numbers in the steps come from real runs of this exact code (docs/log/PLAN.md, "The starter project").
import type { CodingAiId } from "../../shared/codingAi.ts";
import type { Check, Plan, ProjectIdea, Profile, Step } from "../../shared/plan.ts";
import type { NewMilestone, NewStep } from "../db.ts";
import { AFTER_AI, BEFORE_AI, codingAiSteps, PASTE, VSCODE_LINE, withTools } from "./milestone0.ts";
import { compiles, OPEN_IN_EDITOR } from "./start.ts";
import { PYTHON_EXTENSION } from "./tools.ts";

export const STARTER_PITCH = "Teach your Mac to read handwritten digits: look at the data, train a first model, then a neural network.";

export const STARTER_IDEA: ProjectIdea = {
  title: "Read handwritten digits",
  pitch: STARTER_PITCH,
  whyItFits: "The starter project: every step is written out, so you learn the basics of ML without getting stuck.",
  skillsTaught: ["pandas", "scikit-learn", "PyTorch", "Git"],
  estimatedHours: 1,
  finishedLooksLike: "Three small Python files that load the data, train a scikit-learn model and a PyTorch network, and print their test scores (about 96%).",
  stack: "ml",
};

export const STARTER_PROFILE: Profile = { interests: ["machine learning"], dailyApps: [], skills: ["Machine learning"], hoursPerWeek: 3 };

export const isStarter = (p: { idea: Pick<ProjectIdea, "pitch"> }) => p.idea.pitch === STARTER_PITCH;

// ---------- setup: one line, one approval ----------

/**
 * The packages the starter and the next projects use. The number libraries are pinned: a tested course's "what you'll
 * see" numbers come from a real run (npm run check:courses), and another torch or scikit-learn version gives other
 * numbers (car-mpg's big network: 2.25 mpg with an older torch, 2.14 with this one). Change a pin only with a new
 * check:courses run, and fix the course texts it shows.
 */
export const ML_PACKAGES = ["jupyter", "pandas==3.1.1", "numpy==2.5.5", "scikit-learn==1.9.1", "scipy==1.18.1", "torch==2.15.0", "torchvision==0.29.2", "matplotlib==3.11.2"];

/**
 * Python and the ML tools in one line, run in the project folder. uv comes as a plain archive from its own GitHub
 * releases (no install script), into ~/.local/bin. It gets Python 3.12 for this project only, if the Mac has none, and
 * installs the packages into .venv. Safe to run again: each part is skipped when it is there already. .venv goes in
 * .gitignore (added to one that's there already), so `git add .` never takes its gigabyte of packages.
 * Then Python loads the tools once (WARM_UP): macOS checks new native libraries the first time they load, and on a
 * fresh install that made the learner's first `python look.py` sit silent for about 30 s (now about 1 s).
 */
/** What the starter's files import, loaded once at the end of the install (see ML_TOOLS_LINE). */
const WARM_UP = '.venv/bin/python -c "import pandas, matplotlib, torch, sklearn.datasets, sklearn.linear_model, sklearn.model_selection"';

export const ML_TOOLS_LINE =
  'export PATH="$HOME/.local/bin:$PATH" && (command -v uv >/dev/null || (mkdir -p ~/.local/bin && curl -fsSL "https://github.com/astral-sh/uv/releases/latest/download/uv-$([ "$(uname -m)" = arm64 ] && echo aarch64 || echo x86_64)-apple-darwin.tar.gz" | tar xz -C ~/.local/bin --strip-components 1)) && ([ -x .venv/bin/python ] || uv venv --seed --python 3.12 .venv) && uv pip install --python .venv/bin/python ' +
  ML_PACKAGES.join(" ") +
  ` && ${WARM_UP}` +
  " && uv pip freeze --python .venv/bin/python > requirements.txt && (grep -qsx '.venv/*' .gitignore || printf '\\n.venv/\\n__pycache__/\\n' >> .gitignore)";

/**
 * A package is in .venv: requirements.txt lists it. The line writes that list only after every package installed
 * (`uv pip freeze`, after `&&`). A file check is instant and seen as soon as the file is written; `pip show` took
 * about 0.4 s for each package, and needs pip in .venv (a .venv made by `uv venv` without --seed has none).
 */
const has = (pkg: string, label: string): Check => ({
  kind: "file",
  path: "{project}/requirements.txt",
  contains: `^${pkg.replace(/-/g, "[-_]")}==`,
  hint: `${label} isn't in .venv yet. Wait until the install ends.`,
});

/** The module a package is imported as: "transformers==5.24.1" → "transformers". */
export const moduleOf = (pkg: string) => pkg.split("==")[0]!.replace(/-/g, "_");

/**
 * One more step for a course chapter that needs packages the setup doesn't install (a pretrained model's library):
 * installs them into the project's .venv, then writes requirements.txt again, which the check reads. Only that
 * chapter's learners download them; everyone else's setup stays as it is. In VS Code's terminal, where every run goes:
 * in a "With Claude" project, Terminal is where Claude Code runs, and a line pasted there is a request to it.
 */
export function packagesStep(packages: string[]): NewStep {
  const names = packages.map(moduleOf).join(" and ");
  const line = `export PATH="$HOME/.local/bin:$PATH" && uv pip install --python .venv/bin/python ${packages.join(" ")} && uv pip freeze --python .venv/bin/python > requirements.txt`;
  return {
    title: `Install ${names}`,
    instructions: `In VS Code, click **Terminal** in the panel at the bottom (no panel? in the menu bar, choose **Terminal** → **New Terminal**), click the empty line under it, paste the command (press ⌘V) and press Return. It installs ${names} into .venv, your project's own Python, the same way as the ML tools in setup. It downloads about 60 MB: under a minute on a fast connection.`,
    whyItMatters: `This chapter's code uses ${names}. It isn't part of the setup, so you install it now, once.`,
    doneWhen: `${names} is in .venv.`,
    expect: "Lines about downloading, then \"Installed\" and a list of packages with + in front. requirements.txt is written again.",
    estimatedMinutes: 2,
    searchTerms: [`uv pip install ${moduleOf(packages[0]!)}`],
    check: { kind: "all", checks: packages.map((p) => has(p.split("==")[0]!, moduleOf(p))) },
    target: { name: "vscode.panel.terminal" },
    bubble: `This chapter needs ${names}: in VS Code's terminal (the bottom panel), paste the line and press Return`,
    copyText: `cd {project} && ${line}`,
  };
}

export const ML_TOOLS: NewStep = {
  title: "Install Python and the ML tools",
  instructions: `In Terminal, ${PASTE}. Or let Gaide run it: one approval does all of it. It gets Python 3.12 for this project (no password), then installs Jupyter, pandas, scikit-learn, PyTorch and matplotlib into .venv, your project's own Python. It downloads about 300 MB: 1 to 3 minutes on a fast connection, longer on a slow one.`,
  whyItMatters: "These are the tools of ML: pandas for tables, scikit-learn for classic models, PyTorch for neural networks, Jupyter for notebooks. In .venv they don't touch anything else on your Mac.",
  doneWhen: "Python 3.10 or newer, PyTorch, scikit-learn, pandas and Jupyter are in .venv.",
  expect: "Lines about downloading (PyTorch is the big one, about 130 MB), then \"Installed\" and a list of packages with + in front. Then up to a minute with nothing new: Python loads the tools once, so your first run is fast. The file list gets requirements.txt and .gitignore.",
  estimatedMinutes: 3,
  searchTerms: ["python venv pip install torch"],
  check: {
    kind: "all",
    checks: [
      { kind: "command", argv: [".venv/bin/python", "--version"], cwd: "project", minVersion: "3.10.0", hint: "Python isn't in .venv yet. Run the line, then wait until it ends." },
      has("torch", "PyTorch"),
      has("scikit-learn", "scikit-learn"),
      has("pandas", "pandas"),
      has("jupyter", "Jupyter"),
    ],
  },
  target: { name: "terminal.input" },
  bubble: "One-time setup: Python and the ML tools in one go. Gaide can run it for you, or paste it here and press Return",
  copyText: `cd {project} && ${ML_TOOLS_LINE}`,
};

/**
 * The next setup step Gaide may do ahead, beside the step on screen (with "Always Do Setup for Me"): VS Code, or Python
 * and the ML tools. They need nothing from the steps before them, while Apple's command line tools take 5 to 15
 * minutes. Only later steps of the same setup milestone, still to do, and not tried ahead before (`tried`).
 */
export function nextAhead(plan: Pick<Plan, "milestones">, currentId: string | undefined, tried: ReadonlySet<string>): Step | null {
  const setup = plan.milestones.find((m) => m.kind === "setup" && m.steps.some((s) => s.id === currentId));
  if (!setup) return null;
  const later = setup.steps.slice(setup.steps.findIndex((s) => s.id === currentId) + 1);
  return later.find((s) => s.status === "todo" && (s.copyText === VSCODE_LINE || s.copyText === ML_TOOLS.copyText) && !tried.has(s.id)) ?? null;
}

/** Milestone 0 for the starter: no coding AI and no GitHub account. Steps whose tool is there already tick off by themselves. */
/**
 * The setup of a tutor plan. `codingAi`: a "With Claude" plan (core/tutorPlan.ts Mode), whose coding AI is installed
 * and signed in with the other tools, and started in the project last, ready for the first request.
 */
export function starterSetup(codingAi?: CodingAiId): NewMilestone {
  const before = BEFORE_AI.filter((s) => !(s.check.kind === "http" && s.check.url.includes("api.github.com")));
  const ai = codingAi ? codingAiSteps(codingAi) : null;
  return {
    title: "Get your Mac ready",
    goal: ai
      ? "First, your Mac gets its tools: VS Code to read code in, Git to save it, Python with the ML tools, and the coding AI that writes with you. Then your project opens in VS Code, and the coding AI starts in it."
      : "First, your Mac gets its tools: VS Code to write code in, Git to save it, and Python with the ML tools. Then your project folder opens in VS Code.",
    kind: "setup",
    steps: [...before, ...(ai ? [ai.install, ai.signIn, ai.leave] : []), ...AFTER_AI, ML_TOOLS, OPEN_IN_EDITOR, PYTHON_EXTENSION, ...(ai ? [ai.start] : [])].map((s) => ({ ...s })),
  };
}

/**
 * After a setup made for a coding AI (setup first, idea later): what a tutor plan still needs. `codingAi`: a "With
 * Claude" plan, whose coding AI then starts in the project.
 */
export function mlToolsMilestone(codingAi?: CodingAiId): NewMilestone {
  return {
    title: "Get Python and the ML tools",
    goal: "Python with the ML tools in your project's own .venv, then your project folder opens in VS Code.",
    kind: "setup",
    steps: [ML_TOOLS, OPEN_IN_EDITOR, PYTHON_EXTENSION, ...(codingAi ? [codingAiSteps(codingAi).start] : [])].map((s) => ({ ...s })),
  };
}

// ---------- the code the learner types ----------

export const LOOK_PY = `import pandas as pd
from sklearn.datasets import load_digits

digits = load_digits()
df = pd.DataFrame(digits.data)
df["label"] = digits.target
print(df.shape)
print(df["label"].value_counts().sort_index())
df.to_csv("digits.csv", index=False)`;

export const MODEL_PY = `import json
from sklearn.datasets import load_digits
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import train_test_split

digits = load_digits()
X_train, X_test, y_train, y_test = train_test_split(digits.data / 16, digits.target, test_size=0.2, random_state=0)

model = LogisticRegression(max_iter=2000)
model.fit(X_train, y_train)

accuracy = model.score(X_test, y_test)
print(f"Test accuracy: {accuracy:.3f}")
with open("metrics.json", "w") as f:
    json.dump({"model": "logistic regression", "accuracy": accuracy}, f)`;

export const NET_DATA = `import json
import torch
from torch import nn
from sklearn.datasets import load_digits
from sklearn.model_selection import train_test_split

torch.manual_seed(0)
digits = load_digits()
X_train, X_test, y_train, y_test = train_test_split(digits.data / 16, digits.target, test_size=0.2, random_state=0)
X_train = torch.tensor(X_train, dtype=torch.float32)
X_test = torch.tensor(X_test, dtype=torch.float32)
y_train = torch.tensor(y_train)
y_test = torch.tensor(y_test)`;

export const NET_MODEL = `model = nn.Sequential(nn.Linear(64, 32), nn.ReLU(), nn.Linear(32, 10))
loss_fn = nn.CrossEntropyLoss()
optimizer = torch.optim.Adam(model.parameters(), lr=0.01)`;

export const NET_LOOP = `losses = []
for epoch in range(100):
    # 1. clear the last round's corrections
    optimizer.zero_grad()
    # 2. guess, and measure how wrong
    loss = loss_fn(model(X_train), y_train)
    # 3. work out which way to nudge each weight
    loss.backward()
    # 4. nudge the weights
    optimizer.step()
    losses.append(loss.item())
    if epoch % 20 == 0:
        print(f"epoch {epoch}: loss {loss.item():.3f}")`;

export const NET_SCORE = `accuracy = (model(X_test).argmax(1) == y_test).float().mean().item()
print(f"Test accuracy: {accuracy:.3f}")
with open("metrics.json", "w") as f:
    json.dump({"model": "neural network", "accuracy": accuracy, "losses": losses}, f)`;

/**
 * What the card shows for the parts the learner works out (PRD v2, the tutor): the same code with blanks (___) where
 * the thinking is. "Show me" shows the full code. The checks take any right answer and say why a wrong one is wrong.
 */
export const BLANK = "___";
export const NET_DATA_BLANKS = NET_DATA.replace("digits.data / 16", `digits.data / ${BLANK}`).replace("test_size=0.2", `test_size=${BLANK}`);
export const NET_MODEL_BLANKS = NET_MODEL.replace("nn.Linear(64, 32)", `nn.Linear(${BLANK}, 32)`).replace("nn.Linear(32, 10)", `nn.Linear(32, ${BLANK})`);
/** The loop with its four lines left out: the comments say what each one does, the learner puts each in its place. */
export const NET_LOOP_BLANKS = NET_LOOP.split("\n")
  .filter((l) => !/^ {4}(optimizer\.zero_grad|loss = |loss\.backward|optimizer\.step)/.test(l))
  .join("\n");
export const NET_SCORE_BLANKS = NET_SCORE.replace("== y_test)", `== ${BLANK})`);

/** Draws the loss of each round from metrics.json, into loss.png: the learner sees training, not just a number. */
export const PLOT_PY = `import json
import matplotlib.pyplot as plt

with open("metrics.json") as f:
    losses = json.load(f)["losses"]

plt.plot(losses)
plt.xlabel("round")
plt.ylabel("loss")
plt.savefig("loss.png")`;

export const LOOK_PY_BLANKS = LOOK_PY.replace('df["label"] = digits.target', `df["label"] = digits.${BLANK}`);
export const MODEL_PY_BLANKS = MODEL_PY.replace("test_size=0.2", `test_size=${BLANK}`).replace("model.score(X_test, y_test)", `model.score(${BLANK}, ${BLANK})`);

/** Draws one picture of the data, with its label, into digit.png: what the model sees. */
export const DIGIT_PY = `import matplotlib.pyplot as plt
from sklearn.datasets import load_digits

digits = load_digits()
n = 0
plt.imshow(digits.images[n], cmap="gray_r")
plt.title(f"label: {digits.target[n]}")
plt.savefig("digit.png")`;
export const DIGIT_PY_BLANKS = DIGIT_PY.replace("n = 0", `n = ${BLANK}`);

/** The first model scored on its own training pictures (98.7%, against 96.4% on the test pictures). */
export const TRAIN_SCORE = `train_accuracy = model.score(X_train, y_train)
print(f"Train accuracy: {train_accuracy:.3f}")`;
export const TRAIN_SCORE_BLANKS = TRAIN_SCORE.replace("model.score(X_train, y_train)", `model.score(${BLANK}, ${BLANK})`);

/** The network's mistakes on the test pictures: how many, and six of them drawn with the guess and the right answer. */
export const MISTAKES = `guesses = model(X_test).argmax(1)
wrong = (guesses != y_test).nonzero().flatten()
print(f"Wrong: {len(wrong)} of {len(y_test)} test pictures")
fig, axes = plt.subplots(1, 6, figsize=(9, 2))
for ax, i in zip(axes, wrong):
    ax.imshow(X_test[i].reshape(8, 8), cmap="gray_r")
    ax.set_title(f"{guesses[i].item()}, not {y_test[i].item()}")
    ax.axis("off")
plt.savefig("mistakes.png")`;
export const MISTAKES_BLANKS = MISTAKES.replace("(guesses != y_test)", `(guesses ${BLANK} y_test)`);

/** The experiments: one setting changed in net.py (the numbers in the steps come from real runs of this code). */
export const LR_LINE = "optimizer = torch.optim.Adam(model.parameters(), lr=1.0)";
export const ROUNDS_LINES = `optimizer = torch.optim.Adam(model.parameters(), lr=0.01)
for epoch in range(10):`;

/** One line that must be in the file: a pattern (spaces may differ), and what to say while it isn't. */
export type Line = [pattern: string, hint: string];

/**
 * A check that the file has every line, one hint per line (the first missing one is said). First, that the file is in
 * the project folder at all: a file saved somewhere else would otherwise be told its first line is missing.
 */
function lines(file: string, want: Line[]): Check {
  const checks: Check[] = [
    { kind: "file", path: `{project}/${file}`, hint: `${file} isn't in your project folder yet. In VS Code's file list, make it under your folder's name; if it's open, press ⌘S.` },
    ...want.map(([contains, hint]): Check => ({ kind: "file", path: `{project}/${file}`, contains, hint })),
    compiles(file),
  ];
  if (checks.length <= 6) return { kind: "all", checks };
  // `all` takes up to 6: a longer list goes in groups of 6.
  const groups: Check[] = [];
  for (let i = 0; i < checks.length; i += 6) groups.push({ kind: "all", checks: checks.slice(i, i + 6) });
  return { kind: "all", checks: groups };
}

const SAVE = "Then press ⌘S. A white dot on the file's tab means it isn't saved yet.";
const NEW_FILE = (name: string) =>
  `In VS Code's file list on the left, move the pointer over your folder's name and click the **New File** icon (a page with a +). Type \`${name}\` and press Return: the empty file opens.`;

/** A step where the learner types lines into a file. */
/**
 * `blanks`: the code as the card shows it, with ___ where the learner works the answer out (`code` is then the full
 * answer, shown after "Show me"). `think`: what to work out, said before the rest.
 */
export function write(o: { title: string; file: string; fresh: boolean; where?: string; code: string; blanks?: string; think?: string; explain: string; notes?: string[]; why: string; expect: string; want: Line[]; bubble: string; minutes?: number; search: string }): NewStep {
  const where = o.where ?? (o.fresh ? NEW_FILE(o.file) : `In VS Code, click **${o.file}** in the file list and click at the end of its last line. Press Return twice.`);
  const blanks = o.where ? "" : o.blanks ? `Copy the lines, then put your own answer where it says ___. ${o.think ?? ""} Stuck? **Show me** shows the answer.` : "Copy the lines in.";
  return {
    title: o.title,
    instructions: `${where} ${blanks} ${o.explain} ${SAVE}`.replace(/\s+/g, " "),
    whyItMatters: o.why,
    doneWhen: `${o.file} has the lines, saved.`,
    expect: o.expect,
    estimatedMinutes: o.minutes ?? 3,
    searchTerms: [o.search],
    check: lines(o.file, o.want),
    target: { name: "vscode.explorer" },
    bubble: o.bubble,
    copyText: o.blanks ?? o.code,
    explain: o.explain,
    ...(o.notes?.some((n) => n.trim()) ? { notes: o.notes } : {}),
    ...(o.blanks ? { solution: o.code, ...(o.think ? { think: o.think } : {}) } : {}),
  };
}

export const TYPE_IN_VSCODE = "In VS Code, click **Terminal** in the panel at the bottom (no panel? in the menu bar, choose **Terminal** → **New Terminal**), click the empty line under it, type the command and press Return.";
const RUN_BUBBLE = "In VS Code's terminal (the bottom panel): click its empty line, type this and press Return";
/** Said before the run too (nothing printed yet), so it starts with "If". Plain python has no pandas: the usual slip. */
export const RUN_ERROR = 'If it stopped with an error, read its last lines: the line number points into your file. "No module named"? Start the command with .venv/bin/python.';

/** Running one of the learner's files. Done when the file it writes is there (it is written last, so the run got to the end). */
/** `look`: on a step that draws a picture, what to look for in it (Gaide shows the picture with this under it). */
export function run(o: { title: string; file: string; why: string; expect: string; done: Check; doneWhen: string; command?: string; instructions?: string; bubble?: string; look?: string }): NewStep {
  return {
    title: o.title,
    instructions: o.instructions ?? `${TYPE_IN_VSCODE} \`.venv/bin/python\` is your project's own Python, with the ML tools in it.`,
    whyItMatters: o.why,
    doneWhen: o.doneWhen,
    expect: o.expect,
    estimatedMinutes: 1,
    searchTerms: [`run python file ${o.file}`],
    check: o.done,
    target: { name: "vscode.panel.terminal" },
    bubble: o.bubble ?? RUN_BUBBLE,
    copyText: o.command ?? `.venv/bin/python ${o.file}`,
    ...(o.look ? { look: o.look } : {}),
  };
}

/** Patterns: `\s*` where a learner may put spaces. */
const S = "\\s*";
/** The end of a line that must be just that: spaces, or a comment of the learner's own, may follow. */
const END = `${S}(#.*)?$`;
const WITH_OPEN = `^with open\\(${S}["']metrics\\.json["']${S},${S}["']w["']${S}\\)${S}as f${S}:`;
const WITH_OPEN_HINT = 'The line with open("metrics.json", "w") as f: isn\'t there yet (with the colon at the end).';

function lookMilestone(): NewMilestone {
  return {
    title: "Look at the data",
    goal: "The data: 1,797 scans of handwritten digits, 0 to 9, each shrunk to 8 by 8 pixels, each with its right answer. Before any model sees it, you look at it: put it in a table, count each digit, then draw one picture.",
    kind: "build",
    steps: [
      write({
        title: "Write look.py",
        file: "look.py",
        fresh: true,
        code: LOOK_PY,
        blanks: LOOK_PY_BLANKS,
        think: "`load_digits()` gives two things: `digits.data`, the 64 pixels of each picture, and `digits.target`, the right answer (the digit) for each. The blank is in the line that adds the label column: which one goes there?",
        explain:
          "What each part does: `pd.DataFrame` puts the pixels in a table, one row per picture; `df[\"label\"]` adds the right answers as the last column; `df.shape` is the table's size; `value_counts()` counts each digit; `to_csv` saves the table as a file.",
        why: "Every ML project starts by looking at the data: how much there is, what one example looks like, and whether each answer comes up about as often.",
        expect: "Your nine lines in colour (VS Code knows Python), with no ___ left. The tab of look.py shows no white dot.",
        want: [
          [`^import pandas as pd${END}`, "The first line should be: import pandas as pd"],
          [`^from sklearn\\.datasets import load_digits${END}`, "Line 2 should be: from sklearn.datasets import load_digits"],
          [`^digits${S}=${S}load_digits\\(\\)`, "The line digits = load_digits() isn't there yet."],
          [`^df${S}=${S}pd\\.DataFrame\\(${S}digits\\.data${S}\\)`, "The line df = pd.DataFrame(digits.data) isn't there yet."],
          [`^df\\[${S}["']label["']${S}\\]${S}=`, 'The line df["label"] = digits.target isn\'t there yet.'],
          [`^df\\[${S}["']label["']${S}\\]${S}=${S}digits\\.target${END}`, "The label column holds the right answer for each picture: digits.target. (digits.data holds the pixels, and they are in the table already.)"],
          [`^print\\(${S}df\\.shape${S}\\)`, "The line print(df.shape) isn't there yet."],
          [`^print\\(${S}df\\[${S}["']label["']${S}\\]\\.value_counts\\(\\)`, 'The line print(df["label"].value_counts().sort_index()) isn\'t there yet.'],
          [`^df\\.to_csv\\(${S}["']digits\\.csv["']`, 'The last line should be: df.to_csv("digits.csv", index=False)'],
        ],
        bubble: "Make look.py: hover your folder's name here, click New File, type look.py. Then type the lines, fill in the ___, and press ⌘S",
        search: "pandas dataframe from numpy",
      }),
      run({
        title: "Look at the data",
        file: "look.py",
        why: "Running it is how you find out what the data really is, before any model sees it.",
        expect: "First (1797, 65): 1,797 pictures, 64 pixels and one label each. Then the ten digits 0 to 9, each with about 180 pictures. digits.csv shows in the file list.",
        done: { kind: "file", path: "{project}/digits.csv", contains: "label", hint: `digits.csv isn't there yet. ${RUN_ERROR}` },
        doneWhen: "digits.csv is in your project.",
      }),
      write({
        title: "Write digit.py",
        file: "digit.py",
        fresh: true,
        code: DIGIT_PY,
        blanks: DIGIT_PY_BLANKS,
        think: "Pick one picture to draw: `n` is its number. There are 1,797 pictures, and Python counts from 0, so which numbers can you use?",
        explain:
          "`digits.images` holds each picture as 8 rows of 8 pixels (`digits.data` is the same, in one row of 64); `plt.imshow` draws a grid of numbers as squares, darker for higher (`gray_r`); `plt.title` writes the picture's right answer above it; `savefig` saves the drawing as digit.png.",
        why: "Numbers in a table hide what the model works with. One picture shows it: 64 squares, and a shape a person can just about read.",
        expect: "Eight lines in colour, with a number in place of the ___. The tab of digit.py shows no white dot.",
        want: [
          [`^import matplotlib\\.pyplot as plt${END}`, "The first line should be: import matplotlib.pyplot as plt"],
          [`^from sklearn\\.datasets import load_digits${END}`, "The line from sklearn.datasets import load_digits isn't there yet."],
          [`^digits${S}=${S}load_digits\\(\\)`, "The line digits = load_digits() isn't there yet."],
          [`^n${S}=`, "The line n = … isn't there yet: the number of the picture to draw."],
          [`^n${S}=${S}(?:179[0-6]|17[0-8]\\d|1[0-6]\\d\\d|\\d{1,3})${END}`, "Pick a picture number from 0 to 1796, like n = 5. There are 1,797 pictures, and Python counts from 0, so the last one is 1796."],
          [`^plt\\.imshow\\(${S}digits\\.images\\[${S}n${S}\\]`, 'The line plt.imshow(digits.images[n], cmap="gray_r") isn\'t there yet.'],
          [`^plt\\.title\\(.*digits\\.target\\[${S}n${S}\\]`, 'The line plt.title(f"label: {digits.target[n]}") isn\'t there yet.'],
          [`^plt\\.savefig\\(${S}["']digit\\.png["']${S}\\)`, 'The last line should be: plt.savefig("digit.png")'],
        ],
        bubble: "Make digit.py: hover your folder's name here, click New File, type digit.py. Then type the lines, pick a number, and press ⌘S",
        search: "matplotlib imshow digits",
      }),
      run({
        title: "See one digit",
        file: "digit.py",
        instructions: `${TYPE_IN_VSCODE} Then click **digit.png** in the file list: VS Code shows the picture.`,
        why: "This is all a model ever gets: 64 numbers. Seeing them as a picture tells you how hard the task is.",
        expect: "No words, just a moment. Then digit.png in the file list: 8 by 8 grey squares that make a blurry digit, with its label above. Try another n and run it again, if you like.",
        done: { kind: "file", path: "{project}/digit.png", newerThan: "{project}/digit.py", hint: `No new digit.png yet. ${RUN_ERROR}` },
        doneWhen: "digit.png shows the picture you picked.",
        look: "Each square is one pixel: a number from 0 (white) to 16 (black). Could you read the digit without its label? The model gets only these 64 numbers.",
      }),
    ],
  };
}

function modelMilestone(): NewMilestone {
  return {
    title: "Train your first model",
    goal: "Now a model learns from the pictures. It trains on most of them, then it's tested on pictures it never saw: that shows how often it reads a digit right. Then you find out why that test matters.",
    kind: "build",
    steps: [
      write({
        title: "Write model.py",
        file: "model.py",
        fresh: true,
        code: MODEL_PY,
        blanks: MODEL_PY_BLANKS,
        think: "Three blanks. `test_size` is the share of pictures kept aside for the test, from 0 to 1: keep 20%. `score()` takes pictures and their right answers: which ones show how the model does on pictures it never saw?",
        explain:
          "What each part does: `/ 16` turns each pixel (0 to 16) into a number from 0 to 1; `train_test_split` splits the pictures and answers into a training part and a test part; `LogisticRegression` is a simple model, and `fit` trains it; `score` is the share of pictures it gets right; `json.dump` saves that score in metrics.json. Indent the last line with 4 spaces.",
        why: "A model is only as good as its score on data it never saw. That is why the test pictures are kept aside before training.",
        expect: "Your lines in colour, with no ___ left, and the last one indented. The tab of model.py shows no white dot.",
        want: [
          [`^import json${END}`, "The first line should be: import json"],
          [`^from sklearn\\.datasets import load_digits${END}`, "The line from sklearn.datasets import load_digits isn't there yet."],
          [`^from sklearn\\.linear_model import LogisticRegression${END}`, "The line from sklearn.linear_model import LogisticRegression isn't there yet."],
          [`^from sklearn\\.model_selection import train_test_split${END}`, "The line from sklearn.model_selection import train_test_split isn't there yet."],
          [`^digits${S}=${S}load_digits\\(\\)`, "The line digits = load_digits() isn't there yet."],
          [`^X_train${S},${S}X_test${S},${S}y_train${S},${S}y_test${S}=${S}train_test_split\\(`, "The line X_train, X_test, y_train, y_test = train_test_split(…) isn't there yet."],
          [`test_size${S}=${S}0?\\.2${S}[,)]`, "test_size is a share from 0 to 1: 20% of the pictures is test_size=0.2."],
          [`^model${S}=${S}LogisticRegression\\(`, "The line model = LogisticRegression(max_iter=2000) isn't there yet."],
          [`^model\\.fit\\(${S}X_train${S},${S}y_train${S}\\)`, "The line model.fit(X_train, y_train) isn't there yet."],
          [`^accuracy${S}=${S}model\\.score\\(`, "The line accuracy = model.score(…) isn't there yet."],
          [`^accuracy${S}=${S}model\\.score\\(${S}X_test${S},${S}y_test${S}\\)`, "Score it on the pictures kept aside: model.score(X_test, y_test). Scoring on the training pictures is like testing a student on the exact questions they practised."],
          [`^print\\(${S}f["']Test accuracy`, 'The line print(f"Test accuracy: {accuracy:.3f}") isn\'t there yet.'],
          [WITH_OPEN, WITH_OPEN_HINT],
          [`^\\s+json\\.dump\\(`, "The last line, json.dump(…), should be indented under with open(…)."],
        ],
        bubble: "Make model.py: hover your folder's name here, click New File, type model.py. Then type the lines, fill in each ___, and press ⌘S",
        minutes: 5,
        search: "scikit-learn logistic regression train test split",
      }),
      run({
        title: "Train your first model",
        file: "model.py",
        why: "fit() is the training: the model adjusts its numbers until its answers on the training pictures are as right as it can make them.",
        expect: "One line, \"Test accuracy: 0.964\", after a second or two. (On some Macs numpy first prints lines with RuntimeWarning: they don't change the score.) metrics.json shows in the file list.",
        done: { kind: "file", path: "{project}/metrics.json", contains: "logistic regression", newerThan: "{project}/model.py", hint: `No score in metrics.json yet. ${RUN_ERROR}` },
        doneWhen: "metrics.json has the logistic regression's score.",
      }),
      write({
        title: "Experiment: score it on its training pictures",
        file: "model.py",
        fresh: false,
        code: TRAIN_SCORE,
        blanks: TRAIN_SCORE_BLANKS,
        think: "This time, score the model on the pictures it trained on: which pictures and answers are those?",
        explain: "Not indented: start at the left edge (press ⇧Tab, or delete the spaces VS Code keeps after the indented line).",
        why: "Comparing the two scores is how ML engineers check that a model learned the task, not just the pictures it was shown.",
        expect: "Two new lines at the end of model.py, not indented. The tab shows no white dot.",
        want: [
          [`^train_accuracy${S}=${S}model\\.score\\(`, "The line train_accuracy = model.score(…) isn't there yet, at the left edge."],
          [`^train_accuracy${S}=${S}model\\.score\\(${S}X_train${S},${S}y_train${S}\\)`, "This time, score it on the pictures it trained on: model.score(X_train, y_train)."],
          [`^print\\(${S}f["']Train accuracy`, 'The line print(f"Train accuracy: {train_accuracy:.3f}") isn\'t there yet.'],
        ],
        bubble: "In model.py, at the end, not indented: type the two lines and fill in the ___. Then press ⌘S",
        search: "train vs test accuracy overfitting",
      }),
      run({
        title: "Compare train and test",
        file: "model.py",
        why: "The test score is the honest one. The gap between the two shows how much the model learned by heart.",
        expect: "Two lines: \"Test accuracy: 0.964\", then \"Train accuracy: 0.987\".",
        done: { kind: "file", path: "{project}/metrics.json", contains: "logistic regression", newerThan: "{project}/model.py", hint: `Run model.py again, after your change. ${RUN_ERROR}` },
        doneWhen: "model.py ran after your change.",
      }),
    ],
  };
}

/** A step where the learner changes one setting in a file they wrote (an experiment). */
export function change(o: { title: string; file: string; line: string; instructions: string; why: string; expect: string; want: Line[]; bubble: string; search: string }): NewStep {
  return {
    title: o.title,
    instructions: `In VS Code, click **${o.file}** in the file list. ${o.instructions} ${SAVE}`,
    whyItMatters: o.why,
    doneWhen: `${o.file} has the change, saved.`,
    expect: o.expect,
    estimatedMinutes: 1,
    searchTerms: [o.search],
    check: lines(o.file, o.want),
    target: { name: "vscode.explorer" },
    bubble: o.bubble,
    copyText: o.line,
  };
}

type FileCheck = Extract<Check, { kind: "file" }>;
/** Run net.py, then plot.py: done when both wrote their file after the last change to net.py. */
const NET_AND_PLOT = ".venv/bin/python net.py && .venv/bin/python plot.py";
const RAN_NET: FileCheck = { kind: "file", path: "{project}/metrics.json", contains: "neural network", newerThan: "{project}/net.py", hint: 'metrics.json is from before your last change to net.py: run net.py again. An error? Read its last lines: the line number points into net.py.' };
const RAN_PLOT: FileCheck = { kind: "file", path: "{project}/loss.png", newerThan: "{project}/metrics.json", hint: "loss.png is older than your last run of net.py: run plot.py too. An error? Read its last lines: the line number points into your file." };
const RUN_BOTH = `${TYPE_IN_VSCODE} \`&&\` runs plot.py right after net.py. Then click **loss.png** in the file list to see the new curve.`;
const RUN_BOTH_BUBBLE = "In VS Code's terminal: click its empty line, type this and press Return. Then open loss.png";

function netMilestone(): NewMilestone {
  return {
    title: "Train a neural network",
    goal: "Next, a neural network, the kind of model behind most of today's AI. You work out its key parts yourself, train it, watch its loss on a chart, then change one setting at a time to see what it does.",
    kind: "build",
    steps: [
      write({
        title: "Get the data ready for PyTorch",
        file: "net.py",
        fresh: true,
        code: NET_DATA,
        blanks: NET_DATA_BLANKS,
        think: "The two blanks are in the split line: make it the same as in model.py. The pixels go from 0 to 16: what do you divide by so they go from 0 to 1? And what share of the pictures did model.py keep for the test?",
        explain:
          "New: `torch.manual_seed(0)` makes the random start the same each run, so your numbers match Gaide's; `torch.tensor` turns each table of numbers into a tensor, the kind of table PyTorch works with; `float32` is the kind of number a network uses.",
        why: "PyTorch works on tensors, not on pandas tables or numpy arrays. The same split as model.py makes the two scores fair to compare: both models are tested on the same pictures.",
        expect: "Your lines in colour, with no ___ left. The tab of net.py shows no white dot.",
        want: [
          [`^import json${END}`, "The first line should be: import json"],
          [`^import torch${END}`, "The line import torch isn't there yet."],
          [`^from torch import nn${END}`, "The line from torch import nn isn't there yet."],
          [`^from sklearn\\.datasets import load_digits${END}`, "The line from sklearn.datasets import load_digits isn't there yet."],
          [`^from sklearn\\.model_selection import train_test_split${END}`, "The line from sklearn.model_selection import train_test_split isn't there yet."],
          [`^torch\\.manual_seed\\(${S}0${S}\\)`, "The line torch.manual_seed(0) isn't there yet."],
          [`^digits${S}=${S}load_digits\\(\\)`, "The line digits = load_digits() isn't there yet."],
          [`^X_train${S},${S}X_test${S},${S}y_train${S},${S}y_test${S}=${S}train_test_split\\(`, "The line X_train, X_test, y_train, y_test = train_test_split(…) isn't there yet."],
          [`train_test_split\\(${S}digits\\.data${S}/${S}16(\\.0*)?${S},`, "The pixels go from 0 to 16. Divide by the number that makes them go from 0 to 1: digits.data / 16, as in model.py."],
          [`test_size${S}=${S}0?\\.2${S}[,)]`, "Keep the same share for the test as model.py: test_size=0.2 (20%). Other test pictures would make the two scores unfair to compare."],
          [`random_state${S}=${S}0\\b`, "Keep random_state=0, as in model.py: it picks the same test pictures each time."],
          [`^X_train${S}=${S}torch\\.tensor\\(${S}X_train${S},${S}dtype${S}=${S}torch\\.float32`, "The line X_train = torch.tensor(X_train, dtype=torch.float32) isn't there yet."],
          [`^X_test${S}=${S}torch\\.tensor\\(${S}X_test${S},${S}dtype${S}=${S}torch\\.float32`, "The line X_test = torch.tensor(X_test, dtype=torch.float32) isn't there yet."],
          [`^y_train${S}=${S}torch\\.tensor\\(${S}y_train${S}\\)`, "The line y_train = torch.tensor(y_train) isn't there yet."],
          [`^y_test${S}=${S}torch\\.tensor\\(${S}y_test${S}\\)`, "The last line should be: y_test = torch.tensor(y_test)"],
        ],
        bubble: "Make net.py: hover your folder's name here, click New File, type net.py. Then type the lines, fill in each ___, and press ⌘S",
        minutes: 5,
        search: "torch.tensor from numpy",
      }),
      write({
        title: "Write your network",
        file: "net.py",
        fresh: false,
        code: NET_MODEL,
        blanks: NET_MODEL_BLANKS,
        think: "A network is layers in a row. The first layer takes in the numbers of one picture: it is 8 by 8 pixels, so how many numbers is that? The last layer gives one score for each possible answer: how many digits are there?",
        explain:
          "What each part does: `nn.Linear(…, 32)` mixes the pixels into 32 new numbers, with weights it learns; `nn.ReLU()` keeps the positive ones; `nn.Linear(32, …)` turns those 32 into the scores; `CrossEntropyLoss` measures how wrong the scores are; `Adam` is the optimizer: it nudges the weights, `lr=0.01` (the learning rate) at a time.",
        why: "This is your neural network: two layers of weights that start random and get better with training. Its shape follows the data: what comes in (a picture) and what must come out (a score per digit).",
        expect: "Three new lines at the end of net.py, with no ___ left. The tab shows no white dot.",
        want: [
          [`^model${S}=${S}nn\\.Sequential\\(`, "The line model = nn.Sequential(…) isn't there yet."],
          [`nn\\.Linear\\(${S}64${S},`, "The first layer's first number is how many numbers come in for one picture. A picture is 8 by 8 pixels: how many numbers is that?"],
          [`nn\\.Linear\\(${S}\\d+${S},${S}10${S}\\)`, "The last layer's second number is how many scores come out: one for each digit, 0 to 9. How many digits is that?"],
          [`nn\\.Linear\\(${S}64${S},${S}(\\d+)${S}\\)[\\s\\S]*nn\\.Linear\\(${S}\\1${S},`, "The second layer takes in what the first one gives out: its first number must be the first layer's second number."],
          [`nn\\.ReLU\\(\\)`, "nn.ReLU() goes between the two Linear layers."],
          [`^loss_fn${S}=${S}nn\\.CrossEntropyLoss\\(\\)`, "The line loss_fn = nn.CrossEntropyLoss() isn't there yet."],
          [`^optimizer${S}=${S}torch\\.optim\\.Adam\\(${S}model\\.parameters\\(\\)`, "The line optimizer = torch.optim.Adam(model.parameters(), lr=0.01) isn't there yet."],
        ],
        bubble: "In net.py, at the end: type your network, the loss and the optimizer, and fill in each ___. Then press ⌘S",
        search: "pytorch nn.Sequential",
      }),
      write({
        title: "Write the training loop",
        file: "net.py",
        fresh: false,
        code: NET_LOOP,
        blanks: NET_LOOP_BLANKS,
        think: "Under each numbered comment goes one of these four lines, 4 spaces in. Put each where it fits: `loss.backward()`, `optimizer.step()`, `loss = loss_fn(model(X_train), y_train)`, `optimizer.zero_grad()`.",
        explain:
          "Indent the lines under `for` with 4 spaces (VS Code does it after the colon). `range(100)` goes 100 rounds over all the training pictures; `losses` keeps the loss of each round, to draw later; every 20 rounds it prints the loss.",
        why: "These four lines are how every neural network learns: guess, measure the mistake, work out the fix, apply it. Again and again. The order matters: each line needs what the one before it made.",
        expect: "The loop at the end of net.py, each of the four lines under its comment, indented. The tab shows no white dot.",
        want: [
          [`^losses${S}=${S}\\[${S}\\]`, "The line losses = [] isn't there yet: it goes before the for line, and keeps the loss of each round."],
          [`^for epoch in range\\(${S}100${S}\\)${S}:`, "The line for epoch in range(100): isn't there yet (with the colon at the end)."],
          [`^\\s+optimizer\\.zero_grad\\(\\)`, "optimizer.zero_grad() isn't there yet, indented under for."],
          [`^\\s+loss${S}=${S}loss_fn\\(${S}model\\(${S}X_train${S}\\)${S},${S}y_train${S}\\)`, "The line loss = loss_fn(model(X_train), y_train) isn't there yet, indented under for."],
          [`^\\s+loss\\.backward\\(\\)`, "loss.backward() isn't there yet, indented under for."],
          [`^\\s+optimizer\\.step\\(\\)`, "optimizer.step() isn't there yet, indented under for."],
          [`zero_grad\\(\\)[\\s\\S]*^\\s+loss${S}=${S}loss_fn`, "optimizer.zero_grad() comes first: it clears the last round's corrections before this round works out new ones."],
          [`^\\s+loss${S}=${S}loss_fn[\\s\\S]*loss\\.backward\\(\\)`, "loss.backward() works out the corrections from the loss, so the loss = … line must come before it."],
          [`loss\\.backward\\(\\)[\\s\\S]*optimizer\\.step\\(\\)`, "optimizer.step() applies the corrections that loss.backward() worked out, so step comes after backward."],
          [`^\\s+losses\\.append\\(${S}loss\\.item\\(\\)${S}\\)`, "The line losses.append(loss.item()) isn't there yet, indented under for."],
          [`^\\s+if epoch${S}%${S}20${S}==${S}0${S}:`, "The line if epoch % 20 == 0: isn't there yet, indented under for."],
          [`^\\s+print\\(`, 'The last line, print(f"epoch {epoch}: loss {loss.item():.3f}"), isn\'t there yet, indented under if.'],
        ],
        bubble: "In net.py, at the end: type the loop, and put the four lines under their comments. Then press ⌘S",
        minutes: 5,
        search: "pytorch zero_grad backward step",
      }),
      write({
        title: "Score your network",
        file: "net.py",
        fresh: false,
        code: NET_SCORE,
        blanks: NET_SCORE_BLANKS,
        think: "`model(X_test)` scores the test pictures, and `argmax(1)` picks the digit with the highest score. The blank is what to compare those guesses with: which of your variables holds the right answers for the test pictures?",
        explain:
          "Not indented: it runs once, after the loop. VS Code keeps the loop's indent on the new line, so first delete those spaces (or press ⇧Tab). `.mean()` is the share of answers that are right; `json.dump` saves it in metrics.json with the losses, in place of the first model's score.",
        why: "The same test as model.py, on the same pictures: now you can say which model is better. Saving the losses too lets you see how training went, not just where it ended.",
        expect: "Four new lines at the end of net.py, the first three not indented. The tab shows no white dot.",
        want: [
          [`^accuracy${S}=${S}\\(${S}model\\(${S}X_test${S}\\)\\.argmax\\(${S}1${S}\\)`, "The line accuracy = (model(X_test).argmax(1) == …).float().mean().item() isn't there yet, at the left edge."],
          [`argmax\\(${S}1${S}\\)${S}==${S}y_test${S}\\)`, "Compare with the right answers for the test pictures. model(X_test) scored the test pictures, so their answers are y_test (y_train holds the training pictures' answers)."],
          [`^print\\(${S}f["']Test accuracy`, 'The line print(f"Test accuracy: {accuracy:.3f}") isn\'t there yet.'],
          [WITH_OPEN, WITH_OPEN_HINT],
          [`^\\s+json\\.dump\\(`, "The last line, json.dump(…), should be indented under with open(…)."],
          [`["']neural network["']`, 'json.dump should save "model": "neural network".'],
          [`["']losses["']${S}:${S}losses\\b`, 'json.dump should also save "losses": losses, so you can draw them next.'],
        ],
        bubble: "In net.py, at the end, not indented: type the four lines that score your network, and fill in the ___. Then press ⌘S",
        search: "pytorch accuracy argmax",
      }),
      run({
        title: "Train your neural network",
        file: "net.py",
        why: "Training runs your loop 100 times. The loss going down means the network is getting less wrong.",
        expect: "Five loss lines, from about 2.3 down to about 0.07, then \"Test accuracy: 0.961\". It takes a few seconds.",
        done: { kind: "file", path: "{project}/metrics.json", contains: '"losses"', newerThan: "{project}/net.py", hint: `metrics.json doesn't have your network's run yet. ${RUN_ERROR}` },
        doneWhen: "metrics.json has the neural network's score and losses.",
      }),
      write({
        title: "Write plot.py",
        file: "plot.py",
        fresh: true,
        code: PLOT_PY,
        explain:
          "It draws the losses net.py saved. `json.load` reads metrics.json back; `plt.plot` draws one point per round and joins them; `xlabel` and `ylabel` name the axes; `savefig` saves the chart as loss.png. This is how ML engineers watch training: a chart of the loss after every run.",
        why: "Five printed numbers hide most of what happened. A chart of all 100 shows the shape of learning: fast at first, then slower.",
        expect: "Ten lines in colour. The tab of plot.py shows no white dot.",
        want: [
          [`^import json${END}`, "The first line should be: import json"],
          [`^import matplotlib\\.pyplot as plt${END}`, "The line import matplotlib.pyplot as plt isn't there yet."],
          [`^with open\\(${S}["']metrics\\.json["']${S}\\)${S}as f${S}:`, 'The line with open("metrics.json") as f: isn\'t there yet (with the colon at the end).'],
          [`^\\s+losses${S}=${S}json\\.load\\(${S}f${S}\\)\\[${S}["']losses["']${S}\\]`, 'The line losses = json.load(f)["losses"] isn\'t there yet, indented under with.'],
          [`^plt\\.plot\\(${S}losses${S}\\)`, "The line plt.plot(losses) isn't there yet, at the left edge."],
          [`^plt\\.xlabel\\(`, 'The line plt.xlabel("round") isn\'t there yet.'],
          [`^plt\\.ylabel\\(`, 'The line plt.ylabel("loss") isn\'t there yet.'],
          [`^plt\\.savefig\\(${S}["']loss\\.png["']${S}\\)`, 'The last line should be: plt.savefig("loss.png")'],
        ],
        bubble: "Make plot.py: hover your folder's name here, click New File, type plot.py. Then type the lines and press ⌘S",
        search: "matplotlib plot savefig",
      }),
      run({
        title: "See the loss curve",
        file: "plot.py",
        instructions: `${TYPE_IN_VSCODE} Then click **loss.png** in the file list: VS Code shows the chart.`,
        why: "The curve is the first thing to look at after any training run: it tells you whether the network learned, and whether it was done.",
        expect: "No words, just a moment. Then loss.png in the file list: a line that drops steeply over the first 30 rounds, then flattens out near 0. That shape is what learning looks like.",
        done: { ...RAN_PLOT, hint: `loss.png isn't there yet. ${RUN_ERROR}` },
        doneWhen: "loss.png shows your network's loss.",
        look: "Left to right is training, top to bottom is how wrong the network is. A steep drop at first: it learns the easy part fast. Then flat near 0: more rounds help less and less.",
      }),
      change({
        title: "Experiment: a much bigger learning rate",
        file: "net.py",
        line: LR_LINE,
        instructions: "Find the optimizer line, and change `lr=0.01` to `lr=1.0`: each nudge to the weights gets 100 times bigger.",
        why: "ML engineers learn what a setting does by changing just that one, and comparing. The learning rate is the first one they tune.",
        expect: "The optimizer line now ends in lr=1.0). The tab shows no white dot.",
        want: [[`^optimizer${S}=.*lr${S}=${S}1(\\.0*)?${S}\\)`, "In the optimizer line, change lr=0.01 to lr=1.0."]],
        bubble: "In net.py: change lr=0.01 to lr=1.0 in the optimizer line. Then press ⌘S",
        search: "learning rate too high",
      }),
      run({
        title: "Train with the big learning rate",
        file: "net.py",
        command: NET_AND_PLOT,
        instructions: RUN_BOTH,
        bubble: RUN_BOTH_BUBBLE,
        why: "The same network, the same pictures, one setting changed: whatever changes in the result comes from that setting.",
        expect: "The printed losses stay near 2.3, no better than at the start, and Test accuracy is about 0.08. Open loss.png: it shows what the printout hid, a spike above 100 early on.",
        done: { kind: "all", checks: [RAN_NET, RAN_PLOT] },
        doneWhen: "net.py and plot.py ran after your change.",
        look: "Look at the numbers on the left edge: a spike far above where the first curve started. Each step was too big, so the weights jumped past the answer and the loss never came back down.",
      }),
      change({
        title: "Experiment: fewer rounds",
        file: "net.py",
        line: ROUNDS_LINES,
        instructions: "First put the learning rate back: `lr=1.0` to `lr=0.01`. Then, in the for line, change `range(100)` to `range(10)`: 10 rounds of training instead of 100.",
        why: "How long to train is the other setting every ML engineer tunes. Too short, and the network hasn't finished learning.",
        expect: "lr=0.01 again, and for epoch in range(10):. The tab shows no white dot.",
        want: [
          [`^optimizer${S}=.*lr${S}=${S}0?\\.01${S}\\)`, "First, put the learning rate back: lr=0.01 in the optimizer line."],
          [`^for epoch in range\\(${S}10${S}\\)${S}:`, "In the for line, change range(100) to range(10)."],
        ],
        bubble: "In net.py: put lr back to 0.01, and change range(100) to range(10). Then press ⌘S",
        search: "how many epochs to train",
      }),
      run({
        title: "Train for 10 rounds",
        file: "net.py",
        command: NET_AND_PLOT,
        instructions: RUN_BOTH,
        bubble: RUN_BOTH_BUBBLE,
        why: "Same network, same learning rate, only fewer rounds: this shows how much of the score comes from training longer.",
        expect: "One loss line, \"epoch 0: loss 2.325\", then Test accuracy about 0.825. loss.png: a short line, still going down at its end.",
        done: { kind: "all", checks: [RAN_NET, RAN_PLOT] },
        doneWhen: "net.py and plot.py ran after your change.",
        look: "Short, and still going down at its right end: the network was still learning when training stopped. That's why it scores lower than with 100 rounds.",
      }),
      {
        ...run({
          title: "Back to 100 rounds",
          file: "net.py",
          command: NET_AND_PLOT,
          instructions: `In net.py, change \`range(10)\` back to \`range(100)\` and press ⌘S. Then: ${RUN_BOTH}`,
          bubble: "In net.py: range(10) back to range(100), ⌘S. Then in VS Code's terminal, type this and press Return",
          why: "You keep the settings that worked best. That's the loop of ML work: change one thing, measure, keep what helps.",
          expect: "Five loss lines again, Test accuracy 0.961, and the smooth curve in loss.png.",
          done: {
            kind: "all",
            checks: [{ kind: "file", path: "{project}/net.py", contains: `^for epoch in range\\(${S}100${S}\\)${S}:`, hint: "In net.py, change range(10) back to range(100), and press ⌘S." }, RAN_NET, RAN_PLOT],
          },
          doneWhen: "net.py trains for 100 rounds again, and ran after the change.",
          look: "The same curve as your first run: the same steep drop, then flat. Put it next to the other runs: one setting changed each time, and you can see what it did.",
        }),
        estimatedMinutes: 2,
      },
      write({
        title: "Find its mistakes",
        file: "net.py",
        fresh: false,
        code: MISTAKES,
        blanks: MISTAKES_BLANKS,
        think: "`wrong` should hold the test pictures it got wrong: where its guess and the right answer differ. Your score line uses `==` to find the ones it got right. What goes in the blank?",
        explain:
          "First, at the top of net.py, under `from torch import nn`, add `import matplotlib.pyplot as plt`. Then, at the end, not indented: `nonzero()` gives the place of each wrong picture; `plt.subplots(1, 6)` makes a row of 6 small drawings; the loop draws one wrong picture in each, titled with its guess, then the right answer.",
        why: "A score says how often the model is wrong. Looking at the mistakes says why: some are hard even for a person, some show what the model hasn't learned.",
        expect: "The import at the top, and the new lines at the end of net.py. The tab shows no white dot.",
        want: [
          [`^import matplotlib\\.pyplot as plt${END}`, "At the top of net.py, under from torch import nn, add: import matplotlib.pyplot as plt"],
          [`^guesses${S}=${S}model\\(${S}X_test${S}\\)\\.argmax\\(${S}1${S}\\)`, "The line guesses = model(X_test).argmax(1) isn't there yet, at the left edge."],
          [`^wrong${S}=${S}\\(${S}guesses${S}!=${S}y_test${S}\\)\\.nonzero\\(\\)`, "== keeps the pictures it got right. You want the ones where the guess and the answer differ: Python writes \"not equal\" as !=."],
          [`^print\\(${S}f["']Wrong`, 'The line print(f"Wrong: {len(wrong)} of {len(y_test)} test pictures") isn\'t there yet.'],
          [`^fig${S},${S}axes${S}=${S}plt\\.subplots\\(`, "The line fig, axes = plt.subplots(1, 6, figsize=(9, 2)) isn't there yet."],
          [`^for ax${S},${S}i in zip\\(${S}axes${S},${S}wrong${S}\\)${S}:`, "The line for ax, i in zip(axes, wrong): isn't there yet (with the colon at the end)."],
          [`^\\s+ax\\.imshow\\(${S}X_test\\[${S}i${S}\\]\\.reshape\\(${S}8${S},${S}8${S}\\)`, 'The line ax.imshow(X_test[i].reshape(8, 8), cmap="gray_r") isn\'t there yet, indented under for.'],
          [`^\\s+ax\\.set_title\\(`, "The line ax.set_title(…) isn't there yet, indented under for."],
          [`^\\s+ax\\.axis\\(${S}["']off["']${S}\\)`, 'The line ax.axis("off") isn\'t there yet, indented under for.'],
          [`^plt\\.savefig\\(${S}["']mistakes\\.png["']${S}\\)`, 'The last line, plt.savefig("mistakes.png"), isn\'t there yet, at the left edge.'],
        ],
        bubble: "In net.py: add the import at the top, then the new lines at the end, and fill in the ___. Then press ⌘S",
        minutes: 5,
        search: "pytorch misclassified examples plot",
      }),
      run({
        title: "See its mistakes",
        file: "net.py",
        instructions: `${TYPE_IN_VSCODE} Then click **mistakes.png** in the file list.`,
        why: "Every ML engineer looks at the mistakes after the score: they show what to try next.",
        expect: "The loss lines and Test accuracy 0.961 as before, then \"Wrong: 14 of 360 test pictures\". mistakes.png: six digits, each titled with the network's guess, then the right answer. Some are hard to read even for you.",
        done: { kind: "file", path: "{project}/mistakes.png", newerThan: "{project}/net.py", hint: `No new mistakes.png yet. ${RUN_ERROR}` },
        doneWhen: "mistakes.png shows the network's mistakes.",
        look: "Each title is the network's guess, then the right answer. Would you have got each one right? A mistake that looks like the wrong digit is a hard picture. One that's easy for you shows something the network hasn't learned.",
      }),
    ],
  };
}

// ---------- find the bug: code that runs, and a network that doesn't learn ----------

/** What the card says Gaide does (its "Do it for me"). The bug itself isn't named anywhere the learner sees first. */
export const PLANT_BUG = "Gaide copies net.py to buggy.py, without its comments, and hides one bug in it";

/**
 * Run by the project's Python, in the project folder: buggy.py is net.py without its comments (they say what each line
 * is for), with optimizer.zero_grad() moved to between backward() and step(). It runs without an error, and every
 * round's corrections are wiped out just before they are applied: the loss stays at 2.325, the score falls to 5.3%.
 */
export const PLANT_BUG_PY = [
  "import re, sys",
  'src = open("net.py").read().split("\\n")',
  'out = [l for l in src if not re.match(r"^\\s*#", l)]',
  'z = [i for i, l in enumerate(out) if re.match(r"^\\s+optimizer\\.zero_grad\\(\\)", l)]',
  "if len(z) != 1: sys.exit('net.py needs its optimizer.zero_grad() line, once')",
  "line = out.pop(z[0])",
  'b = [i for i, l in enumerate(out) if re.match(r"^\\s+loss\\.backward\\(\\)", l)]',
  "if len(b) != 1: sys.exit('net.py needs its loss.backward() line, once')",
  "out.insert(b[0] + 1, line)",
  'open("buggy.py", "w").write("\\n".join(out))',
].join("\n");

/** The loop as buggy.py has it (the card), and as it should be (after "Show me"). */
export const BUGGY_LOOP = NET_LOOP.split("\n")
  .filter((l) => !/^\s*#/.test(l) && !/zero_grad/.test(l))
  .join("\n")
  .replace("    loss.backward()", "    loss.backward()\n    optimizer.zero_grad()");
export const FIXED_LOOP = NET_LOOP.split("\n").filter((l) => !/^\s*#/.test(l)).join("\n");

const RAN_BUGGY: FileCheck = { kind: "file", path: "{project}/metrics.json", contains: '"losses"', newerThan: "{project}/buggy.py", hint: `metrics.json is older than buggy.py: run it. ${RUN_ERROR}` };

function bugMilestone(): NewMilestone {
  return {
    title: "Find the bug",
    goal: "Most ML bugs don't stop Python with an error: the code runs, and the model just doesn't learn. Gaide hides one such bug in a copy of your network. You find it the way ML engineers do: run it, read the numbers, then read the code.",
    kind: "build",
    steps: [
      {
        title: "Gaide hides a bug",
        instructions: "Click **Do it for me**. Gaide copies your net.py to a new file, buggy.py, takes out the comments, and changes one thing. buggy.py still runs without an error. Don't look for the change yet: first, run it.",
        whyItMatters: "A bug that stops Python is easy: it tells you the line. A bug that runs is the hard kind, and the usual kind in ML.",
        doneWhen: "buggy.py is in your project.",
        expect: "buggy.py shows in VS Code's file list.",
        estimatedMinutes: 1,
        searchTerms: ["debugging neural network not learning"],
        check: { kind: "file", path: "{project}/buggy.py", hint: "buggy.py isn't there yet. Click Do it for me." },
        target: { name: "vscode.explorer" },
        bubble: "Gaide hides one bug in a copy of your network. Click Do it for me",
        copyText: PLANT_BUG,
      },
      run({
        title: "Run buggy.py",
        file: "buggy.py",
        why: "Run it before you read it: the numbers tell you what kind of bug to look for.",
        expect: "No error. Five loss lines, all the same, 2.325, Test accuracy about 0.05 (worse than guessing), and \"Wrong: 341 of 360\".",
        done: RAN_BUGGY,
        doneWhen: "buggy.py ran.",
      }),
      write({
        title: "Find and fix the bug",
        file: "buggy.py",
        fresh: false,
        where: "In VS Code, click **buggy.py** in the file list and find its training loop.",
        code: FIXED_LOOP,
        blanks: BUGGY_LOOP,
        think: "The loss never moved, so the weights never changed. The card shows buggy.py's loop. Which line applies the corrections? Does anything wipe them out before it runs? Fix buggy.py itself.",
        explain: "Don't add lines: one line is in the wrong place. Your loop in net.py is right, if you want to compare.",
        why: "Reading the numbers first told you where to look: a loss that doesn't move means the weights don't change, so the bug is in the four training lines.",
        expect: "The four training lines of buggy.py in the right order. The tab shows no white dot.",
        want: [
          [`^\\s+optimizer\\.zero_grad\\(\\)`, "optimizer.zero_grad() should still be in buggy.py's loop: move it, don't delete it."],
          [`zero_grad\\(\\)[\\s\\S]*^\\s+loss${S}=${S}loss_fn`, "The loss doesn't move: the weights never change. step() applies what backward() worked out. Look at what runs between those two lines."],
          [`^\\s+loss${S}=${S}loss_fn[\\s\\S]*loss\\.backward\\(\\)`, "loss.backward() works out the corrections from the loss, so the loss = … line must come before it."],
          [`loss\\.backward\\(\\)[\\s\\S]*optimizer\\.step\\(\\)`, "optimizer.step() applies the corrections that loss.backward() worked out, so step comes after backward."],
        ],
        bubble: "In buggy.py: find the line in the wrong place in the loop, and move it. Then press ⌘S",
        minutes: 5,
        search: "pytorch zero_grad order",
      }),
      run({
        title: "Run the fixed copy",
        file: "buggy.py",
        why: "A fix isn't done until the numbers say so.",
        expect: "The loss falls again, from 2.325 to about 0.07, and Test accuracy is 0.961, the same as net.py.",
        done: { ...RAN_BUGGY, contains: '"accuracy": 0\\.9', hint: "Still not learning, or not run since your fix? Run buggy.py again. If the loss still stays at 2.325, look at the order of the four lines." },
        doneWhen: "buggy.py learns again: about 96%.",
      }),
    ],
  };
}

/** The README the learner writes: a heading for each part, the words their own. */
export const README_MD = `# Reading handwritten digits

## The data
___

## Why I kept test pictures aside
___

## What my network learned, and how
___

## What my experiments showed
___`;

const README_PARTS = {
  data: "The data",
  test: "Why I kept test pictures aside",
  net: "What my network learned, and how",
  exp: "What my experiments showed",
};

/** One part of README.md: there, long enough, and (`says`) the key idea, in any words from a set. */
function part(heading: string, minWords: number, says: [pattern: string, hint: string][]): Check[] {
  const p = "{project}/README.md";
  return [
    { kind: "file", path: p, section: heading, hint: `README.md has no "## ${heading}" heading yet. Keep the headings as they are, and write under each.` },
    { kind: "file", path: p, section: heading, minWords, hint: `Under "${heading}", write a few sentences of your own, in place of the ___ (${minWords} words or more).` },
    ...says.map(([contains, hint]): Check => ({ kind: "file", path: p, section: heading, contains, hint })),
  ];
}

/** Checks of what the learner wrote, in plain code: each part long enough, with its key idea. Hints ask; they don't tell. */
function readmeCheck(): Check {
  const checks: Check[] = [
    { kind: "file", path: "{project}/README.md", hint: "README.md isn't in your project folder yet. In VS Code's file list, make it under your folder's name; if it's open, press ⌘S." },
    ...part(README_PARTS.data, 15, [["\\b(1[,.]?[78]\\d\\d|8 ?(by|x|×) ?8|64|eight by eight|thousand)\\b", `Under "The data", say how big it is: how many pictures, and how many pixels each. Your look.py run printed (1797, 65).`]]),
    ...part(README_PARTS.test, 15, [
      [
        "never (saw|seen)|not seen|unseen|(had|has|have)n'?t seen|didn'?t see|new (pictures|data|images|digits|handwriting|ones)|by heart|memori[sz]|overfit|honest|cheat|fair|generali[sz]|real world",
        "Why keep pictures aside? Your experiment got 98.7% on the training pictures and 96.4% on the others. Which score tells you how it does on handwriting it never saw?",
      ],
    ]),
    ...part(README_PARTS.net, 20, [
      ["\\bloss\\b|how wrong|mistake|error", `Under "${README_PARTS.net}": how does the network know how wrong its guesses are? Name what training makes smaller.`],
      ["weight|nudge|adjust|updat|backward|gradient|step|correct", "And what changes each round to make it less wrong? Think of the four lines in your loop."],
    ]),
    ...part(README_PARTS.exp, 20, [
      ["learning rate|\\blr\\b", `Under "${README_PARTS.exp}", say what the big learning rate (lr=1.0) did.`],
      ["overs?hoot|too (big|large|high|fast)|jump|bounc|unstable|diverg|spike|worse|fail|(didn'?t|did not|never) learn|random|8(\\.1)? ?%|0\\.08", "You named the learning rate: now say why 1.0 failed. What did loss.png show, and what was the score?"],
      ["\\b(rounds?|epochs?)\\b", "And what did training for only 10 rounds do? Was the loss done falling?"],
    ]),
  ];
  const groups: Check[] = [];
  for (let i = 0; i < checks.length; i += 6) groups.push({ kind: "all", checks: checks.slice(i, i + 6) });
  return { kind: "all", checks: groups };
}

function saveMilestone(): NewMilestone {
  return {
    title: "Explain it, then save it",
    goal: "Last, you explain your project in your own words, in README.md, the file every project on GitHub opens with. Then you save it all in Git.",
    kind: "build",
    steps: [
      {
        title: "Explain your project in README.md",
        instructions: `${NEW_FILE("README.md")} Copy the headings from Gaide, then write a few sentences of your own under each, in place of the ___. Write it for a friend who knows no ML. Gaide checks that each part has its key idea, and asks a question when one is missing. ${SAVE}`,
        whyItMatters: "If you can explain it, you understood it, and you'll remember it. A clear README is also what anyone looking at your project reads first.",
        doneWhen: "Each part of README.md has a few sentences with its key idea, saved.",
        expect: "Four parts, each with your own sentences under its heading, no ___ left. The tab of README.md shows no white dot.",
        estimatedMinutes: 10,
        searchTerms: ["how to write a README"],
        check: readmeCheck(),
        target: { name: "vscode.explorer" },
        bubble: "Make README.md: hover your folder's name here, click New File, type README.md. Then write your own words under each heading",
        copyText: README_MD,
        think: "Write each part in your own words, as if to a friend who knows no ML. No need to be perfect: Gaide says when a part is missing its key idea.",
      },
      {
        title: "Save your project in Git",
        instructions: `${TYPE_IN_VSCODE} \`git add .\` picks every file (not .venv: .gitignore leaves it out); \`git commit -m\` saves them, with a short message for later.`,
        whyItMatters: "A commit is a save point. Later you can see what changed, and go back to this version if a change makes things worse.",
        doneWhen: "Your project has its first commit.",
        expect: "A line with your message and a short code, then how many files changed and their names: look.py, model.py, net.py and the rest. No .venv.",
        estimatedMinutes: 1,
        searchTerms: ["git add commit"],
        check: withTools({
          kind: "git",
          is: "hasCommits",
          hint: 'No commit yet. If Git said "Please tell me who you are", type git config --global user.name "Your Name" and git config --global user.email "you@example.com", then commit again.',
        }),
        target: { name: "vscode.panel.terminal" },
        bubble: RUN_BUBBLE,
        copyText: 'git add . && git commit -m "My first ML project"',
      },
    ],
  };
}

/** The whole starter project, ready for the database. */
export function starterMilestones(): NewMilestone[] {
  return [starterSetup(), lookMilestone(), modelMilestone(), netMilestone(), bugMilestone(), saveMilestone()];
}
