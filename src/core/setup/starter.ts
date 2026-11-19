// The starter project (PRD §5.1): every learner's first ML project, fully scripted, no AI. It reads handwritten
// digits from the small dataset that ships with scikit-learn (1,797 pictures of 8 by 8 pixels: nothing to download).
// The learner types every line: pandas to look at the data, scikit-learn for a first model, PyTorch for a first neural
// network, then Git to save it. Each step says what to type, what shows after, and has a check of the code in plain code.
//
// Setup is one approval: one line installs Python 3.12 and the ML tools in the project's .venv, with uv (no password,
// no admin rights). The numbers in the steps come from real runs of this exact code (PLAN.md, "The starter project").
import type { Check, ProjectIdea, Profile } from "../../shared/plan.ts";
import type { NewMilestone, NewStep } from "../db.ts";
import { AFTER_AI, BEFORE_AI, PASTE, withTools } from "./milestone0.ts";
import { OPEN_IN_EDITOR } from "./start.ts";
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

/** The packages the starter and the next projects use. */
export const ML_PACKAGES = ["jupyter", "pandas", "scikit-learn", "torch", "matplotlib"];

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

export const ML_TOOLS: NewStep = {
  title: "Install Python and the ML tools",
  instructions: `In Terminal, ${PASTE}. Or let Gaide run it: one approval does all of it. It gets Python 3.12 for this project (no password), then installs Jupyter, pandas, scikit-learn, PyTorch and matplotlib into .venv, your project's own Python. It takes 1 to 3 minutes.`,
  whyItMatters: "These are the tools of ML: pandas for tables, scikit-learn for classic models, PyTorch for neural networks, Jupyter for notebooks. In .venv they don't touch anything else on your Mac.",
  doneWhen: "Python 3.10 or newer, PyTorch, scikit-learn, pandas and Jupyter are in .venv.",
  expect: "Lines about downloading (PyTorch is the big one, about 70 MB), then \"Installed\" and a list of packages with + in front. Then up to a minute with nothing new: Python loads the tools once, so your first run is fast. The file list gets requirements.txt and .gitignore.",
  estimatedMinutes: 3,
  searchTerms: ["python venv pip install torch"],
  check: {
    kind: "all",
    checks: [
      { kind: "command", argv: [".venv/bin/python", "--version"], cwd: "project", minVersion: "3.10.0", hint: "Python isn't in .venv yet. Run the line (or let Gaide run it), then wait until it ends." },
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

/** Milestone 0 for the starter: no coding AI and no GitHub account. Steps whose tool is there already tick off by themselves. */
function starterSetup(): NewMilestone {
  const before = BEFORE_AI.filter((s) => !(s.check.kind === "http" && s.check.url.includes("api.github.com")));
  return {
    title: "Get your Mac ready",
    goal: "By the end of this milestone you'll have VS Code, Git, Python and the ML tools installed, and a project folder open in VS Code.",
    kind: "setup",
    steps: [...before, ...AFTER_AI, ML_TOOLS, OPEN_IN_EDITOR, PYTHON_EXTENSION].map((s) => ({ ...s })),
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

export const NET_LOOP = `for epoch in range(100):
    optimizer.zero_grad()
    loss = loss_fn(model(X_train), y_train)
    loss.backward()
    optimizer.step()
    if epoch % 20 == 0:
        print(f"epoch {epoch}: loss {loss.item():.3f}")`;

export const NET_SCORE = `accuracy = (model(X_test).argmax(1) == y_test).float().mean().item()
print(f"Test accuracy: {accuracy:.3f}")
with open("metrics.json", "w") as f:
    json.dump({"model": "neural network", "accuracy": accuracy}, f)`;

/** One line that must be in the file: a pattern (spaces may differ), and what to say while it isn't. */
type Line = [pattern: string, hint: string];

/**
 * Last, once every line is there: Python can read the file (py_compile only reads it, it runs nothing). A bracket or
 * quote left open, or a line indented by mistake, stops it, and the learner hears it now rather than from the run.
 * Without a .venv (the install step was skipped) there's no Python to ask: then it doesn't hold the step up.
 */
function compiles(file: string): Check {
  return {
    kind: "any",
    checks: [
      { kind: "command", argv: [".venv/bin/python", "-m", "py_compile", file], cwd: "project", hint: `Python can't read ${file} yet: look for a ( [ { or quote that isn't closed, or a line indented by mistake. Then press ⌘S.` },
      { kind: "file", path: "{project}/.venv/bin/python", exists: false },
    ],
  };
}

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
function write(o: { title: string; file: string; fresh: boolean; code: string; explain: string; why: string; expect: string; want: Line[]; bubble: string; minutes?: number; search: string }): NewStep {
  return {
    title: o.title,
    instructions: `${o.fresh ? NEW_FILE(o.file) : `In VS Code, click **${o.file}** in the file list and click at the end of its last line. Press Return twice.`} Type the lines yourself. ${o.explain} ${SAVE}`,
    whyItMatters: o.why,
    doneWhen: `${o.file} has the lines, saved.`,
    expect: o.expect,
    estimatedMinutes: o.minutes ?? 3,
    searchTerms: [o.search],
    check: lines(o.file, o.want),
    target: { name: "vscode.explorer" },
    bubble: o.bubble,
    copyText: o.code,
  };
}

const TYPE_IN_VSCODE = "In VS Code, click **Terminal** in the panel at the bottom (no panel? in the menu bar, choose **Terminal** → **New Terminal**), click the empty line under it, type the command and press Return.";
const RUN_BUBBLE = "In VS Code's terminal (the bottom panel): click its empty line, type this and press Return";
/** Said before the run too (nothing printed yet), so it starts with "If". Plain python has no pandas: the usual slip. */
const RUN_ERROR = 'If it stopped with an error, read its last lines: the line number points into your file. "No module named"? Start the command with .venv/bin/python.';

/** Running one of the learner's files. Done when the file it writes is there (it is written last, so the run got to the end). */
function run(o: { title: string; file: string; why: string; expect: string; done: Check; doneWhen: string }): NewStep {
  return {
    title: o.title,
    instructions: `${TYPE_IN_VSCODE} \`.venv/bin/python\` is your project's own Python, with the ML tools in it.`,
    whyItMatters: o.why,
    doneWhen: o.doneWhen,
    expect: o.expect,
    estimatedMinutes: 1,
    searchTerms: [`run python file ${o.file}`],
    check: o.done,
    target: { name: "vscode.panel.terminal" },
    bubble: RUN_BUBBLE,
    copyText: `.venv/bin/python ${o.file}`,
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
    goal: "By the end of this milestone you'll have loaded 1,797 pictures of digits into a pandas table, and seen how many there are of each.",
    kind: "build",
    steps: [
      write({
        title: "Write look.py",
        file: "look.py",
        fresh: true,
        code: LOOK_PY,
        explain:
          "What each part does: `load_digits()` gives the pictures, each 8 by 8 pixels, as 64 numbers; `pd.DataFrame` puts them in a table, one row per picture; `df[\"label\"]` adds the right answer (the digit) as the last column; `df.shape` is the table's size; `value_counts()` counts each digit; `to_csv` saves the table as a file.",
        why: "Every ML project starts by looking at the data: how much there is, what one example looks like, and whether each answer comes up about as often.",
        expect: "Your nine lines in colour (VS Code knows Python). The tab of look.py shows no white dot.",
        want: [
          [`^import pandas as pd${END}`, "The first line should be: import pandas as pd"],
          [`^from sklearn\\.datasets import load_digits${END}`, "Line 2 should be: from sklearn.datasets import load_digits"],
          [`^digits${S}=${S}load_digits\\(\\)`, "The line digits = load_digits() isn't there yet."],
          [`^df${S}=${S}pd\\.DataFrame\\(${S}digits\\.data${S}\\)`, "The line df = pd.DataFrame(digits.data) isn't there yet."],
          [`^df\\[${S}["']label["']${S}\\]${S}=${S}digits\\.target`, 'The line df["label"] = digits.target isn\'t there yet.'],
          [`^print\\(${S}df\\.shape${S}\\)`, "The line print(df.shape) isn't there yet."],
          [`^print\\(${S}df\\[${S}["']label["']${S}\\]\\.value_counts\\(\\)`, 'The line print(df["label"].value_counts().sort_index()) isn\'t there yet.'],
          [`^df\\.to_csv\\(${S}["']digits\\.csv["']`, 'The last line should be: df.to_csv("digits.csv", index=False)'],
        ],
        bubble: "Make look.py: hover your folder's name here, click New File, type look.py. Then type the lines and press ⌘S",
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
    ],
  };
}

function modelMilestone(): NewMilestone {
  return {
    title: "Train your first model",
    goal: "By the end of this milestone you'll have trained a scikit-learn model on the digits, and seen its score on pictures it never saw.",
    kind: "build",
    steps: [
      write({
        title: "Write model.py",
        file: "model.py",
        fresh: true,
        code: MODEL_PY,
        explain:
          "What each part does: `/ 16` turns each pixel (0 to 16) into a number from 0 to 1; `train_test_split` keeps 20% of the pictures aside for the test; `LogisticRegression` is a simple model, and `fit` trains it on the other 80%; `score` is the share of test pictures it gets right; `json.dump` saves that score in metrics.json. Indent the last line with 4 spaces.",
        why: "A model is only as good as its score on data it never saw. That is why the test pictures are kept aside before training.",
        expect: "Your lines in colour, with the last one indented. The tab of model.py shows no white dot.",
        want: [
          [`^import json${END}`, "The first line should be: import json"],
          [`^from sklearn\\.datasets import load_digits${END}`, "The line from sklearn.datasets import load_digits isn't there yet."],
          [`^from sklearn\\.linear_model import LogisticRegression${END}`, "The line from sklearn.linear_model import LogisticRegression isn't there yet."],
          [`^from sklearn\\.model_selection import train_test_split${END}`, "The line from sklearn.model_selection import train_test_split isn't there yet."],
          [`^digits${S}=${S}load_digits\\(\\)`, "The line digits = load_digits() isn't there yet."],
          [`^X_train${S},${S}X_test${S},${S}y_train${S},${S}y_test${S}=${S}train_test_split\\(`, "The line X_train, X_test, y_train, y_test = train_test_split(…) isn't there yet."],
          [`^model${S}=${S}LogisticRegression\\(`, "The line model = LogisticRegression(max_iter=2000) isn't there yet."],
          [`^model\\.fit\\(${S}X_train${S},${S}y_train${S}\\)`, "The line model.fit(X_train, y_train) isn't there yet."],
          [`^accuracy${S}=${S}model\\.score\\(${S}X_test${S},${S}y_test${S}\\)`, "The line accuracy = model.score(X_test, y_test) isn't there yet."],
          [`^print\\(${S}f["']Test accuracy`, 'The line print(f"Test accuracy: {accuracy:.3f}") isn\'t there yet.'],
          [WITH_OPEN, WITH_OPEN_HINT],
          [`^\\s+json\\.dump\\(`, "The last line, json.dump(…), should be indented under with open(…)."],
        ],
        bubble: "Make model.py: hover your folder's name here, click New File, type model.py. Then type the lines and press ⌘S",
        minutes: 4,
        search: "scikit-learn logistic regression train test split",
      }),
      run({
        title: "Train your first model",
        file: "model.py",
        why: "fit() is the training: the model adjusts its numbers until its answers on the training pictures are as right as it can make them.",
        expect: "One line, \"Test accuracy: 0.964\", after a second or two. (On some Macs numpy first prints lines with RuntimeWarning: they don't change the score.) metrics.json shows in the file list.",
        done: { kind: "file", path: "{project}/metrics.json", contains: "logistic regression", hint: `No score in metrics.json yet. ${RUN_ERROR}` },
        doneWhen: "metrics.json has the logistic regression's score.",
      }),
    ],
  };
}

function netMilestone(): NewMilestone {
  return {
    title: "Train a neural network",
    goal: "By the end of this milestone you'll have written and trained your first neural network in PyTorch, and compared it with your first model.",
    kind: "build",
    steps: [
      write({
        title: "Get the data ready for PyTorch",
        file: "net.py",
        fresh: true,
        code: NET_DATA,
        explain:
          "The same data and the same split as model.py. New: `torch.manual_seed(0)` makes the random start the same each run, so your score matches the one Gaide expects; `torch.tensor` turns each table of numbers into a tensor, the kind of table PyTorch works with; `float32` is the kind of number a network uses.",
        why: "PyTorch works on tensors, not on pandas tables or numpy arrays. Using the same split as model.py makes the two scores fair to compare.",
        expect: "Your lines in colour. The tab of net.py shows no white dot.",
        want: [
          [`^import json${END}`, "The first line should be: import json"],
          [`^import torch${END}`, "The line import torch isn't there yet."],
          [`^from torch import nn${END}`, "The line from torch import nn isn't there yet."],
          [`^from sklearn\\.datasets import load_digits${END}`, "The line from sklearn.datasets import load_digits isn't there yet."],
          [`^from sklearn\\.model_selection import train_test_split${END}`, "The line from sklearn.model_selection import train_test_split isn't there yet."],
          [`^torch\\.manual_seed\\(${S}0${S}\\)`, "The line torch.manual_seed(0) isn't there yet."],
          [`^digits${S}=${S}load_digits\\(\\)`, "The line digits = load_digits() isn't there yet."],
          [`^X_train${S},${S}X_test${S},${S}y_train${S},${S}y_test${S}=${S}train_test_split\\(${S}digits\\.data${S}/${S}16`, "The split should be the same as in model.py: train_test_split(digits.data / 16, …)."],
          [`^X_train${S}=${S}torch\\.tensor\\(${S}X_train${S},${S}dtype${S}=${S}torch\\.float32`, "The line X_train = torch.tensor(X_train, dtype=torch.float32) isn't there yet."],
          [`^X_test${S}=${S}torch\\.tensor\\(${S}X_test${S},${S}dtype${S}=${S}torch\\.float32`, "The line X_test = torch.tensor(X_test, dtype=torch.float32) isn't there yet."],
          [`^y_train${S}=${S}torch\\.tensor\\(${S}y_train${S}\\)`, "The line y_train = torch.tensor(y_train) isn't there yet."],
          [`^y_test${S}=${S}torch\\.tensor\\(${S}y_test${S}\\)`, "The last line should be: y_test = torch.tensor(y_test)"],
        ],
        bubble: "Make net.py: hover your folder's name here, click New File, type net.py. Then type the lines and press ⌘S",
        minutes: 4,
        search: "torch.tensor from numpy",
      }),
      write({
        title: "Write your network",
        file: "net.py",
        fresh: false,
        code: NET_MODEL,
        explain:
          "What each part does: `nn.Linear(64, 32)` takes the 64 pixels and mixes them into 32 new numbers, with weights it learns; `nn.ReLU()` keeps the positive ones; `nn.Linear(32, 10)` gives one score for each digit; `CrossEntropyLoss` measures how wrong the scores are; `Adam` is the optimizer: it nudges the weights, `lr=0.01` at a time.",
        why: "This is your neural network: two layers of weights that start random and get better with training.",
        expect: "Three new lines at the end of net.py. The tab shows no white dot.",
        want: [
          [`^model${S}=${S}nn\\.Sequential\\(`, "The line model = nn.Sequential(…) isn't there yet."],
          [`nn\\.Linear\\(${S}64${S},${S}32${S}\\)`, "The first layer should be nn.Linear(64, 32): 64 pixels in, 32 out."],
          [`nn\\.ReLU\\(\\)`, "nn.ReLU() goes between the two Linear layers."],
          [`nn\\.Linear\\(${S}32${S},${S}10${S}\\)`, "The last layer should be nn.Linear(32, 10): one score for each digit."],
          [`^loss_fn${S}=${S}nn\\.CrossEntropyLoss\\(\\)`, "The line loss_fn = nn.CrossEntropyLoss() isn't there yet."],
          [`^optimizer${S}=${S}torch\\.optim\\.Adam\\(${S}model\\.parameters\\(\\)`, "The line optimizer = torch.optim.Adam(model.parameters(), lr=0.01) isn't there yet."],
        ],
        bubble: "In net.py, at the end: type your network, the loss and the optimizer. Then press ⌘S",
        search: "pytorch nn.Sequential",
      }),
      write({
        title: "Write the training loop",
        file: "net.py",
        fresh: false,
        code: NET_LOOP,
        explain:
          "Indent the lines under `for` with 4 spaces (VS Code does it after the colon). What each line does: `range(100)` goes 100 times over all the training pictures; `zero_grad` clears the last corrections; `loss = …` lets the network guess and measures how wrong it was; `backward` works out which way to nudge each weight; `step` nudges them; every 20 rounds it prints the loss.",
        why: "These four lines are how every neural network learns: guess, measure the mistake, work out the fix, apply it. Again and again.",
        expect: "The loop at the end of net.py, with the lines under `for` indented. The tab shows no white dot.",
        want: [
          [`^for epoch in range\\(${S}100${S}\\)${S}:`, "The line for epoch in range(100): isn't there yet (with the colon at the end)."],
          [`^\\s+optimizer\\.zero_grad\\(\\)`, "optimizer.zero_grad() isn't there yet, indented under for."],
          [`^\\s+loss${S}=${S}loss_fn\\(${S}model\\(${S}X_train${S}\\)${S},${S}y_train${S}\\)`, "The line loss = loss_fn(model(X_train), y_train) isn't right yet."],
          [`^\\s+loss\\.backward\\(\\)`, "loss.backward() isn't there yet."],
          [`^\\s+optimizer\\.step\\(\\)`, "optimizer.step() isn't there yet: it comes after backward."],
          [`^\\s+if epoch${S}%${S}20${S}==${S}0${S}:`, "The line if epoch % 20 == 0: isn't there yet, indented under for."],
          [`^\\s+print\\(`, 'The last line, print(f"epoch {epoch}: loss {loss.item():.3f}"), isn\'t there yet, indented under if.'],
        ],
        bubble: "In net.py, at the end: type the training loop, 4 spaces in under for. Then press ⌘S",
        minutes: 4,
        search: "pytorch zero_grad backward step",
      }),
      write({
        title: "Score your network",
        file: "net.py",
        fresh: false,
        code: NET_SCORE,
        explain:
          "Not indented: it runs once, after the loop. What it does: `model(X_test)` scores the test pictures; `argmax(1)` picks the digit with the highest score; `== y_test` checks each answer, and `.mean()` is the share that is right; `json.dump` saves it in metrics.json, in place of the first model's score.",
        why: "The same test as model.py, on the same pictures: now you can say which model is better.",
        expect: "Four new lines at the end of net.py, the first three not indented. The tab shows no white dot.",
        want: [
          [`^accuracy${S}=${S}\\(${S}model\\(${S}X_test${S}\\)\\.argmax\\(${S}1${S}\\)${S}==${S}y_test${S}\\)`, "The line accuracy = (model(X_test).argmax(1) == y_test).float().mean().item() isn't right yet."],
          [`^print\\(${S}f["']Test accuracy`, 'The line print(f"Test accuracy: {accuracy:.3f}") isn\'t there yet.'],
          [WITH_OPEN, WITH_OPEN_HINT],
          [`^\\s+json\\.dump\\(`, "The last line, json.dump(…), should be indented under with open(…)."],
          [`["']neural network["']`, 'json.dump should save "model": "neural network".'],
        ],
        bubble: "In net.py, at the end, not indented: type the four lines that score your network. Then press ⌘S",
        search: "pytorch accuracy argmax",
      }),
      run({
        title: "Train your neural network",
        file: "net.py",
        why: "Training runs your loop 100 times. The loss going down means the network is getting less wrong.",
        expect: "Five loss lines, from about 2.3 down to about 0.07, then \"Test accuracy: 0.961\". It takes a few seconds.",
        done: { kind: "file", path: "{project}/metrics.json", contains: "neural network", hint: `metrics.json still has the first model's score. ${RUN_ERROR}` },
        doneWhen: "metrics.json has the neural network's score.",
      }),
    ],
  };
}

function saveMilestone(): NewMilestone {
  return {
    title: "Save your work",
    goal: "By the end of this milestone your project is saved in Git, with a message that says what it is.",
    kind: "build",
    steps: [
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
          hint: 'No commit yet. If Git said "Please tell me who you are": git config --global user.name "Your Name", the same with user.email and your email, then commit again.',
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
  return [starterSetup(), lookMilestone(), modelMilestone(), netMilestone(), saveMilestone()];
}
