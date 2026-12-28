// Development check of draft I (GAIDE_SMOKE_NOTCH=<dir>): the real overlay with each kind of step, a picture of the
// overlay alone for each (never the screen). The arrow's spots match the fake screens in docs/mockups/ (a 1470 × 956 VS
// Code and browser), so the pictures can be laid over them (docs/mockups/showcase.py).
//   1. a guess: the card from the notch, the screen edge glowing   2. a command: the terminal card, the small notch
//   3. a click: the notch card and the ring                         4. a web page: the arrow and its label
//   5. a code step's guess page: from the notch                     6. its lines (Next): the terminal card
//   7. Claude's turn: from the notch
import { webContents } from "electron";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { screen } from "electron";
import type { DevContext } from "./dev.ts";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Where things are on the fake screens (points from the display's top-left corner). */
const SPOT = { prompt: { x: 160, y: 826 }, tab: { x: 182, y: 84 }, download: { x: 1112, y: 172 }, line7: { x: 420, y: 258 } };

export async function smokeNotch(c: DevContext, dir: string) {
  const shot = async (name: string) => {
    const png = await c.overlay.picture();
    if (png) writeFileSync(join(dir, name), png);
    console.log("NOTCH saved", name);
  };
  const d = screen.getPrimaryDisplay().bounds;
  const at = (p: { x: number; y: number }) => ({ x: d.x + p.x, y: d.y + p.y });
  const page = () => webContents.getAllWebContents().find((w) => /overlay/i.test(w.getURL())) ?? null;
  c.overlay.look = "cursor";
  await wait(2000); // the overlay page is made at launch: let it start listening

  // 1. A guess: the notch asks, and the screen edge glows once.
  await c.overlay.point(at({ x: d.width / 2, y: d.height / 2 }), "Which column would you drop?", {
    arrow: false,
    card: {
      title: "Clean the data",
      n: 3,
      of: 7,
      say: "Pick the column you would drop.",
      guess: { about: "Claude loaded raw_cars.csv: 398 cars, 9 columns. The model will predict mpg from the rest.", question: "Which column would you drop?", options: ["name", "horsepower", "weight", "mpg"], picked: null },
    },
  });
  await wait(700);
  await shot("1-guess-glow.png");
  await wait(2200);
  await shot("1-guess.png");

  // 2. A command to type: the terminal card by the arrow; the notch shows only the step.
  await c.overlay.point(at(SPOT.prompt), "In VS Code's terminal: paste it and press Return", {
    typing: true,
    copy: { text: "python clean.py" },
    card: { title: "Run the cleaning script", n: 4, of: 7, type: "python clean.py", app: "VS Code", say: "In VS Code's terminal: paste it and press Return" },
  });
  await wait(1500);
  await shot("2-command.png");

  // 3. A click (not code): the card hangs from the notch; a glowing ring on the spot.
  await c.overlay.point(at(SPOT.tab), "Click the train.py tab", {
    card: { title: "Open train.py", n: 5, of: 7, app: "VS Code", say: "Click the train.py tab.", why: "This file trains the model on clean_cars.csv." },
  });
  await wait(1500);
  await shot("3-click.png");

  // 4. A click on a web page: no card; the arrow carries a short label.
  await c.overlay.point(at(SPOT.download), "Click Download", {
    card: { title: "Get the data", n: 1, of: 7, browser: true, say: "Click Download. It saves auto-mpg.csv to your Downloads folder." },
  });
  await wait(1500);
  await shot("4-browser.png");

  // 5–6. A code step with a guess: the idea page from the notch, then Next: the lines in the terminal card.
  await c.overlay.point(at(SPOT.prompt), "In VS Code's terminal: run it", {
    typing: true,
    copy: { text: "python look.py" },
    card: {
      title: "Look at the cars",
      n: 2,
      of: 7,
      type: "python look.py",
      app: "VS Code",
      say: "In VS Code's terminal: paste it and press Return",
      why: "Before cleaning, see what is in the data: how many cars, and which values are missing.",
      guess: { about: "look.py prints how many values each column is missing.", question: "Which column do you think has missing values?", options: ["mpg", "horsepower", "name"], picked: 1 },
    },
  });
  await wait(1500);
  await shot("5-code-idea.png");
  await page()?.executeJavaScript(`document.querySelector(".cc-page-btn[data-primary]")?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }))`);
  await wait(1200);
  await shot("6-code-lines.png");

  // 7. Claude's turn: Claude is at work; the notch says what it is doing.
  await c.overlay.point(at(SPOT.line7), "Claude is changing clean.py", {
    arrow: false,
    card: { title: "Claude's turn", n: 3, of: 7, say: "Watch Claude change clean.py.", claude: { state: "live", text: "Claude is changing clean.py: it drops the rows with no horsepower.", file: "clean.py", line: 7, part: "drop the rows with no horsepower", words: "dropna", follow: false } },
  });
  await wait(1500);
  await shot("7-claude.png");
  c.overlay.hide();
}
