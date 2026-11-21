import assert from "node:assert/strict";
import { test } from "node:test";
import { codeSplit, codeSplitSentence } from "./codeSplit.ts";

test("the lines the learner typed and the lines the AI wrote, from done steps only", () => {
  const step = (o: object) => ({ status: "done", doneWhen: "a.py has the lines, saved.", copyText: "x = 1\n\n# a note\ny = 2", ...o });
  const plan = {
    milestones: [{ steps: [step({}), step({ copyText: "x = ___", solution: "x = 3" }), step({ owner: "ai", copyText: "a = 1\nb = 2\nc = 3" }), step({ status: "skipped" }), step({ doneWhen: "out.json is new.", copyText: ".venv/bin/python a.py" })] }],
  } as never;
  assert.deepEqual(codeSplit(plan), { you: 3, ai: 3 });
  assert.match(codeSplitSentence({ you: 30, ai: 10 })!, /You typed 30 lines.*The AI wrote 10.*75% of your project is your own code/);
  assert.equal(codeSplitSentence({ you: 30, ai: 0 }), null, "no AI lines: nothing to compare");
});
