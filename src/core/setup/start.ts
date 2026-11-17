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

/** A command typed in VS Code's own terminal: the panel at the bottom (the guide says how to open it when it's shut). */
const IN_VSCODE = "In VS Code, click **Terminal** in the panel at the bottom (no panel? press ⌃` to open it), click the empty line under it, paste the command (press ⌘V) and press Return.";
const VSCODE_BUBBLE = "In VS Code's terminal (the bottom panel): click its empty line, paste this and press Return";

const OPEN_IN_EDITOR: NewStep = {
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
  check: {
    kind: "all",
    checks: [
      { kind: "command", argv: [".venv/bin/python", "-m", "pip", "show", names[0]], cwd: "project" },
      { kind: "file", path: "{project}/requirements.txt", contains: names[0] },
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

/** For the plan writer: what is there, and where things happen, when its first step begins. */
export function startedState(stack: StackId): string {
  return `${STARTS[stack].state}
The project folder is open in VS Code. Claude Code is open in the Terminal app, in the project folder, and stays open. The first commit is made.`;
}
