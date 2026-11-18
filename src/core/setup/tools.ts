// The tools one kind of project needs (PRD §5.3, §7), after the common setup: Node for a website, Python for the
// Python kinds, Docker Desktop, Xcode. Scripted, no AI, every step checked by plain code. A step whose check already
// passes (the tool is there from before) is marked done by the guide on its own: a download step also passes when the
// tool is installed, so nobody downloads what they have.
import type { Check } from "../../shared/plan.ts";
import type { StackId } from "../../shared/stacks.ts";
import type { NewMilestone, NewStep } from "../db.ts";
import { PASTE, withTools } from "./milestone0.ts";

/** Next.js 16 needs Node 20.9 or newer. */
export const MIN_NODE = "20.9.0";
/** Apple's own python3 (from the command line tools) is 3.9: too old for current libraries, and has no window support. */
export const MIN_PYTHON = "3.10.0";

// Worded like milestone 0: the app, the exact place, the exact thing to click or paste, and what shows after.
// A download and its install are two steps, each with its own check, so the arrow moves from the browser to Finder.
const ADDRESS = "In your browser, click the address bar at the top, paste the address (press ⌘V) and press Return.";
const INSTALLER = "Click **Continue** until you can click **Install**, type your Mac password when it asks, and at the end click **Close**.";

const nodeIsNew: Check = { kind: "command", argv: ["node", "--version"], cwd: "home", minVersion: MIN_NODE };

const NODE_DOWNLOAD: NewStep = {
  title: "Download Node.js",
  instructions: `${ADDRESS} On the page that opens, click the green **macOS Installer (.pkg)** button.`,
  whyItMatters: "Node runs JavaScript outside the browser. Your project's tools (Next.js, npm) need it.",
  doneWhen: "The Node.js installer is in your Downloads folder.",
  expect: "A file whose name starts with node-v and ends in .pkg arrives in your Downloads folder.",
  estimatedMinutes: 2,
  searchTerms: ["node.js download mac installer"],
  check: { kind: "any", checks: [nodeIsNew, { kind: "download", name: "^node-v.*\\.pkg$" }] },
  target: { name: "chrome.address" },
  bubble: "Click here, paste this address and press Return. Then click the green macOS Installer (.pkg) button",
  copyText: "https://nodejs.org/en/download",
};

const NODE: NewStep = {
  title: "Install Node.js",
  instructions: `In Finder, click **Downloads** in the left sidebar and double-click the file that starts with **node-v**. An installer window opens. ${INSTALLER}`,
  whyItMatters: "The installer puts `node` and `npm` on your Mac, where Terminal can find them.",
  doneWhen: `\`node --version\` prints ${MIN_NODE.split(".")[0]} or newer.`,
  expect: "The installer's last page says \"The installation was completed successfully.\"",
  estimatedMinutes: 3,
  searchTerms: ["install node.js mac pkg"],
  check: nodeIsNew,
  target: { name: "finder.window" },
  bubble: "Click Downloads and double-click the node-v file. In the installer: Continue, Install, your password, Close",
};

const pythonIsNew: Check = { kind: "command", argv: ["python3", "--version"], cwd: "home", minVersion: MIN_PYTHON };

const PYTHON_DOWNLOAD: NewStep = {
  title: "Download Python",
  instructions: `${ADDRESS} On the page that opens, click the yellow **Download Python 3** button near the top.`,
  whyItMatters: "Python runs your code. The version from python.org is new, and can open windows (charts, games).",
  doneWhen: "The Python installer is in your Downloads folder.",
  expect: "A file whose name starts with python-3 and ends in .pkg arrives in your Downloads folder.",
  estimatedMinutes: 2,
  searchTerms: ["python.org download mac"],
  check: withTools({ kind: "any", checks: [pythonIsNew, { kind: "download", name: "^python-3.*\\.pkg$" }] }),
  target: { name: "chrome.address" },
  bubble: "Click here, paste this address and press Return. Then click the yellow Download Python 3 button",
  copyText: "https://www.python.org/downloads/",
};

const PYTHON: NewStep = {
  title: "Install Python",
  instructions: `In Finder, click **Downloads** in the left sidebar and double-click the file that starts with **python-3**. An installer window opens. ${INSTALLER} A Finder window with Python's folder opens: in it, double-click **Install Certificates.command**.`,
  whyItMatters: "The installer puts a new `python3` on your Mac. The certificates let Python download packages safely.",
  doneWhen: `\`python3 --version\` prints ${MIN_PYTHON.split(".").slice(0, 2).join(".")} or newer.`,
  expect: "The installer's last page says \"The installation was successful.\" Then a small Terminal window runs for a few seconds and ends with \"[Process completed]\".",
  estimatedMinutes: 4,
  searchTerms: ["install python mac pkg"],
  check: withTools(pythonIsNew),
  target: { name: "finder.window" },
  bubble: "Click Downloads and double-click the python-3 file. In the installer: Continue, Install, your password, Close",
};

/** VS Code keeps a list of its installed extensions in this file (Cursor in its own folder). */
const hasExtension = (id: string): Check => ({
  kind: "any",
  checks: [
    { kind: "file", path: "{home}/.vscode/extensions/extensions.json", contains: id.replace(/\./g, "\\.") },
    { kind: "file", path: "{home}/.cursor/extensions/extensions.json", contains: id.replace(/\./g, "\\.") },
  ],
});

/** Installing one VS Code extension: the same four moves each time. */
const extension = (name: string, id: string, why: string): NewStep => ({
  title: `Add ${name} to VS Code`,
  instructions: `In VS Code, click the **Extensions** icon in the bar on the left (four small squares). In the search box at the top of that list, type \`${name}\` and press Return. On the first result, **${name}** by Microsoft, click the blue **Install** button.`,
  whyItMatters: why,
  doneWhen: `The ${name} extension is installed in VS Code.`,
  expect: `After a few seconds the blue Install button is gone, and ${name} shows a small gear instead.`,
  estimatedMinutes: 2,
  searchTerms: [`vs code ${name.toLowerCase()} extension`],
  check: hasExtension(id),
  target: { name: "vscode.extensions" },
  bubble: `Click Extensions here, type ${name} in the search box, then click Install on ${name} by Microsoft`,
  copyText: name,
});

export const PYTHON_EXTENSION = extension("Python", "ms-python.python", "The extension lets VS Code run your Python, show mistakes as you type, and pick your project's Python.");
const JUPYTER_EXTENSION = extension("Jupyter", "ms-toolsai.jupyter", "Jupyter notebooks mix code, charts and notes in one file: you run a bit, look at the result, and go on.");

/**
 * Docker Desktop in one line, with no clicks and no password: download the disk image for this Mac's chip, copy the
 * app out of it, put it away. The copy goes to a hidden name first and is renamed at the end, so the step's check
 * ("Docker is in Applications") can't pass while the copy is half done. Gaide runs exactly this line (core/coach.ts).
 */
export const DOCKER_INSTALL_LINE =
  'A=$([ "$(uname -m)" = arm64 ] && echo arm64 || echo amd64) && curl -fL --progress-bar -o ~/Downloads/Docker.dmg "https://desktop.docker.com/mac/main/$A/Docker.dmg" && hdiutil attach -nobrowse -quiet -mountpoint /tmp/gaide-docker ~/Downloads/Docker.dmg && rm -rf /Applications/.Docker.app && cp -R /tmp/gaide-docker/Docker.app /Applications/.Docker.app && hdiutil detach -quiet /tmp/gaide-docker && mv /Applications/.Docker.app /Applications/Docker.app && rm ~/Downloads/Docker.dmg';

export const DOCKER: NewStep = {
  title: "Install Docker Desktop",
  instructions: `In Terminal, ${PASTE}. It downloads Docker Desktop for this Mac (about 600 MB, so it takes a few minutes) and copies it into Applications. Wait until Terminal shows a new empty line.`,
  whyItMatters: "Docker runs your program in a container: a small, sealed computer that works the same on any machine.",
  doneWhen: "Docker is in Applications.",
  expect: "A bar of # signs that fills up while it downloads. Then, after a minute of copying, a new empty line and no error.",
  estimatedMinutes: 6,
  searchTerms: ["install docker desktop mac"],
  check: { kind: "app", names: ["Docker"] },
  target: { name: "terminal.input" },
  bubble: "Paste this here and press Return. It downloads Docker Desktop and puts it in Applications",
  copyText: DOCKER_INSTALL_LINE,
};

export const DOCKER_RUNNING: NewStep = {
  title: "Start Docker",
  instructions: "Press ⌘ Space, type `Docker` and press Return to open Docker Desktop. If the Mac asks whether to open it, click **Open**. Click **Accept** for its terms, choose **Use recommended settings**, type your Mac password, and skip the sign-in and the questions. Then wait until the bottom left corner of its window says **Engine running**.",
  whyItMatters: "The Docker engine runs in the background. Your `docker` commands talk to it.",
  doneWhen: "`docker info` works.",
  expect: "Docker Desktop's window shows an empty Containers list, and the bottom left corner is green and says \"Engine running\".",
  estimatedMinutes: 3,
  searchTerms: ["docker desktop engine running"],
  check: { kind: "command", argv: ["docker", "info"], cwd: "home" },
  target: { name: "docker.window" },
  bubble: "In Docker Desktop: Accept, Use recommended settings, skip the sign-in. Wait for Engine running at the bottom left",
};

const XCODE: NewStep = {
  title: "Install Xcode",
  instructions: "Press ⌘ Space, type `App Store` and press Return. In the App Store, click **Search** at the top left, type `Xcode` and press Return. On Xcode's row, click **Get**, then **Install** (sign in with your Apple Account if it asks). It is big: it can take an hour. You can do other things while it downloads.",
  whyItMatters: "Xcode is Apple's tool for making iPhone apps. It has the Simulator, a pretend iPhone on your Mac.",
  doneWhen: "Xcode is in Applications.",
  expect: "The Get button turns into a circle that fills up. When it is full, the button says **Open**.",
  estimatedMinutes: 60,
  searchTerms: ["install xcode app store"],
  check: { kind: "app", names: ["Xcode"] },
  target: { app: "App Store" },
  bubble: "In the App Store: click Search, type Xcode, press Return, then click Get and Install. It takes up to an hour",
};

const XCODE_SELECTED: NewStep = {
  title: "Point the tools at Xcode",
  instructions: `In Terminal, ${PASTE}. It asks for your Mac password: type it and press Return. Terminal shows nothing while you type a password: that is normal.`,
  whyItMatters: "Your Mac had only the small command line tools. Now the full Xcode builds your app.",
  doneWhen: "`xcodebuild -version` prints a version.",
  expect: "After your password, Terminal shows a new empty line and no error.",
  estimatedMinutes: 2,
  searchTerms: ["xcode-select switch"],
  check: { kind: "all", checks: [{ kind: "command", argv: ["xcode-select", "-p"], cwd: "home", output: "Xcode" }, { kind: "command", argv: ["xcodebuild", "-version"], cwd: "home" }] },
  target: { name: "terminal.input" },
  bubble: "Paste the command here, press Return, then type your Mac password (it stays hidden as you type)",
  copyText: "sudo xcode-select -s /Applications/Xcode.app/Contents/Developer && sudo xcodebuild -license accept",
};

const XCODE_IOS: NewStep = {
  title: "Let Xcode get the iPhone parts",
  instructions: "Press ⌘ Space, type `Xcode` and press Return. The first time, Xcode asks which platforms to develop for: keep **iOS** ticked and click **Download & Install**. Wait until the download bar is gone. (If Xcode shows its welcome window with no question, the iPhone parts are there already.)",
  whyItMatters: "The Simulator needs a copy of iOS to run your app in. Xcode downloads it once.",
  doneWhen: "Xcode is open and its welcome window shows.",
  expect: "Xcode's welcome window, with **Create New Project…** in it.",
  estimatedMinutes: 15,
  searchTerms: ["xcode download ios simulator"],
  check: { kind: "window", app: "xcode" },
  target: { name: "xcode.window" },
  bubble: "Open Xcode. Keep iOS ticked, click Download & Install, and wait until the download bar is gone",
};

const CHROME_DOWNLOAD: NewStep = {
  title: "Download Chrome",
  instructions: `${ADDRESS} On the page that opens, click the blue **Download Chrome** button.`,
  whyItMatters: "A Chrome extension runs inside Chrome, so you need Chrome to try yours.",
  doneWhen: "googlechrome.dmg is in your Downloads folder.",
  expect: "A file named googlechrome.dmg arrives in your Downloads folder.",
  estimatedMinutes: 2,
  searchTerms: ["download chrome mac"],
  check: { kind: "any", checks: [{ kind: "app", names: ["Google Chrome"] }, { kind: "download", name: "^googlechrome.*\\.dmg$" }] },
  target: { name: "chrome.address" },
  bubble: "Click here, paste this address and press Return. Then click the blue Download Chrome button",
  copyText: "https://www.google.com/chrome/",
};

const CHROME: NewStep = {
  title: "Install Chrome",
  instructions: "In Finder, click **Downloads** in the left sidebar and double-click **googlechrome.dmg**. A window with two icons opens: drag the **Google Chrome** icon onto the **Applications** folder next to it.",
  whyItMatters: "You'll load your extension into Chrome to try it.",
  doneWhen: "Google Chrome is in Applications.",
  expect: "A bar shows the copy for a moment. After it, Google Chrome is in your Applications folder.",
  estimatedMinutes: 2,
  searchTerms: ["install chrome mac"],
  check: { kind: "app", names: ["Google Chrome"] },
  target: { name: "finder.window" },
  bubble: "Click Downloads, double-click googlechrome.dmg, then drag Google Chrome onto the Applications folder",
};

const PYTHON_TOOLS = [PYTHON_DOWNLOAD, PYTHON, PYTHON_EXTENSION];

const STEPS: Record<StackId, NewStep[]> = {
  web: [NODE_DOWNLOAD, NODE],
  python: PYTHON_TOOLS,
  data: [...PYTHON_TOOLS, JUPYTER_EXTENSION],
  streamlit: PYTHON_TOOLS,
  game: PYTHON_TOOLS,
  docker: [DOCKER, DOCKER_RUNNING, PYTHON_EXTENSION],
  // PyTorch runs on the Mac itself (its GPU). Docker is an optional milestone at the end (setup/start.ts).
  ml: PYTHON_TOOLS,
  ios: [XCODE, XCODE_SELECTED, XCODE_IOS],
  extension: [CHROME_DOWNLOAD, CHROME],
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
