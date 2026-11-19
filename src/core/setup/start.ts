// The project's start, for each kind of project (PRD §7): from the empty folder to a first thing that runs, a first
// commit, and every window in its place. Pre-written, no AI: the plan writer used to make these steps up for each
// project, and got commands and their order wrong. Worded like milestone 0 (the app, the exact place, the exact thing
// to paste, what shows after), one action per step, each with its own check in plain code.
//
// Where things happen, the same for every kind, and told to the plan writer (STARTED) so its steps go on from here:
//  - Terminal: the coding AI (Claude Code, Codex). It is started there, in the project folder, and stays open.
//  - VS Code: the project's files, and its own terminal (the panel at the bottom) for commands the learner runs.
//  - The browser, the game window, the Simulator: where the project shows.
import type { CodingAiId } from "../../shared/codingAi.ts";
import { CODING_AIS } from "../../shared/codingAi.ts";
import type { Check } from "../../shared/plan.ts";
import type { StackId } from "../../shared/stacks.ts";
import type { NewMilestone, NewStep } from "../db.ts";
import { codingAiSteps, PASTE, withTools } from "./milestone0.ts";
import { DOCKER, DOCKER_RUNNING } from "./tools.ts";

/** A command typed in VS Code's own terminal: the panel at the bottom (the guide says how to open it when it's shut). */
const IN_VSCODE = "In VS Code, click **Terminal** in the panel at the bottom (no panel? in the menu bar, choose **Terminal** → **New Terminal**), click the empty line under it, paste the command (press ⌘V) and press Return.";
const VSCODE_BUBBLE = "In VS Code's terminal (the bottom panel): click its empty line, paste this and press Return";

/**
 * Last, once every line is there: Python can read the file (py_compile only reads it, it runs nothing). A bracket or
 * quote left open, or a line indented by mistake, stops it, and the learner hears it now rather than from the run.
 * Without a .venv (the install step was skipped) there's no Python to ask: then it doesn't hold the step up.
 */
export function compiles(file: string): Check {
  return {
    kind: "any",
    checks: [
      { kind: "command", argv: [".venv/bin/python", "-m", "py_compile", file], cwd: "project", hint: `Python can't read ${file} yet: look for a ( [ { or quote that isn't closed, or a line indented by mistake. Then press ⌘S.` },
      { kind: "file", path: "{project}/.venv/bin/python", exists: false },
    ],
  };
}

export const OPEN_IN_EDITOR: NewStep = {
  title: "Open your project in VS Code",
  instructions: `In Terminal, ${PASTE}. VS Code opens with your project folder. If the Mac asks whether to open an app from the internet, click **Open**. If VS Code asks whether you trust the authors of the files, click **Yes, I trust the authors**.`,
  whyItMatters: "VS Code is where you see every file of your project, and read what your coding AI changes.",
  doneWhen: "VS Code has the folder {projectName} open.",
  expect: "A VS Code window. Its left side, the file list, has your folder's name at the top in capitals.",
  estimatedMinutes: 1,
  searchTerms: ["vs code open folder"],
  check: { kind: "window", app: "editor", title: "{projectName}" },
  target: { name: "terminal.input" },
  bubble: "Paste this here and press Return: VS Code opens with your project. Click Yes if it asks about trust",
  copyText: 'open -a "{editor}" {project}',
};

/** One request for the coding AI, typed where it runs. `{ai}` in the words is its name. */
function ask(o: { title: string; prompt: string; why: string; doneWhen: string; expect: string; check: Check; minutes?: number; search: string }): (ai: string) => NewStep {
  return (ai) => ({
    title: o.title.replaceAll("{ai}", ai),
    instructions: `In Terminal, where ${ai} is open, click the line you type on, paste the request (press ⌘V) and press Return. When ${ai} asks for permission to make a file or run a command, press Return to say yes. Wait until it stops and you can type again.`,
    whyItMatters: o.why.replaceAll("{ai}", ai),
    doneWhen: o.doneWhen,
    expect: o.expect.replaceAll("{ai}", ai),
    estimatedMinutes: o.minutes ?? 3,
    searchTerms: [o.search],
    check: o.check,
    target: { name: "terminal.input" },
    bubble: `Paste this request to ${ai} here and press Return. Press Return when it asks for permission`,
    copyText: o.prompt,
  });
}

const KEEP_SIMPLE = "Keep it simple for a beginner, and tell me in two sentences what you made.";

const FIRST_COMMIT = ask({
  title: "Save your first version",
  prompt: 'Commit all the files in this project with the message "Start my project". If there is no .gitignore yet, make a fitting one first.',
  why: "A commit is a save point in Git. You can always come back to it, and it shows what changed since.",
  doneWhen: "Your project has its first commit.",
  expect: "{ai} runs `git add` and `git commit`, then says the commit is made (it shows a short code such as a1b2c3d).",
  check: withTools({ kind: "git", is: "hasCommits" }),
  search: "git commit",
});

/** A Python project's own Python: one folder, .venv, that holds its packages. */
const VENV: NewStep = {
  title: "Make your project's own Python",
  instructions: `In Terminal, ${PASTE}. It makes a folder named .venv in your project: a private copy of Python, where this project's packages go.`,
  whyItMatters: "A virtual environment keeps this project's packages apart from every other project on your Mac.",
  doneWhen: "The folder .venv is in {project}.",
  expect: "Nothing is printed. After a few seconds Terminal shows a new empty line: that means it worked.",
  estimatedMinutes: 1,
  searchTerms: ["python venv"],
  check: { kind: "file", path: "{project}/.venv/bin/python" },
  target: { name: "terminal.input" },
  bubble: "Paste this here and press Return. It makes .venv, your project's own Python. No message means it worked",
  copyText: "cd {project} && python3 -m venv .venv",
};

/** Installs packages into .venv and writes them to requirements.txt. */
const packages = (names: string[], label: string, why: string): NewStep => ({
  title: `Install ${label}`,
  instructions: `In Terminal, ${PASTE}. It downloads ${label} into .venv and writes the list of packages to requirements.txt.`,
  whyItMatters: why,
  doneWhen: `${label} is installed in .venv and listed in requirements.txt.`,
  expect: "Lines that start with \"Collecting\" and \"Downloading\", then one that starts with \"Successfully installed\".",
  estimatedMinutes: 2,
  searchTerms: [`pip install ${names[0]}`],
  // The list first: the line writes it only after the install worked, and reading it costs nothing. pip show (about
  // 0.4 s) then runs once to confirm, instead of on every check while the install runs.
  check: {
    kind: "all",
    checks: [
      { kind: "file", path: "{project}/requirements.txt", contains: names[0] },
      { kind: "command", argv: [".venv/bin/python", "-m", "pip", "show", names[0]], cwd: "project" },
    ],
  },
  target: { name: "terminal.input" },
  bubble: `Paste this here and press Return. Wait for the line that starts with Successfully installed`,
  copyText: `cd {project} && .venv/bin/pip install ${names.join(" ")} && .venv/bin/pip freeze > requirements.txt`,
});

const PY_IGNORE = "Also make a .gitignore that leaves out .venv and __pycache__.";

/** A page in the browser: go there, and the check reads the address bar. */
const browse = (title: string, url: string, expect: string, why: string): NewStep => ({
  title,
  instructions: `In your browser, click the address bar at the top, paste the address (press ⌘V) and press Return.`,
  whyItMatters: why,
  doneWhen: `Your browser shows ${url}.`,
  expect,
  estimatedMinutes: 1,
  searchTerms: ["what is localhost"],
  // The page answers (the right port), and a browser is at localhost. Only "localhost": Safari can show just that much of an address.
  check: { kind: "all", checks: [{ kind: "http", url: `http://${url}` }, { kind: "window", app: "browser", url: "localhost" }] },
  target: { name: "chrome.address" },
  bubble: `Click here, paste ${url} and press Return`,
  copyText: `http://${url}`,
});

// ---------- the ML project: train a small neural network with PyTorch ----------
// Gaide does the setup (Python's .venv, PyTorch). The coding AI writes the plumbing (the data, the test, saving).
// The learner types the ML itself: the model, and the four lines of the training step (core/coach.ts: "type first").

/** A command the learner types (not pastes) in VS Code's terminal. */
const TYPE_IN_VSCODE = "In VS Code, click **Terminal** in the panel at the bottom (no panel? in the menu bar, choose **Terminal** → **New Terminal**), click the empty line under it, type the command and press Return.";
const TYPE_BUBBLE = "In VS Code's terminal (the bottom panel): click its empty line, type this and press Return";

/** The two places in train.py where the learner writes the ML. The coding AI leaves them, marked. */
const MODEL_MARK = "# YOUR MODEL HERE";
const STEP_MARK = "# YOUR TRAINING STEP HERE";

const ML_MODEL = "model = nn.Sequential(\n    nn.Flatten(),\n    nn.Linear(28 * 28, 128),\n    nn.ReLU(),\n    nn.Linear(128, 10),\n).to(device)";
const ML_DEEPER = "model = nn.Sequential(\n    nn.Flatten(),\n    nn.Linear(28 * 28, 128),\n    nn.ReLU(),\n    nn.Linear(128, 64),\n    nn.ReLU(),\n    nn.Linear(64, 10),\n).to(device)";
const ML_STEP = "optimizer.zero_grad()\nloss = loss_fn(model(images), labels)\nloss.backward()\noptimizer.step()";

/** Running train.py: the parts every run shares. Done when metrics.json says what this run should have changed. */
const trainRun = (o: { title: string; why: string; doneWhen: string; expect: string; contains: string; hint: string; minutes?: number }): NewStep => ({
  title: o.title,
  instructions: `${TYPE_IN_VSCODE} train.py goes over the training pictures, then scores the model on test pictures it never saw. Wait for the "Test accuracy" line.`,
  whyItMatters: o.why,
  doneWhen: o.doneWhen,
  expect: o.expect,
  estimatedMinutes: o.minutes ?? 2,
  searchTerms: ["pytorch training loop mnist"],
  check: { kind: "file", path: "{project}/metrics.json", contains: o.contains, hint: o.hint },
  target: { name: "vscode.panel.terminal" },
  bubble: TYPE_BUBBLE,
  copyText: ".venv/bin/python train.py",
});

/** Said before the run too (nothing printed yet), so it starts with "If". */
const RUN_ERROR = "If it stopped with an error, read its last lines: the line number points into train.py. Press ⌥G to ask about it.";

const ML_STARTED = `train.py (the plumbing written by the coding AI): EPOCHS = 1 at the top; it picks the device (mps on Apple silicon, else cpu); loads MNIST with torchvision into data/; batches of 64; the model and the training step are written by the learner themselves (an nn.Sequential with Flatten, Linear(784, 128), ReLU, Linear(128, 10); then optimizer.zero_grad(), loss = loss_fn(model(images), labels), loss.backward(), optimizer.step()); loss_fn = nn.CrossEntropyLoss(), optimizer = torch.optim.SGD(model.parameters(), lr=0.1); after training it prints "Test accuracy: …", saves model.pt and writes metrics.json ({"epochs", "accuracy", "model"}). The learner runs it with \`.venv/bin/python train.py\` in VS Code's terminal. PyTorch and torchvision are in .venv (requirements.txt). There is a .gitignore (.venv, data/, *.pt).`;

/** The coding AI writes everything but the ML: the learner writes that part. */
const SCAFFOLD = `Create train.py for PyTorch, for a beginner who writes the model and the training step themselves. At the top: EPOCHS = 1. Pick the device: "mps" if torch.backends.mps.is_available(), else "cpu". Load MNIST with torchvision (root "data", download=True, ToTensor) into a train and a test DataLoader with batches of 64. Then leave exactly this comment on its own line, with nothing under it: ${MODEL_MARK}. Under that place, define loss_fn = nn.CrossEntropyLoss() and optimizer = torch.optim.SGD(model.parameters(), lr=0.1). Then a loop over EPOCHS and over the train batches, which moves images and labels to the device and then has exactly this comment on its own line, and no training code: ${STEP_MARK}. After the loop, print the loss of the last batch for each epoch. After training, score the model on the test set without gradients and print "Test accuracy:" with 3 digits, save the weights to model.pt, and write metrics.json with "epochs", "accuracy" and "model" (str(model)). Also: requirements.txt from pip freeze, and a .gitignore that leaves out .venv, data/, *.pt and __pycache__. Don't run it. ${KEEP_SIMPLE}`;

/**
 * Right after the start: the same loop with less help. Train longer, make the model deeper, train again, commit by
 * themselves. The coach fades the help: the second run is typed, the third from memory.
 */
function mlPractice(): NewMilestone {
  return {
    title: "Make your model better",
    goal: "By the end of this milestone you'll have trained longer, made your network deeper, compared the scores, and saved the better one in Git by yourself.",
    kind: "build",
    steps: [
      {
        title: "Train for three rounds",
        instructions: "In VS Code, click **train.py** in the file list. At the top, change the line EPOCHS = 1 to EPOCHS = 3, then press ⌘S.",
        whyItMatters: "One epoch is one pass over all 60,000 training pictures. More passes give the model more chances to learn, until it starts to learn the pictures by heart.",
        doneWhen: "train.py says EPOCHS = 3.",
        expect: "The line now says EPOCHS = 3, and the tab of train.py shows no white dot: it is saved.",
        estimatedMinutes: 1,
        searchTerms: ["what is an epoch"],
        check: { kind: "file", path: "{project}/train.py", contains: "^EPOCHS\\s*=\\s*3\\b", hint: "train.py doesn't say EPOCHS = 3 yet. Is it saved (no white dot on its tab)?" },
        target: { name: "vscode.explorer" },
        bubble: "Click train.py here. At the top, change EPOCHS = 1 to EPOCHS = 3, then press ⌘S",
      },
      trainRun({
        title: "Train again and compare",
        why: "The same data, the same test, more training: now the two scores can be compared fairly. The loss is how wrong the model is: lower is better.",
        doneWhen: "metrics.json has the score after 3 epochs.",
        expect: "Three loss lines, then a Test accuracy line. Is it higher than the first one? (Each loss is from one batch of 64 pictures, so it jumps a little.)",
        contains: '"epochs":\\s*3\\b',
        hint: `metrics.json still has the old run. ${RUN_ERROR}`,
        minutes: 3,
      }),
      {
        title: "Make your network deeper",
        instructions: `In VS Code, in train.py, change your model so it has one more layer: Linear(128, 64), then ReLU, then Linear(64, 10). Type the change yourself, then press ⌘S. The last layer still has 10 outputs: one for each digit.`,
        whyItMatters: "Each Linear layer learns patterns from the one before it. A second hidden layer lets the network combine simple strokes into whole shapes.",
        doneWhen: "Your model has the layer Linear(64, 10).",
        expect: "The model in train.py has three Linear layers, with a ReLU between them. Its tab shows no white dot.",
        estimatedMinutes: 3,
        searchTerms: ["pytorch nn.Sequential hidden layer"],
        check: {
          kind: "all",
          checks: [
            { kind: "file", path: "{project}/train.py", contains: "nn\\.Linear\\(\\s*128\\s*,\\s*64\\s*\\)", hint: "The layer nn.Linear(128, 64) isn't there yet." },
            { kind: "file", path: "{project}/train.py", contains: "nn\\.Linear\\(\\s*64\\s*,\\s*10\\s*\\)", hint: "The last layer should be nn.Linear(64, 10): 64 in, 10 out." },
            compiles("train.py"),
          ],
        },
        target: { name: "vscode.explorer" },
        bubble: "In train.py: add Linear(128, 64) and a ReLU, and end with Linear(64, 10). Press ⌘S",
        copyText: ML_DEEPER,
      },
      trainRun({
        title: "Train the deeper network",
        why: "Only the model changed, so the change in the score comes from the new layer.",
        doneWhen: "metrics.json has the deeper model's score.",
        expect: "Three loss lines and a new Test accuracy. Compare it with the last one: deeper is not always better.",
        contains: "in_features=64",
        hint: `metrics.json still has the old model. Is train.py saved? ${RUN_ERROR}`,
        minutes: 3,
      }),
      {
        title: "Save this version yourself",
        instructions: `${TYPE_IN_VSCODE} \`-a\` takes every file Git already knows that changed; \`-m\` is the message, a short note for later.`,
        whyItMatters: "A commit with a clear message lets you go back to the smaller model if the deeper one turns out worse.",
        doneWhen: "Your project has a second commit.",
        expect: "One line with your message and a short code, then \"1 file changed\".",
        estimatedMinutes: 1,
        searchTerms: ["git commit -am"],
        check: withTools({ kind: "command", argv: ["git", "rev-list", "--count", "HEAD"], cwd: "project", output: "^\\s*([2-9]|\\d{2,})", hint: "No new commit yet. If Git says nothing to commit, save train.py first." }),
        target: { name: "vscode.panel.terminal" },
        bubble: TYPE_BUBBLE,
        copyText: 'git commit -am "Train longer with a deeper network"',
      },
    ],
  };
}

/** Optional, after the AI's plan: the same training, packed in a Docker container that runs the same anywhere. */
function mlDocker(ai: string): NewMilestone {
  return {
    title: "Optional: pack it in Docker",
    goal: "By the end of this milestone you'll have your training running in a Docker container, the same on any computer. Skip it if you don't need Docker yet.",
    kind: "setup",
    steps: [
      { ...DOCKER },
      { ...DOCKER_RUNNING },
      ask({
        title: "Ask {ai} for a Dockerfile",
        prompt: "Create a Dockerfile that runs train.py on the CPU: start from python:3.12-slim, install torch and torchvision from PyTorch's CPU-only index (https://download.pytorch.org/whl/cpu), copy train.py in, and run it. Add a .dockerignore that leaves out .venv, data and *.pt. Don't build or run it. Keep it simple, and tell me in two sentences what each part does.",
        why: "A Dockerfile is the recipe for an image: Python, PyTorch and your code, frozen together, so the training runs the same on any computer.",
        doneWhen: "There is a Dockerfile in your project.",
        expect: "{ai} makes Dockerfile and .dockerignore, then says what each part does.",
        check: { kind: "file", path: "{project}/Dockerfile", contains: "^FROM python", hint: "No Dockerfile yet. Wait until the coding AI stops." },
        minutes: 2,
        search: "pytorch dockerfile cpu",
      })(ai),
      {
        title: "Build your image",
        instructions: `${TYPE_IN_VSCODE} Docker follows the Dockerfile line by line. The first time it downloads Python and PyTorch: a few minutes.`,
        whyItMatters: "`docker build` makes an image from your Dockerfile. `-t digits` names it; the dot means \"the Dockerfile in this folder\".",
        doneWhen: "The image digits is built.",
        expect: "Lines such as [2/5] RUN pip install …, and at the end \"naming to docker.io/library/digits\".",
        estimatedMinutes: 5,
        searchTerms: ["docker build -t"],
        check: { kind: "command", argv: ["docker", "image", "inspect", "digits"], cwd: "project", hint: "No image named digits yet. Did the build end with an error? Read the last red lines." },
        target: { name: "vscode.panel.terminal" },
        bubble: TYPE_BUBBLE,
        copyText: "docker build -t digits .",
      },
      {
        title: "Train in the container",
        instructions: `${TYPE_IN_VSCODE} The training runs inside the container. \`-v\` shares your project folder with it, so the results come back to your Mac.`,
        whyItMatters: "`docker run` starts a container from your image; `--rm` throws it away when it ends. This is how a model is trained on a server.",
        doneWhen: "the container printed a Test accuracy line",
        expect: "The same loss lines and Test accuracy as before, from inside the container (a little slower: no Mac GPU there).",
        estimatedMinutes: 4,
        searchTerms: ["docker run volume"],
        // The results were there before the run: the learner says when they saw the score.
        check: { kind: "confirm" },
        target: { name: "vscode.panel.terminal" },
        bubble: TYPE_BUBBLE,
        copyText: 'docker run --rm -v "$PWD:/app" digits',
      },
    ],
  };
}

type Start = {
  goal: string;
  /** What the plan writer is told is there when its own steps begin. */
  state: string;
  steps: (ai: { name: string; start: NewStep; ask: <T>(f: (ai: string) => T) => T }, title: string) => NewStep[];
};

const STARTS: Record<StackId, Start> = {
  web: {
    goal: "By the end of this milestone you'll have a Next.js website running on your Mac, open in your browser, and saved in Git.",
    state:
      "A new Next.js app (App Router, TypeScript, Tailwind CSS, made with create-next-app, the page is app/page.tsx) is in the project folder. Its dev server (`npm run dev`) runs in VS Code's terminal and shows the starter page at http://localhost:3000, open in the browser.",
    steps: (ai) => [
      {
        title: "Create the Next.js app",
        instructions: `In Terminal, ${PASTE}. It downloads Next.js and makes a new website in your project folder. This takes one or two minutes: wait for the line that starts with "Success!".`,
        whyItMatters: "Next.js gives you a working website to start from: pages, styles and a way to run it on your Mac.",
        doneWhen: "The Next.js app is in {project}, with its packages installed.",
        expect: "\"Creating a new Next.js app\", then lines about installing packages, and at the end a line that starts with \"Success!\".",
        estimatedMinutes: 3,
        searchTerms: ["create-next-app"],
        check: { kind: "all", checks: [{ kind: "file", path: "{project}/package.json", contains: '"next"' }, { kind: "file", path: "{project}/node_modules/next/package.json" }] },
        target: { name: "terminal.input" },
        bubble: "Paste this here and press Return. Wait one or two minutes for the line that starts with Success!",
        // --yes twice: npx doesn't ask "Ok to proceed?", and create-next-app takes its defaults for what isn't named.
        copyText: "cd {project} && npx --yes create-next-app@latest . --ts --app --tailwind --eslint --use-npm --yes",
      },
      OPEN_IN_EDITOR,
      {
        title: "Start your website",
        instructions: `${IN_VSCODE} It starts your website on your own Mac. Leave it running: this terminal is busy now, and stops the website if you close it.`,
        whyItMatters: "The dev server shows your website at localhost:3000 and reloads the page each time a file changes.",
        doneWhen: "http://localhost:3000 answers.",
        expect: "A few lines with \"Next.js\", \"Local: http://localhost:3000\" and \"Ready\". No new line to type on: it keeps running.",
        estimatedMinutes: 1,
        searchTerms: ["next dev server localhost"],
        check: { kind: "http", url: "http://localhost:3000" },
        target: { name: "vscode.panel.terminal" },
        bubble: VSCODE_BUBBLE,
        copyText: "npm run dev",
      },
      browse("Look at your website", "localhost:3000", "The Next.js starter page: a Next.js logo, and a line that tells you to edit the file page.tsx.", "localhost is your own Mac. Only you can see this page for now: later you put it online."),
      ai.start,
      ai.ask(FIRST_COMMIT),
    ],
  },
  python: {
    goal: "By the end of this milestone you'll have a first Python program that runs in the terminal, and it's saved in Git.",
    state:
      "A virtual environment is in .venv, and main.py prints one hello line. The learner runs the program in VS Code's terminal with `.venv/bin/python main.py`. There is a .gitignore (for .venv and __pycache__).",
    steps: (ai, title) => [
      VENV,
      OPEN_IN_EDITOR,
      ai.start,
      ai.ask(
        ask({
          title: "Ask {ai} for a first program",
          prompt: `Create main.py: a Python program that prints "Hello from ${title}!" and nothing more. ${PY_IGNORE} ${KEEP_SIMPLE}`,
          why: "This is how you build: you say what you want in plain words, {ai} writes the code, and you read what it made.",
          doneWhen: "main.py and .gitignore are in your project.",
          expect: "{ai} makes main.py and .gitignore, then says in two sentences what it made. Both files show in VS Code's file list.",
          check: { kind: "all", checks: [{ kind: "file", path: "{project}/main.py", contains: "print" }, { kind: "file", path: "{project}/.gitignore", contains: "\\.venv" }] },
          search: "python print",
        }),
      ),
      {
        title: "Run your program",
        instructions: `${IN_VSCODE} It runs main.py with your project's own Python.`,
        whyItMatters: "Running the code is how you see what it does. You'll do this after every change.",
        doneWhen: `the terminal prints "Hello from ${title}!"`,
        expect: `One line under your command: "Hello from ${title}!"`,
        estimatedMinutes: 1,
        searchTerms: ["run python file terminal"],
        // Nothing on disk changes when a program prints a line: the learner says they saw it.
        check: { kind: "confirm" },
        target: { name: "vscode.panel.terminal" },
        bubble: VSCODE_BUBBLE,
        copyText: ".venv/bin/python main.py",
      },
      ai.ask(FIRST_COMMIT),
    ],
  },
  data: {
    goal: "By the end of this milestone you'll have a Jupyter notebook that shows a first table of data in VS Code, and it's saved in Git.",
    state:
      "A virtual environment is in .venv with pandas, matplotlib and ipykernel (listed in requirements.txt). The notebook analysis.ipynb has one cell that shows a small made-up table; it runs in VS Code with the .venv kernel. There is a .gitignore. The real data (a CSV file) is not there yet.",
    steps: (ai) => [
      VENV,
      packages(["pandas", "matplotlib", "ipykernel"], "pandas, matplotlib and Jupyter's kernel", "pandas reads tables of data, matplotlib draws charts, and the kernel lets a notebook run your Python."),
      OPEN_IN_EDITOR,
      ai.start,
      ai.ask(
        ask({
          title: "Ask {ai} for a first notebook",
          prompt: `Create a Jupyter notebook analysis.ipynb with one code cell: it makes a small pandas table of five rows of made-up data and shows it. ${PY_IGNORE.replace("__pycache__", "__pycache__ and .ipynb_checkpoints")} ${KEEP_SIMPLE}`,
          why: "A notebook holds code and its results together. {ai} writes the cells; you run them and look.",
          doneWhen: "analysis.ipynb and .gitignore are in your project.",
          expect: "{ai} makes analysis.ipynb and .gitignore, then says what it made. Both files show in VS Code's file list.",
          check: { kind: "all", checks: [{ kind: "file", path: "{project}/analysis.ipynb", contains: "pandas" }, { kind: "file", path: "{project}/.gitignore", contains: "\\.venv" }] },
          search: "jupyter notebook vs code",
        }),
      ),
      {
        title: "Run the notebook",
        instructions:
          "In VS Code, click **analysis.ipynb** in the file list on the left. Above the notebook, click **Run All**. VS Code asks which Python to use: choose **Python Environments…**, then the one with **.venv** in its name. When the table shows, press ⌘S to save.",
        whyItMatters: "Running a cell sends its code to Python and puts the result right under it. Saving keeps the result in the file.",
        doneWhen: "analysis.ipynb is saved with the table under its cell.",
        expect: "A table of five rows under the cell, and a small green tick beside the cell.",
        estimatedMinutes: 3,
        searchTerms: ["vs code jupyter select kernel"],
        check: { kind: "file", path: "{project}/analysis.ipynb", contains: '"output_type"' },
        target: { name: "vscode.explorer" },
        bubble: "Click analysis.ipynb in the file list, then Run All above it. Pick the .venv Python, then press ⌘S",
      },
      ai.ask(FIRST_COMMIT),
    ],
  },
  streamlit: {
    goal: "By the end of this milestone you'll have a Streamlit app running on your Mac, open in your browser, and saved in Git.",
    state:
      "A virtual environment is in .venv with streamlit (listed in requirements.txt). app.py shows a title and one line of text. The app runs in VS Code's terminal (`.venv/bin/streamlit run app.py`) and is open in the browser at http://localhost:8501. There is a .gitignore.",
    steps: (ai, title) => [
      VENV,
      packages(["streamlit"], "Streamlit", "Streamlit turns a Python file into a web page with charts and controls."),
      OPEN_IN_EDITOR,
      ai.start,
      ai.ask(
        ask({
          title: "Ask {ai} for a first app",
          prompt: `Create app.py: a Streamlit app with the title "${title}" and one line of text under it that says hello. ${PY_IGNORE} ${KEEP_SIMPLE}`,
          why: "This is how you build: you say what you want in plain words, {ai} writes the code, and you read what it made.",
          doneWhen: "app.py and .gitignore are in your project.",
          expect: "{ai} makes app.py and .gitignore, then says what it made. Both files show in VS Code's file list.",
          check: { kind: "all", checks: [{ kind: "file", path: "{project}/app.py", contains: "streamlit" }, { kind: "file", path: "{project}/.gitignore", contains: "\\.venv" }] },
          search: "streamlit hello world",
        }),
      ),
      {
        title: "Start your app",
        instructions: `${IN_VSCODE} The first time, Streamlit asks for your email: press Return to skip it. Leave it running: this terminal is busy now, and stops the app if you close it.`,
        whyItMatters: "Streamlit serves your app at localhost:8501 and offers to rerun it each time app.py changes.",
        doneWhen: "http://localhost:8501 answers.",
        expect: "\"You can now view your Streamlit app in your browser\" and \"Local URL: http://localhost:8501\". Your browser opens the app by itself.",
        estimatedMinutes: 1,
        searchTerms: ["streamlit run"],
        check: { kind: "http", url: "http://localhost:8501" },
        target: { name: "vscode.panel.terminal" },
        bubble: VSCODE_BUBBLE,
        copyText: ".venv/bin/streamlit run app.py",
      },
      browse("Look at your app", "localhost:8501", `Your app: the title "${title}" in big letters and a line of text under it.`, "localhost is your own Mac. Only you can see this page for now: later you put it online."),
      ai.ask(FIRST_COMMIT),
    ],
  },
  game: {
    goal: "By the end of this milestone you'll have a game window that opens on your Mac, and it's saved in Git.",
    state:
      "A virtual environment is in .venv with pygame-ce (listed in requirements.txt). main.py opens an empty 800 by 600 game window that closes cleanly. The learner runs the game in VS Code's terminal with `.venv/bin/python main.py`. There is a .gitignore.",
    steps: (ai, title) => [
      VENV,
      packages(["pygame-ce"], "pygame", "pygame draws the game window, reads the keys you press and keeps the game's clock."),
      OPEN_IN_EDITOR,
      ai.start,
      ai.ask(
        ask({
          title: "Ask {ai} for a game window",
          prompt: `Create main.py with pygame: a window of 800 by 600 with the title "${title}" and a dark blue background. It must close cleanly when I close the window. ${PY_IGNORE} ${KEEP_SIMPLE}`,
          why: "Every game starts as an empty window with a loop that draws it many times a second. {ai} writes it; you read it.",
          doneWhen: "main.py and .gitignore are in your project.",
          expect: "{ai} makes main.py and .gitignore, then says what it made. Both files show in VS Code's file list.",
          check: { kind: "all", checks: [{ kind: "file", path: "{project}/main.py", contains: "pygame" }, { kind: "file", path: "{project}/.gitignore", contains: "\\.venv" }] },
          search: "pygame window",
        }),
      ),
      {
        title: "Run your game",
        instructions: `${IN_VSCODE} A game window opens. Look at it, then close it with the red button at its top left: the terminal is free again after that.`,
        whyItMatters: "Running the code is how you see your game. You'll do this after every change.",
        doneWhen: "The game window is open.",
        expect: `A dark blue window, 800 by 600, with "${title}" in its title bar.`,
        estimatedMinutes: 1,
        searchTerms: ["run pygame"],
        check: { kind: "window", app: "python" },
        target: { name: "vscode.panel.terminal" },
        bubble: VSCODE_BUBBLE,
        copyText: ".venv/bin/python main.py",
      },
      ai.ask(FIRST_COMMIT),
    ],
  },
  docker: {
    goal: "By the end of this milestone you'll have a small server running in a Docker container, its page open in your browser, and it's saved in Git.",
    state:
      "main.py is a tiny FastAPI app with one route (/) that returns a hello message. requirements.txt, a Dockerfile and compose.yaml are there. The container runs from VS Code's terminal (`docker compose up --build`) and answers at http://localhost:8000; its automatic docs are open in the browser at http://localhost:8000/docs. There is a .gitignore.",
    steps: (ai, title) => [
      OPEN_IN_EDITOR,
      ai.start,
      ai.ask(
        ask({
          title: "Ask {ai} for a first server",
          prompt: `Create a tiny FastAPI app in main.py with one route, /, that returns {"message": "Hello from ${title}"}. Add requirements.txt (fastapi and uvicorn), a Dockerfile (from python:3.13-slim, it runs uvicorn on port 8000) and a compose.yaml that builds it and maps port 8000 to my Mac. ${PY_IGNORE} Do not start it. ${KEEP_SIMPLE}`,
          why: "The Dockerfile is the recipe for your container; compose.yaml says how to run it. {ai} writes them; you read them.",
          doneWhen: "main.py, Dockerfile and compose.yaml are in your project.",
          expect: "{ai} makes main.py, requirements.txt, Dockerfile, compose.yaml and .gitignore, then says what it made.",
          check: { kind: "all", checks: [{ kind: "file", path: "{project}/Dockerfile", contains: "FROM" }, { kind: "file", path: "{project}/compose.yaml" }, { kind: "file", path: "{project}/main.py", contains: "FastAPI" }] },
          minutes: 4,
          search: "fastapi docker compose",
        }),
      ),
      {
        title: "Start your container",
        instructions: `${IN_VSCODE} Docker builds your container (a minute or two the first time) and starts it. Leave it running: this terminal is busy now, and stops the server if you close it. Docker Desktop must be open.`,
        whyItMatters: "`docker compose up` reads compose.yaml, builds the image from your Dockerfile and runs it.",
        doneWhen: "http://localhost:8000/docs answers.",
        expect: "Many build lines, then \"Uvicorn running on http://0.0.0.0:8000\". No new line to type on: it keeps running.",
        estimatedMinutes: 3,
        searchTerms: ["docker compose up"],
        check: { kind: "http", url: "http://localhost:8000/docs" },
        target: { name: "vscode.panel.terminal" },
        bubble: VSCODE_BUBBLE,
        copyText: "docker compose up --build",
      },
      browse("Look at your server's page", "localhost:8000/docs", "A page named FastAPI with one green row: GET /. Click it, then **Try it out** and **Execute**, to see your hello message.", "FastAPI writes this page for you. It lists every address your server answers, and lets you try each one."),
      ai.ask(FIRST_COMMIT),
    ],
  },
  ml: {
    goal: "By the end of this milestone you'll have written and trained your first neural network in PyTorch, seen its score, and saved it in Git.",
    state: ML_STARTED,
    steps: (ai) => [
      VENV,
      packages(["torch", "torchvision"], "PyTorch", "PyTorch is the tool most people use to build and train neural networks. torchvision brings picture datasets, such as handwritten digits."),
      OPEN_IN_EDITOR,
      ai.start,
      ai.ask(
        ask({
          title: "Ask {ai} for the training script",
          prompt: SCAFFOLD,
          why: "{ai} writes the plumbing: getting the pictures, testing, saving. It leaves two marked places empty: the model and the training step are the ML, and you write them.",
          doneWhen: "train.py is in your project, with the two places left for you.",
          expect: `{ai} makes train.py, requirements.txt and .gitignore, then says what it made. train.py has the lines ${MODEL_MARK} and ${STEP_MARK}.`,
          check: {
            kind: "all",
            checks: [
              { kind: "file", path: "{project}/train.py", contains: "torchvision", hint: "train.py isn't there yet. Wait until the coding AI stops." },
              { kind: "file", path: "{project}/train.py", contains: "YOUR MODEL HERE", hint: `train.py has no ${MODEL_MARK} line. Ask the coding AI to put it back.` },
              { kind: "file", path: "{project}/train.py", contains: "YOUR TRAINING STEP HERE", hint: `train.py has no ${STEP_MARK} line. Ask the coding AI to put it back.` },
              // As for the other kinds: the next step commits everything, and .venv holds PyTorch (about a gigabyte).
              { kind: "file", path: "{project}/.gitignore", contains: "\\.venv", hint: "No .gitignore that leaves out .venv yet. Ask the coding AI for one: .venv must stay out of Git." },
            ],
          },
          minutes: 3,
          search: "pytorch mnist dataloader",
        }),
      ),
      {
        title: "Write your model",
        instructions: `In VS Code, click **train.py** in the file list. Find the line ${MODEL_MARK}, click at its end, press Return and type the model under it. Then press ⌘S. What each part does: \`Flatten\` turns the 28 by 28 picture into one row of 784 numbers; \`Linear(28 * 28, 128)\` mixes them into 128 new numbers, with weights it learns; \`ReLU\` keeps the positive ones; \`Linear(128, 10)\` gives one score for each digit, 0 to 9; \`.to(device)\` puts the model on your Mac's GPU.`,
        whyItMatters: "This is your neural network: layers of numbers that start random and get better with training.",
        doneWhen: "Your model is in train.py.",
        expect: "Your six lines under the comment, in the same colours as the code around them. The tab of train.py shows no white dot: it is saved.",
        estimatedMinutes: 4,
        searchTerms: ["pytorch nn.Sequential"],
        check: {
          kind: "all",
          checks: [
            {
              kind: "all",
              checks: [
                { kind: "file", path: "{project}/train.py", contains: "^model\\s*=\\s*nn\\.Sequential\\(", hint: "The line model = nn.Sequential( isn't there yet. Press ⌘S after each change." },
                { kind: "file", path: "{project}/train.py", contains: "nn\\.Flatten\\(\\)", hint: "nn.Flatten() isn't there yet: it comes first." },
                { kind: "file", path: "{project}/train.py", contains: "nn\\.Linear\\(\\s*(28\\s*\\*\\s*28|784)\\s*,\\s*128\\s*\\)", hint: "The first layer should be nn.Linear(28 * 28, 128): 784 numbers in, 128 out." },
                { kind: "file", path: "{project}/train.py", contains: "nn\\.ReLU\\(\\)", hint: "nn.ReLU() isn't there yet: it goes between the two Linear layers." },
                { kind: "file", path: "{project}/train.py", contains: "nn\\.Linear\\(\\s*128\\s*,\\s*10\\s*\\)", hint: "The last layer should be nn.Linear(128, 10): one score for each digit." },
                { kind: "file", path: "{project}/train.py", contains: "\\)\\.to\\(device\\)", hint: "The model should end with ).to(device), so it runs on your Mac's GPU." },
              ],
            },
            compiles("train.py"),
          ],
        },
        target: { name: "vscode.explorer" },
        bubble: "Click train.py here. Under YOUR MODEL HERE, type your model from Gaide's window, then press ⌘S",
        copyText: ML_MODEL,
      },
      {
        title: "Write the training step",
        instructions: `In VS Code, in train.py, find the line ${STEP_MARK}, click at its end, press Return and type the four lines under it, as far in as the comment (VS Code keeps the indent for you). Then press ⌘S. What each line does: \`zero_grad\` clears the last batch's corrections; \`loss = …\` lets the model guess, and measures how wrong it was; \`backward\` works out which way to nudge each weight; \`step\` nudges them.`,
        whyItMatters: "These four lines are how every neural network learns: guess, measure the mistake, work out the fix, apply it. Then again, for every batch.",
        doneWhen: "The four lines of the training step are in train.py.",
        expect: "Four lines under the comment, as far in as the comment itself. The tab shows no white dot.",
        estimatedMinutes: 4,
        searchTerms: ["pytorch zero_grad backward step"],
        check: {
          kind: "all",
          checks: [
            { kind: "file", path: "{project}/train.py", contains: "^\\s+optimizer\\.zero_grad\\(\\)", hint: "optimizer.zero_grad() isn't there yet, inside the loop." },
            { kind: "file", path: "{project}/train.py", contains: "^\\s+loss\\s*=\\s*loss_fn\\(\\s*model\\(\\s*images\\s*\\)\\s*,\\s*labels\\s*\\)", hint: "The line loss = loss_fn(model(images), labels) isn't right yet." },
            { kind: "file", path: "{project}/train.py", contains: "^\\s+loss\\.backward\\(\\)", hint: "loss.backward() isn't there yet." },
            { kind: "file", path: "{project}/train.py", contains: "^\\s+optimizer\\.step\\(\\)", hint: "optimizer.step() isn't there yet: it comes last." },
            compiles("train.py"),
          ],
        },
        target: { name: "vscode.explorer" },
        bubble: "In train.py, under YOUR TRAINING STEP HERE: type the four lines from Gaide's window, then press ⌘S",
        copyText: ML_STEP,
      },
      trainRun({
        title: "Train your model",
        why: "Training runs your four lines once for every batch of 64 pictures: about 940 times in one epoch. Then the test shows how well it learned.",
        doneWhen: "metrics.json has your model's score.",
        expect: "The first time, lines about downloading MNIST (about 12 MB). Then a loss line and \"Test accuracy: 0.9…\". model.pt and metrics.json show in the file list.",
        contains: "accuracy",
        hint: `No score yet. ${RUN_ERROR}`,
      }),
      ai.ask(FIRST_COMMIT),
    ],
  },
  ios: {
    goal: "By the end of this milestone you'll have an iPhone app that runs in the Simulator, and it's saved in Git.",
    state:
      "An Xcode project (iOS App, SwiftUI, Swift) is in the project folder, in a folder named after the app; ContentView.swift shows \"Hello, world!\". It has been run once in the Simulator with Xcode's Run button. There is a .gitignore for Xcode.",
    steps: (ai) => [
      {
        title: "Create the Xcode project",
        instructions:
          "In Xcode, choose **File → New → Project…** in the menu bar. Click **iOS** at the top, click **App**, then **Next**. For Product Name, type a short name with no spaces (for example MyApp); set Interface to **SwiftUI** and Language to **Swift**; click **Next**. A file window opens: press ⇧⌘G, paste the folder (press ⌘V), press Return, untick **Create Git repository on my Mac**, and click **Create**.",
        whyItMatters: "The Xcode project holds your app's Swift files and its settings. Xcode builds the app from it.",
        doneWhen: "An Xcode project (.xcodeproj) is in {project}.",
        expect: "Xcode's main window: your files on the left (ContentView is one of them), the code in the middle.",
        estimatedMinutes: 4,
        searchTerms: ["xcode new project swiftui"],
        check: withTools({ kind: "command", argv: ["git", "ls-files", "--cached", "--others", "--exclude-standard"], cwd: "project", output: "\\.xcodeproj/" }),
        target: { name: "xcode.window" },
        bubble: "File → New → Project…, iOS, App, Next. Name it, SwiftUI, Next. Press ⇧⌘G, paste this folder, Create",
        copyText: "{project}",
      },
      {
        title: "Run your app in the Simulator",
        instructions: "In Xcode, click the **Run** button: the triangle at the top left of the window. The first time, Xcode builds for a minute, then the Simulator opens.",
        whyItMatters: "The Simulator is a pretend iPhone on your Mac. Run builds your app and opens it there.",
        doneWhen: "The Simulator is open.",
        expect: "A window that looks like an iPhone. After it starts, your app shows a globe and \"Hello, world!\".",
        estimatedMinutes: 3,
        searchTerms: ["xcode run simulator"],
        check: { kind: "window", app: "simulator" },
        target: { name: "xcode.run" },
        bubble: "Click Run here (the triangle). The first build takes a minute, then the Simulator opens",
      },
      OPEN_IN_EDITOR,
      ai.start,
      ai.ask(FIRST_COMMIT),
    ],
  },
  extension: {
    goal: "By the end of this milestone you'll have your own Chrome extension loaded in Chrome, with a popup that opens, and it's saved in Git.",
    state:
      "manifest.json (Manifest V3) and popup.html are in the project folder: the popup says hello. The extension is loaded in Chrome with Load unpacked (Developer mode is on at chrome://extensions). After a change to its files, the learner clicks the round arrow on the extension's card at chrome://extensions to reload it.",
    steps: (ai, title) => [
      OPEN_IN_EDITOR,
      ai.start,
      ai.ask(
        ask({
          title: "Ask {ai} for a first extension",
          prompt: `Create a Chrome extension here with Manifest V3, in plain HTML, CSS and JavaScript with no build step: a manifest.json with the name "${title}" and a popup, and a popup.html that shows "Hello from ${title}!". ${KEEP_SIMPLE}`,
          why: "manifest.json tells Chrome what your extension is and what it may do. {ai} writes it; you read it.",
          doneWhen: "manifest.json and popup.html are in your project.",
          expect: "{ai} makes manifest.json and popup.html, then says what it made. Both files show in VS Code's file list.",
          check: { kind: "all", checks: [{ kind: "file", path: "{project}/manifest.json", contains: '"manifest_version":\\s*3' }, { kind: "file", path: "{project}/popup.html" }] },
          search: "chrome extension manifest v3",
        }),
      ),
      {
        title: "Open Chrome's extensions page",
        instructions: "In Chrome, click the address bar at the top, paste the address (press ⌘V) and press Return.",
        whyItMatters: "This page lists every extension in your Chrome. It is also where you load your own.",
        doneWhen: "Chrome is at chrome://extensions.",
        expect: "A page named Extensions, with a **Developer mode** switch at its top right.",
        estimatedMinutes: 1,
        searchTerms: ["chrome extensions page"],
        check: { kind: "window", app: "browser", url: "chrome://extensions" },
        target: { name: "chrome.address" },
        bubble: "Click here, paste chrome://extensions and press Return",
        copyText: "chrome://extensions",
      },
      {
        title: "Load your extension",
        instructions:
          "In Chrome, on the Extensions page, turn on the **Developer mode** switch at the top right. Three buttons appear at the top left: click **Load unpacked**. A file window opens: press ⇧⌘G, paste the folder (press ⌘V), press Return, and click **Select**.",
        whyItMatters: "Load unpacked runs an extension straight from your project folder, so you can try each change at once.",
        doneWhen: `a card named "${title}" is on the Extensions page`,
        expect: `A new card on the page with your extension's name, "${title}".`,
        estimatedMinutes: 2,
        searchTerms: ["chrome load unpacked extension"],
        // Chrome keeps its list of loaded extensions to itself: the learner says the card is there.
        check: { kind: "confirm" },
        target: { name: "chrome.page" },
        bubble: "Turn on Developer mode (top right), click Load unpacked, press ⇧⌘G, paste this folder, click Select",
        copyText: "{project}",
      },
      {
        title: "Open your extension's popup",
        instructions: "In Chrome, click the **Extensions** button at the top right (a puzzle piece), then click your extension's name in the list.",
        whyItMatters: "The popup is the small page your extension shows. This is popup.html from your project.",
        doneWhen: `the popup says "Hello from ${title}!"`,
        expect: `A small popup under the toolbar that says "Hello from ${title}!"`,
        estimatedMinutes: 1,
        searchTerms: ["chrome extension popup"],
        check: { kind: "confirm" },
        target: { name: "chrome.extensions" },
        bubble: "Click the puzzle piece here, then your extension's name: its popup opens",
      },
      ai.ask(FIRST_COMMIT),
    ],
  },
};

/** A project's name for use inside a request in "quotes": no quotes or signs that would end them or mean something to a shell. */
const plainTitle = (title: string) => title.replace(/["'`$\\{}]/g, "").replace(/\s+/g, " ").trim().slice(0, 60) || "my project";

/** The start of this kind of project, right after its tools: pre-written steps up to a first thing that runs and a first commit. */
export function startMilestone(stack: StackId, title: string, codingAi: CodingAiId): NewMilestone {
  const name = CODING_AIS[codingAi].name;
  const start = STARTS[stack];
  return {
    title: "Start your project",
    goal: start.goal,
    kind: "setup",
    steps: start.steps({ name, start: codingAiSteps(codingAi).start, ask: (f) => f(name) }, plainTitle(title)).map((s) => ({ ...s })),
  };
}

/** Pre-written practice right after the start, for kinds that have one (the ML project). */
export function practiceMilestone(stack: StackId): NewMilestone | null {
  return stack === "ml" ? mlPractice() : null;
}

/** Pre-written, optional, after the AI's plan (the ML project: pack it in Docker). */
export function optionalMilestone(stack: StackId, codingAi: CodingAiId): NewMilestone | null {
  return stack === "ml" ? mlDocker(CODING_AIS[codingAi].name) : null;
}

/** For the plan writer: what is there, and where things happen, when its first step begins. */
export function startedState(stack: StackId): string {
  const practice = stack === "ml" ? "\nThen the learner trained for 3 epochs, added a hidden layer (Linear(128, 64), ReLU, Linear(64, 10)), trained again, compared the scores and committed it themselves. Never repeat any of it. Never use Docker." : "";
  return `${STARTS[stack].state}${practice}
The project folder is open in VS Code. Claude Code is open in the Terminal app, in the project folder, and stays open. The first commit is made.`;
}
