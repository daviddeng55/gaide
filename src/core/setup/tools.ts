// The tools one kind of project needs (PRD §5.3, §7), after the common setup: Node for a website, Python for the
// Python kinds, Docker Desktop, Xcode. Scripted, no AI, every step checked by plain code. A step whose check already
// passes (the tool is there from before) is marked done by the guide on its own.
import type { Check } from "../../shared/plan.ts";
import type { StackId } from "../../shared/stacks.ts";
import type { NewMilestone, NewStep } from "../db.ts";
import { withTools } from "./milestone0.ts";

/** Next.js 16 needs Node 20.9 or newer. */
export const MIN_NODE = "20.9.0";
/** Apple's own python3 (from the command line tools) is 3.9: too old for current libraries, and has no window support. */
export const MIN_PYTHON = "3.10.0";

const NODE: NewStep = {
  title: "Install Node.js",
  instructions: "Go to nodejs.org, download the **LTS** installer for macOS, open it and click through. Then come back here.",
  whyItMatters: "Node runs JavaScript outside the browser. Your project's tools (Next.js, npm) need it.",
  doneWhen: `\`node --version\` prints ${MIN_NODE.split(".")[0]} or newer.`,
  estimatedMinutes: 5,
  searchTerms: ["node.js LTS download"],
  check: { kind: "command", argv: ["node", "--version"], cwd: "home", minVersion: MIN_NODE },
  target: { name: "chrome.address" },
  bubble: "Go to nodejs.org and download the LTS installer",
  copyText: "https://nodejs.org/en/download",
};

const PYTHON: NewStep = {
  title: "Install Python",
  instructions:
    "Go to python.org, download the latest Python 3 installer for macOS, open it and click through. When it finishes, double-click **Install Certificates.command** in the folder that opens.",
  whyItMatters: "Python runs your code. The version from python.org is new, and can open windows (charts, games).",
  doneWhen: `\`python3 --version\` prints ${MIN_PYTHON.split(".").slice(0, 2).join(".")} or newer.`,
  estimatedMinutes: 6,
  searchTerms: ["python.org download mac"],
  check: withTools({ kind: "command", argv: ["python3", "--version"], cwd: "home", minVersion: MIN_PYTHON }),
  target: { name: "chrome.address" },
  bubble: "Go to python.org and download Python 3 for macOS",
  copyText: "https://www.python.org/downloads/macos/",
};

/** VS Code keeps a list of its installed extensions in this file (Cursor in its own folder). */
const hasExtension = (id: string): Check => ({
  kind: "any",
  checks: [
    { kind: "file", path: "{home}/.vscode/extensions/extensions.json", contains: id.replace(/\./g, "\\.") },
    { kind: "file", path: "{home}/.cursor/extensions/extensions.json", contains: id.replace(/\./g, "\\.") },
  ],
});

const PYTHON_EXTENSION: NewStep = {
  title: "Add Python to VS Code",
  instructions: "In VS Code, open **Extensions**, search for `Python`, and install the one by Microsoft.",
  whyItMatters: "The extension lets VS Code run your Python, show mistakes as you type, and pick your project's Python.",
  doneWhen: "The Python extension is installed in VS Code.",
  estimatedMinutes: 2,
  searchTerms: ["vs code python extension"],
  check: hasExtension("ms-python.python"),
  target: { name: "vscode.extensions" },
  bubble: "Open Extensions, search Python, install the one by Microsoft",
  copyText: "ms-python.python",
};

const JUPYTER_EXTENSION: NewStep = {
  title: "Add Jupyter to VS Code",
  instructions: "In VS Code, open **Extensions**, search for `Jupyter`, and install the one by Microsoft.",
  whyItMatters: "Jupyter notebooks mix code, charts and notes in one file: you run a bit, look at the result, and go on.",
  doneWhen: "The Jupyter extension is installed in VS Code.",
  estimatedMinutes: 2,
  searchTerms: ["vs code jupyter extension"],
  check: hasExtension("ms-toolsai.jupyter"),
  target: { name: "vscode.extensions" },
  bubble: "Open Extensions, search Jupyter, install the one by Microsoft",
  copyText: "ms-toolsai.jupyter",
};

const DOCKER: NewStep = {
  title: "Install Docker Desktop",
  instructions: "Go to docker.com, download Docker Desktop for Mac (pick Apple chip or Intel chip, to match your Mac), and drag it into Applications.",
  whyItMatters: "Docker runs your program in a container: a small, sealed computer that works the same on any machine.",
  doneWhen: "Docker is in Applications.",
  estimatedMinutes: 8,
  searchTerms: ["docker desktop mac download"],
  check: { kind: "app", names: ["Docker"] },
  target: { name: "chrome.address" },
  bubble: "Go to docker.com and download Docker Desktop for Mac",
  copyText: "https://www.docker.com/products/docker-desktop/",
};

const DOCKER_RUNNING: NewStep = {
  title: "Start Docker",
  instructions: "Open Docker Desktop, accept its terms and skip the sign-in. Wait until it says the engine is running.",
  whyItMatters: "The Docker engine runs in the background. Your `docker` commands talk to it.",
  doneWhen: "`docker info` works.",
  estimatedMinutes: 3,
  searchTerms: ["docker desktop engine running"],
  check: { kind: "command", argv: ["docker", "info"], cwd: "home" },
  target: { name: "docker.window" },
  bubble: "Open Docker Desktop and wait until the engine is running",
};

const XCODE: NewStep = {
  title: "Install Xcode",
  instructions: "Open the App Store, search for **Xcode**, and click Get. It's big: it can take an hour. Then open Xcode once and let it install the iOS parts.",
  whyItMatters: "Xcode is Apple's tool for making iPhone apps. It has the Simulator, a pretend iPhone on your Mac.",
  doneWhen: "Xcode is in Applications.",
  estimatedMinutes: 60,
  searchTerms: ["install xcode app store"],
  check: { kind: "app", names: ["Xcode"] },
  target: { app: "App Store" },
  bubble: "In the App Store, search Xcode and click Get",
};

const XCODE_SELECTED: NewStep = {
  title: "Point the tools at Xcode",
  instructions: "In Terminal, paste the command from Gaide, press Return and type your Mac password (Terminal shows nothing as you type it: that's normal). It tells your Mac's developer tools to use Xcode.",
  whyItMatters: "Your Mac had only the small command line tools. Now the full Xcode builds your app.",
  doneWhen: "`xcodebuild -version` prints a version.",
  estimatedMinutes: 2,
  searchTerms: ["xcode-select switch"],
  check: { kind: "all", checks: [{ kind: "command", argv: ["xcode-select", "-p"], cwd: "home", output: "Xcode" }, { kind: "command", argv: ["xcodebuild", "-version"], cwd: "home" }] },
  target: { name: "terminal.input" },
  bubble: "Paste the command here, press Return, then type your Mac password (it stays hidden as you type)",
  copyText: "sudo xcode-select -s /Applications/Xcode.app/Contents/Developer && sudo xcodebuild -license accept",
};

const CHROME: NewStep = {
  title: "Install Chrome",
  instructions: "Go to google.com/chrome, download Chrome and drag it into Applications. You'll load your extension into it.",
  whyItMatters: "A Chrome extension runs inside Chrome, so you need Chrome to try yours.",
  doneWhen: "Google Chrome is in Applications.",
  estimatedMinutes: 4,
  searchTerms: ["download chrome mac"],
  check: { kind: "app", names: ["Google Chrome"] },
  target: { name: "chrome.address" },
  bubble: "Go to google.com/chrome and download Chrome",
  copyText: "https://www.google.com/chrome/",
};

const STEPS: Record<StackId, NewStep[]> = {
  web: [NODE],
  python: [PYTHON, PYTHON_EXTENSION],
  data: [PYTHON, PYTHON_EXTENSION, JUPYTER_EXTENSION],
  streamlit: [PYTHON, PYTHON_EXTENSION],
  game: [PYTHON, PYTHON_EXTENSION],
  docker: [DOCKER, DOCKER_RUNNING, PYTHON_EXTENSION],
  ios: [XCODE, XCODE_SELECTED],
  extension: [CHROME],
};

/** The tools milestone for this kind of project, right after the common setup. */
export function toolsMilestone(stack: StackId): NewMilestone {
  return {
    title: "Get the tools for this project",
    goal: "By the end of this milestone you'll have everything this kind of project needs installed and working.",
    kind: "setup",
    steps: STEPS[stack].map((s) => ({ ...s })),
  };
}
