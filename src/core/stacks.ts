// What the AI is told about each kind of project (src/shared/stacks.ts has the ids and labels). Plain data: the
// AI picks a kind for each idea, and from then on this text, not the AI, says what tools, checks and arrow
// targets the plan may use.
import { SHARE, STACK_IDS, STACK_LABEL, type StackId } from "../shared/stacks.ts";
import type { TargetName } from "./targets.ts";

export type StackInfo = {
  /** One line for the idea writer: what it is and when to pick it. */
  pick: string;
  /** The tools, for every prompt about this project. */
  tools: string;
  /** Extra limits, on top of the shared ones. */
  scope: string;
  /** What the last milestone ends with. (The project's start is pre-written: src/core/setup/start.ts.) */
  last: string;
  /** How to prove steps are done, beyond the shared check kinds. */
  checks: string;
  /** Arrow targets that matter for this kind (the editor, terminal and browser are always listed). */
  targets: TargetName[];
  /** For the README: what it's built with and how to run it. */
  builtWith: string;
  run: string;
};

const PY_VENV = "Python packages go in a virtual environment in the project folder (`python3 -m venv .venv`), listed in `requirements.txt`.";
const PY_CHECKS = `- Files are the best proof: {"kind": "file", "path": "{project}/requirements.txt", "contains": "pandas"}, {"kind": "file", "path": "{project}/main.py", "contains": "def "}.
- The project's Python: {"kind": "command", "argv": [".venv/bin/python", "-m", "pip", "show", "pandas"]} (a package is installed) or [".venv/bin/python", "-m", "pytest"] (tests pass). python3 and .venv/bin/python may only run --version or -m pip (show, list), pytest, unittest or py_compile.`;
const GITHUB_LAST = "The last milestone writes a short README with a screenshot or example, publishes the project to a public GitHub repository (from VS Code's Source Control) and ends with its link (that's how people see this kind of project).";

export const STACKS: Record<StackId, StackInfo> = {
  web: {
    pick: "a website or web app people open in the browser (trackers, tools, quizzes, dashboards with stored data)",
    tools: "A Next.js web app (App Router, TypeScript), edited in VS Code, tracked with Git, pushed to GitHub and deployed on Vercel.",
    scope: "It runs in the browser and deploys to Vercel's free plan. Store data in the browser (localStorage) or a JSON file in the project.",
    last: "The last milestone publishes the project to GitHub (from VS Code's Source Control), then deploys it on Vercel in the browser (vercel.com: sign up with GitHub, Add New → Project, import the repository, Deploy), ending with a live link.",
    checks: `- {"kind": "http", "url": "http://localhost:3000", "contains": "Climbing log"} when the dev server should be running; {"kind": "http", "url": "{liveUrl}"} for the deployed site.
- {"kind": "command", "argv": ["npm", "run", "build"]} (slow: use rarely).`,
    targets: ["chrome.address", "chrome.reload", "chrome.page"],
    builtWith: "Next.js and Vercel",
    run: "npm install, then npm run dev, then open http://localhost:3000",
  },
  python: {
    pick: "a Python program run in the terminal (a text adventure, a quiz, a file organiser, a budget calculator, a command-line tool)",
    tools: `A Python 3 program run from the terminal, edited in VS Code, tracked with Git, shared on GitHub. ${PY_VENV}`,
    scope: "It runs in the terminal with `python3` and needs only free Python packages (or none).",
    last: GITHUB_LAST,
    checks: PY_CHECKS,
    targets: [],
    builtWith: "Python",
    run: "python3 -m venv .venv, then .venv/bin/pip install -r requirements.txt, then .venv/bin/python main.py",
  },
  data: {
    pick: "looking at data and drawing charts (sports stats, music history, weather, game scores) in a Jupyter notebook with pandas and matplotlib",
    tools: `Python 3 with pandas and matplotlib in a Jupyter notebook (.ipynb) opened in VS Code, tracked with Git, shared on GitHub (which shows the notebook and its charts). ${PY_VENV} The data is a CSV file in the project (downloaded from a free public source, or made up by them).`,
    scope: "The data is a free, public CSV file they download, or one they make. No paid data and no keys.",
    last: `${GITHUB_LAST} Save the notebook with its charts showing, so GitHub displays them.`,
    checks: `${PY_CHECKS}
- A chart was drawn and saved in the notebook: {"kind": "file", "path": "{project}/analysis.ipynb", "contains": "image/png"}.`,
    targets: ["python.window", "vscode.explorer"],
    builtWith: "Python, pandas, matplotlib and Jupyter",
    run: "python3 -m venv .venv, then .venv/bin/pip install -r requirements.txt, then open the notebook in VS Code and run all cells",
  },
  streamlit: {
    pick: "a data web app with charts and controls (a stats explorer, a calculator with sliders, a dashboard) written in Python",
    tools: `A Python 3 Streamlit app (\`streamlit run app.py\`, shown in the browser at localhost:8501), edited in VS Code, tracked with Git, pushed to GitHub and deployed free on Streamlit Community Cloud. ${PY_VENV}`,
    scope: "It deploys to Streamlit Community Cloud's free plan from a public GitHub repository. Data comes from a CSV file in the project.",
    last: "The last milestone publishes the project to a public GitHub repository (from VS Code's Source Control) and deploys it on Streamlit Community Cloud in the browser (share.streamlit.io: sign in with GitHub, Create app, pick the repository and app.py, Deploy), ending with a live link.",
    checks: `${PY_CHECKS}
- {"kind": "http", "url": "http://localhost:8501"} when the app should be running; {"kind": "http", "url": "{liveUrl}"} for the deployed app.`,
    targets: ["chrome.address", "chrome.reload", "chrome.page"],
    builtWith: "Python, Streamlit and Streamlit Community Cloud",
    run: "python3 -m venv .venv, then .venv/bin/pip install -r requirements.txt, then .venv/bin/streamlit run app.py",
  },
  game: {
    pick: "a small 2D game in its own window (a dodger, a snake game, a platformer, a clicker) made with Python and pygame",
    tools: `A Python 3 game made with pygame-ce: it opens its own window when they run it. Edited in VS Code, tracked with Git, shared on GitHub. ${PY_VENV}`,
    scope: "Shapes and colours drawn in code, or free images they download (credit them in the README). One screen, a few minutes of play.",
    last: `${GITHUB_LAST} Add a screenshot or short clip of the game to the README.`,
    checks: PY_CHECKS,
    targets: ["python.window"],
    builtWith: "Python and pygame",
    run: "python3 -m venv .venv, then .venv/bin/pip install -r requirements.txt, then .venv/bin/python main.py",
  },
  docker: {
    pick: "a small web API or server (a URL shortener, a quote API, a to-do backend) in Python, packed in a Docker container",
    tools: `A Python 3 FastAPI server, packed in a Docker container with a Dockerfile and docker compose, run with Docker Desktop, edited in VS Code, tracked with Git, shared on GitHub. Its page and automatic docs open at localhost:8000.`,
    scope: "It runs on their Mac with Docker Desktop. Data in a JSON file or SQLite file inside the project (no separate database server). Nothing deployed: the repository is the link.",
    last: `${GITHUB_LAST} The README says how to start it with docker compose.`,
    checks: `- Files: {"kind": "file", "path": "{project}/Dockerfile", "contains": "FROM python"}, {"kind": "file", "path": "{project}/compose.yaml"}.
- {"kind": "http", "url": "http://localhost:8000/docs"} when the container should be running.
- {"kind": "command", "argv": ["docker", "compose", "ps"], "output": "running|Up"}. docker may only look: info, version, ps, images, compose ps, compose ls, compose config.`,
    targets: ["docker.window", "docker.containers", "chrome.address", "chrome.page"],
    builtWith: "Python, FastAPI and Docker",
    run: "docker compose up --build, then open http://localhost:8000/docs",
  },
  ml: {
    pick: "training a small machine learning model (recognise handwritten digits, sort flowers, guess wine quality from numbers) in Python with scikit-learn, inside a Docker container that has no internet: a sandbox",
    tools: `Python 3 with scikit-learn, run only inside a Docker container (no Python packages on the Mac itself). The learner writes the Dockerfile, builds the image with \`docker build -t digits .\` and trains with \`docker run --rm --network none -v "$PWD/models:/app/models" digits\` in VS Code's terminal: no internet inside, and only the models folder is shared with the Mac. train.py is written by the coding AI. Edited in VS Code, tracked with Git, shared on GitHub.`,
    scope: "The data is a dataset that comes with scikit-learn (load_digits, load_iris, load_wine: no download, so it works with no network) or a small CSV file in the project. A small model that trains in under a minute on a laptop: no GPU, no deep learning, no paid services. Nothing deployed: the repository is the link.",
    last: `${GITHUB_LAST} The README says how to build and run it with Docker, and shows the model's score.`,
    checks: `- Files: {"kind": "file", "path": "{project}/train.py", "contains": "fit\\\\("}, {"kind": "file", "path": "{project}/Dockerfile", "contains": "FROM python"}.
- The model was trained: {"kind": "file", "path": "{project}/models/model.joblib"}; its score: {"kind": "file", "path": "{project}/models/metrics.json", "contains": "accuracy"}.
- {"kind": "command", "argv": ["docker", "image", "inspect", "digits"]} (the image is built). docker may only look: info, version, ps, images, image inspect.`,
    targets: ["docker.window"],
    builtWith: "Python, scikit-learn and Docker",
    run: 'docker build -t digits ., then docker run --rm --network none -v "$PWD/models:/app/models" digits',
  },
  ios: {
    pick: "an iPhone app (a habit tracker, a flashcard app, a tip calculator) made with SwiftUI and tried in the Simulator",
    tools: "An iPhone app in Swift and SwiftUI, made in Xcode (the project is created with Xcode's New Project window in the project folder), run in the Simulator, tracked with Git, shared on GitHub. Claude Code edits the Swift files; they press Run in Xcode to see it.",
    scope: "It runs in the Simulator: no paid Apple developer account, no App Store. Data saved on the device (SwiftData or UserDefaults).",
    last: `${GITHUB_LAST} Add a Simulator screenshot to the README.`,
    checks: `- Xcode puts files in a folder named after the app, so don't guess paths. The Xcode project exists: {"kind": "command", "argv": ["git", "ls-files", "--cached", "--others", "--exclude-standard"], "output": "\\\\.xcodeproj/"}.
- A Swift file anywhere in the project contains something: {"kind": "command", "argv": ["git", "grep", "--untracked", "-q", "-e", "TextField", "--", "*.swift"]}.`,
    targets: ["xcode.run", "xcode.window", "simulator.window"],
    builtWith: "Swift, SwiftUI and Xcode",
    run: "open the .xcodeproj in Xcode, pick an iPhone Simulator, press Run",
  },
  extension: {
    pick: "a Chrome extension that changes or adds to web pages (a focus timer, a page highlighter, a tab saver)",
    tools: "A Chrome extension (Manifest V3, plain HTML, CSS and JavaScript), edited in VS Code, loaded into Chrome with Load unpacked at chrome://extensions, tracked with Git, shared on GitHub.",
    scope: "Plain JavaScript, no build step and no npm. Not published to the Chrome Web Store (that costs money): the repository is the link.",
    last: `${GITHUB_LAST} The README says how to load it with Load unpacked.`,
    checks: `- Files: {"kind": "file", "path": "{project}/manifest.json", "contains": "\\"manifest_version\\":\\\\s*3"}, {"kind": "file", "path": "{project}/popup.html"}.`,
    targets: ["chrome.address", "chrome.extensions", "chrome.reload", "chrome.page"],
    builtWith: "JavaScript and Chrome's extension APIs",
    run: "open chrome://extensions, turn on Developer mode, click Load unpacked and pick the folder",
  },
};

/** The kinds, for the idea writer to choose from. */
export function stackMenu(): string {
  return STACK_IDS.map((id) => `- "${id}": ${STACKS[id].pick}.`).join("\n");
}

/** Everything a prompt needs to know about this project's kind, in a few lines. */
export function stackText(id: StackId): string {
  const s = STACKS[id];
  const share = SHARE[id].host ? `Shared as a live link on ${SHARE[id].host}.` : "Shared as a public GitHub repository.";
  return `KIND OF PROJECT: ${STACK_LABEL[id]}. ${s.tools} ${share} The person asks Claude Code (an AI coding tool they run in the terminal) to write the code.`;
}
