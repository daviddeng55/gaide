import assert from "node:assert/strict";
import { test } from "node:test";
import { requestPreview, shortRequestSay } from "./requestPreview.ts";

test("requestPreview: the card shows what is new in a request, not what the card already says", () => {
  const request = [
    "Create fetch_data.py in this project: These are 5,572 real text messages. The file is a .tsv.",
    "What it is for: You get the messages once and keep a copy.",
    "Settings: test_size = 0.25.",
    "Use these names, so the next steps fit: `url`, `df`.",
    "At the end, save raw_messages.csv in the project folder (plt.savefig, to_csv or json.dump).",
    'After each epoch, add one line to metrics.jsonl in the project folder, like {"epoch": 1} (json.dumps), so Gaide can draw the loss as it trains.',
    "Use only pandas, numpy (they are in .venv). No input(), no plt.show(). Write only fetch_data.py, and don't run it: I run it myself.",
  ].join("\n");
  assert.deepEqual(requestPreview(request), [
    "Create fetch_data.py in this project: what it will write, above.",
    "Settings: test_size = 0.25.",
    "Use these names, so the next steps fit: `url`, `df`.",
    "At the end, save raw_messages.csv in the project folder (plt.savefig, to_csv or json.dump).",
    "After each epoch, add one line to metrics.jsonl in the project folder.",
    "And Gaide’s usual rules: only the tools in .venv, short and plain, don’t run it.",
  ]);
  assert.equal(requestPreview("Add to the end of nb.py, after what is there: `fit` learns.")[0], "Add to the end of nb.py, after what is there: what it will write, above.");
  // Not one of Gaide's requests (a learner's own words): all of it.
  assert.deepEqual(requestPreview("Make me a chart\nof the loss"), ["Make me a chart", "of the loss"]);
});

test("shortRequestSay: an old request step's words, cut to what to do", () => {
  const old =
    "First read what Claude Code will write, below. Then, in Terminal, where Claude Code is open, click the line you type on, paste the request (press ⌘V) and press Return. When it asks for permission to make or change a file, press Return to say yes. While it writes, the card says which part it is on; **Show Me** opens the file there.";
  const short = "In Terminal, where Claude Code is open, click the line you type on, paste the request (press ⌘V) and press Return.";
  assert.equal(shortRequestSay(old), short);
  assert.equal(shortRequestSay(short), short);
});
