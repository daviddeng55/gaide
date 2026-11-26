import assert from "node:assert/strict";
import { test } from "node:test";
import { learnerStyle } from "./learnerStyle.ts";

test("learner style: plain strings in single quotes, one string at a time; f-strings and strings with ' left alone", () => {
  // Two strings on one line, the first an f-string: the closing quote of one must not pair with the next one's opening.
  assert.equal(learnerStyle('    print(f"Group {group} ({len(items)} items):", list(items["item"].head(4)))'), "    print(f\"Group {group} ({len(items)} items):\", list(items['item'].head(4)))");
  assert.equal(learnerStyle('df = df[df["Form"].str.strip() == ""]'), "df=df[df['Form'].str.strip() == '']");
  assert.equal(learnerStyle('x = "it\'s"  # a "comment"'), "x=\"it's\"  # a \"comment\"");
  assert.equal(learnerStyle('if a == "b":'), "if a == 'b':");
});
