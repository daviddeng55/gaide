// A pretend AI for development runs (PX_AI=mock): canned ideas and a canned plan, so the picker and editor can be
// tried and screenshotted without a key or a network. Never used otherwise.
import { MockProvider, type ChatRequest } from "../core/ai/provider.ts";

const step = (title: string, check: object, target: string, bubble: string, minutes = 20) => ({
  title,
  instructions: `${title}.`,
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
      mock: { blocks: [{ kind: "header", label: "Send Log" }, { kind: "input", label: "Route, grade, date" }, { kind: "button", label: "Add send" }, { kind: "chart", label: "Sends per week" }, { kind: "list", label: "Recent climbs" }] },
    },
    {
      title: "Roll Counter",
      pitch: "Keep track of every film roll: what's loaded, what's shot, what's at the lab.",
      whyItFits: "You shoot film, and rolls get lost between the camera and the lab.",
      skillsTaught: ["forms", "lists and filters", "deploying to Vercel"],
      estimatedHours: 8,
      finishedLooksLike: "A board of your rolls by stage, with notes per roll.",
      mock: { blocks: [{ kind: "header", label: "Roll Counter" }, { kind: "tabs", label: "Loaded · Shot · At lab" }, { kind: "card", label: "Portra 400, roll 12" }, { kind: "button", label: "New roll" }] },
    },
    {
      title: "Crag Weather",
      pitch: "See at a glance which of your favourite crags is dry this weekend.",
      whyItFits: "You plan climbing trips and check the weather in five apps.",
      skillsTaught: ["fetching data", "components", "layout"],
      estimatedHours: 12,
      finishedLooksLike: "A list of your crags with this weekend's forecast and a dry/wet badge.",
      mock: { blocks: [{ kind: "header", label: "Crag Weather" }, { kind: "list", label: "Your crags" }, { kind: "card", label: "Sat: dry, 14°" }, { kind: "image", label: "Map" }] },
    },
  ],
};

const PLAN = {
  milestones: [
    {
      title: "Your app on screen",
      goal: "By the end of this milestone you'll have a Next.js page running at localhost:3000.",
      steps: [
        step("Ask Claude Code to create a Next.js app in this folder", { kind: "file", path: "{project}/package.json", contains: "next" }, "terminal.input", "Ask Claude Code to create the Next.js app here"),
        step("Start the dev server", { kind: "http", url: "http://localhost:3000" }, "terminal.input", "Run npm run dev", 5),
        step("Open your page", { kind: "http", url: "http://localhost:3000" }, "chrome.address", "Go to localhost:3000", 2),
        step("Make your first commit", { kind: "git", is: "hasCommits" }, "vscode.sourceControl", "Commit your first version", 5),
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

export function mockAi(): MockProvider {
  return new MockProvider((req: ChatRequest) => {
    const system = req.messages[0]?.content ?? "";
    if (/suggest projects/.test(system)) return JSON.stringify(IDEAS);
    if (/write build plans/.test(system)) return JSON.stringify(PLAN);
    return "This is the pretend AI used in development runs.";
  });
}
