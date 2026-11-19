import assert from "node:assert/strict";
import { test } from "node:test";
import { AiClient } from "./ai/client.ts";
import { MockProvider } from "./ai/provider.ts";
import { GuideDb } from "./db.ts";
import { samplePlan } from "./fixtures.ts";
import { screenText } from "./prompts/teach.ts";
import { askAboutScreen, firstAskMessage } from "./teach.ts";

test("asking about the screen sends the app, the end of the terminal text and the question; follow-ups keep the thread", async () => {
  const db = new GuideDb(":memory:");
  const plan = db.getPlan(db.createPlan(samplePlan()))!;
  const step = plan.milestones[1].steps[2];
  const p = new MockProvider(() => "Port 3000 is taken.");
  const ai = new AiClient({ provider: () => p, model: () => "m" });
  const screen = { app: "Terminal", window: "zsh", text: "$ npm run dev\nError: listen EADDRINUSE: address already in use :::3000\n\n\n\n" };
  const r = await askAboutScreen(ai, { plan, step, dial: "big", screen, question: "what does this mean?", history: [], onText: () => {} });
  assert.equal(r.text, "Port 3000 is taken.");
  const [sys, user] = p.calls[0].messages;
  assert.match(sys.content, /error on screen, say what it means/);
  assert.match(user.content, /ON SCREEN: Terminal — zsh/);
  assert.match(user.content, /EADDRINUSE: address already in use :::3000$/m);
  assert.match(user.content, /CURRENT STEP: Run dev server/);
  assert.doesNotMatch(user.content, /GAIDE'S CHECK/, "none given: no line");
  // What Gaide's check says now goes with the question: why the step hasn't ticked off.
  assert.match(firstAskMessage({ plan, step, screen, question: "why isn't it done?", checkNow: "Python can't read look.py yet: look for a ( [ { or quote that isn't closed." }), /^GAIDE'S CHECK OF THIS STEP NOW: Python can't read look\.py yet/m);
  const first = firstAskMessage({ plan, step, screen, question: "what does this mean?" });
  await askAboutScreen(ai, {
    plan,
    step,
    dial: "big",
    screen,
    question: "and how do I stop it?",
    history: [
      { role: "user", content: first },
      { role: "assistant", content: r.text },
    ],
    onText: () => {},
  });
  const follow = p.calls[1].messages;
  assert.equal(follow.length, 4); // system, first question (with the screen), answer, follow-up
  assert.equal(follow[3].content, "and how do I stop it?");
});

test("screen text: trailing blank lines dropped, long text cut from the start", () => {
  assert.equal(screenText("a\nb\n\n\n   \n"), "a\nb");
  assert.equal(screenText("x".repeat(5000), 100), "…" + "x".repeat(100));
  assert.equal(screenText(undefined), "");
});
