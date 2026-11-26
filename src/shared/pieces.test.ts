import assert from "node:assert/strict";
import { test } from "node:test";
import { lineChangeWords, codePieces } from "./pieces.ts";

const lines = (n: number) => Array.from({ length: n }, (_, i) => `x${i + 1} = ${i + 1}`).join("\n");

test("short code is one piece; longer code goes in pieces of 4, never a last piece of 1 line", () => {
  assert.equal(codePieces(lines(5)).length, 1);
  assert.deepEqual(codePieces(lines(8)).map((p) => [p.from, p.lines.length]), [[1, 4], [5, 4]]);
  assert.deepEqual(codePieces(lines(9)).map((p) => [p.from, p.lines.length]), [[1, 4], [5, 5]]);
  assert.deepEqual(codePieces(lines(13)).map((p) => [p.from, p.lines.length]), [[1, 4], [5, 4], [9, 5]]);
});

test("an empty line at a piece's edge is left out, and the line numbers stay right", () => {
  const code = "import json\nimport math\nimport csv\nimport time\n\nx = 1\ny = 2\nz = 3\n";
  const p = codePieces(code);
  assert.deepEqual(p[1], { from: 6, lines: ["x = 1", "y = 2", "z = 3"] });
  assert.equal(p.flatMap((x) => x.lines).join("\n"), code.replace("\n\n", "\n").trim());
});

test("a long new line already in the code box isn't said again on the card; a short change or one not shown is", () => {
  const long = 'df["text"] = df["variety"] + " " + df["brand"].str.replace(" ", "_") + " from_" + df["country"]';
  assert.equal(lineChangeWords(`make it \`${long}\``, long), "make it the line below");
  assert.equal(lineChangeWords(`make it \`${long}\``, undefined), `make it \`${long}\``);
  assert.equal(lineChangeWords("make it `y = [1, 2]`", "y = [1, 2]"), "make it `y = [1, 2]`");
  assert.equal(lineChangeWords("change `50` to `150`", "x = 150"), "change `50` to `150`");
});
