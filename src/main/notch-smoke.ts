// Development check of draft I (GAIDE_SMOKE_NOTCH=<dir>): the real overlay with four kinds of step, a picture of the
// overlay alone for each. 1. a guess: the card from the notch, the screen edge glowing. 2. a command: the terminal
// card by the arrow, the small notch. 3. a click: the notch card and the ring. 4. a click on a web page: the arrow
// and its label, the small notch.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { screen } from "electron";
import type { DevContext } from "./dev.ts";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function smokeNotch(c: DevContext, dir: string) {
  const shot = async (name: string) => {
    const png = await c.overlay.picture();
    if (png) writeFileSync(join(dir, name), png);
    console.log("NOTCH saved", name);
  };
  const d = screen.getPrimaryDisplay().bounds;
  c.overlay.look = "cursor";
  await wait(2000); // the overlay page is made at launch: let it start listening

  // 1. A guess: the notch asks, and the screen edge glows once.
  await c.overlay.point({ x: d.x + d.width / 2, y: d.y + d.height / 2 }, "Which column would you drop?", {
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
  await c.overlay.point({ x: d.x + 300, y: d.y + d.height - 120 }, "In VS Code's terminal: paste it and press Return", {
    typing: true,
    copy: { text: "python clean.py" },
    card: { title: "Run the cleaning script", n: 4, of: 7, type: "python clean.py", app: "VS Code", say: "In VS Code's terminal: paste it and press Return" },
  });
  await wait(1500);
  await shot("2-command.png");

  // 3. A click (not code): the card hangs from the notch; a glowing ring on the spot.
  await c.overlay.point({ x: d.x + 240, y: d.y + 90 }, "Click the train.py tab", {
    card: { title: "Open train.py", n: 5, of: 7, app: "VS Code", say: "Click the train.py tab.", why: "This file trains the model on clean_cars.csv." },
  });
  await wait(1500);
  await shot("3-click.png");

  // 4. A click on a web page: no card; the arrow carries a short label.
  await c.overlay.point({ x: d.x + d.width - 340, y: d.y + 300 }, "Click Download", {
    card: { title: "Get the data", n: 1, of: 7, browser: true, say: "Click **Download**. It saves auto-mpg.csv to your Downloads folder." },
  });
  await wait(1500);
  await shot("4-browser.png");
  c.overlay.hide();
}
