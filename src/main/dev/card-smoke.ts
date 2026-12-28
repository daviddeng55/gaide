// Development check of the cursor guide (GAIDE_SMOKE_CARD=<dir> GAIDE_PROJECTS_DIR=<throwaway dir>): the card with each
// kind of step, the green check and the next card, then the real starter project through the real runner up to the
// one-approval setup step (which it doesn't run: it would install Python). Saves pictures of the overlay alone.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { codingAiSteps, GIT_IDENTITY } from "../../core/setup/milestone0.ts";
import { OPEN_IN_EDITOR } from "../../core/setup/start.ts";
import { predictionFor } from "../../core/predict.ts";
import { LOOK_PY, ML_TOOLS, NET_MODEL_BLANKS } from "../../core/setup/starter.ts";
import { markCode } from "../../shared/bubble.ts";
import { fillText, ownValuesIn } from "../../shared/plan.ts";
import type { DevContext } from "./dev.ts";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function smokeCard(c: DevContext, dir: string) {
  const shot = async (name: string) => {
    const png = await c.overlay.picture();
    if (png) writeFileSync(join(dir, name), png);
    console.log("CARD saved", name);
  };
  c.overlay.look = "cursor";
  await wait(2000); // the overlay page is made at launch: let it start listening, as it has long before guiding starts
  // 1. A step with lines to type, pointed at a spot near the top left (the card goes below right of it).
  await c.overlay.point({ x: 260, y: 160 }, "Make look.py: hover your folder's name here, click New File, type look.py. Then type the lines and press ⌘S", {
    copy: { text: "", action: "show" },
    card: {
      title: "Write look.py",
      n: 12,
      of: 20,
      say: "Write look.py: type the lines Gaide shows into the file yourself, then press ⌘S",
      type: LOOK_PY,
      why: "Every ML project starts by looking at the data: how much there is, what one example looks like, and whether each answer comes up about as often.",
    },
  });
  await wait(1200);
  await shot("card-type.png");
  // 2. The check passed: a green check, then the next step slides in (near the bottom right: the card flips).
  c.overlay.celebrate();
  await wait(300);
  await shot("card-checked.png");
  const RUN_SAY = "In VS Code's terminal (the bottom panel): click its empty line, type this and press Return";
  const p = predictionFor("ml", "Look at the data")!;
  const lookCard = (picked: number | null) => ({
    title: "Look at the data",
    n: 13,
    of: 20,
    say: RUN_SAY,
    app: "VS Code",
    type: ".venv/bin/python look.py",
    guess: { about: p.about, question: p.question, options: p.options, picked },
  });
  await c.overlay.point({ x: 1100, y: 700 }, RUN_SAY, {
    card: {
      ...lookCard(null),
      why: "Running it is how you find out what the data really is, before any model sees it.",
    },
  });
  await wait(150);
  await shot("card-sliding.png");
  await wait(1100);
  await shot("card-next.png");
  // The guess was picked on the card: the pick stays, and when the answer comes.
  await c.overlay.point({ x: 1100, y: 700 }, RUN_SAY, { card: lookCard(1) });
  await wait(400);
  await shot("card-guessed.png");

  // 3. Real steps' words, as the action strip draws them: Terminal, Finder, and a command with a part to change.
  const open = 'open -a "Visual Studio Code" ~/Gaide/digits';
  await c.overlay.point({ x: 700, y: 520 }, OPEN_IN_EDITOR.bubble, {
    copy: { text: open },
    card: { title: OPEN_IN_EDITOR.title, n: 8, of: 19, say: OPEN_IN_EDITOR.bubble, app: "Terminal", type: open },
  });
  await wait(1600);
  await shot("card-open.png");
  // A Finder step (none is pre-written any more: VS Code is installed from Terminal).
  const move = { title: "Move the app to Applications", bubble: "Click Downloads, then drag the app onto Applications" };
  await c.overlay.point({ x: 420, y: 300 }, move.bubble, { card: { title: move.title, n: 3, of: 19, say: move.bubble, app: "Finder", at: "Downloads" } });
  await wait(1600);
  await shot("card-finder.png");
  const gitVars = { gitName: "Gaide Test" };
  const gitCmd = fillText(GIT_IDENTITY.copyText!, gitVars);
  await c.overlay.point({ x: 700, y: 520 }, GIT_IDENTITY.bubble, {
    copy: { text: gitCmd },
    card: { title: GIT_IDENTITY.title, n: 4, of: 19, say: GIT_IDENTITY.bubble, app: "Terminal", type: gitCmd, own: ownValuesIn(GIT_IDENTITY.copyText!, gitVars) },
  });
  await wait(1600);
  await shot("card-git.png");
  // The tutor's cards: a part with blanks, and the check's reason once the learner paused; then what their run showed.
  await c.overlay.point({ x: 260, y: 160 }, "In net.py, at the end: type your network, the loss and the optimizer, and fill in each ___. Then press ⌘S", {
    copy: { text: "", action: "show" },
    card: {
      title: "Write your network",
      n: 14,
      of: 28,
      say: "In net.py, at the end: type your network, the loss and the optimizer, and fill in each ___. Then press ⌘S",
      type: NET_MODEL_BLANKS,
      think: "A network is layers in a row. The first layer takes in the numbers of one picture: it is 8 by 8 pixels, so how many numbers is that? The last layer gives one score for each possible answer: how many digits are there?",
      hint: "The last layer's second number is how many scores come out: one for each digit, 0 to 9. How many digits is that?",
    },
  });
  await wait(1600);
  await shot("card-blanks-hint.png");
  await c.overlay.point({ x: 260, y: 160 }, "In VS Code's terminal: click its empty line, type this and press Return. Then open loss.png", {
    copy: { text: "", action: "show" },
    card: {
      title: "Experiment: fewer rounds",
      n: 20,
      of: 28,
      say: "In net.py: put lr back to 0.01, and change range(100) to range(10). Then press ⌘S",
      type: "optimizer = torch.optim.Adam(model.parameters(), lr=0.01)\nfor epoch in range(10):",
      ran: {
        title: "Train with the big learning rate",
        text: "The loss jumped around: it went up 35 times out of 100 rounds, once as high as 121, and ended at 2.30. The steps were too big: each nudge overshot, so the weights never settled.",
      },
      result: { title: "Train with the big learning rate", right: false, text: 'Not this time. You guessed "Go up: bigger steps learn faster". It went from 96.1% to 8.1%. Each nudge overshoots: the weights jump past the good values, back and forth, and never settle.' },
    },
  });
  await wait(1600);
  await shot("card-ran.png");
  await c.overlay.point({ x: 260, y: 160 }, "In net.py: change lr=0.01 to lr=1.0 in the optimizer line. Then press ⌘S", {
    copy: { text: "", action: "show" },
    card: {
      title: "Experiment: a much bigger learning rate",
      n: 18,
      of: 37,
      say: "In net.py: change lr=0.01 to lr=1.0 in the optimizer line. Then press ⌘S",
      type: "optimizer = torch.optim.Adam(model.parameters(), lr=1.0)",
      result: { title: "From last time", right: false, text: 'Not quite: the answer is "One score for each digit, 0 to 9". The last layer gives one score for each possible answer. The highest score is the network\'s guess.' },
      guess: {
        label: "From last time",
        about: "Welcome back. Question 2 of 2 about what you did last time, then you go on.",
        question: "Why do you score a model on test pictures it never saw?",
        options: ["They are easier", "A model does better on what it has seen, so only new pictures give an honest score", "It is faster"],
        picked: null,
      },
    },
  });
  await wait(1600);
  await shot("card-review.png");

  // 3a. A request to Claude Code: page 1 what it will write, page 2 paste and Copy.
  const request = {
    title: "Ask Claude Code: keep some messages for the test",
    n: 23,
    of: 36,
    say: "First read what Claude Code will write, below. Then, in Terminal, where Claude Code is open, click the line you type on, paste the request (press ⌘V) and press Return. When it asks for permission to make or change a file, press Return to say yes. While it writes, the card says which part it is on; **Show Me** opens the file there.",
    why: "You test a filter on messages it never learned from, like new texts on a real phone. A quarter of the messages are kept back for that.",
    explain: "`train_test_split` shuffles the rows and cuts them in two: `test_size=0.25` keeps 25% for the test. `random_state=42` makes the shuffle the same every time, so your numbers match these.",
    type: "Create baseline.py in this project: …\nSettings: test_size = 0.25.",
    app: "Terminal",
    owner: "codingAi" as const,
  };
  await c.overlay.point({ x: 260, y: 160 }, request.say, { card: request as never });
  await wait(1400);
  await shot("card-request-1.png");
  await (c.overlay as unknown as { win: { webContents: { executeJavaScript: (s: string) => Promise<unknown> } } }).win.webContents.executeJavaScript(
    `document.querySelector(".cc-page-btn[data-primary]")?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }))`,
  );
  await wait(800);
  await shot("card-request-2.png");

  // 3b. With Claude: Claude's turn on the card. While it writes, the guess after the turn, then what it changed.
  const claudeStep = { title: "Train the network", n: 22, of: 36, say: "Paste the request into Claude Code and press Return", app: "VS Code", owner: "codingAi" as const };
  const claudeCards = [
    { state: "live" as const, text: "The training loop: it goes over all the cars 20 times, and each time the network gets a little better.", file: "train.py", line: 14, follow: false },
    { state: "live" as const, text: "Right now Claude is writing the split. It helps check the model on data it never saw, and it is for an honest test. Claude set test_size = 0.25: the share of the rows kept back for the test (0.2 is 20%).", file: "baseline.py", line: 8, words: "train_test_split", part: "the split", follow: true },
    { state: "walk" as const, at: 2, of: 4, part: "the train and test split", words: "train_test_split", file: "baseline.py", line: 8, text: "Right now Claude is writing the train and test split. It helps check the model on data it never saw, and it is for an honest test." } as never,
    { state: "guess" as const, file: "train.py", line: "for epoch in range(EPOCHS):", question: "What does this line do?", options: ["Loads the data once", "Repeats the whole training pass EPOCHS times", "Saves the model"], picked: null },
    { state: "explained" as const, ai: "Claude Code", files: [{ path: "train.py", added: 31, removed: 0 }, { path: "net.py", added: 4, removed: 1 }], text: "train.py now trains the network: a loop that goes over the data 20 times, works out the loss, and moves each weight a little to make it smaller. At the end it prints the score on test cars.", done: true },
    { state: "review" as const, title: "It scales the data before the split", file: "train.py", line: 12, code: "X = StandardScaler().fit_transform(X)", why: "The scaler learns the mean and spread of every row, the test rows too. Then the test is not on new data.", fix: "Split first. Fit the scaler on the training rows only, then use it on the test rows." },
    {
      state: "chart" as const,
      points: [1.0, 0.8, 0.66, 0.6, 0.57, 0.59, 0.63, 0.68].map((test, i) => ({ epoch: i + 1, train: 1.05 - i * 0.11 + i * i * 0.004, test })),
      overfit: { best: 5, text: "The test loss went up 2 epochs in a row while the training loss went down: the model starts to learn the training data by heart (overfitting). The test loss was lowest at epoch 5: stop near there, or train fewer epochs." },
    },
  ];
  claudeCards.push(
    {
      state: "decide" as const,
      level: "choices" as const,
      choices: [
        { name: "lr", options: ["0.0001", "0.001", "0.01"], picked: 1, why: "Gaide’s pick. It sets the learning rate: how big a step the optimizer takes each time it changes the weights." },
        { name: "epochs", options: ["5", "10", "20"], picked: 2, why: "2× bigger: it trains longer, and after a point it learns the training data by heart (overfitting)." },
      ],
      checks: [{ label: "the file train.py", ok: true }, { label: "the name model", ok: true }, { label: "keep test data back (the split)", ok: true }, { label: "the metrics.jsonl line each epoch", ok: true }],
      ok: true,
    } as never,
    { state: "decide" as const, level: "write" as const, choices: [], checks: [{ label: "the file train.py", ok: true }, { label: "keep test data back (the split)", ok: false }, { label: "the metrics.jsonl line each epoch", ok: false }], ok: false } as never,
  );
  for (const id of ["network", "conv", "split"] as const)
    claudeCards.push({ state: "picture" as const, id, label: { network: "how a network bends", conv: "a filter sliding over a picture", split: "keeping data back for the test" }[id] } as never);
  for (const [i, claude] of claudeCards.entries()) {
    await c.overlay.point({ x: 260, y: 160 }, claudeStep.say, { card: { ...claudeStep, claude } });
    await wait(1400);
    await shot(`card-claude-${i + 1}.png`);
  }

  // 3c. From a tester's run: the coding AI's sign-in (what to type comes first, the rest under it), leaving it (Return
  // until its box shows), Gaide running a step (the time so far), and a find step on a web page (the card in a corner).
  const ai = codingAiSteps("claude");
  for (const [name, s] of [["card-signin.png", ai.signIn], ["card-leave.png", ai.leave]] as const) {
    await c.overlay.point({ x: 700, y: 520 }, s.bubble, {
      copy: { text: s.copyText! },
      card: { title: s.title, n: 7, of: 19, say: markCode(s.bubble, s.copyText), app: "Terminal", type: s.copyText, why: s.whyItMatters },
    });
    await wait(1600);
    await shot(name);
  }
  const running = { title: ML_TOOLS.title, n: 14, of: 19, say: `Gaide is doing this step for you (${ML_TOOLS.title}). It takes about 3 minutes`, running: { since: Date.now() - 83_000, minutes: 3 } };
  await c.overlay.point({ x: 700, y: 520 }, running.say, { arrow: false, card: running });
  await wait(1600);
  await shot("card-running.png");
  const find = { title: "Find the data's home page", n: 1, of: 16, say: "Click the search box at the top (Search datasets…), type spam and press Return. Then click SMS Spam Collection.", type: "https://archive.ics.uci.edu/", browser: true, why: "Every real dataset has a home page that says what is in it, who made it, and how you may use it." };
  await c.overlay.point({ x: 560, y: 140 }, find.say, { copy: { text: find.type }, area: { x: 420, y: 127, w: 300, h: 28 }, card: find });
  await wait(1600);
  await shot("card-web.png");

  // 4. The real starter, through the real runner: steps already done on this Mac tick off; Gaide makes the folder.
  const id = c.projects.startStarter();
  await c.guide.resume();
  for (let i = 0; i < 6; i++) {
    await wait(1500);
    const v = c.guide.view();
    const cur = v.run?.current;
    console.log("CARD step", cur?.title ?? "(none)", "| setup offer:", v.coach.setup?.state ?? "-");
    if (!cur || cur.title === "Install Python and the ML tools") break;
    if (v.coach.setup?.state === "offer") await c.guide.doSetup();
  }
  await wait(1200);
  await shot("card-starter.png");
  const v = c.guide.view();
  console.log("CARD project", id, "look", v.look, "done", v.run?.steps.filter((s) => s.status === "done").map((s) => s.title).join(" · "));
  c.guide.pause();
}
