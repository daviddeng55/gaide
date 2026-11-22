// A pretend AI for development runs (GAIDE_AI=mock): canned ideas and a canned plan, so the picker and editor can be
// tried and screenshotted without a key or a network. Never used otherwise.
import { MockProvider, type ChatRequest } from "../core/ai/provider.ts";
import type { Outline, TutorMilestone } from "../core/tutorPlan.ts";

const step = (title: string, check: object, target: string, bubble: string, minutes = 20) => ({
  title,
  instructions: `In Terminal, where Claude Code is open, paste the prompt and press Return: ${title.toLowerCase()}.`,
  expect: "Claude Code says in two sentences what it changed.",
  whyItMatters: "You'll see how the pieces fit together.",
  doneWhen: "You can see it working.",
  estimatedMinutes: minutes,
  searchTerms: ["next.js app router"],
  check,
  target,
  bubble,
});

const IDEAS = {
  ideas: [
    {
      title: "Send Log",
      pitch: "Log every climb you send and watch your grades go up week by week.",
      whyItFits: "You climb and live in Strava, so this is Strava for your bouldering sessions.",
      skillsTaught: ["React state", "saving in the browser", "charts"],
      estimatedHours: 10,
      finishedLooksLike: "A page where you add a climb (route, grade, date) and see a chart of sends per week.",
      stack: "web",
      mock: { blocks: [{ kind: "header", label: "Send Log" }, { kind: "input", label: "Route, grade, date" }, { kind: "button", label: "Add send" }, { kind: "chart", label: "Sends per week" }, { kind: "list", label: "Recent climbs" }] },
    },
    {
      title: "Roll Counter",
      pitch: "Keep track of every film roll: what's loaded, what's shot, what's at the lab.",
      whyItFits: "You shoot film, and rolls get lost between the camera and the lab.",
      skillsTaught: ["forms", "lists and filters", "deploying to Vercel"],
      estimatedHours: 8,
      finishedLooksLike: "A board of your rolls by stage, with notes per roll.",
      stack: "web",
      mock: { blocks: [{ kind: "header", label: "Roll Counter" }, { kind: "tabs", label: "Loaded · Shot · At lab" }, { kind: "card", label: "Portra 400, roll 12" }, { kind: "button", label: "New roll" }] },
    },
    {
      title: "Crag Weather",
      pitch: "See at a glance which of your favourite crags is dry this weekend.",
      whyItFits: "You plan climbing trips and check the weather in five apps.",
      skillsTaught: ["fetching data", "components", "layout"],
      estimatedHours: 12,
      finishedLooksLike: "A list of your crags with this weekend's forecast and a dry/wet badge.",
      stack: "web",
      mock: { blocks: [{ kind: "header", label: "Crag Weather" }, { kind: "list", label: "Your crags" }, { kind: "card", label: "Sat: dry, 14°" }, { kind: "image", label: "Map" }] },
    },
  ],
};

const PLAN = {
  milestones: [
    // The plan starts where the pre-written start ends: the Next.js app runs, VS Code and Claude Code are open.
    {
      title: "Your own first screen",
      goal: "By the end of this milestone you'll have your own page at localhost:3000, with your project's name on it.",
      steps: [
        step("Ask Claude Code to change the starter page into a Send Log page", { kind: "file", path: "{project}/app/page.tsx", contains: "Send Log" }, "terminal.input", "Ask Claude Code here to make the page yours"),
        step("Ask Claude Code to commit your first screen", { kind: "git", is: "clean" }, "terminal.input", "Ask Claude Code here to commit your first screen", 5),
      ],
    },
    {
      title: "Log a climb",
      goal: "By the end of this milestone you'll have a form that adds climbs to a list.",
      steps: [
        step("Ask Claude Code for a form with route, grade and date", { kind: "file", path: "{project}/app/page.tsx", contains: "grade" }, "terminal.input", "Ask Claude Code to add the climb form"),
        step("Keep climbs after a refresh", { kind: "file", path: "{project}/app/page.tsx", contains: "localStorage" }, "terminal.input", "Ask Claude Code to save climbs in the browser"),
        step("Try it: add three climbs and refresh", { kind: "http", url: "http://localhost:3000", contains: "Send Log" }, "chrome.reload", "Add three climbs, then reload"),
      ],
    },
    {
      title: "Live on the internet",
      goal: "By the end of this milestone you'll have a link anyone can open.",
      steps: [
        step("Connect GitHub", { kind: "git", is: "hasRemote" }, "vscode.sourceControl", "Publish the project to GitHub", 10),
        step("Push your code", { kind: "git", is: "pushed" }, "vscode.sourceControl", "Push to GitHub", 5),
        step("Deploy on Vercel", { kind: "http", url: "https://vercel.com" }, "chrome.address", "Go to vercel.com and import your repo", 15),
      ],
    },
  ],
};

/** GAIDE_MOCK_STACK=ml: the ML project instead (an idea that trains a network with PyTorch, and the plan after its practice). */
const ML_IDEAS = {
  ideas: [0, 1, 2].map((i) => ({
    title: ["Digit Reader", "Clothes Sorter", "Doodle Guesser"][i],
    pitch: "Write and train a small neural network that reads handwritten digits, with PyTorch.",
    whyItFits: "You want to learn how a model is built and trained, step by step.",
    skillsTaught: ["PyTorch", "training loops", "Git"],
    estimatedHours: 6,
    finishedLooksLike: "A network you wrote yourself that scores about 96% on digits it never saw.",
    stack: "ml",
    mock: { blocks: [{ kind: "header", label: "Digit Reader" }, { kind: "card", label: "Test accuracy: 0.962" }] },
  })),
};

const ML_PLAN = {
  milestones: [
    { title: "Look at the data", goal: "By the end of this milestone you'll have a script that tells you what is in the data.", steps: [
      step("Ask Claude Code for explore.py that counts the digits", { kind: "file", path: "{project}/explore.py", contains: "MNIST" }, "terminal.input", "Ask Claude Code here for explore.py", 30),
      step("Ask Claude Code to commit explore.py", { kind: "git", is: "clean" }, "terminal.input", "Ask Claude Code here to commit explore.py", 5),
    ] },
    { title: "Use your model", goal: "By the end of this milestone you'll have a script that asks your model about new digits.", steps: [
      step("Ask Claude Code for predict.py that loads the model", { kind: "file", path: "{project}/predict.py", contains: "model.pt" }, "terminal.input", "Ask Claude Code here for predict.py", 40),
      step("Ask Claude Code to commit predict.py", { kind: "git", is: "clean" }, "terminal.input", "Ask Claude Code here to commit predict.py", 5),
    ] },
    { title: "Share it", goal: "By the end of this milestone you'll have a README that says how to train it.", steps: [
      step("Ask Claude Code for a README with the score", { kind: "file", path: "{project}/README.md", contains: "train.py" }, "terminal.input", "Ask Claude Code here for the README", 30),
      step("Ask Claude Code to commit the README", { kind: "git", is: "clean" }, "terminal.input", "Ask Claude Code here to commit the README", 5),
    ] },
  ],
};

/** A tutor plan (ML ideas): the learner types the code. Real, working code: a dev run can type and run it. */
const IRIS_LOOK = `import pandas as pd
from sklearn.datasets import load_iris

iris = load_iris(as_frame=True)
df = iris.frame
print(df.shape)
print(df["target"].value_counts())
df.to_csv("iris.csv", index=False)`;
const IRIS_TREE = `import json
from sklearn.datasets import load_iris
from sklearn.model_selection import train_test_split
from sklearn.tree import DecisionTreeClassifier

X, y = load_iris(return_X_y=True)
X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.3, random_state=0)
model = DecisionTreeClassifier(max_depth=1)
model.fit(X_train, y_train)
accuracy = model.score(X_test, y_test)
print("Test accuracy:", accuracy)
with open("tree.json", "w") as f:
    json.dump({"accuracy": accuracy}, f)`;
/** The AI's lines (a given step): a plot, the work around the ML. */
const IRIS_PLOT = `import pandas as pd
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

df = pd.read_csv("iris.csv")
counts = df["target"].value_counts().sort_index()
plt.bar(["setosa", "versicolor", "virginica"], counts)
plt.title("Flowers of each kind")
plt.savefig("counts.png")`;
export const TUTOR_PLAN: { milestones: TutorMilestone[] } = {
  milestones: [
    { title: "Look at the flowers", goal: "By the end of this milestone you'll have a table of 150 flowers and a count of each kind.", steps: [
      { type: "write", title: "Write look.py", file: "look.py", code: IRIS_LOOK, blanks: IRIS_LOOK.replace("print(df.shape)", "print(df.___)"), think: "Which property of a table gives its rows and columns?", notes: ["tables of data", "the flower measurements that come with scikit-learn", "", "loads the 150 flowers", "puts them in a table", "how many rows and columns", "how many flowers of each kind", "saves the table as a file"], explain: "`load_iris(as_frame=True)` gives the flowers as a pandas table; `value_counts()` counts each kind; `to_csv` saves the table.", why: "You look at the data before any model sees it.", expect: "Eight lines in colour. The tab of look.py shows no white dot.", search: "pandas shape" },
      { type: "run", title: "Look at the data", file: "look.py", makes: "iris.csv", why: "Running it shows what the data really is.", expect: "(150, 5), then three kinds with 50 flowers each. iris.csv shows in the file list." },
      { type: "given", title: "Add a chart of the kinds", file: "plot.py", code: IRIS_PLOT, explain: "It reads iris.csv, counts each kind and saves a bar chart as counts.png.", why: "A chart shows at a glance that the kinds are even.", expect: "Ten lines in plot.py, saved.", search: "matplotlib bar" },
      { type: "run", title: "See the chart", file: "plot.py", makes: "counts.png", why: "Three bars of the same height: no kind is rare.", expect: "counts.png in the file list: three bars of the same height.", look: "Are the three bars the same height?" },
    ] },
    { title: "Train a tree", goal: "By the end of this milestone you'll have a test score for a decision tree.", steps: [
      { type: "write", title: "Write tree.py", file: "tree.py", code: IRIS_TREE, notes: ["saving numbers to a file", "the flowers", "a way to split data in two", "the model: a tree of yes/no questions", "", "inputs X and answers y", "keep 30% back for the test", "a tree that asks one question", "it learns from the training flowers", "the share it gets right on new flowers", "shows the score", "opens a file to write", "saves the score in it"], explain: "`train_test_split` keeps 30% of the flowers for the test; `DecisionTreeClassifier` learns yes/no questions; `score` is the share it gets right.", why: "A model is scored on flowers it never saw.", expect: "Thirteen lines in colour, saved.", search: "decision tree sklearn" },
      { type: "run", title: "Train the tree", file: "tree.py", makes: "tree.json", why: "Now you see how good one question is.", expect: "Test accuracy: about 0.6. tree.json shows in the file list.", recall: "Why is the tree scored on flowers it never trained on?", recallChoices: ["Those flowers are easier", "To see how it does on new flowers", "The training flowers are used up"], recallAnswer: 1, recallExplain: "A score on flowers it already saw only shows it can remember them. New ones show if it learned." },
      { type: "change", title: "Let the tree ask more questions", file: "tree.py", replaces: "model = DecisionTreeClassifier(max_depth=1)", line: "model = DecisionTreeClassifier(max_depth=3)", why: "A deeper tree can ask more questions before it answers.", expect: "tree.py shows max_depth=3, saved.", search: "max_depth" },
      { type: "run", title: "Train the deeper tree", file: "tree.py", makes: "tree.json", why: "Compare: did more questions help?", expect: "Test accuracy: about 0.98." },
    ] },
  ],
};

/** The pretend course's outline: the two milestones of TUTOR_PLAN (shorter than a real course: plain code says so). */
export const TUTOR_OUTLINE: Outline = {
  milestones: TUTOR_PLAN.milestones.map((m, i) => ({ kind: i === 0 ? "data" : "model", title: m.title, goal: m.goal, teaches: m.goal, steps: m.steps.map((s) => `${s.type} ${s.file}: ${s.title}`) })),
};

export function mockAi(): MockProvider {
  return new MockProvider((req: ChatRequest) => {
    const system = req.messages[0]?.content ?? "";
    const ml = process.env.GAIDE_MOCK_STACK === "ml";
    // Ideas are ML projects only now (PRD v2), whatever the stand-in plan is.
    if (/suggest beginner machine learning projects/.test(system)) return JSON.stringify(ML_IDEAS);
    // A course: the outline, then each milestone on its own (planner.ts writeCourse).
    if (/You plan the course of a machine learning project/.test(system)) return JSON.stringify(TUTOR_OUTLINE);
    const part = /Write milestone (\d+) of/.exec(req.messages.at(-1)?.content ?? "")?.[1];
    if (part && /tutors a beginner through a machine learning project/.test(system)) return JSON.stringify({ milestone: TUTOR_PLAN.milestones[Number(part) - 1] ?? TUTOR_PLAN.milestones.at(-1) });
    if (/tutors a beginner through a machine learning project/.test(system)) return JSON.stringify(TUTOR_PLAN);
    if (/write build plans/.test(system)) return JSON.stringify(ml ? ML_PLAN : PLAN);
    if (/preview of a finished beginner project/.test(system)) {
      const title = /Title: (.*)/.exec(req.messages.at(-1)?.content ?? "")?.[1] ?? "My app";
      return mockPreview(title);
    }
    if (/pressed the guide's hotkey/.test(system)) {
      const user = req.messages.at(-1)?.content ?? "";
      return /EADDRINUSE/.test(user)
        ? "That error means port 3000 is already taken: another dev server is still running. Find the other Terminal window running npm run dev and stop it with Control-C, then start yours again."
        : "Your terminal is waiting for a command. For this step, start the dev server with npm run dev.";
    }
    if (/ask ONE guess about ONE key line/.test(system)) {
      // A card about loading the data (the tutor plan's files): a guess on the line that loads it.
      const user = req.messages.at(-1)?.content ?? "";
      const load = /^\+(.*(?:load_iris|read_csv)\(.*)$/m.exec(user)?.[1];
      if (/^- load \(/m.test(user) && load)
        return JSON.stringify({
          part: "load",
          line: load,
          clue: "bring the examples into Python",
          question: "What does this line give the rest of the code?",
          options: ["The flowers and their kinds", "A trained model", "A chart of the counts"],
          answer: 0,
          why: "It loads the 150 flowers: their measurements, and which kind each one is. Everything after it works on these rows.",
        });
      return JSON.stringify({
        part: "train",
        line: "for epoch in range(EPOCHS):",
        clue: "learn from its mistakes",
        question: "How many times does this loop go over all the training pictures?",
        options: ["EPOCHS times", "Once for each picture", "Until the accuracy is 100%"],
        answer: 0,
        why: "One epoch is one pass over every training picture; range(EPOCHS) makes that many passes.",
      });
    }
    if (/Explain what changed/.test(system))
      return /LINE BY LINE/.test(system)
        ? "- page.tsx now shows a form with route, grade and date.\n- ClimbForm.tsx is a new component: a reusable piece of the page.\n- useState keeps the list of climbs while the page is open."
        : "You added a climb form to page.tsx. Each climb you add goes into a list on the page, kept in React state so the list updates right away.";
    if (/Write the request the learner will give Claude Code/.test(system))
      return JSON.stringify({
        prompt: "Create a new Next.js app in this folder (the current directory, not a new one) using the App Router and TypeScript. Keep the starter page simple. Then tell me in two sentences what you created.",
        tip: "Saying 'this folder' stops Claude from making a second folder inside your project.",
      });
    // The tutor, where the learner types the code: an answer about their own file, as a real one would give.
    if (/types the code themselves/.test(system) && /Level SHOW/.test(system)) return 'Change line 6 to: `df["label"] = digits.target`. `target` holds the right answer for each picture, and that is what the label column is for.';
    if (/types the code themselves/.test(system)) return "Line 6 puts `digits.data` in the label column. `data` is the 64 pixels of each picture, so the label column gets pixels, not answers. Which one of the two holds the right answer for each picture?";
    if (/found a line that looks like an error/.test(system)) {
      const user = req.messages.at(-1)?.content ?? "";
      return /command not found: nmp/.test(user)
        ? JSON.stringify({ isError: true, say: "The command was typed as nmp, but the tool is called npm.", command: "npm run dev" })
        : JSON.stringify({ isError: true, say: "That command didn't work. Read the last lines in the terminal, then try the step again.", command: "" });
    }
    if (/Level NUDGE/.test(system)) return "What does the terminal say after you ran the command? Look for a line with localhost in it.";
    if (/Level HINT/.test(system)) return "Your page only exists while the dev server runs. Start it in the terminal, then open the address it prints.";
    if (/Level SHOW/.test(system)) return "Run npm run dev in the terminal, then open http://localhost:3000. The dev server rebuilds your page every time you save.";
    if (/ask ONE quick question/.test(system))
      return JSON.stringify({ question: "What will npm run dev do?", options: ["Put your site on the internet", "Start your site on your Mac only", "Delete the build folder"], answer: 1, why: "It starts a server on your Mac at localhost:3000; nobody else can see it yet." });
    if (/Ask them to explain/.test(system)) return JSON.stringify({ question: "In one sentence: what does the dev server do for you?" });
    if (/Check the learner's one-sentence/.test(system)) return JSON.stringify({ verdict: "partly", reply: "Close! It runs your site on your Mac, and it also reloads the page whenever you save a file." });
    return "This is the pretend AI used in development runs.";
  });
}

/** A finished-looking page for the idea cards' previews. */
function mockPreview(title: string): string {
  const safe = title.replace(/[<>&"]/g, "");
  return `<html><head><style>
html,body{margin:0;width:640px;height:400px;overflow:hidden;font:14px system-ui,sans-serif;background:#f6f7fb;color:#1d2433}
header{display:flex;align-items:center;padding:16px 28px;background:#fff;border-bottom:1px solid #e3e6ef}
h1{margin:0;font-size:20px;color:#3a5bd9}
nav{margin-left:auto;display:flex;gap:16px;color:#6b7385;font-size:13px}
.row{display:grid;grid-template-columns:1fr 1fr 1fr;gap:14px;padding:20px 28px}
.c{background:#fff;border-radius:10px;padding:14px;box-shadow:0 2px 8px rgba(30,40,80,.08)}
.c b{display:block;font-size:24px;color:#3a5bd9}
.c span{font-size:12px;color:#6b7385}
.chart{margin:0 28px;height:150px;background:#fff;border-radius:10px;display:flex;align-items:flex-end;gap:10px;padding:16px}
.chart i{flex:1;background:linear-gradient(#7d97ff,#3a5bd9);border-radius:4px 4px 0 0}
</style></head><body>
<header><h1>${safe}</h1><nav><span>Home</span><span>History</span><span>Settings</span></nav></header>
<div class="row"><div class="c"><b>12</b><span>this week</span></div><div class="c"><b>48</b><span>this month</span></div><div class="c"><b>6</b><span>day streak</span></div></div>
<div class="chart"><i style="height:40%"></i><i style="height:65%"></i><i style="height:30%"></i><i style="height:80%"></i><i style="height:55%"></i><i style="height:90%"></i><i style="height:70%"></i></div>
</body></html>`;
}
