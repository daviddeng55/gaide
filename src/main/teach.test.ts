// The guide adapts to an error in the terminal: the step stays, the bubble says what to do about the error first.
import assert from "node:assert/strict";
import { test } from "node:test";
import { AiClient } from "../core/ai/client.ts";
import { MockProvider, type ChatRequest } from "../core/ai/provider.ts";
import type { AxHelper, Focused } from "../core/ax.ts";
import type { EndedCommand } from "../core/observe/trouble.ts";
import { GuideDb } from "../core/db.ts";
import { samplePlan } from "../core/fixtures.ts";
import type { NewPlan } from "../core/db.ts";
import { toTutorMilestones } from "../core/tutorPlan.ts";
import type { First } from "../core/runner.ts";
import type { GuideListener, GuideService } from "./guide.ts";
import type { CardClaude, TeachView } from "../shared/ipc.ts";
import { TeachService } from "./teach.ts";
import { WRITING_PATH } from "../shared/plan.ts";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const PROMPT = "david@mac send-log %";
const START = `Last login: Mon Nov 16 09:12:01 on ttys003\n${PROMPT}`;
const FAILED = `${START} nmp run dev\nzsh: command not found: nmp\n${PROMPT}`;

/** `dir`: where the project's files are (the review reads them); none by default. */
function setup(reply: (r: ChatRequest) => string, o: { aiReady?: boolean; atTerminal?: boolean; dir?: string; plan?: NewPlan; step?: [number, number] } = {}) {
  const db = new GuideDb(":memory:");
  const plan = db.getPlan(db.createPlan(o.plan ?? samplePlan()))!;
  const [mi, si] = o.step ?? [1, 2];
  const step = plan.milestones[mi]!.steps[si]!; // Run dev server
  const provider = new MockProvider(reply);
  const said: (First | null)[] = [];
  let listener: GuideListener = {};
  let screen: Focused = { app: "Terminal", bundleId: "com.apple.Terminal", text: START };
  const reads: { textFrom: string[] }[] = [];
  const ended: EndedCommand[] = [];
  const opened: { file: string; line?: number }[] = [];
  const followed: { path: string; line?: number; words?: { from: number; to: number } }[] = [];
  /** What Decide gave the card's Copy, each time (null: locked until the checklist passes). */
  const requests: (string | null | undefined)[] = [];
  /** The Claude block the card was last given (setTutor's last argument). */
  const claude: { last: CardClaude | null } = { last: null };
  const guide = {
    projectFile: (file: string) => `${o.dir ?? "/proj"}/${file}`,
    openFile: async (file: string, line?: number) => void opened.push({ file, line }),
    setListener: (l: GuideListener) => void (listener = l),
    activePlan: () => plan,
    setTrouble: (_stepId: string | null, first: First | null) => void said.push(first),
    guiding: () => true,
    pointsAtTerminal: () => o.atTerminal ?? true,
    view: () => ({ run: { current: { copyText: "npm run dev", detail: "" } } }),
    lendArrow: async () => {},
    setStepPrompt: () => {},
    setRequest: (_id: string, x: string | null | undefined) => void requests.push(x),
    setTutor: (_s: unknown, _t: unknown, _ai: unknown, c: CardClaude | null) => void (claude.last = c ?? null),
    tutorLooks: () => null,
    locate: async () => ({}),
  } as unknown as GuideService;
  const ax = {
    focused: async (opts: { textFrom: string[] }) => {
      reads.push(opts);
      return screen;
    },
  } as unknown as AxHelper;
  const sent: TeachView[] = [];
  const teach = new TeachService({
    db,
    ai: new AiClient({ provider: () => provider, model: () => "m" }),
    aiReady: () => o.aiReady ?? true,
    guide,
    send: (v) => void sent.push(v),
    ax: () => ax,
    editor: { poll: () => ended.splice(0), follow: (path, line, words) => void followed.push({ path, line, ...(words ? { words } : {}) }) },
    lookMs: 0,
    metricsMs: 0,
    liveMs: 40,
    readMs: 0,
  });
  listener.stepShown?.(plan.id, step.id);
  said.length = 0;
  /** The terminal shows `text` (or another app is in front), and the guide looks until it has stopped changing. */
  const shows = async (next: string | Focused) => {
    screen = typeof next === "string" ? { ...screen, text: next } : next;
    await teach.look();
    await teach.look();
  };
  /** A command ended in VS Code's terminal (the helper there reported it), and the guide looks. */
  const runsInEditor = async (c: EndedCommand) => {
    ended.push(c);
    await teach.look();
  };
  return { requests, claude, db, plan, step, provider, said, teach, opened, followed, shows, reads, runsInEditor, sent, listener: () => listener, nextStep: (id: string) => listener.stepShown?.(plan.id, id) };
}


/** The learner goes through Claude's parts after a turn (Next on each), as the card asks before the review and guess. */
function walkAll(teach: { view(): { walk: unknown }; tutorAction(a: "walk-next"): void }) {
  for (let i = 0; i < 20 && teach.view().walk; i++) teach.tutorAction("walk-next");
}

test("a failed command: the AI gets the terminal's new text and the step; the bubble gives the fix to copy; a command that works brings the step back", async () => {
  const t = setup(() => JSON.stringify({ isError: true, say: "The command was typed as nmp, but the tool is called npm.", command: "npm run dev" }));
  try {
    await t.shows(START);
    assert.deepEqual(t.said, []);
    assert.equal(t.provider.calls.length, 0); // no error on screen: no AI call
    await t.shows(FAILED);
    assert.equal(t.provider.calls.length, 1);
    const sent = t.provider.calls[0].messages[1].content;
    assert.match(sent, /CURRENT STEP: Run dev server/);
    assert.match(sent, /THE COMMAND THE STEP GIVES THEM: npm run dev/);
    assert.match(sent, /THEIR TERMINAL \(Terminal\)[^]*% nmp run dev\nzsh: command not found: nmp/);
    assert.doesNotMatch(sent, /Last login/); // only what the failed command printed
    assert.deepEqual(t.said, [
      { say: "That gave an error. One moment: Gaide is reading it." },
      { say: "The command was typed as nmp, but the tool is called npm. Paste this here and press Return.", copy: "npm run dev" },
    ]);
    const v = t.teach.view();
    assert.equal(v.stuck, "Gaide saw an error in Terminal: zsh: command not found: nmp");
    assert.deepEqual(v.hint, { level: "show", text: "The command was typed as nmp, but the tool is called npm.\n\nnpm run dev", done: true, auto: true });
    assert.equal(t.db.events({ kinds: ["error_seen"] })[0].text, "zsh: command not found: nmp");
    // Still on screen: nothing more is said or asked.
    await t.shows(FAILED);
    assert.equal(t.provider.calls.length, 1);
    assert.equal(t.said.length, 2);
    // They paste the fix and it runs.
    await t.shows(`${FAILED} npm run dev\n\n> send-log@0.1.0 dev\n> next dev\n\n   ▲ Next.js 15.1.0\n   - Local: http://localhost:3000`);
    assert.equal(t.said.at(-1), null);
    assert.equal(t.provider.calls.length, 1);
  } finally {
    t.teach.stop();
  }
});

test("only a terminal is read; another app in front changes nothing", async () => {
  const t = setup(() => "{}");
  try {
    await t.shows({ app: "Code", bundleId: "com.microsoft.VSCode", text: "Error: this is a file they have open" });
    await t.shows({ app: "Mail", bundleId: "com.apple.mail" });
    assert.deepEqual(t.said, []);
    assert.equal(t.provider.calls.length, 0);
    assert.ok(t.reads.every((r) => r.textFrom.every((b) => !/VSCode|Chrome|Safari|mail/i.test(b))));
  } finally {
    t.teach.stop();
  }
});

test("the AI says it's not an error, or suggests a risky fix, or is down", async () => {
  const notOne = setup(() => JSON.stringify({ isError: false, say: "", command: "" }));
  const risky = setup(() => JSON.stringify({ isError: true, say: "npm has no permission for that folder.", command: "sudo npm install -g vercel" }));
  const down = setup(() => {
    throw new Error("offline");
  });
  const none = setup(() => "{}", { aiReady: false });
  try {
    for (const t of [notOne, risky, down, none]) {
      await t.shows(START);
      await t.shows(FAILED);
    }
    assert.equal(notOne.said.at(-1), null);
    const plain = { say: 'That gave an error: "zsh: command not found: nmp". Check what you typed for a typo and try again. Still stuck? Press Option-G and ask Gaide about it.', copy: undefined };
    assert.deepEqual(risky.said.at(-1), plain); // sudo is never offered
    assert.deepEqual(down.said.at(-1), plain);
    assert.deepEqual(none.said, [plain]);
    assert.equal(none.provider.calls.length, 0);
  } finally {
    for (const t of [notOne, risky, down, none]) t.teach.stop();
  }
});

test("an open quote needs no AI; the arrow elsewhere says where to paste; a new step drops the help; secrets stay home", async () => {
  const t = setup(() => JSON.stringify({ isError: true, say: "Git doesn't know this folder yet.", command: "git init" }), { atTerminal: false });
  try {
    await t.shows(START);
    await t.shows(`${START} git commit -m "first screen\ndquote>`);
    assert.equal(t.provider.calls.length, 0);
    assert.match(t.said.at(-1)!.say, /^Terminal waits for the rest of a command/);
    await t.shows(`${START} git commit -m "first screen\ndquote> ^C\n${PROMPT}`);
    assert.equal(t.said.at(-1), null);
    await t.shows(`${START} git commit -m "first screen\ndquote> ^C\n${PROMPT} GEMINI_API_KEY=AIzaSyA1234567890abcdefghijklmnop git status\nfatal: not a git repository (or any of the parent directories): .git\n${PROMPT}`);
    assert.deepEqual(t.said.at(-1), { say: "Git doesn't know this folder yet. Paste this in Terminal and press Return.", copy: "git init" });
    assert.doesNotMatch(t.provider.calls[0].messages[1].content, /AIzaSy/);
    t.nextStep(t.plan.milestones[2].steps[0].id);
    assert.equal(t.said.at(-1), null);
  } finally {
    t.teach.stop();
  }
});

test("a failed command in VS Code's terminal: same help, pasted in VS Code's terminal; a command that works brings the step back", async () => {
  const t = setup(() => JSON.stringify({ isError: true, say: "The command was typed as nmp, but the tool is called npm.", command: "npm run dev" }));
  try {
    await t.runsInEditor({ command: "ls", exitCode: 0, output: "", app: "Visual Studio Code" });
    assert.deepEqual(t.said, []);
    await t.runsInEditor({ command: "nmp run dev", exitCode: 127, output: "\x1b[31mzsh: command not found: nmp\x1b[0m\r\n", app: "Visual Studio Code" });
    assert.match(t.provider.calls[0].messages[1].content, /THEIR TERMINAL \(VS Code's terminal\)[^]*\$ nmp run dev\nzsh: command not found: nmp/);
    assert.deepEqual(t.said.at(-1), { say: "The command was typed as nmp, but the tool is called npm. Paste this in VS Code's terminal and press Return.", copy: "npm run dev" });
    assert.equal(t.teach.view().stuck, "Gaide saw an error in VS Code's terminal: zsh: command not found: nmp");
    await t.runsInEditor({ command: "npm run dev", exitCode: 130, output: "", app: "Visual Studio Code" }); // stopped with Control-C: the help stays
    assert.notEqual(t.said.at(-1), null);
    await t.runsInEditor({ command: "npm run build", exitCode: 0, output: "", app: "Visual Studio Code" });
    assert.equal(t.said.at(-1), null);
    assert.equal(t.provider.calls.length, 1);
  } finally {
    t.teach.stop();
  }
});

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const edit = (file: string, ...lines: string[]) => ({
  files: [{ path: file, status: "modified" as const, added: lines.length, removed: 0 }],
  diff: `--- a/${file}\n+++ b/${file}\n@@ -0,0 +1,${lines.length} @@\n${lines.map((l) => `+${l}`).join("\n")}`,
  truncated: false,
});

test("live cards: each of Claude's edits names its ML part on the card (no AI); one card per part in a turn, each up a while; the turn's explanation replaces it", async () => {
  const t = setup(() => "{}", { aiReady: false });
  try {
    const l = t.listener();
    const lives = () => t.sent.map((v) => v.live?.part ?? null).filter((p, i, a) => p !== a[i - 1]);
    l.turnStart?.();
    l.edit?.(edit("train.py", "for epoch in range(5):", "    loss = criterion(model(x), y)", "    loss.backward()", "criterion = nn.CrossEntropyLoss()"));
    let v = t.teach.view().live;
    assert.equal(v?.part, "train");
    assert.equal(v?.file, "train.py");
    assert.match(v?.text ?? "", /^Right now Claude is writing the training loop\. It helps the model learn from its mistakes, again and again, and it is for each pass over the training data\. Claude set epochs = 5: /);
    // The loss waits in line until the training loop has been up a while.
    await wait(10);
    assert.equal(t.teach.view().live?.part, "train");
    await wait(60);
    assert.equal(t.teach.view().live?.part, "loss");
    // The same part again in this turn: no new card. A line with no ML part: no card.
    l.edit?.(edit("train.py", "    optimizer.zero_grad()", "print('hi')"));
    await wait(60);
    assert.deepEqual(lives(), [null, "train", "loss"]);
    assert.equal(t.provider.calls.length, 0);
    // The turn ends: the explanation takes the card's place.
    l.turn?.({ ...edit("train.py", "x = 1"), at: new Date().toISOString() });
    walkAll(t.teach); // Claude's parts, one at a time, then the review and the guess
    await wait(0);
    v = t.teach.view().live;
    assert.equal(v, null);
    assert.ok(t.teach.view().explanation);
    // A new turn: the training loop may have a card again. Forgetting the project clears it.
    l.turnStart?.();
    l.edit?.(edit("train.py", "    loss.backward()"));
    assert.equal(t.teach.view().live?.part, "train");
    l.reset?.();
    assert.equal(t.teach.view().live, null);
  } finally {
    t.teach.stop();
  }
});

test("live cards: Show Me opens the file at the part's line; Follow Along (on at first) has VS Code open each card's file", async () => {
  const t = setup(() => "{}", { aiReady: false });
  try {
    const l = t.listener();
    t.teach.setFollow(false); // turned off: nothing opens by itself
    l.turnStart?.();
    l.edit?.(edit("train.py", "x = 1", "for epoch in range(5):"));
    assert.equal(t.teach.view().live?.line, 2);
    assert.equal(t.teach.view().follow, false);
    assert.deepEqual(t.followed, []);
    await t.teach.showMe("live");
    assert.deepEqual(t.opened, [{ file: "train.py", line: 2 }]);
    t.teach.setFollow(true);
    assert.equal(t.teach.view().follow, true);
    l.edit?.(edit("train.py", "criterion = nn.CrossEntropyLoss()"));
    await wait(60);
    assert.equal(t.teach.view().live?.part, "loss");
    assert.deepEqual(t.followed, [{ path: "/proj/train.py", line: 1, words: { from: 12, to: 31 } }]); // nn.CrossEntropyLoss
    t.teach.setFollow(false);
    l.turnStart?.();
    l.edit?.(edit("train.py", "    loss.backward()"));
    assert.equal(t.followed.length, 1);
  } finally {
    t.teach.stop();
  }
});

test("the guess after Claude's turn: about a part they saw on a card; the answer and the explanation come once they pick; no card or an unfair guess: explained at once", async () => {
  let guess: Record<string, unknown> = {
    part: "train",
    line: "loss.backward()",
    clue: "learn from its mistakes",
    question: "What does loss.backward() work out?",
    options: ["How much each weight should change", "The model's accuracy", "Which rows to load next"],
    answer: 0,
    why: "It finds which way each weight should move.",
  };
  const isGuess = (r: ChatRequest) => r.messages.some((m) => m.content.includes("ONE guess"));
  const t = setup((r) => (isGuess(r) ? JSON.stringify(guess) : "The loop trains the model."));
  const calls = () => t.provider.calls.map((r) => (isGuess(r) ? "guess" : "explain"));
  try {
    const l = t.listener();
    const lines = ["for epoch in range(5):", "    loss.backward()"];
    l.turnStart?.();
    l.edit?.(edit("train.py", ...lines));
    l.turn?.({ ...edit("train.py", ...lines), at: new Date().toISOString() });
    walkAll(t.teach); // Claude's parts, one at a time, then the review and the guess
    await wait(20);
    let g = t.teach.view().turnGuess!;
    assert.equal(g.line, "loss.backward()");
    assert.equal(g.picked, null);
    assert.equal(g.answer, undefined, "the answer is not sent before they pick");
    assert.equal(t.teach.view().explanation?.text, "", "the explanation waits");
    assert.deepEqual(calls(), ["guess"]);
    t.teach.turnGuess(7); // not a choice
    assert.equal(t.teach.view().turnGuess?.picked, null);
    t.teach.turnGuess("not sure");
    await wait(20);
    g = t.teach.view().turnGuess!;
    assert.equal(g.picked, "not sure");
    assert.equal(g.options[g.answer!], "How much each weight should change");
    assert.equal(t.teach.view().explanation?.text, "The loop trains the model.");
    assert.deepEqual(calls(), ["guess", "explain"]);
    assert.deepEqual(t.db.events({ kinds: ["understanding"] }).at(-1)?.data, { kind: "turn_guess", part: "train", notSure: true, correct: false, picked: null });
    // A turn with no live card on screen: no guess.
    l.turnStart?.();
    l.turn?.({ ...edit("train.py", "x = 1"), at: new Date().toISOString() });
    walkAll(t.teach); // Claude's parts, one at a time, then the review and the guess
    await wait(20);
    assert.equal(t.teach.view().turnGuess, null);
    assert.deepEqual(calls(), ["guess", "explain", "explain"]);
    // An unfair guess (a part they never saw) is dropped: explained at once.
    guess = { ...guess, part: "loss" };
    l.turnStart?.();
    l.edit?.(edit("train.py", ...lines));
    l.turn?.({ ...edit("train.py", ...lines), at: new Date().toISOString() });
    walkAll(t.teach); // Claude's parts, one at a time, then the review and the guess
    await wait(20);
    assert.equal(t.teach.view().turnGuess, null);
    assert.equal(t.teach.view().explanation?.text, "The loop trains the model.");
    assert.deepEqual(calls(), ["guess", "explain", "explain", "guess", "explain"]);
  } finally {
    t.teach.stop();
  }
});

test("Claude's turn on the card: the live card, then the guess (picked on the card), then what it changed; Got It closes it", async () => {
  const guess = {
    part: "train",
    line: "loss.backward()",
    clue: "learn from its mistakes",
    question: "What does loss.backward() work out?",
    options: ["How much each weight should change", "The model's accuracy", "Which rows to load next"],
    answer: 0,
    why: "It finds which way each weight should move.",
  };
  const isGuess = (r: ChatRequest) => r.messages.some((m) => m.content.includes("ONE guess"));
  const t = setup((r) => (isGuess(r) ? JSON.stringify(guess) : "The loop trains the model."));
  try {
    const l = t.listener();
    const lines = ["for epoch in range(5):", "    loss.backward()"];
    l.turnStart?.();
    l.edit?.(edit("train.py", ...lines));
    let c = t.claude.last;
    assert.equal(c?.state, "live");
    assert.equal(c?.state === "live" && c.file, "train.py");
    assert.equal(c?.state === "live" && c.follow, true, "Follow Along is on at first");
    t.teach.tutorAction("follow");
    assert.equal(t.claude.last?.state === "live" && t.claude.last.follow, false, "and turns off from the card");
    t.teach.tutorAction("follow");
    t.teach.tutorAction("showme");
    assert.equal(t.opened.at(-1)?.file, "train.py");
    l.turn?.({ ...edit("train.py", ...lines), at: new Date().toISOString() });
    walkAll(t.teach); // Claude's parts, one at a time, then the review and the guess
    await wait(20);
    c = t.claude.last;
    assert.equal(c?.state, "guess", "the guess takes the live card's place");
    assert.equal(c?.state === "guess" && c.answer, undefined, "no answer on the card before the pick");
    t.teach.tutorAction("turn-1"); // wrong
    await wait(20);
    c = t.claude.last;
    assert.equal(c?.state, "explained", "after the pick: what Claude changed");
    assert.equal(c?.state === "explained" && c.text, "The loop trains the model.");
    assert.equal(c?.state === "explained" && c.ai, "Claude Code");
    assert.equal(t.teach.view().turnGuess?.picked, 1, "the pick on the card is the window's pick too");
    t.teach.tutorAction("claude-close");
    assert.equal(t.claude.last, null);
    assert.equal(t.teach.view().explanation, null);
  } finally {
    t.teach.stop();
  }
});

test("Not sure yet twice in a row: the next 3 turns with a live card are explained with no guess", async () => {
  const guess = {
    part: "train",
    line: "loss.backward()",
    clue: "learn from its mistakes",
    question: "What does loss.backward() work out?",
    options: ["How much each weight should change", "The model's accuracy", "Which rows to load next"],
    answer: 0,
    why: "It finds which way each weight should move.",
  };
  const isGuess = (r: ChatRequest) => r.messages.some((m) => m.content.includes("ONE guess"));
  const t = setup((r) => (isGuess(r) ? JSON.stringify(guess) : "The loop trains the model."));
  const guesses = () => t.provider.calls.filter(isGuess).length;
  try {
    const l = t.listener();
    const lines = ["for epoch in range(5):", "    loss.backward()"];
    const oneTurn = async () => {
      l.turnStart?.();
      l.edit?.(edit("train.py", ...lines));
      l.turn?.({ ...edit("train.py", ...lines), at: new Date().toISOString() });
      walkAll(t.teach); // Claude's parts, one at a time, then the review and the guess
      await wait(20);
    };
    for (let i = 0; i < 2; i++) {
      await oneTurn();
      assert.ok(t.teach.view().turnGuess, `guess ${i + 1}`);
      t.teach.turnGuess("not sure");
      await wait(20);
    }
    assert.equal(guesses(), 2);
    for (let i = 0; i < 3; i++) {
      await oneTurn();
      assert.equal(t.teach.view().turnGuess, null, `rest turn ${i + 1}: no guess`);
      assert.equal(t.teach.view().explanation?.text, "The loop trains the model.");
    }
    assert.equal(guesses(), 2, "no AI call for a guess while resting");
    await oneTurn();
    assert.ok(t.teach.view().turnGuess, "the guesses come back after 3 turns");
    assert.equal(guesses(), 3);
  } finally {
    t.teach.stop();
  }
});

test("on the step that waits for a part Gaide is still writing: no stuck offer and no AI call, even for the same check result twice", async () => {
  const t = setup(() => JSON.stringify({ say: "Look at line 3.", command: null }));
  t.step.check = { kind: "file", path: WRITING_PATH };
  t.nextStep(t.step.id);
  t.listener().checked?.("This part is still being written.");
  t.listener().checked?.("This part is still being written.");
  await t.teach.askHint("hint");
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(t.provider.calls.length, 0);
  assert.equal(t.teach.view().stuck, null);
  assert.equal(t.teach.view().hint, null);
  t.teach.stop?.();
});

test("review: a problem in a line Claude added is shown first, then asked with a hint, then 'which line?'; each time the explanation follows", async () => {
  const dir = mkdtempSync(join(tmpdir(), "gaide-review-"));
  const lines = [
    "from sklearn.model_selection import train_test_split",
    "from sklearn.preprocessing import StandardScaler",
    "X, y = load_data()",
    "X = StandardScaler().fit_transform(X)",
    "X_train, X_test, y_train, y_test = train_test_split(X, y, random_state=0)",
    "model = LogisticRegression()",
    "model.fit(X_train, y_train)",
    "print(model.score(X_test, y_test))",
  ];
  writeFileSync(join(dir, "train.py"), lines.join("\n") + "\n");
  const t = setup(() => "Claude scaled, split and trained a model.", { dir });
  const turn = async () => {
    t.listener().turnStart?.();
    t.listener().turn?.({ ...edit("train.py", ...lines), at: new Date().toISOString() });
    // Claude's parts first (each marked in VS Code), then only what the review itself marks is kept.
    for (let w = t.teach.view().walk; w && w.at < w.parts.length - 1; w = t.teach.view().walk) t.teach.tutorAction("walk-next");
    t.followed.length = 0;
    walkAll(t.teach);
    await wait(20);
  };
  try {
    t.teach.setFollow(true);
    await turn();
    const card = (): CardClaude | null => t.claude.last;
    let c = card();
    assert.equal(c?.state, "review", "first time: shown and explained, no question");
    assert.equal(c?.state === "review" && c.line, 4);
    assert.equal(c?.state === "review" && c.title, "It scales the data before the split");
    assert.deepEqual(t.followed.at(-1), { path: `${dir}/train.py`, line: 4 }, "VS Code marks the line");
    assert.equal(t.teach.view().explanation, null, "the explanation waits");
    t.teach.tutorAction("showme");
    assert.deepEqual(t.opened.at(-1), { file: "train.py", line: 4 });
    t.teach.tutorAction("review-ok");
    await wait(20);
    assert.equal(t.claude.last?.state, "explained", "then what Claude changed");

    await turn();
    c = card();
    assert.equal(c?.state, "guess", "second time: a question");
    assert.equal(c?.state === "guess" && c.label, "Check Claude’s Code");
    assert.match(c?.state === "guess" ? c.question : "", /Hint: Which rows does the scaler learn from\?/);
    const right = t.teach.view().turnGuess!.options.indexOf("It scales the data before the split");
    t.teach.tutorAction(`turn-${right}` as "turn-0");
    await wait(20);
    assert.equal(t.claude.last?.state, "explained");
    assert.equal(t.teach.view().turnGuess?.answer, right);

    t.followed.length = 0;
    await turn();
    c = card();
    assert.equal(c?.state === "guess" && c.line, "", "after a right answer: which line? (the line itself not shown)");
    assert.ok(c?.state === "guess" && c.options.includes("X = StandardScaler().fit_transform(X)"));
    assert.deepEqual(t.followed, [], "VS Code doesn't mark the line: that would give it away");
    const events = t.db.events({ projectId: t.plan.id, kinds: ["understanding"] }).reverse().filter((e) => (e.data as { kind?: string } | undefined)?.kind === "code_review");
    assert.deepEqual(events.map((e) => (e.data as { level: string }).level), ["show", "guided"]);
  } finally {
    t.teach.stop();
  }
});

test("the live loss chart: metrics.jsonl read as it grows; an overfitting alert once the test loss rises 2 epochs in a row", () => {
  const dir = mkdtempSync(join(tmpdir(), "gaide-metrics-"));
  const t = setup(() => "", { dir });
  try {
    t.teach.readMetrics();
    assert.equal(t.teach.view().metrics, null, "no file: no chart");
    const lines = [
      { epoch: 1, train_loss: 1.0, test_loss: 1.1 },
      { epoch: 2, train_loss: 0.8, test_loss: 0.9 },
      { epoch: 3, train_loss: 0.6, test_loss: 0.85 },
    ];
    writeFileSync(join(dir, "metrics.jsonl"), lines.map((l) => JSON.stringify(l)).join("\n") + "\n");
    t.teach.readMetrics();
    assert.equal(t.teach.view().metrics?.points.length, 3);
    assert.equal(t.teach.view().metrics?.overfit, null);
    assert.equal(t.claude.last?.state, "chart", "training now: the chart is on the card");
    lines.push({ epoch: 4, train_loss: 0.5, test_loss: 0.9 }, { epoch: 5, train_loss: 0.4, test_loss: 0.95 });
    writeFileSync(join(dir, "metrics.jsonl"), lines.map((l) => JSON.stringify(l)).join("\n") + "\n");
    t.teach.readMetrics();
    assert.deepEqual({ ...t.teach.view().metrics?.overfit, text: undefined }, { at: 5, best: 3, text: undefined });
    writeFileSync(join(dir, "metrics.jsonl"), "");
    t.teach.readMetrics();
    assert.equal(t.teach.view().metrics, null, "a new run starts the file empty: the chart starts again");
  } finally {
    t.teach.stop();
  }
});

test("a picture on the card: offered when Claude's code adds a ReLU, opened wider on See it, not offered again after Got It", async () => {
  const t = setup(() => "Claude wrote the model.");
  try {
    const l = t.listener();
    l.turnStart?.();
    l.edit?.(edit("model.py", "class Net(nn.Module):", "    self.act = nn.ReLU()", '    print("uses train_test_split(")'));
    let c: CardClaude | null = t.claude.last;
    assert.deepEqual(c?.state === "live" && c.picture, { label: "how a network bends" });
    t.teach.tutorAction("picture");
    c = t.claude.last;
    assert.deepEqual(c, { state: "picture", id: "network", label: "how a network bends" });
    t.teach.tutorAction("picture-close");
    assert.equal(t.teach.view().picture, null);
    l.turnStart?.();
    l.edit?.(edit("model2.py", "self.act = nn.ReLU()"));
    assert.equal(t.teach.view().picture, null, "seen once: not offered again");
    l.edit?.(edit("data.py", "X_tr, X_te, y_tr, y_te = train_test_split(X, y)"));
    assert.equal(t.teach.view().picture?.id, "split", "another idea is");
  } finally {
    t.teach.stop();
  }
});

test("Decide: the learner makes the request; choices on the card, then gaps and their own words with Copy locked until the list passes", async () => {
  const code = "import torch\noptimizer = torch.optim.Adam(model.parameters(), lr=0.001)\nfor epoch in range(10):\n    loss = step()";
  const ms = toTutorMilestones([{ title: "Train", goal: "Train it.", kind: "build", steps: [{ type: "write", title: "Write the training", file: "train.py", code, explain: "It trains.", why: "So it learns.", expect: "Saved." }] } as never], new Map(), "claude");
  const t = setup(() => "", { plan: { ...samplePlan(), milestones: ms } as NewPlan, step: [0, 0] });
  const requests = t.requests;
  try {
    t.listener().stepShown?.(t.plan.id, t.step.id);
    let c: CardClaude | null = t.claude.last;
    assert.equal(c?.state === "decide" && c.level, "choices");
    assert.deepEqual(c?.state === "decide" && c.choices.map((x) => x.name), ["lr", "epochs"]);
    t.teach.tutorAction("pick-0-2");
    assert.match(requests.at(-1) ?? "", /^Settings: lr = 0\.01, epochs = 10\.$/m, "the pick is in the request to copy");
    t.listener().turnStart?.(); // sent
    assert.equal(t.teach.view().decide, null);
    t.listener().stepShown?.(t.plan.id, t.step.id);
    t.listener().turnStart?.(); // a second one from choices
    t.listener().stepShown?.(t.plan.id, t.step.id);
    c = t.claude.last;
    assert.equal(c?.state === "decide" && c.level, "gaps", "after 2: gaps");
    assert.equal(requests.at(-1), null, "gaps left: Copy waits");
    t.teach.decideGaide();
    assert.match(requests.at(-1) ?? "", /^Create train\.py/, "Gaide's version: the way out");
    t.listener().turnStart?.(); // sent with Gaide's version: not counted
    t.listener().stepShown?.(t.plan.id, t.step.id);
    assert.equal(t.teach.view().decide?.level, "gaps", "still gaps");
  } finally {
    t.teach.stop();
  }
});

test("after Claude's turn: its parts one at a time (Next, Back), each boxed in VS Code, then the guess on any of them", async () => {
  const guess = { part: "split", line: "X_train, X_test = train_test_split(X, test_size=0.2)", clue: "train and test split", question: "What does test_size=0.2 keep back?", options: ["A fifth of the rows", "All the rows", "No rows"], answer: 0, why: "0.2 is 20%." };
  const isGuess = (r: ChatRequest) => r.messages.some((m) => m.content.includes("ONE guess"));
  const t = setup((r) => (isGuess(r) ? JSON.stringify(guess) : "It splits and trains."));
  try {
    t.teach.setFollow(true);
    const lines = ["X_train, X_test = train_test_split(X, test_size=0.2)", "model.fit(X_train, y_train)"];
    t.listener().turnStart?.();
    // Claude wrote the whole file at once: no live card was read.
    t.listener().turn?.({ ...edit("train.py", ...lines), at: new Date().toISOString() });
    let c = t.claude.last;
    assert.equal(c?.state, "walk");
    assert.ok(c?.state === "walk" && c.at === 1 && c.of === 2 && c.words === "train_test_split" && c.part === "the train and test split");
    assert.deepEqual(t.followed.at(-1), { path: "/proj/train.py", line: 1, words: { from: 18, to: 34 } });
    assert.equal(t.teach.view().turnGuess, null, "the guess waits for the walk");
    t.teach.tutorAction("walk-next");
    c = t.claude.last;
    assert.ok(c?.state === "walk" && c.at === 2 && c.words === "model.fit");
    assert.deepEqual(t.followed.at(-1), { path: "/proj/train.py", line: 2, words: { from: 0, to: 9 } });
    t.teach.tutorAction("walk-back");
    assert.ok(t.claude.last?.state === "walk" && t.claude.last.at === 1);
    t.teach.tutorAction("walk-next");
    t.teach.tutorAction("walk-next");
    await wait(20);
    assert.equal(t.teach.view().walk, null);
    assert.equal(t.teach.view().turnGuess?.part, "split", "every part was read, so the guess may be on any of them");
  } finally {
    t.teach.stop();
  }
});
