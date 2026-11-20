// One hand-written plan per kind of project (written the way the plan prompt asks), sent through the real
// pipeline: the output schema, the check rules (no repair call needed), the target parser, and the database.
import { wordingProblem } from "./stepRules.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { STACK_IDS, type StackId } from "../shared/stacks.ts";
import { AiClient } from "./ai/client.ts";
import { MockProvider } from "./ai/provider.ts";
import { GuideDb } from "./db.ts";
import { generatePlan, isTutorStack } from "./planner.ts";
import { planSystem } from "./prompts/plan.ts";
import { setupMilestone } from "./setup/milestone0.ts";
import { toolsMilestone } from "./setup/tools.ts";

type C = Record<string, unknown>;
const file = (path: string, contains?: string): C => ({ kind: "file", path: `{project}/${path}`, ...(contains ? { contains } : {}) });
const grep = (pattern: string, glob: string, extended = false): C => ({
  kind: "command",
  argv: ["git", "grep", "--untracked", "-q", ...(extended ? ["-E"] : []), "-e", pattern, "--", glob],
});
const committed = (word: string): C => ({ kind: "command", argv: ["git", "log", "--oneline"], output: word });
const git = (is: string): C => ({ kind: "git", is });
const http = (url: string, contains?: string): C => ({ kind: "http", url, ...(contains ? { contains } : {}) });
const venvPip = (pkg: string): C => ({ kind: "command", argv: [".venv/bin/python", "-m", "pip", "show", pkg] });

/** [title, instructions, whyItMatters, doneWhen, minutes, check, target, bubble] */
type Row = [string, string, string, string, number, C, string, string];
const ms = (title: string, goal: string, rows: Row[]) => ({
  title,
  goal: `By the end of this milestone you'll have ${goal}`,
  steps: rows.map(([t, instructions, whyItMatters, doneWhen, estimatedMinutes, check, target, bubble]) => ({
    title: t,
    instructions,
    // Plans as a model wrote them before steps had "expect", and with short words: the planner has to deal with both.
    expect: "",
    whyItMatters,
    doneWhen,
    estimatedMinutes,
    searchTerms: [t.toLowerCase()],
    check,
    target,
    bubble,
  })),
});

const VENV: Row = [
  "Make a virtual environment",
  "In the terminal, in your project folder, run `python3 -m venv .venv`.",
  "A virtual environment keeps this project's packages apart from every other project's.",
  "The folder `.venv` exists.",
  15,
  file(".venv/bin/python"),
  "terminal.input",
  "Type python3 -m venv .venv and press Return",
];
const shareOnGitHub = (readme: Row, extra: Row[] = []) =>
  ms("Share it on GitHub", "a public GitHub repository with a README anyone can follow.", [
    readme,
    ...extra,
    ["Make a GitHub repository", "On github.com, make a new public repository with your project's name, then copy the `git remote add` command it shows and run it.", "The remote is where GitHub keeps your code online.", "`git remote -v` lists GitHub.", 25, git("hasRemote"), "chrome.address", "Make a public repository on github.com"],
    ["Push your work", "Run `git push -u origin main`.", "Pushing sends your commits to GitHub, so others can see them.", "GitHub shows your files.", 15, git("pushed"), "terminal.input", "Type git push -u origin main and press Return"],
  ]);

export const PLANS: Record<Exclude<StackId, "web">, ReturnType<typeof ms>[]> = {
  python: [
    ms("Your first script", "a Python script that greets you in the terminal.", [
      VENV,
      ["Write the first script", "Ask Claude Code to make `main.py` that prints a welcome line for Crag Quiz.", "A script is a list of steps Python runs from top to bottom.", "`main.py` prints a welcome line.", 30, file("main.py", "print\\("), "terminal.input", "Ask Claude Code for a main.py that prints a welcome"],
      ["Run it and commit", "Run `.venv/bin/python main.py`, read what it prints, then commit with the message `first script`.", "A commit is a save point you can go back to.", "There's a commit.", 20, git("hasCommits"), "terminal.input", "Run your script, then commit it"],
    ]),
    ms("The quiz", "a quiz that asks questions and keeps score.", [
      ["Store the questions", "Ask Claude Code to keep 10 grade and gear questions with their answers in a list called `questions`.", "A list of dictionaries keeps each question next to its answer.", "`main.py` has the questions.", 75, grep("questions", "*.py"), "vscode.explorer", "Ask Claude Code to add a questions list"],
      ["Ask them one by one", "Ask Claude Code to loop over the questions, read each answer with `input()`, and say right or wrong.", "A loop runs the same steps for each item.", "The quiz asks every question.", 75, grep("input(", "*.py"), "terminal.input", "Ask Claude Code to ask each question in a loop"],
      ["Keep score", "Ask Claude Code to count right answers and print the score at the end.", "A variable can hold a number that changes as the program runs.", "The quiz ends with a score.", 60, grep("score", "*.py"), "terminal.input", "Ask Claude Code to print your score at the end"],
      ["Test the scoring", "Ask Claude Code to install pytest and write `test_quiz.py` for the scoring, then run `.venv/bin/python -m pytest`.", "A test checks your code still works after a change.", "pytest passes.", 75, { kind: "command", argv: [".venv/bin/python", "-m", "pytest"] }, "terminal.input", "Run the tests with pytest"],
    ]),
    shareOnGitHub(["Write the README", "Ask Claude Code for a README with what Crag Quiz does, an example run, and how to start it.", "A README is the first thing people read on GitHub.", "README.md says how to run it.", 40, file("README.md", "python"), "vscode.explorer", "Ask Claude Code to write the README"]),
  ],
  data: [
    ms("Load your climbing data", "your climbs loaded in a notebook, showing the first rows.", [
      VENV,
      ["Install the data tools", "Ask Claude Code to write `requirements.txt` with pandas, matplotlib and ipykernel, and install it into `.venv`.", "pandas reads tables; matplotlib draws charts; ipykernel lets the notebook use your environment.", "pandas is installed.", 20, venvPip("pandas"), "terminal.input", "Ask Claude Code to install pandas and matplotlib"],
      ["Add your data", "Make `climbs.csv` in the project with the columns date, route and grade (export your log, or type 20 climbs).", "A CSV file is a table saved as plain text.", "`climbs.csv` has a grade column.", 35, file("climbs.csv", "grade"), "finder.window", "Put climbs.csv in your project folder"],
      ["Load it in a notebook", "Ask Claude Code to make `analysis.ipynb` that loads `climbs.csv` with pandas and shows the first rows. Open it in VS Code and pick `.venv` as the kernel.", "A notebook runs code in small cells and shows each result under it.", "The notebook shows your first rows.", 45, file("analysis.ipynb", "read_csv"), "vscode.explorer", "Open analysis.ipynb and run the first cell"],
    ]),
    ms("Draw your charts", "two charts of your climbing in the notebook.", [
      ["Grades over time", "Ask Claude Code for a cell that draws your grade over time as a line chart. Run it.", "A line chart shows how one value changes over time.", "The chart shows under the cell.", 75, file("analysis.ipynb", "image/png"), "vscode.explorer", "Ask Claude Code for a grades-over-time chart"],
      ["Sends per month", "Ask Claude Code for a bar chart of sends per month, using `groupby`. Run it.", "groupby splits a table into groups and counts each one.", "A bar chart shows sends per month.", 75, grep("groupby", "*.ipynb"), "vscode.explorer", "Ask Claude Code for a sends-per-month bar chart"],
      ["See a chart in its own window", "Ask Claude Code for `plot.py` that draws the line chart with `plt.show()`, then run `.venv/bin/python plot.py`. Zoom in on the window.", "plt.show() opens an interactive window you can zoom and save from.", "A chart window opened.", 40, file("plot.py", "plt\\.show"), "python.window", "Run plot.py: the chart opens in its own window"],
      ["Commit your charts", "In Source Control, commit with the message `charts`.", "Each commit records what you changed and why.", "There's a commit about charts.", 15, committed("chart"), "vscode.sourceControl", "Commit your charts"],
    ]),
    shareOnGitHub(["Write the README", "Ask Claude Code for a README with what you found, one chart image, and how to run the notebook.", "A picture of a chart shows what you found at a glance.", "README.md has an image.", 45, file("README.md", "!\\["), "vscode.explorer", "Ask Claude Code for a README with a chart"]),
  ],
  streamlit: [
    ms("A first Streamlit app", "an app with a title showing at localhost:8501.", [
      VENV,
      ["Install Streamlit", "Ask Claude Code to write `requirements.txt` with streamlit and pandas, and install it into `.venv`.", "Streamlit turns a Python script into a web page.", "streamlit is installed.", 20, venvPip("streamlit"), "terminal.input", "Ask Claude Code to install streamlit and pandas"],
      ["Write app.py", "Ask Claude Code for `app.py` with the title Grade Explorer.", "Each `st.` call adds one thing to the page, top to bottom.", "app.py has a title.", 35, file("app.py", "st\\.title"), "vscode.explorer", "Ask Claude Code for app.py with a title"],
      ["Run it", "Run `.venv/bin/streamlit run app.py` and look at the page.", "The app reruns your script each time you change something.", "localhost:8501 shows the app.", 20, http("http://localhost:8501"), "chrome.page", "Run streamlit run app.py and look at the page"],
    ]),
    ms("Explore your climbs", "a chart and a slider that change it.", [
      ["Add your data", "Put `climbs.csv` (date, route, grade) in the project.", "The app reads this file each time it runs.", "climbs.csv has a grade column.", 30, file("climbs.csv", "grade"), "finder.window", "Put climbs.csv in your project folder"],
      ["Draw a chart", "Ask Claude Code to load `climbs.csv` and show sends per month as a chart.", "st.bar_chart draws a chart straight from a table.", "The page shows a chart.", 75, grep("st\\.(bar|line)_chart", "*.py", true), "chrome.page", "Ask Claude Code for a sends-per-month chart"],
      ["Add a grade slider", "Ask Claude Code for a slider that shows only climbs at or above a grade.", "A widget's value goes into a variable; the script reruns when it changes.", "Moving the slider changes the chart.", 75, grep("st.slider", "*.py"), "chrome.reload", "Ask Claude Code for a grade slider"],
      ["Commit", "Commit with the message `grade slider`.", "Small commits make it easy to find what broke.", "There's a commit about the slider.", 15, committed("slider"), "vscode.sourceControl", "Commit your slider"],
    ]),
    ms("Put it online", "a live link anyone can open.", [
      ["Make a GitHub repository", "Make a new public repository on github.com and run the `git remote add` command it shows.", "Streamlit Community Cloud deploys from GitHub.", "`git remote -v` lists GitHub.", 25, git("hasRemote"), "chrome.address", "Make a public repository on github.com"],
      ["Push your work", "Run `git push -u origin main`.", "Pushing sends your commits to GitHub.", "GitHub shows your files.", 15, git("pushed"), "terminal.input", "Type git push -u origin main and press Return"],
      ["Deploy", "Go to share.streamlit.io, sign in with GitHub, pick your repository and `app.py`, and deploy. Paste the link into Gaide.", "Deploying runs your app on a server, so anyone can open it.", "The live link opens.", 35, http("{liveUrl}"), "chrome.address", "Go to share.streamlit.io and deploy your app"],
      ["Add the link to the README", "Ask Claude Code for a README with the live link and how to run it.", "The link lets people try it without installing anything.", "README.md has the link.", 30, file("README.md", "streamlit\\.app"), "vscode.explorer", "Ask Claude Code to put the live link in the README"],
    ]),
  ],
  game: [
    ms("Open a game window", "an empty game window that opens and closes cleanly.", [
      VENV,
      ["Install pygame", "Ask Claude Code to write `requirements.txt` with pygame-ce and install it into `.venv`.", "pygame draws shapes and reads the keyboard.", "pygame-ce is installed.", 20, venvPip("pygame-ce"), "terminal.input", "Ask Claude Code to install pygame-ce"],
      ["Make the window", "Ask Claude Code for `main.py` that opens an 800 by 600 window and closes when you click its close button.", "Every game runs a loop: read input, update, draw, repeat.", "main.py opens a window.", 45, file("main.py", "set_mode"), "terminal.input", "Ask Claude Code for main.py that opens a window"],
      ["Run it and commit", "Run `.venv/bin/python main.py`, look at the window, close it, then commit.", "Seeing it run is how you know the loop works.", "There's a commit.", 20, git("hasCommits"), "python.window", "Run main.py: your game window opens here"],
    ]),
    ms("Make it a game", "a climber who dodges falling rocks, with a score.", [
      ["Move the climber", "Ask Claude Code for a climber at the bottom that moves with the left and right arrow keys.", "The game checks which keys are held on every frame.", "The arrows move the climber.", 80, grep("K_LEFT", "*.py"), "python.window", "Ask Claude Code to move the climber with the arrows"],
      ["Drop rocks", "Ask Claude Code for rocks that fall from random places at the top.", "Each rock is a rectangle whose y grows every frame.", "Rocks fall.", 90, grep("rock", "*.py"), "python.window", "Ask Claude Code for falling rocks"],
      ["Hits and score", "Ask Claude Code to end the round when a rock hits you and to show a score that grows over time.", "colliderect tells you when two rectangles overlap.", "A hit ends the round; the score shows.", 75, grep("colliderect", "*.py"), "python.window", "Ask Claude Code for hits and a score"],
      ["Commit", "Commit with the message `score and rocks`.", "Commit when something works, before the next change.", "There's a commit about the score.", 15, committed("score"), "vscode.sourceControl", "Commit your game"],
    ]),
    shareOnGitHub(["Write the README", "Take a screenshot of the game (⌘ Shift 4), add it to the project, and ask Claude Code for a README with it, the controls, and how to run it.", "A screenshot shows the game before anyone installs it.", "README.md mentions pygame.", 40, file("README.md", "pygame"), "vscode.explorer", "Ask Claude Code for a README with your screenshot"]),
  ],
  docker: [
    ms("A tiny API in a container", "an API running in Docker, with its docs page at localhost:8000/docs.", [
      ["Write the API", "Ask Claude Code for `main.py`: a FastAPI app whose home page returns a hello message.", "An API answers requests with data instead of web pages.", "main.py makes a FastAPI app.", 40, grep("FastAPI", "*.py"), "terminal.input", "Ask Claude Code for a FastAPI app in main.py"],
      ["List the packages", "Ask Claude Code for `requirements.txt` with fastapi and uvicorn.", "The container installs exactly what's listed here.", "requirements.txt lists fastapi.", 15, file("requirements.txt", "fastapi"), "vscode.explorer", "Ask Claude Code for requirements.txt"],
      ["Write the Dockerfile", "Ask Claude Code for a `Dockerfile` that starts from a Python image, installs the packages and runs uvicorn on port 8000.", "A Dockerfile is the recipe for building the container.", "The Dockerfile starts from Python.", 40, file("Dockerfile", "FROM python"), "vscode.explorer", "Ask Claude Code for a Dockerfile"],
      ["Start it", "Ask Claude Code for `compose.yaml` that maps port 8000, then run `docker compose up --build`. Open localhost:8000/docs.", "Compose starts the container with the right settings in one command.", "The docs page opens.", 60, http("http://localhost:8000/docs"), "docker.containers", "Run docker compose up --build and watch it start"],
    ]),
    ms("Store and list routes", "an API that saves routes and lists them.", [
      ["Add the routes endpoints", "Ask Claude Code for `GET /routes` and `POST /routes` (name, grade, crag).", "An endpoint is one address the API answers on.", "/routes answers.", 75, http("http://localhost:8000/routes"), "chrome.page", "Ask Claude Code for GET and POST /routes"],
      ["Save them to a file", "Ask Claude Code to keep routes in `routes.json`, so they survive a restart.", "Data in memory is lost when the container stops; a file is not.", "The code saves to routes.json.", 60, grep("routes.json", "*.py"), "vscode.explorer", "Ask Claude Code to save routes to routes.json"],
      ["Test it", "Ask Claude Code for `tests/test_routes.py` that adds a route and lists it.", "A test proves the API does what you expect, every time.", "The test file exists.", 60, file("tests/test_routes.py", "def test_"), "vscode.explorer", "Ask Claude Code for a test of /routes"],
      ["Commit", "Commit with the message `routes endpoints`.", "Commit each working piece.", "There's a commit about routes.", 15, committed("routes"), "vscode.sourceControl", "Commit your routes"],
    ]),
    shareOnGitHub(["Write the README", "Ask Claude Code for a README with what the API does, an example request, and how to start it with docker compose.", "Anyone with Docker can run it with one command.", "README.md says docker compose up.", 40, file("README.md", "docker compose up"), "vscode.explorer", "Ask Claude Code to write the README"]),
  ],
  ml: [
    ms("Look at the data", "a script that shows what the digits look like.", [
      ["Count the data", "Ask Claude Code for `explore.py`: it prints how many pictures there are of each digit.", "Knowing your data comes before trusting a score.", "explore.py loads MNIST.", 60, file("explore.py", "MNIST"), "terminal.input", "Ask Claude Code for explore.py"],
      ["Draw some digits", "Ask Claude Code to make explore.py save the first 16 pictures as `digits.png`.", "A picture shows what the model sees: 28 by 28 grey dots.", "explore.py saves a picture.", 60, file("explore.py", "savefig"), "terminal.input", "Ask Claude Code to save some digits as a picture"],
    ]),
    ms("Use your model", "a script that loads your model and guesses digits it never saw.", [
      ["Write the guesser", "Ask Claude Code for `predict.py`: it loads model.pt and prints its guess for five test digits next to the right answer.", "A trained model is only useful when something loads it and asks it questions.", "predict.py loads model.pt.", 90, file("predict.py", "model\\.pt"), "terminal.input", "Ask Claude Code for predict.py"],
      ["Show the mistakes", "Ask Claude Code to make predict.py count which digits the model mixes up most.", "The mistakes show what the model hasn't learned yet.", "predict.py counts mistakes.", 90, file("predict.py", "argmax"), "terminal.input", "Ask Claude Code to count the mistakes"],
      ["Commit", "Commit with the message `predict`.", "Commit each working piece.", "There's a commit about predict.", 15, committed("predict"), "vscode.sourceControl", "Commit predict.py"],
    ]),
    shareOnGitHub(["Write the README", "Ask Claude Code for a README with the model's test accuracy and how to train it.", "Anyone can train it the same way.", "README.md says train.py.", 60, file("README.md", "train\\.py"), "vscode.explorer", "Ask Claude Code to write the README"]),
  ],
  ios: [
    ms("Your app in the Simulator", "the starter app running in the Simulator.", [
      ["Create the Xcode project", "In Xcode, choose File > New > Project, pick iOS App, name it SessionTimer, pick SwiftUI, and save it in your project folder (untick Create Git repository: you have one).", "Xcode makes the files every iPhone app needs.", "The Xcode project is in your folder.", 40, { kind: "command", argv: ["git", "ls-files", "--cached", "--others", "--exclude-standard"], output: "\\.xcodeproj/" }, "xcode.window", "In Xcode, make a new iOS App in your project folder"],
      ["Run it and commit", "Pick an iPhone Simulator at the top, press Run, look at the app, then commit.", "The Simulator is a pretend iPhone on your Mac.", "There's a commit.", 30, git("hasCommits"), "xcode.run", "Press Run: your app opens in the Simulator"],
    ]),
    ms("Build the timer", "a rest timer with a start button, a countdown and past rests.", [
      ["Start button and countdown", "Ask Claude Code to change `ContentView.swift`: a Start button that counts down 3 minutes. Press Run.", "@State holds a value; the screen redraws when it changes.", "The countdown runs.", 100, grep("Timer", "*.swift"), "simulator.window", "Ask Claude Code for a start button and countdown"],
      ["List past rests", "Ask Claude Code to add a list of finished rests under the timer.", "A List shows one row per item in an array.", "Finished rests show in a list.", 90, grep("List", "*.swift"), "simulator.window", "Ask Claude Code for a list of past rests"],
      ["Keep them after closing", "Ask Claude Code to save the rests with @AppStorage or UserDefaults.", "Saved data stays on the phone when the app closes.", "Rests come back after a restart.", 75, grep("AppStorage|UserDefaults", "*.swift", true), "xcode.run", "Ask Claude Code to save your rests"],
      ["Commit", "Commit with the message `rest timer`.", "Commit each working piece.", "There's a commit about the timer.", 15, committed("timer"), "vscode.sourceControl", "Commit your timer"],
    ]),
    shareOnGitHub(["Write the README", "Take a Simulator screenshot (⌘S in the Simulator) and ask Claude Code for a README with it and how to run the app in Xcode.", "People can see the app without a Mac.", "README.md mentions the Simulator.", 50, file("README.md", "Simulator"), "vscode.explorer", "Ask Claude Code for a README with a screenshot"]),
  ],
  extension: [
    ms("Load your extension", "your extension's popup open in Chrome.", [
      ["Write the manifest", "Ask Claude Code for `manifest.json` (Manifest V3) for Photo Focus, with a popup.", "The manifest tells Chrome what your extension is and what it may do.", "manifest.json uses version 3.", 40, file("manifest.json", '"manifest_version"\\s*:\\s*3'), "vscode.explorer", "Ask Claude Code for manifest.json"],
      ["Make the popup", "Ask Claude Code for `popup.html` with a switch labelled Dim the page.", "The popup is the small window that opens from the toolbar.", "popup.html has a switch.", 40, file("popup.html", "checkbox"), "vscode.explorer", "Ask Claude Code for popup.html with a switch"],
      ["Load it and commit", "Go to chrome://extensions, turn on Developer mode, click Load unpacked, pick your project folder. Open the popup, then commit.", "Load unpacked runs the extension straight from your folder.", "There's a commit.", 25, git("hasCommits"), "chrome.address", "Go to chrome://extensions and click Load unpacked"],
    ]),
    ms("Dim everything but photos", "a switch that dims a page around its images.", [
      ["Add a content script", "Ask Claude Code to add a content script and `content.css` that run on every page.", "A content script runs inside the web pages you visit.", "The manifest lists a content script.", 75, file("manifest.json", "content_scripts"), "vscode.explorer", "Ask Claude Code for a content script"],
      ["Connect the switch", "Ask Claude Code to save the switch with chrome.storage and dim pages when it's on. Reload the extension and try it.", "chrome.storage shares a setting between the popup and the pages.", "The switch dims pages.", 90, grep("chrome.storage", "*.js"), "chrome.extensions", "Ask Claude Code to connect the switch"],
      ["Keep photos bright", "Ask Claude Code to keep `img` elements bright while the rest is dimmed.", "CSS rules pick elements by type, class or place.", "Photos stay bright.", 75, file("content.css", "img"), "chrome.page", "Ask Claude Code to keep photos bright"],
      ["Commit", "Commit with the message `dim pages`.", "Commit each working piece.", "There's a commit about dimming.", 15, committed("dim"), "vscode.sourceControl", "Commit your extension"],
    ]),
    shareOnGitHub(["Write the README", "Ask Claude Code for a README with a screenshot and the Load unpacked steps.", "Without the store, the README is how people install it.", "README.md says Load unpacked.", 40, file("README.md", "Load unpacked"), "vscode.explorer", "Ask Claude Code to write the README"]),
  ],
};

const profile = { interests: ["climbing"], dailyApps: [], skills: [], hoursPerWeek: 5 };
// ML kinds are tutor plans (src/core/tutorPlan.test.ts): the rest still go through the old planner.
const KINDS = STACK_IDS.filter((k): k is Exclude<StackId, "web"> => k !== "web" && !isTutorStack(k));

for (const kind of KINDS) {
  test(`a ${kind} plan goes through as written: valid checks, known targets, the right ending, saved and read back`, async () => {
    const plan = PLANS[kind];
    // The second request is the repair of the steps' words: this stand-in repairs nothing, so plain code has to.
    const p = new MockProvider((r) => (/have problems/.test(r.messages[1].content) ? JSON.stringify({ fixes: [] }) : JSON.stringify({ milestones: plan })));
    const ai = new AiClient({ provider: () => p, model: () => "m" });
    const idea = { title: "T", pitch: "p", whyItFits: "", skillsTaught: [], estimatedHours: 8, finishedLooksLike: "", stack: kind };
    const r = await generatePlan(ai, idea, profile);
    assert.deepEqual(r.dropped, []);
    assert.equal(p.calls.length, 2, "the plan, and one request to repair the words (every check is allowed as written)");
    assert.doesNotMatch(p.calls[1].messages[1].content, /problem with the check/);

    // Shape the prompt asks for.
    assert.ok(r.milestones.length >= 3 && r.milestones.length <= 7);
    const steps = r.milestones.flatMap((m) => m.steps);
    for (const m of r.milestones) assert.ok(m.steps.length >= 2 && m.steps.length <= 8, m.title);
    const minutes = steps.reduce((a, s) => a + s.estimatedMinutes, 0);
    assert.ok(minutes >= 384 && minutes <= 576, `${kind}: ${minutes} minutes for an 8-hour idea`);
    const sys = planSystem(kind);
    for (const s of steps) {
      assert.ok(s.bubble.length < 90, s.bubble);
      assert.ok(s.target, `${kind}: "${s.title}" lost its arrow`);
      // Whatever the model wrote, no step is saved without a place and a "you should see".
      assert.doesNotMatch(wordingProblem(s) ?? "", /name the app|expect/, `${kind}: ${s.title}: ${s.instructions}`);
      if (s.target && "name" in s.target) assert.ok(sys.includes(`"${s.target.name}"`), `${kind}: ${s.target.name} isn't offered for this kind`);
    }
    // The ending: a live link where there's a host, else the pushed repository.
    const last = JSON.stringify(r.milestones.at(-1)!.steps.map((s) => s.check));
    assert.match(last, kind === "streamlit" ? /\{liveUrl\}/ : /"pushed"/);

    // Saved with setup and the tools milestone, and read back through the schemas.
    const db = new GuideDb(":memory:");
    const id = db.createPlan({ idea, profile, milestones: [setupMilestone(), toolsMilestone(kind), ...r.milestones] });
    const saved = db.getPlan(id)!;
    assert.equal(saved.idea.stack, kind);
    assert.equal(saved.milestones.length, 2 + r.milestones.length);
  });
}

test("the checks these plans rely on work on a real project: git grep, the .xcodeproj lookup, the commit message", async () => {
  const { runCheck } = await import("./checks/run.ts");
  const { mkdtempSync, mkdirSync, writeFileSync } = await import("node:fs");
  const { execFileSync } = await import("node:child_process");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  const dir = mkdtempSync(join(tmpdir(), "gaide-kinds-"));
  const g = (...a: string[]) => execFileSync("git", ["-c", "user.name=T", "-c", "user.email=t@t", ...a], { cwd: dir });
  g("init", "-q");
  const ctx = { vars: { project: dir }, path: process.env.PATH ?? "" };
  const run = (c: C) => runCheck(c as never, ctx).then((r) => r.ok);

  // Before: nothing there yet, so every check is false.
  assert.equal(await run(grep("colliderect", "*.py")), false);
  assert.equal(await run({ kind: "command", argv: ["git", "ls-files", "--cached", "--others", "--exclude-standard"], output: "\\.xcodeproj/" }), false);
  assert.equal(await run(grep("AppStorage|UserDefaults", "*.swift", true)), false);

  // Untracked files count (Claude Code just wrote them), in any folder.
  writeFileSync(join(dir, "main.py"), "if a.colliderect(b):\n    pass\n");
  mkdirSync(join(dir, "SessionTimer.xcodeproj"));
  writeFileSync(join(dir, "SessionTimer.xcodeproj", "project.pbxproj"), "x");
  mkdirSync(join(dir, "SessionTimer"));
  writeFileSync(join(dir, "SessionTimer", "ContentView.swift"), "@AppStorage(\"rests\") var rests = \"\"\n");
  assert.equal(await run(grep("colliderect", "*.py")), true);
  assert.equal(await run({ kind: "command", argv: ["git", "ls-files", "--cached", "--others", "--exclude-standard"], output: "\\.xcodeproj/" }), true);
  assert.equal(await run(grep("AppStorage|UserDefaults", "*.swift", true)), true);

  // The commit message check: false until the commit, true after (any case).
  assert.equal(await run(committed("score")), false);
  g("add", "-A");
  g("commit", "-q", "-m", "Score and rocks");
  assert.equal(await run(committed("score")), true);
});
